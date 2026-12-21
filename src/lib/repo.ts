import { AppDB, type CardRec, type Deck, type Folder, type Diagnosis, type Memory, type MisconceptionStatus, type ReviewRec, type SyncTable } from './db';
import { patternTrackingEnabled } from './study-privacy';
import { PUBLIC_MODE } from './public-mode';
import { readPrivacyForProcessing,RecallPreferenceUnavailable } from './account-privacy';
import { RULES, deriveMemories, reconcile } from './learning/misconceptions';
import { newFsrsCard, scheduleCard, type Grade } from './scheduler/fsrs';
import { byPosition, itemKey, moveItem, type LibraryItem, visibleParents } from './order';
import { normaliseAppearance, type LibraryAppearance } from './libraryAppearance';
import { systemClock, type Clock } from './clock';

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export interface NewCard { front: string; back: string; topic?: string; sourceQuote?: string; unverified?: boolean; attribution?: string; sourceUrl?: string }

const DIRTY = 1 as const;
const tomb = (table: SyncTable, id: string, deletedAt: number) => ({ key: `${table}:${id}`, table, id, deletedAt });

/**
 * Every write marks the record `dirty` (changed locally, not yet in the cloud) and every delete
 * leaves a tombstone, so the sync engine knows exactly what to send. Nothing here talks to the network.
 */
