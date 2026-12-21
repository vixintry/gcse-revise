import { describe, expect, it } from 'vitest';
import { createSession, currentCardId, jumpTo, skipCurrent, undo } from '@/lib/scheduler/session';

describe('study navigation', () => {
  it('jumps to an upcoming card without removing or rating any cards', () => {
    const s = createSession(['a', 'b', 'c', 'd'], []);
    const jumped = jumpTo(s, 'c');
    expect(currentCardId(jumped)).toBe('c');
    expect(jumped.queue).toEqual(['c', 'a', 'b', 'd']);
    expect(jumped.done).toEqual([]);
    expect(jumped.skipped).toEqual([]);
  });


  it('adds a card outside the original queue when selected from the library browser', () => {
    const s = createSession(['a', 'b'], []);
    const expanded = jumpTo(s, 'c', true);
    expect(expanded.queue).toEqual(['c', 'a', 'b']);
    expect(expanded.order).toEqual(['a', 'b', 'c']);
    expect(expanded.total).toBe(3);
    expect(expanded.newIds).toEqual(['c']);
  });

  it('adds an existing library card that was not scheduled without marking it new', () => {
    const s = createSession(['a', 'b'], []);
    const expanded = jumpTo(s, 'c', false, true);
    expect(expanded.queue).toEqual(['c', 'a', 'b']);
    expect(expanded.order).toEqual(['a', 'b', 'c']);
    expect(expanded.newIds).toEqual([]);
  });

  it('does nothing when asked to jump to a card that is not upcoming', () => {
    const s = createSession(['a', 'b'], []);
    expect(jumpTo(s, 'missing')).toBe(s);
    expect(jumpTo(s, 'a')).toBe(s);
  });

  it('skips without marking a card as reviewed and can undo the skip', () => {
    const s = createSession(['a', 'b', 'c'], []);
    const skipped = skipCurrent(s, 'skip-1');
    expect(skipped.queue).toEqual(['b', 'c']);
    expect(skipped.skipped).toEqual(['a']);
    expect(skipped.done).toEqual([]);
    const restored = undo(skipped)!;
    expect(restored.step.kind).toBe('skip');
    expect(restored.session.queue).toEqual(['a', 'b', 'c']);
    expect(restored.session.skipped).toEqual([]);
  });
});
