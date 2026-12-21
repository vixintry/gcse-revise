import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDB } from '@/lib/db';
import { makeRepo } from '@/lib/repo';
import { days } from './helpers';
import { FakeCloud, device, type Device } from './fakeCloud';
import { syncOnce } from '@/lib/sync/engine';

let dbNo = 0;
const open: Device[] = [];
afterEach(() => { while (open.length) open.pop()!.db.close(); });

describe('nested folders', () => {
  it('creates nested folders and places decks inside them', async () => {
    const db = new AppDB('folders-' + ++dbNo);
    const repo = makeRepo(db);
    const physics = await repo.createFolder({ name: 'Physics' }, days(0));
    const forces = await repo.createFolder({ name: 'Forces', parentId: physics.id }, days(1));
    const deck = await repo.createDeck({ name: 'Scalars and vectors', folderId: forces.id }, days(2));
    expect((await db.folders.get(forces.id))?.parentId).toBe(physics.id);
    expect((await db.decks.get(deck.id))?.folderId).toBe(forces.id);
    db.close();
  });


  it('renames folders and decks without changing their contents', async () => {
    const db = new AppDB('folders-' + ++dbNo);
    const repo = makeRepo(db);
    const folder = await repo.createFolder({ name: 'Science' }, days(0));
    const deck = await repo.createDeck({ name: 'Old topic', folderId: folder.id }, days(1));
    await repo.renameFolder(folder.id, 'Physics', days(2));
    await repo.renameDeck(deck.id, 'Forces', days(3));
    expect((await db.folders.get(folder.id))?.name).toBe('Physics');
    expect(await db.decks.get(deck.id)).toMatchObject({ name: 'Forces', folderId: folder.id });
    db.close();
  });

  it('prevents moving a folder into itself or a descendant', async () => {
    const db = new AppDB('folders-' + ++dbNo);
    const repo = makeRepo(db);
    const a = await repo.createFolder({ name: 'A' }, days(0));
    const b = await repo.createFolder({ name: 'B', parentId: a.id }, days(1));
    await expect(repo.moveFolder(a.id, b.id, days(2))).rejects.toThrow(/descendants/);
    await expect(repo.moveFolder(a.id, a.id, days(2))).rejects.toThrow(/descendants/);
    db.close();
  });

  it('deleting a folder preserves its decks and subfolders by moving them to its parent', async () => {
    const db = new AppDB('folders-' + ++dbNo);
    const repo = makeRepo(db);
    const physics = await repo.createFolder({ name: 'Physics' }, days(0));
    const forces = await repo.createFolder({ name: 'Forces', parentId: physics.id }, days(1));
    const vectors = await repo.createFolder({ name: 'Vectors', parentId: forces.id }, days(2));
    const deck = await repo.createDeck({ name: 'Vector basics', folderId: forces.id }, days(3));
    await repo.deleteFolder(forces.id, days(4));
    expect((await db.folders.get(vectors.id))?.parentId).toBe(physics.id);
    expect((await db.decks.get(deck.id))?.folderId).toBe(physics.id);
    expect(await db.folders.get(forces.id)).toBeUndefined();
    db.close();
  });

  it('syncs nested folders and deck placement to another device', async () => {
    const cloud = new FakeCloud();
    const A = device(cloud), B = device(cloud);
    open.push(A, B);
    const physics = await A.repo.createFolder({ name: 'Physics' }, days(0));
    const mechanics = await A.repo.createFolder({ name: 'Mechanics', parentId: physics.id }, days(1));
    const deck = await A.repo.createDeck({ name: 'Forces', folderId: mechanics.id }, days(2));
    await syncOnce(A.db, A.remote);
    await syncOnce(B.db, B.remote);
    expect(await B.db.folders.get(physics.id)).toMatchObject({ name: 'Physics', dirty: 0 });
    expect(await B.db.folders.get(mechanics.id)).toMatchObject({ name: 'Mechanics', parentId: physics.id, dirty: 0 });
    expect(await B.db.decks.get(deck.id)).toMatchObject({ name: 'Forces', folderId: mechanics.id, dirty: 0 });
  });
});
