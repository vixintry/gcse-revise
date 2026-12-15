'use client';
import { useRef, useState } from 'react';
import type { Folder, Deck, CardRec } from '@/lib/db';
import { getDB } from '@/lib/db';
import { parseTopicBatch, type TopicBatch } from '@/lib/topic-batch';
import { inspectTopic, importTopic } from '@/lib/topic-import';
import { useSync } from '@/components/SyncProvider';

export function TopicImport({folders,decks,cards}:{folders:Folder[];decks:Deck[];cards:CardRec[]}){
  const {mgr,snap}=useSync();
  const [source,setSource]=useState('');
  const [subject,setSubject]=useState('');
  const [topic,setTopic]=useState('');
  const [board,setBoard]=useState('');
  const [batch,setBatch]=useState<TopicBatch|null>(null);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const locked=useRef(false);
  const blocked=snap.state==='different_account';
  let preview:ReturnType<typeof inspectTopic>|null=null,previewError='';
  if(batch){try{preview=inspectTopic({...batch,subject,topic,examBoard:board},folders,decks,cards);}catch(e){previewError=e instanceof Error?e.message:'Check the destination.';}}
  function inspect(){
    setError('');setMessage('');
    try{
      const p=parseTopicBatch(source);
      setSubject(p.subject||subject);setTopic(p.topic||topic);setBoard(p.examBoard||board);setBatch(p);
    }catch(e){setBatch(null);setError(e instanceof Error?e.message:'Could not read topic.');}
  }
  async function save(){
    if(!batch||!preview||locked.current||blocked)return;
    locked.current=true;setBusy(true);setError('');
    try{
      const r=await importTopic(getDB(),{...batch,subject,topic,examBoard:board});
      setMessage('Imported '+r.folders+' new folders, '+r.decks+' new decks and '+r.cards+' new cards. '+r.duplicates+' duplicate questions skipped. Existing cards and progress kept.');
      setBatch(null);setSource('');setTopic('');
      void mgr?.refreshPending();mgr?.requestSync(100);
    }catch(e){setError(e instanceof Error?e.message:'Import failed. No partial changes were saved.');}
    finally{locked.current=false;setBusy(false);}
  }
  return <details className="panel stack"><summary><b>Import entire topic (no AI)</b></summary>
    <p>Paste a complete response containing Deck 1 — …, Deck 2 — … and their Question / Answer tables. Retain creates or reuses the subject folder, topic subfolder and all decks in one import.</p>
    <label>Subject folder<input value={subject} list="topic-import-subjects" onChange={e=>setSubject(e.target.value)} maxLength={80} disabled={busy} placeholder="Physics"/></label>
    <datalist id="topic-import-subjects">{folders.filter(f=>!f.parentId).map(f=><option key={f.id} value={f.name}/>)}</datalist>
    <label>Topic subfolder<input value={topic} onChange={e=>setTopic(e.target.value)} maxLength={80} disabled={busy} placeholder="Electricity"/></label>
    <label>Exam board<input value={board} onChange={e=>setBoard(e.target.value)} maxLength={40} disabled={busy} placeholder="AQA"/></label>
    <label>Full topic text<textarea rows={10} value={source} disabled={busy} onChange={e=>{setSource(e.target.value);setBatch(null);setMessage('');}} placeholder={'Subject: Physics\nTopic: Electricity\nExam board: AQA\n\n# Deck 1 — Current\n| Question | Answer |\n|---|---|\n| What is current? | Rate of flow of charge. |'}/></label>
    <button className="btn" disabled={busy||!source.trim()} onClick={inspect}>Preview entire topic</button>
    {error&&<p className="banner err" role="alert">{error}</p>}
    {previewError&&<p className="banner warn" role="status">{previewError}</p>}
    {message&&<p className="banner warn" role="status">{message}</p>}
    {blocked&&<p className="banner err">Resolve the cloud account mismatch before importing.</p>}
    {preview&&<div className="stack"><b>{preview.subject} / {preview.topic}</b>
    <p>{preview.newFolders} new folders · {preview.newDecks} new decks · {preview.newCards} new cards · {preview.duplicates} duplicate questions skipped</p>
    <ul className="list">{preview.rows.map(r=><li key={r.name}><b>{r.name}</b> — {r.existing?'existing deck':'new deck'} · {r.newCards.length} new cards{r.duplicates?' · '+r.duplicates+' duplicates':''}<details><summary>View cards</summary>{r.newCards.map(c=><p key={c.front}><b>{c.front}</b><br/>{c.back}</p>)}</details></li>)}</ul>
    <button className="btn primary" disabled={busy||blocked||(!preview.newCards&&!preview.newDecks&&!preview.newFolders)} onClick={()=>void save()}>{busy?'Importing…':'Import topic'}</button></div>}
  </details>;
}
