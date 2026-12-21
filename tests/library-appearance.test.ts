import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { AppDB } from '@/lib/db';
import { makeRepo } from '@/lib/repo';
import { normaliseAppearance } from '@/lib/libraryAppearance';
import { syncOnce } from '@/lib/sync/engine';
import { FakeCloud, device } from './fakeCloud';
import { days } from './helpers';

describe('library appearance', () => {
  it('provides defaults for old items', () => {
    expect(normaliseAppearance()).toEqual({ colour: 'auto', textStyle: 'auto' });
  });
  it('updates colour and style independently without changing the folder hierarchy or card contents', async () => {
    const db = new AppDB('appearance-local');
    try {
      const repo = makeRepo(db);
      const folder = await repo.createFolder({ name: 'Physics' }, days(0));
      const deck = await repo.createDeck({ name: 'Forces', folderId: folder.id }, days(1));
      const [card] = await repo.addCards(deck.id, [{front:'Q',back:'A'}], days(2));
      await repo.setLibraryAppearance({kind:'folder',id:folder.id}, {colour:'blue'}, days(3));
      await repo.setLibraryAppearance({kind:'folder',id:folder.id}, {textStyle:'heading'}, days(3));
      await repo.setLibraryAppearance({kind:'deck',id:deck.id}, {colour:'teal'}, days(4));
      expect(await db.folders.get(folder.id)).toMatchObject({name:'Physics',appearance:{colour:'blue',textStyle:'heading'},dirty:1});
      expect(await db.decks.get(deck.id)).toMatchObject({name:'Forces',folderId:folder.id,appearance:{colour:'teal',textStyle:'auto'}});
      expect(await db.cards.get(card.id)).toEqual(card);
      await repo.setLibraryAppearance({kind:'folder',id:folder.id}, {colour:'auto',textStyle:'auto'}, days(5));
      expect((await db.folders.get(folder.id))?.appearance).toEqual(normaliseAppearance());
    } finally { db.close(); }
  });
  it('syncs appearance across devices', async () => {
    const cloud = new FakeCloud(), a = device(cloud), b = device(cloud);
    try {
      const folder = await a.repo.createFolder({name:'Science'}, days(0));
      const deck = await a.repo.createDeck({name:'Biology',folderId:folder.id}, days(1));
      await syncOnce(a.db,a.remote); await syncOnce(b.db,b.remote);
      await a.repo.setLibraryAppearance({kind:'folder',id:folder.id},{colour:'green',textStyle:'bold'},days(2));
      await a.repo.setLibraryAppearance({kind:'deck',id:deck.id},{colour:'violet',textStyle:'italic'},days(2));
      await syncOnce(a.db,a.remote); await syncOnce(b.db,b.remote);
      expect((await b.db.folders.get(folder.id))?.appearance).toEqual({colour:'green',textStyle:'bold'});
      expect((await b.db.decks.get(deck.id))?.appearance).toEqual({colour:'violet',textStyle:'italic'});
    } finally { a.db.close(); b.db.close(); }
  });
});
