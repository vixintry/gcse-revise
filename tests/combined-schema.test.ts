import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { AppDB } from '@/lib/db';
import { FakeCloud, device } from './fakeCloud';
import { syncOnce } from '@/lib/sync/engine';

const common={decks:'id, dirty',cards:'id, deckId, due, dirty',reviews:'id, cardId, deckId, ts, sessionId, dirty',misconceptions:'id, deckId, status, dirty',memories:'id, topic, dirty',tombstones:'key, table',meta:'key'};
describe('combined v5 schema',()=>{
  for (const branch of ['library','planner'] as const) {
    it('preserves the '+branch+' branch database on upgrade',async()=>{
      const name='upgrade-'+branch;
      const old=new Dexie(name);
      old.version(4).stores(branch==='library'?{...common,folders:'id, parentId, dirty',decks:'id, folderId, dirty'}:{...common,planner_records:'id, generation, dirty'});
      const deck={id:'d',name:'Physics',subject:'',examBoard:'',createdAt:1,updatedAt:2,folderId:'f',position:2,dirty:0};
      const f={id:'f',name:'Science',position:1,createdAt:1,updatedAt:2,dirty:0};
      const p={id:'active-plan',generation:'g',kind:'header',updatedAt:2,dirty:0,count:0,plan:{},weeks:[]};
      await old.open();
      await old.table('decks').put(deck);
      await old.table('meta').put({key:'userId',value:'owner'});
      if(branch==='library')await old.table('folders').put(f);
      else await old.table('planner_records').put(p);
      old.close();
      const db=new AppDB(name);
      try{
        await db.open();
        expect(await db.decks.get('d')).toEqual(deck);
        expect(await db.meta.get('userId')).toEqual({key:'userId',value:'owner'});
        if(branch==='library'){
          expect(await db.folders.get('f')).toEqual({...f,dirty:1});
          expect(await db.planner_records.count()).toBe(0);
        }else{
          expect(await db.planner_records.get('active-plan')).toEqual({...p,dirty:1});
          expect(await db.folders.count()).toBe(0);
        }
      }finally{db.close();await Dexie.delete(name);}
    });
  }
  it('syncs folder hierarchy, order, appearance and planner together',async()=>{
    const cloud=new FakeCloud(),a=device(cloud),b=device(cloud);
    try{
      const f=await a.repo.createFolder({name:'Physics'});
      const child=await a.repo.createFolder({name:'Forces',parentId:f.id});
      const d=await a.repo.createDeck({name:'Motion',folderId:child.id});
      await a.db.folders.update(f.id,{position:0,appearance:{colour:'blue'},dirty:1});
      await a.db.decks.update(d.id,{position:1,dirty:1});
      const header={id:'active-plan',generation:'g',kind:'header' as const,updatedAt:10,dirty:1 as const,count:0,plan:{},weeks:[]};
      // The sync transport treats planner records as opaque JSON; planner validation has its own tests.
      await a.db.table('planner_records').put(header);
      await syncOnce(a.db,a.remote);await syncOnce(b.db,b.remote);
      expect(await b.db.folders.get(f.id)).toMatchObject({position:0,appearance:{colour:'blue'}});
      expect(await b.db.folders.get(child.id)).toMatchObject({parentId:f.id});
      expect(await b.db.decks.get(d.id)).toMatchObject({folderId:child.id,position:1});
      expect(await b.db.planner_records.get('active-plan')).toMatchObject({generation:'g'});
    }finally{a.db.close();b.db.close();}
  });
});
