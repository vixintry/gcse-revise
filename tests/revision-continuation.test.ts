import { describe, it, expect } from 'vitest';
import { buildSession, type QueueCard } from '@/lib/scheduler/session';
import { newFsrsCard, scheduleCard } from '@/lib/scheduler/fsrs';

describe('continuous revision batches', () => {
  const now = new Date('2026-12-15T12:00:00Z');
  const cards: QueueCard[] = Array.from({length: 23}, (_, i) => ({
    id: 'c' + i, deckId: 'forces', createdAt: now.getTime() + i, position: i,
    fsrs: newFsrsCard(now),
  }));
  const opts = {now, newLimit: 10, maxCards: 60, mode: 'due' as const};
  it('continues 10, 10, 3, then zero without repeating earlier cards', () => {
    const excluded = new Set<string>();
    for (const count of [10, 10, 3, 0]) {
      const batch = buildSession(cards, {...opts, excludeIds: excluded});
      expect(batch.total).toBe(count);
      expect(batch.order.every(id => !excluded.has(id))).toBe(true);
      batch.order.forEach(id => excluded.add(id));
    }
    expect(excluded.size).toBe(23);
  });
  it('does not repeat skipped or still-due cards from previous batches', () => {
    const past = new Date(now.getTime() - 30 * 86400000);
    const due = {...cards[0], id:'due', fsrs:scheduleCard(newFsrsCard(past),1,past)};
    expect(buildSession([due,...cards], {...opts, excludeIds: new Set(['due','c0'])}).order).not.toContain('due');
    expect(buildSession([due,...cards], {...opts, excludeIds: new Set(['due','c0'])}).order).not.toContain('c0');
  });
  it('excludes previously studied weak cards too', () => {
    const past = new Date(now.getTime() - 30 * 86400000);
    const weak = {...cards[0], id:'weak', fsrs:{...scheduleCard(newFsrsCard(past),1,past),lapses:1}};
    expect(buildSession([weak], {...opts, mode:'weak'}).order).toEqual(['weak']);
    expect(buildSession([weak], {...opts, mode:'weak', excludeIds:new Set(['weak'])}).order).toEqual([]);
  });
});
