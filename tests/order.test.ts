import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { AppDB } from '@/lib/db';
import { makeRepo } from '@/lib/repo';
import { byPosition } from '@/lib/order';
import { mergeRecord } from '@/lib/sync/merge';
import { days } from './helpers';

describe('manual ordering', () => {
  it('reorders folders and decks together and leaves nesting intact', async () => {
    const db = new AppDB('manual-library-order');
    try {
      const repo = makeRepo(db);
      const folder = await repo.createFolder({ name: 'Science' }, days(0));
      const child = await repo.createFolder({ name: 'Physics', parentId: folder.id }, days(1));
      const deck = await repo.createDeck({ name: 'Maths' }, days(2));
      await repo.reorderLibrary(undefined, { kind: 'deck', id: deck.id }, { kind: 'folder', id: folder.id }, days(3));
      expect((await db.decks.get(deck.id))?.position).toBe(0);
      expect((await db.folders.get(folder.id))?.position).toBe(1);
      expect((await db.folders.get(child.id))?.parentId).toBe(folder.id);
      await expect(repo.reorderLibrary(undefined, { kind: 'folder', id: child.id }, { kind: 'deck', id: deck.id })).rejects.toThrow(/same folder/);
    } finally { db.close(); }
  });
  it('reorders cards, appends new cards and preserves their learning data', async () => {
    const db = new AppDB('manual-card-order');
    try {
      const repo = makeRepo(db);
      const deck = await repo.createDeck({ name: 'Physics' }, days(0));
      const [a,b] = await repo.addCards(deck.id, [{front:'A',back:'a'}, {front:'B',back:'b'}], days(1));
      await repo.reorderCards(deck.id, b.id, a.id, days(2));
      const [c] = await repo.addCards(deck.id, [{front:'C',back:'c'}], days(3));
      expect((await db.cards.toArray()).sort(byPosition).map(x => x.id)).toEqual([b.id,a.id,c.id]);
      await repo.updateCard(b.id, {front:'Corrected',back:'b'}, days(4));
      expect(await db.cards.get(b.id)).toMatchObject({front:'Corrected', position:0, fsrs:b.fsrs, due:b.due});
    } finally { db.close(); }
  });
  it('merges card order independently of text and scheduling', () => {
    const local = {position:2, orderAt:30, front:'old', updatedAt:10, fsrs:{}, schedAt:10};
    const remote = {position:1, orderAt:20, front:'new', updatedAt:40, fsrs:{reps:4}, schedAt:50};
    expect(mergeRecord('cards',local,remote)).toMatchObject({position:2,orderAt:30,front:'new',fsrs:{reps:4}});
  });
});
