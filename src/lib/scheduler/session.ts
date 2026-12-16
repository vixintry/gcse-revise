import { byPosition } from '../order';
import { retrievability, State, type Card, type Grade } from './fsrs';

/**
 * Short-term session queue. Pure and deterministic: no clock, no randomness, no network.
 *
 * Rules (documented in README):
 *  - Again  -> card returns after (4 - misses) other cards, minimum 1; must then be recalled twice in a row.
 *  - Hard   -> returns after 5 other cards; needs one clean Good.
 *  - Good   -> clean review card: done for the session. New / struggled card: returns after 10 other
 *              cards and must succeed again before it is done.
 *  - Easy   -> done.
 *  - When a card leaves the queue, ONE rating is committed to FSRS: the worst grade seen in the
 *    cycle. So a card that needed three tries is scheduled as a lapse, not as a success.
 */

export interface CardProgress {
  grades: Grade[];
  goodStreak: number;
  needed: number;
}
export interface Step {
  eventId: string;
  cardId: string;
  grade: Grade | null;
  queueBefore: string[];
  progressBefore: CardProgress | undefined;
  doneBefore: string[];
  commit: Grade | null;
  kind: 'rate' | 'skip';
  skippedBefore: string[];
}
export interface Session {
  queue: string[];
  newIds: string[];
  progress: Record<string, CardProgress>;
  done: string[];
  skipped: string[];
  order: string[];
  total: number;
  steps: Step[];
  recallChecks?: Record<string, {risk:number; reasons:string[]; features?:number[]}>;
}

export const AGAIN_GAP = 4;
export const HARD_GAP = 5;
export const CONFIRM_GAP = 10;

export function createSession(queue: string[], newIds: string[]): Session {
  return { queue: [...queue], newIds: [...newIds], progress: {}, done: [], skipped: [], order: [...queue], total: queue.length, steps: [] };
}

export const currentCardId = (s: Session): string | undefined => s.queue[0];
export const isFinished = (s: Session): boolean => s.queue.length === 0;

export function rate(session: Session, grade: Grade, eventId: string): { session: Session; commit: Grade | null; cardId: string } {
  const cardId = session.queue[0];
  if (cardId === undefined) throw new Error('Session has no cards left');
  const prev = session.progress[cardId];
  const isNew = session.newIds.includes(cardId);
  const p: CardProgress = prev ?? { grades: [], goodStreak: 0, needed: isNew ? 2 : 0 };

  const grades = [...p.grades, grade];
  let { needed, goodStreak } = p;
  let gap: number | null = null; // null = card is finished

  const check = Boolean(session.recallChecks?.[cardId]);
  if (check) { gap = null; }
  else if (grade === 1) {
    const misses = grades.filter((g) => g === 1).length;
    needed = 2;
    goodStreak = 0;
    gap = Math.max(1, AGAIN_GAP - misses);
  } else if (grade === 2) {
    needed = Math.max(needed, 1);
    goodStreak = 0;
    gap = HARD_GAP;
  } else if (grade === 3) {
    goodStreak += 1;
    gap = goodStreak >= needed ? null : CONFIRM_GAP;
  } // Easy: finished

  const rest = session.queue.slice(1);
  const queue = [...rest];
  const done = [...session.done];
  let commit: Grade | null = null;
  if (gap === null) {
    done.push(cardId);
    // Successful early verification is evidence only; failures update FSRS once.
    commit = check && grade >= 3 ? null : Math.min(...grades) as Grade;
  } else {
    queue.splice(Math.min(gap, queue.length), 0, cardId);
  }

  const step: Step = {
    eventId, cardId, grade,
    queueBefore: session.queue, progressBefore: prev, doneBefore: session.done, commit, kind: 'rate', skippedBefore: session.skipped,
  };
  return {
    cardId, commit,
    session: {
      ...session, queue, done,
      progress: { ...session.progress, [cardId]: { grades, goodStreak, needed } },
      steps: [...session.steps, step],
    },
  };
}

/** Move a queued card to the front, or add a valid library card to this session. */
export function jumpTo(session: Session, cardId: string, isNew = false, allowAdd = isNew): Session {
  const index = session.queue.indexOf(cardId);
  if (index === 0) return session;
  if (index > 0) return { ...session, queue: [cardId, ...session.queue.slice(0, index), ...session.queue.slice(index + 1)] };
  if (!allowAdd || session.done.includes(cardId) || session.skipped.includes(cardId)) return session;
  const order = session.order.includes(cardId) ? session.order : [...session.order, cardId];
  return {
    ...session,
    queue: [cardId, ...session.queue],
    order,
    total: order.length,
    newIds: isNew && !session.newIds.includes(cardId) ? [...session.newIds, cardId] : session.newIds,
  };
}