export function makeRepo(db: AppDB, clock: Clock = systemClock) {
  const repo = {
    /** Update only visual preferences, keeping hierarchy and learning data unchanged. */
    async setLibraryAppearance(item: LibraryItem, patch: LibraryAppearance, now = new Date(clock.now())): Promise<void> {
      const table = item.kind === 'folder' ? db.folders : db.decks;
      await db.transaction('rw', table, async () => {
        const existing = await table.get(item.id);
        if (!existing) throw new Error('Library item no longer exists');
        const appearance = normaliseAppearance({ ...existing.appearance, ...patch });
        await table.update(item.id, { appearance, updatedAt: Math.max(now.getTime(), existing.updatedAt + 1), dirty: DIRTY });
      });
    },

    /** Reorder mixed folders/decks within one parent, without changing the hierarchy. */
    async reorderLibrary(parentId: string | undefined, source: LibraryItem, target: LibraryItem, now = new Date(clock.now())): Promise<void> {
      await db.transaction('rw', db.folders, db.decks, async () => {
        const [folders, decks] = await Promise.all([db.folders.toArray(), db.decks.toArray()]);
        const visible=visibleParents(folders);
        const siblings = [
          ...folders.filter(f => visible.folder(f) === parentId).map(f => ({ ...f, kind: 'folder' as const })),
          ...decks.filter(d => visible.deck(d) === parentId).map(d => ({ ...d, kind: 'deck' as const })),
        ].sort(byPosition);
        const from = siblings.findIndex(x => itemKey(x) === itemKey(source));
        const to = siblings.findIndex(x => itemKey(x) === itemKey(target));
        if (from < 0 || to < 0) throw new Error('Only items in the same folder can be reordered');
        if (from === to) return;
        const ordered = moveItem(siblings, from, to);
        for (const [position, item] of ordered.entries()) {
          if (item.position === position) continue;
          const patch = { position, updatedAt: Math.max(now.getTime(), item.updatedAt + 1), dirty: DIRTY };
          if (item.kind === 'folder') await db.folders.update(item.id, patch);
          else await db.decks.update(item.id, patch);
        }
      });
    },

    /** Card ordering is separate from card content and FSRS scheduling. */
    async reorderCards(deckId: string, sourceId: string, targetId: string, now = new Date(clock.now())): Promise<void> {
      await db.transaction('rw', db.cards, async () => {
        const cards = (await db.cards.where('deckId').equals(deckId).toArray()).sort(byPosition);
        const from = cards.findIndex(c => c.id === sourceId), to = cards.findIndex(c => c.id === targetId);
        if (from < 0 || to < 0) throw new Error('Only cards in the same deck can be reordered');
        if (from === to) return;
        for (const [position, card] of moveItem(cards, from, to).entries()) {
          if (card.position !== position) await db.cards.update(card.id, { position, orderAt: Math.max(now.getTime(), (card.orderAt ?? 0) + 1), dirty: DIRTY });
        }
      });
    },

    async createFolder(input: { name: string; parentId?: string }, now = new Date(clock.now())): Promise<Folder> {
      const name = input.name.trim();
      if (!name) throw new Error('Folder name is required');
      if (input.parentId && !(await db.folders.get(input.parentId))) throw new Error('Parent folder does not exist');
      const t = now.getTime();
      const folder: Folder = { id: uid(), name, parentId: input.parentId, createdAt: t, updatedAt: t, dirty: DIRTY };
      await db.folders.add(folder);
      return folder;
    },

    async renameFolder(id: string, nameInput: string, now = new Date(clock.now())): Promise<void> {
      const name = nameInput.trim();
      if (!name) throw new Error('Folder name is required');
      if (!(await db.folders.get(id))) throw new Error('Folder does not exist');
      await db.folders.update(id, { name, updatedAt: now.getTime(), dirty: DIRTY });
    },

    async moveFolder(id: string, parentId?: string, now = new Date(clock.now())): Promise<void> {
      const folder = await db.folders.get(id);
      if (!folder) throw new Error('Folder does not exist');
      if (parentId && !(await db.folders.get(parentId))) throw new Error('Destination folder does not exist');
      let ancestor = parentId;
      const visited = new Set<string>();
      while (ancestor) {
        if (ancestor === id) throw new Error('A folder cannot be moved inside itself or one of its descendants');
        if (visited.has(ancestor)) throw new Error('The existing folder tree contains a cycle');
        visited.add(ancestor);
        ancestor = (await db.folders.get(ancestor))?.parentId;
      }
      await db.folders.update(id, { parentId, position: now.getTime(), updatedAt: now.getTime(), dirty: DIRTY });
    },

    async renameDeck(deckId: string, nameInput: string, now = new Date(clock.now())): Promise<void> {
      const name = nameInput.trim();
      if (!name) throw new Error('Deck name is required');
      if (!(await db.decks.get(deckId))) throw new Error('Deck does not exist');
      await db.decks.update(deckId, { name, updatedAt: now.getTime(), dirty: DIRTY });
    },

    async moveDeck(deckId: string, folderId?: string, now = new Date(clock.now())): Promise<void> {
      if (!(await db.decks.get(deckId))) throw new Error('Deck does not exist');
      if (folderId && !(await db.folders.get(folderId))) throw new Error('Destination folder does not exist');
      await db.decks.update(deckId, { folderId, position: now.getTime(), updatedAt: now.getTime(), dirty: DIRTY });
    },

    /** Delete only this folder; keep its contents by moving them into its parent. */
    async deleteFolder(id: string, now = new Date(clock.now())): Promise<void> {
      const folder = await db.folders.get(id);
      if (!folder) return;
      const [allFolders, allDecks] = await Promise.all([db.folders.toArray(), db.decks.toArray()]);
      const t = now.getTime();
      await db.transaction('rw', db.folders, db.decks, db.tombstones, async () => {
        const children = allFolders.filter((f) => f.parentId === id).map((f) => ({ ...f, parentId: folder.parentId, updatedAt: t, dirty: DIRTY }));
        const decks = allDecks.filter((d) => d.folderId === id).map((d) => ({ ...d, folderId: folder.parentId, updatedAt: t, dirty: DIRTY }));
        if (children.length) await db.folders.bulkPut(children);
        if (decks.length) await db.decks.bulkPut(decks);
        await db.tombstones.put(tomb('folders', id, t));
        await db.folders.delete(id);
      });
    },
    async createDeck(input: { name: string; subject?: string; examBoard?: string; folderId?: string }, now = new Date(clock.now())): Promise<Deck> {
      const name = input.name.trim();
      if (!name) throw new Error('Deck name is required');
      if (input.folderId && !(await db.folders.get(input.folderId))) throw new Error('That folder does not exist');
      const t = now.getTime();
      const deck: Deck = { id: uid(), name, subject: input.subject?.trim() ?? '', examBoard: input.examBoard?.trim() ?? '', folderId: input.folderId, createdAt: t, updatedAt: t, dirty: DIRTY };
      await db.decks.add(deck);
      return deck;
    },

    async deleteDeck(deckId: string, now = new Date(clock.now())): Promise<void> {
      // Review history is kept so past statistics are not silently destroyed.
      await db.transaction('rw', db.decks, db.cards, db.tombstones, async () => {
        const ids = await db.cards.where('deckId').equals(deckId).primaryKeys();
        await db.tombstones.bulkPut([...ids.map((id) => tomb('cards', id, now.getTime())), tomb('decks', deckId, now.getTime())]);
        await db.cards.where('deckId').equals(deckId).delete();
        await db.decks.delete(deckId);
      });
    },

    async addCards(
      deckId: string,
      items: NewCard[],
      now = new Date(clock.now()),
    ): Promise<CardRec[]> {
      const recs = items.map((it, i): CardRec => {
        const front = it.front.trim(), back = it.back.trim();
        if (!front || !back) throw new Error('A card needs both a question and an answer');
        const fsrs = newFsrsCard(now);
        return {
          id: uid(), deckId, front, back, topic: it.topic?.trim().slice(0, 60) || undefined, sourceQuote: it.sourceQuote, unverified: it.unverified,
          attribution: it.attribution?.slice(0, 300), sourceUrl: /^https:\/\//.test(it.sourceUrl ?? '') ? it.sourceUrl!.slice(0, 500) : undefined,
          createdAt: now.getTime() + i, updatedAt: now.getTime(), schedAt: now.getTime(), fsrs, due: fsrs.due.getTime(), dirty: DIRTY,
        };
      });
      await db.cards.bulkAdd(recs);
      return recs;
    },

    async updateCard(id: string, patch: { front: string; back: string; topic?: string }, now = new Date(clock.now())): Promise<void> {
      const front = patch.front.trim(), back = patch.back.trim();
      if (!front || !back) throw new Error('A card needs both a question and an answer');
      const changed = await db.cards.update(id, { front, back, topic: patch.topic?.trim().slice(0, 60) || undefined, updatedAt: now.getTime(), unverified: false, dirty: DIRTY });
      if (!changed) throw new Error('Card no longer exists');
    },

    async deleteCard(id: string, now = new Date(clock.now())): Promise<void> {
      await db.transaction('rw', db.cards, db.tombstones, async () => {
        await db.tombstones.put(tomb('cards', id, now.getTime()));
        await db.cards.delete(id);
      });
    },

    /**
     * Persist one rating atomically. `commit` is the grade to apply to the FSRS schedule
     * (only when the card finished its in-session cycle). Re-sending the same `id` is a no-op,
     * so retries and cloud sync cannot double-apply a review.
     */
    async recordRating(input: {
      id: string; cardId: string; sessionId: string; attempt: number;
      rating: Grade; commit: Grade | null; now?: Date; typedAnswer?: string; recallCheck?: ReviewRec['recallCheck']; presentedQuestion?: string;
    }): Promise<{ duplicate: boolean }> {
      const now = input.now ?? new Date(clock.now());
      const privacy=PUBLIC_MODE&&(input.typedAnswer!==undefined||input.recallCheck)?await readPrivacyForProcessing():null;
      if(PUBLIC_MODE&&input.recallCheck&&(!privacy||privacy.recall==='off'))throw new RecallPreferenceUnavailable();
      return db.transaction('rw', db.cards, db.reviews, db.decks, async () => {
        if (await db.reviews.get(input.id)) return { duplicate: true };
        const card = await db.cards.get(input.cardId);
        if (!card) throw new Error('Card no longer exists');
        const deck = await db.decks.get(card.deckId);
        const rec: ReviewRec = {
          id: input.id, cardId: card.id, deckId: card.deckId, sessionId: input.sessionId,
          attempt: input.attempt, rating: input.rating, ts: now.getTime(), committed: input.commit !== null, dirty: DIRTY,
          typedAnswer: !PUBLIC_MODE||privacy?.writtenAnswers?input.typedAnswer:undefined,
          recallCheck: input.recallCheck,
          presentedQuestion: input.presentedQuestion,
          cardSnapshot: { front: card.front, back: card.back, topic: card.topic, deckName: deck?.name, subject: deck?.subject, examBoard: deck?.examBoard },
        };
        if (input.commit !== null) {
          rec.prevFsrs = card.fsrs;
          const next = scheduleCard(card.fsrs, input.commit, now);
          // A weak early check must not postpone an existing due date.
          if (input.recallCheck && next.due.getTime() > card.due) { next.due = new Date(card.due); next.scheduled_days = Math.max(0, Math.floor((card.due - now.getTime()) / 86400000)); }
          rec.scheduledGrade = input.commit;
          rec.scheduledDue = next.due.getTime();
          await db.cards.update(card.id, { fsrs: next, due: next.due.getTime(), schedAt: now.getTime(), dirty: DIRTY });
        }
        await db.reviews.add(rec);
        return { duplicate: false };
      });
    },

    /** Re-run misconception detection on real review history and keep derived memories in step. Idempotent. */
    async runDetection(now = new Date(clock.now())): Promise<{ changed: number }> {
      if (PUBLIC_MODE?!(await readPrivacyForProcessing()).patterns:!patternTrackingEnabled()) return { changed: 0 };
      return db.transaction('rw', [db.decks, db.cards, db.reviews, db.misconceptions, db.memories, db.tombstones], async () => {
        const [decks, cards, existing, memories] = await Promise.all([db.decks.toArray(), db.cards.toArray(), db.misconceptions.toArray(), db.memories.toArray()]);
        const reviews = await db.reviews.where('ts').above(now.getTime() - RULES.windowDays * 86_400_000).toArray();
        const names = Object.fromEntries(decks.map((d) => [d.id, d.name]));
        const changed = reconcile(existing, cards, reviews, names, now);
        if (changed.length) await db.misconceptions.bulkPut(changed.map((m) => ({ ...m, dirty: DIRTY })));
        const merged = existing.map((m) => changed.find((c) => c.id === m.id) ?? m).concat(changed.filter((c) => !existing.some((m) => m.id === c.id)));
        const { put, remove } = deriveMemories(merged, memories, now);
        if (put.length) await db.memories.bulkPut(put.map((m) => ({ ...m, dirty: DIRTY })));
        if (remove.length) {
          await db.tombstones.bulkPut(remove.map((id) => tomb('memories', id, now.getTime())));
          await db.memories.bulkDelete(remove);
        }
        return { changed: changed.length };
      });
    },

    async setMisconceptionStatus(id: string, status: MisconceptionStatus, now = new Date(clock.now())): Promise<void> {
      await db.transaction('rw', [db.misconceptions, db.memories, db.tombstones], async () => {
        const m = await db.misconceptions.get(id);
        if (!m) return;
        await db.misconceptions.put({ ...m, status, updatedAt: now.getTime(), dirty: DIRTY, ...(status === 'resolved' ? { resolvedAt: now.getTime() } : {}) });
        const mem = await db.memories.get(`mem:${id}`);
        if (status === 'dismissed' && mem && !mem.userEdited) {
          await db.tombstones.put(tomb('memories', mem.id, now.getTime()));
          await db.memories.delete(mem.id);
        }
      });
    },

    async saveDiagnosis(id: string, d: Omit<Diagnosis, 'createdAt'>, now = new Date(clock.now())): Promise<void> {
      const saved = await db.transaction('rw', db.misconceptions, async () => {
        const m = await db.misconceptions.get(id);
        if (!m) return false;
        await db.misconceptions.put({ ...m, diagnosis: { ...d, createdAt: now.getTime() }, updatedAt: now.getTime(), dirty: DIRTY });
        return true;
      });
      // Separate transaction: detection touches more tables than the one above.
      if (saved) await repo.runDetection(now);
    },

    async addMemory(topic: string, text: string, now = new Date(clock.now())): Promise<void> {
      const t = text.trim().slice(0, 300);
      if (!t || !topic.trim()) throw new Error('A note needs a topic and some text');
      await db.memories.add({ id: uid(), topic: topic.trim().slice(0, 60), text: t, source: 'user', userEdited: true, createdAt: now.getTime(), updatedAt: now.getTime(), dirty: DIRTY });
    },

    async updateMemory(id: string, text: string, now = new Date(clock.now())): Promise<void> {
      const t = text.trim().slice(0, 300);
      if (!t) throw new Error('A note cannot be empty. Delete it instead.');
      await db.memories.update(id, { text: t, userEdited: true, updatedAt: now.getTime(), dirty: DIRTY });
    },

    /** Deleting an automatic note means "this interpretation is wrong": the underlying suspicion is dismissed too. */
    async deleteMemory(id: string, now = new Date(clock.now())): Promise<void> {
      await db.transaction('rw', [db.misconceptions, db.memories, db.tombstones], async () => {
        const mem = await db.memories.get(id);
        if (!mem) return;
        if (id.startsWith('mem:mc:')) {
          const m = await db.misconceptions.get(id.slice(4));
          if (m && m.status !== 'dismissed') await db.misconceptions.put({ ...m, status: 'dismissed', updatedAt: now.getTime(), dirty: DIRTY });
        }
        await db.tombstones.put(tomb('memories', id, now.getTime()));
        await db.memories.delete(id);
      });
    },

    async undoRating(reviewId: string, now = new Date(clock.now())): Promise<void> {
      await db.transaction('rw', db.cards, db.reviews, db.tombstones, async () => {
        const rev = await db.reviews.get(reviewId);
        if (!rev) return;
        if (rev.committed && rev.prevFsrs) {
          await db.cards.update(rev.cardId, { fsrs: rev.prevFsrs, due: rev.prevFsrs.due.getTime(), schedAt: now.getTime(), dirty: DIRTY });
        }
        await db.tombstones.put(tomb('reviews', reviewId, now.getTime()));
        await db.reviews.delete(reviewId);
      });
    },
  };
  return repo;
}
export type Repo = ReturnType<typeof makeRepo>;
