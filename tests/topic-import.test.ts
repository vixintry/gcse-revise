import 'fake-indexeddb/auto';
import {describe,it,expect} from 'vitest';
import {AppDB} from '@/lib/db';
import {makeRepo} from '@/lib/repo';
import {parseTopicBatch} from '@/lib/topic-batch';
import {importTopic} from '@/lib/topic-import';
const raw='Subject: Physics\nTopic: Electricity\nExam board: AQA\n| Deck | Flashcards |\n|---|---|\n| 1. Current | 1 |\n# Deck 1 — Current\n| Question | Answer |\n|---|---|\n| Q? | A |\n# Deck 2 — Circuits\nQuestion\tAnswer\nQ2?\tA2\n---\nClosing note.';
describe('whole topic import',()=>{
  it('parses the prior multi-deck format with metadata, ignoring introductory counts',()=>{
    const p=parseTopicBatch(raw);
    expect(p).toMatchObject({subject:'Physics',topic:'Electricity',examBoard:'AQA',decks:[{name:'Current',cards:[{front:'Q?',back:'A'}]},{name:'Circuits',cards:[{front:'Q2?',back:'A2'}]}]});
  });
  it('rejects malformed rows',()=>expect(()=>parseTopicBatch('# Deck 1 — Test\n| Q | A | extra |')).toThrow());
  it('reuses hierarchy, skips duplicates and preserves existing cards',async()=>{
    const db=new AppDB('whole-topic-test');
    try{
      const repo=makeRepo(db),root=await repo.createFolder({name:'Physics'});
      const topic=await repo.createFolder({name:'Electricity',parentId:root.id});
      const d=await repo.createDeck({name:'Current',subject:'Physics',examBoard:'AQA',folderId:topic.id});
      const [old]=await repo.addCards(d.id,[{front:'Q?',back:'My corrected answer'}]);
      const p=parseTopicBatch(raw);
      expect(await importTopic(db,p)).toEqual({folders:0,decks:1,cards:1,duplicates:1});
      expect(await importTopic(db,p)).toEqual({folders:0,decks:0,cards:0,duplicates:2});
      expect(await db.cards.get(old.id)).toEqual(old);
      expect(await db.folders.count()).toBe(2);
      expect(await db.cards.count()).toBe(2);
      expect((await db.decks.toArray()).every(x=>x.folderId===topic.id)).toBe(true);
    }finally{await db.delete();}
  });
  it('creates the full hierarchy and marks new records dirty',async()=>{
    const db=new AppDB('whole-topic-new');
    try{
      expect(await importTopic(db,parseTopicBatch(raw))).toEqual({folders:2,decks:2,cards:2,duplicates:0});
      const fs=await db.folders.toArray(),ds=await db.decks.toArray(),cs=await db.cards.toArray();
      expect(fs.find(f=>f.name==='Electricity')?.parentId).toBe(fs.find(f=>f.name==='Physics')?.id);
      expect([...fs,...ds,...cs].every(x=>x.dirty===1)).toBe(true);
    }finally{await db.delete();}
  });
});
