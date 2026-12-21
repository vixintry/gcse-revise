import type { AppDB, Folder, Deck, CardRec } from './db';
import { makeRepo } from './repo';
import { nameKey, type TopicBatch } from './topic-batch';

function unique<T>(items:T[],label:string):T|undefined {
  if(items.length>1)throw new Error('Multiple existing matches for '+label+'. Rename the duplicates before importing.');
  return items[0];
}
export function inspectTopic(batch:TopicBatch, folders:Folder[], decks:Deck[], cards:CardRec[]){
  const subject=batch.subject.trim(),topic=batch.topic.trim(),examBoard=batch.examBoard.trim();
  if(!subject||!topic||subject.length>80||topic.length>80||examBoard.length>40)throw new Error('Enter a subject and topic (up to 80 characters each); exam board up to 40.');
  const root=unique(folders.filter(f=>!f.parentId&&nameKey(f.name)===nameKey(subject)),subject);
  const folder=root?unique(folders.filter(f=>f.parentId===root.id&&nameKey(f.name)===nameKey(topic)),topic):undefined;
  const rows=batch.decks.map(d=>{
    const existing=folder?unique(decks.filter(x=>x.folderId===folder.id&&nameKey(x.name)===nameKey(d.name)),d.name):undefined;
    if(existing&&existing.examBoard&&examBoard&&nameKey(existing.examBoard)!==nameKey(examBoard))throw new Error('Exam board differs for '+d.name+'. Choose the correct topic or board.');
    const seen=new Set(existing?cards.filter(c=>c.deckId===existing.id).map(c=>nameKey(c.front)):[]);
    const fresh=d.cards.filter(c=>{const k=nameKey(c.front);if(seen.has(k))return false;seen.add(k);return true;});
    return {name:d.name,existing,newCards:fresh,duplicates:d.cards.length-fresh.length};
  });
  return {root,folder,rows,subject,topic,examBoard,newFolders:Number(!root)+Number(!folder),newDecks:rows.filter(r=>!r.existing).length,newCards:rows.reduce((n,r)=>n+r.newCards.length,0),duplicates:batch.duplicates+rows.reduce((n,r)=>n+r.duplicates,0)};
}

/** Recheck within one transaction. Only append; never replace existing cards or reset scheduling. */
export async function importTopic(db:AppDB,batch:TopicBatch){
  return db.transaction('rw',db.folders,db.decks,db.cards,async()=>{
    const [folders,decks,cards]=await Promise.all([db.folders.toArray(),db.decks.toArray(),db.cards.toArray()]);
    const p=inspectTopic(batch,folders,decks,cards);
    const repo=makeRepo(db);
    const root=p.root??await repo.createFolder({name:p.subject});
    const folder=p.folder??await repo.createFolder({name:p.topic,parentId:root.id});
    for(const r of p.rows){
      const deck=r.existing??await repo.createDeck({name:r.name,subject:p.subject,examBoard:p.examBoard,folderId:folder.id});
      if(r.newCards.length)await repo.addCards(deck.id,r.newCards.map(c=>({...c,topic:p.topic})));
    }
    return {folders:p.newFolders,decks:p.newDecks,cards:p.newCards,duplicates:p.duplicates};
  });
}
