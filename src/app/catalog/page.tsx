'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { catalog } from '@/lib/catalog';
import { getDB } from '@/lib/db';
import { inspectTopic, importTopic } from '@/lib/topic-import';
import { useSync } from '@/components/SyncProvider';

export default function CatalogPage() {
  const {mgr,snap}=useSync();
  const [search,setSearch]=useState('');
  const [selected,setSelected]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const library=useLiveQuery(async()=>{const db=getDB();return {folders:await db.folders.toArray(),decks:await db.decks.toArray(),cards:await db.cards.toArray()};},[]);
  const entry=catalog.find(x=>x.id===selected);
  let preview:ReturnType<typeof inspectTopic>|undefined,previewError='';
  if(entry&&library)try{preview=inspectTopic(entry.batch,library.folders,library.decks,library.cards);}catch(e){previewError=e instanceof Error?e.message:'Could not preview.';}
  async function save(){
    if(!entry||!preview||busy||snap.state==='different_account')return;
    setBusy(true);setError('');setNotice('');
    try{const result=await importTopic(getDB(),entry.batch);setNotice('Added '+result.cards+' cards and '+result.decks+' decks. '+result.duplicates+' duplicates skipped. Existing progress kept.');await mgr?.refreshPending();mgr?.requestSync(100);}
    catch(e){setError(e instanceof Error?e.message:'Import failed.');}finally{setBusy(false);}
  }
  return <div className="stack">
    <div className="row between"><h1>GCSE content library</h1><Link href="/">My dashboard</Link></div>
    <p>Only owner-reviewed collections appear here. Import a personal copy to revise with your own schedule and history.</p>
    {!catalog.length?<section className="panel stack"><h2>Reviewed collections coming later</h2><p>No pre-made flashcards have been published yet. You can create your own or import a whole topic from the dashboard.</p><Link className="btn primary" href="/">Open my library</Link></section>:<>
      <label>Search by subject, topic, board or tier<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <div className="grid cols-2">{catalog.filter(e=>[e.subject,e.topic,e.examBoard,e.qualification,e.tier].join(' ').toLowerCase().includes(search.toLowerCase())).map(e=><section className="panel stack" key={e.id}><h2>{e.subject}: {e.topic}</h2><p>{e.qualification} · {e.examBoard} · {e.tier}</p><p className="small muted">{e.cards} cards · reviewed {e.reviewedAt}</p><button className="btn" disabled={busy} onClick={()=>{setSelected(e.id);setNotice('');setError('');}}>Preview collection</button></section>)}</div>
    </>}
    {entry&&<section className="panel stack"><h2>{entry.subject}: {entry.topic}</h2><p>Destination: {entry.batch.subject} / {entry.topic}</p>{previewError&&<p role="alert">{previewError}</p>}
      {preview&&<><p>{preview.newCards} new cards · {preview.newDecks} new decks · {preview.duplicates} duplicates skipped</p>{preview.rows.map(row=><details key={row.name}><summary>{row.name} — {row.newCards.length} new cards</summary>{row.newCards.map(c=><p key={c.front}><b>{c.front}</b><br/>{c.back}</p>)}</details>)}<button className="btn primary" disabled={busy||!preview.newCards||snap.state==='different_account'} onClick={()=>void save()}>{busy?'Importing…':'Add to my library'}</button></>}
      {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
    </section>}
  </div>;
}
