import 'fake-indexeddb/auto';
import { describe, it, expect } from 'vitest';
import { AppDB } from '@/lib/db';
import { makeRepo } from '@/lib/repo';
import { byPosition } from '@/lib/order';
import { mergeRecord } from '@/lib/sync/merge';
import { days, newCard } from './helpers';
import { buildSession } from '@/lib/scheduler/session';
import { FakeCloud, device } from './fakeCloud';
import { syncOnce } from '@/lib/sync/engine';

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
  it('uses manual order when selecting new cards for revision', () => {
    const a = { ...newCard('a', 'deck', 10), position: 1 };
    const b = { ...newCard('b', 'deck', 20), position: 0 };
    expect(buildSession([a,b], { now: days(3), newLimit: 2, maxCards: 10, mode: 'due' }).queue).toEqual(['b','a']);
  });
  it('syncs library and card order between devices', async () => {
    const cloud = new FakeCloud();
    const a = device(cloud), b = device(cloud);
    try {
      const f = await a.repo.createFolder({name:'Science'}, days(0));
      const d = await a.repo.createDeck({name:'Maths'}, days(1));
      const [first, second] = await a.repo.addCards(d.id, [{front:'A',back:'a'}, {front:'B',back:'b'}], days(2));
      await syncOnce(a.db, a.remote); await syncOnce(b.db, b.remote);
      await a.repo.reorderLibrary(undefined, {kind:'deck',id:d.id}, {kind:'folder',id:f.id}, days(3));
      await a.repo.reorderCards(d.id, second.id, first.id, days(3));
      await syncOnce(a.db, a.remote); await syncOnce(b.db, b.remote);
      expect((await b.db.decks.get(d.id))?.position).toBe(0);
      expect((await b.db.folders.get(f.id))?.position).toBe(1);
      expect((await b.db.cards.toArray()).sort(byPosition).map(c => c.id)).toEqual([second.id,first.id]);
    } finally { a.db.close(); b.db.close(); }
  });
  it('merges card order independently of text and scheduling', () => {
    const local = {position:2, orderAt:30, front:'old', updatedAt:10, fsrs:{}, schedAt:10};
    const remote = {position:1, orderAt:20, front:'new', updatedAt:40, fsrs:{reps:4}, schedAt:50};
    expect(mergeRecord('cards',local,remote)).toMatchObject({position:2,orderAt:30,front:'new',fsrs:{reps:4}});
  });
});