/** Skip the current card for this session only. It is not rated or rescheduled. */
export function skipCurrent(session: Session, eventId: string): Session {
  const cardId = session.queue[0];
  if (!cardId) return session;
  const step: Step = {
    eventId, cardId, grade: null, queueBefore: session.queue,
    progressBefore: session.progress[cardId], doneBefore: session.done,
    commit: null, kind: 'skip', skippedBefore: session.skipped,
  };
  return { ...session, queue: session.queue.slice(1), skipped: [...session.skipped, cardId], steps: [...session.steps, step] };
}

export function undo(session: Session): { session: Session; step: Step } | null {
  const step = session.steps[session.steps.length - 1];
  if (!step) return null;
  const progress = { ...session.progress };
  if (step.progressBefore) progress[step.cardId] = step.progressBefore;
  else delete progress[step.cardId];
  return {
    step,
    session: { ...session, queue: step.queueBefore, done: step.doneBefore, skipped: step.skippedBefore, progress, steps: session.steps.slice(0, -1) },
  };
}

/** Drop uncompleted optional checks without changing any recorded ratings or normal undo history. */
export function cancelPendingRecallChecks(session:Session):Session{
  const pending=new Set(session.queue.filter(id=>Boolean(session.recallChecks?.[id])));
  if(!pending.size)return session;
  const order=session.order.filter(id=>!pending.has(id));
  return {...session,queue:session.queue.filter(id=>!pending.has(id)),order,total:order.length,
    recallChecks:Object.fromEntries(Object.entries(session.recallChecks??{}).filter(([id])=>!pending.has(id))),
    steps:session.steps.map(step=>({...step,queueBefore:step.queueBefore.filter(id=>!pending.has(id))}))};
}

// ---------------- queue building ----------------

export interface QueueCard { id: string; deckId: string; createdAt: number; position?: number; fsrs: Card }
export interface BuildOptions { now: Date; newLimit: number; maxCards: number; mode: 'due' | 'weak'; excludeIds?: ReadonlySet<string> }

const byUrgency = (now: Date) => (a: QueueCard, b: QueueCard) =>
  retrievability(a.fsrs, now) - retrievability(b.fsrs, now) ||
  a.fsrs.due.getTime() - b.fsrs.due.getTime() ||
  a.id.localeCompare(b.id);

function interleaveByDeck(cards: QueueCard[]): QueueCard[] {
  const groups = new Map<string, QueueCard[]>();
  for (const c of cards) groups.set(c.deckId, [...(groups.get(c.deckId) ?? []), c]);
  const lists = [...groups.values()];
  const out: QueueCard[] = [];
  for (let i = 0; out.length < cards.length; i++) {
    for (const l of lists) if (l[i]) out.push(l[i]);
  }
  return out;
}

export function buildSession(cards: QueueCard[], opts: BuildOptions): Session {
  const { now, newLimit, maxCards, mode } = opts;
  const available = opts.excludeIds ? cards.filter(c => !opts.excludeIds!.has(c.id)) : cards;
  const seen = available.filter((c) => c.fsrs.state !== State.New);
  const pool = mode === 'weak'
    ? seen.filter((c) => c.fsrs.lapses >= 1 || c.fsrs.difficulty >= 7)
    : seen.filter((c) => c.fsrs.due.getTime() <= now.getTime());

  const newCards = mode === 'weak' ? [] : available
    .filter((c) => c.fsrs.state === State.New)
    .sort(byPosition)
    .slice(0, Math.max(0, newLimit));
  const reviews = interleaveByDeck([...pool].sort(byUrgency(now))).slice(0, Math.max(0, maxCards - newCards.length));

  // Spread new cards through the reviews: one new card after every 3 reviews.
  const ids: string[] = [];
  let n = 0;
  reviews.forEach((c, i) => {
    ids.push(c.id);
    if ((i + 1) % 3 === 0 && n < newCards.length) ids.push(newCards[n++].id);
  });
  while (n < newCards.length) ids.push(newCards[n++].id);
  return createSession(ids, newCards.map((c) => c.id));
}
