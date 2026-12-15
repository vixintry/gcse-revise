'use client';
import { useRef, useState } from 'react';
import { parseCardPairs } from '@/lib/card-pairs';
import type { NewCard } from '@/lib/repo';

export function BulkCardImport({existingFronts,onAdd}:{existingFronts:string[];onAdd:(items:NewCard[])=>Promise<void>}) {
  const [source,setSource]=useState('');
  const [topic,setTopic]=useState('');
  const [preview,setPreview]=useState<ReturnType<typeof parseCardPairs>|null>(null);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const locked=useRef(false);
  function inspect(){
    setError('');setMessage('');
    try{const p=parseCardPairs(source,existingFronts);setPreview(p);if(!p.cards.length)setError('No new question/answer pairs found. Copy a two-column Markdown table or tab-separated rows.');}
    catch(e){setError(e instanceof Error?e.message:'Could not read cards.');setPreview(null);}
  }
  async function save(){
    if(locked.current||!preview?.cards.length)return;
    locked.current=true;setBusy(true);setError('');
    try{
      const p=parseCardPairs(source,existingFronts);
      if(!p.cards.length)throw new Error('These questions are already in this deck.');
      await onAdd(p.cards.map(c=>({...c,topic:topic.trim()||undefined})));
      setMessage('Added '+p.cards.length+' cards without AI.');setSource('');setPreview(null);
    }catch(e){setError(e instanceof Error?e.message:'Could not save the cards.');}
    finally{locked.current=false;setBusy(false);}
  }
  return <details className="panel stack"><summary><b>Import ready-made flashcards (no AI)</b></summary>
    <p className="small muted">Paste a question/answer Markdown table or tab-separated text from ChatGPT or your notes. Nothing is sent to an AI service. Exact duplicate questions are skipped.</p>
    <label htmlFor="bulk-pairs">Question and answer pairs</label><textarea id="bulk-pairs" rows={6} value={source} disabled={busy} onChange={e=>{setSource(e.target.value);setPreview(null);setMessage('');}} placeholder={'| Question | Answer |\n|---|---|\n| What is power? | Energy transferred per unit time. |'}/>
    <label htmlFor="bulk-topic">Topic (optional)</label><input id="bulk-topic" value={topic} maxLength={60} disabled={busy} onChange={e=>setTopic(e.target.value)}/>
    <button className="btn" disabled={busy||!source.trim()} onClick={inspect}>Preview cards</button>
    {error&&<p className="banner err" role="alert">{error}</p>}{message&&<p className="banner warn" role="status">{message}</p>}
    {preview&&<div className="stack"><p>{preview.cards.length} new cards · {preview.duplicates} duplicates skipped · {preview.skipped.length} unrecognised lines</p>
    {!!preview.skipped.length&&<p className="small muted">Skipped lines: {preview.skipped.slice(0,20).join(', ')}. Review these in your pasted text before importing.</p>}
    <ul className="list" style={{maxHeight:350,overflowY:'auto'}}>{preview.cards.map((c,i)=><li key={i}><b>{c.front}</b><p>{c.back}</p></li>)}</ul>
    <button className="btn primary" disabled={busy||!preview.cards.length} onClick={()=>void save()}>{busy?'Saving…':'Add '+preview.cards.length+' cards'}</button></div>}
  </details>;
}
