'use client';
import Link from 'next/link';
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDB, type ReviewRec } from '@/lib/db';
import { groupCardReviews, ratingLabel } from '@/lib/review-history';
import { Rich } from '@/components/Rich';
import { postAI } from '@/lib/aiClient';

const stamp=(n:number)=>new Date(n).toLocaleString('en-GB');
function History(){
  const params=useSearchParams();
  const selected=params.get('card');
  const cards=useLiveQuery(()=>getDB().cards.toArray(),[]);
  const decks=useLiveQuery(()=>getDB().decks.toArray(),[]);
  const reviews=useLiveQuery(()=>getDB().reviews.toArray(),[]);
  const [search,setSearch]=useState('');
  const [filter,setFilter]=useState<'all'|'rated'|'unrated'|'deleted'>('all');
  const [limit,setLimit]=useState(100);
  const [analysis,setAnalysis]=useState<{cardId:string;text:string;busy:boolean}|null>(null);
  const rows=useMemo(()=>{
    const groups=new Map<string,ReviewRec[]>();
    for(const r of reviews??[]){
      const rs=groups.get(r.cardId);if(rs)rs.push(r);else groups.set(r.cardId,[r]);
    }
    const byDeck=new Map((decks??[]).map(d=>[d.id,d]));
    const byCard=new Map((cards??[]).map(c=>[c.id,c]));
    const ids=new Set([...byCard.keys(),...groups.keys()]);
    return Array.from(ids,id=>{
      const card=byCard.get(id);
      const attempts=(groups.get(id)??[]).sort((a,b)=>a.ts-b.ts||a.attempt-b.attempt);
      const latest=attempts[attempts.length-1];
      const snapshot=[...attempts].reverse().find(r=>r.cardSnapshot)?.cardSnapshot;
      return {id,card,attempts,latest,front:card?.front??snapshot?.front??'Deleted card · '+id,back:card?.back??snapshot?.back,deckName:byDeck.get(card?.deckId??latest?.deckId??'')?.name??snapshot?.deckName??'Unknown deck'};
    }).sort((a,b)=>(b.latest?.ts??0)-(a.latest?.ts??0)||a.front.localeCompare(b.front));
  },[cards,decks,reviews]);
  if(!cards||!decks||!reviews)return <p className="muted">Loading history…</p>;
  const row=selected?rows.find(r=>r.id===selected):undefined;
  if(selected){
    if(!row)return <div className="stack"><Link href="/history">← All card history</Link><p>No card or recorded ratings found.</p></div>;
    const sessions=groupCardReviews(row.attempts);
    const firstTryGood=sessions.filter(s=>s.attempts[0].rating>=3).length;
    const evidence=row.attempts.filter(r=>r.attempt===1&&r.rating<3&&r.typedAnswer?.trim()&&r.cardSnapshot?.front===row.front&&r.cardSnapshot?.back===row.back&&!r.presentedQuestion).slice(-5);
    async function analyseMistakes(){
      if(!row||!row.back||!evidence.length)return;
      const id=row.id;
      setAnalysis({cardId:id,text:'',busy:true});
      try{
        const question=evidence.map(r=>new Date(r.ts).toISOString().slice(0,10)+' · rating '+r.rating+': '+r.typedAnswer!.slice(0,150)).join('\n').slice(0,1000);
        const res=await postAI('/api/tutor',{mode:'patterns',front:row.front,back:row.back,question},AbortSignal.timeout(60000));
        const data=await res.json();
        if(!res.ok||typeof data.text!=='string')throw new Error('Analysis unavailable. Read your attempts below.');
        setAnalysis({cardId:id,text:data.text,busy:false});
      }catch(e){setAnalysis({cardId:id,text:e instanceof Error?e.message:'Analysis unavailable.',busy:false});}
    }
    function exportHistory(){
      if(!row)return;
      const url=URL.createObjectURL(new Blob([JSON.stringify({cardId:row.id,currentCard:row.card??null,attempts:row.attempts},null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='retain-card-history-'+row.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    return <div className="stack">
      <div className="row between"><Link href="/history">← All card history</Link>{row.card&&<Link href={'/deck/'+row.card.deckId}>Back to deck</Link>}</div>
      <section className="panel stack"><h1>Card history</h1><p className="muted">{row.deckName}{!row.card?' · Deleted card':''}</p><b><Rich text={row.front}/></b>{row.back&&<Rich text={row.back}/>}
      <div className="row"><span className="badge">{row.attempts.length} rated attempts</span><span className="badge">{sessions.length} sessions with ratings</span><span className="badge">{sessions.length?Math.round(100*firstTryGood/sessions.length)+'% first rated attempt Good/Easy':'Never rated'}</span></div>
      {row.card&&<p className="small muted">Current next review: {stamp(row.card.due)} · FSRS reviews: {row.card.fsrs.reps} · Lapses: {row.card.fsrs.lapses}</p>}
      <button className="btn" onClick={exportHistory}>Export this card's history (JSON)</button>
      {evidence.length>0&&<><button className="btn" disabled={analysis?.busy} onClick={()=>void analyseMistakes()}>Analyse previous typed mistakes with AI (optional)</button><p className="small muted">Sends up to five recent first-attempt weak responses for the current wording to your configured AI provider. AI suggestions are not recorded as grades.</p></>}
      {analysis?.cardId===row.id&&<div className="ai-box" role="status">{analysis.busy?'Analysing…':<Rich text={analysis.text}/>}</div>}</section>
      {!sessions.length&&<p className="muted">No rated attempts have been recorded for this card.</p>}
      {sessions.map(s=><section className="panel stack" key={s.id}><div className="row between"><b>{stamp(s.firstAt)}</b><span className="badge">{s.attempts.some(r=>r.committed)?'Completed / scheduled':s.attempts.some(r=>r.recallCheck)?'Recall check · schedule unchanged':'Not scheduled in this session'}</span></div>
        <p><b>{s.attempts.map(r=>r.rating).join(' → ')}</b> · {s.attempts.length} attempt{s.attempts.length===1?'':'s'}</p>
        {s.attempts.map(r=><div key={r.id} className="panel stack"><div className="row between"><b>Attempt {r.attempt} — {r.rating}: {ratingLabel(r.rating)}</b><span className="small muted">{stamp(r.ts)}{r.recallCheck?' · Recall check':''}</span></div>
          {r.recallCheck&&<p className="small muted">Recall risk at selection: {r.recallCheck.risk}/100 · {r.recallCheck.reasons.join('; ')}</p>}
          {r.presentedQuestion&&<div><b>AI-reworded question shown</b><p><Rich text={r.presentedQuestion}/></p></div>}
          <div><b>Your typed answer</b><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{r.typedAnswer===undefined?'Not captured (older record or other client).':r.typedAnswer.trim()?r.typedAnswer:'No typed answer — self-rated.'}</p></div>
          {r.cardSnapshot?<details><summary>Question and correct answer at this attempt</summary><p><Rich text={r.cardSnapshot.front}/></p><p><Rich text={r.cardSnapshot.back}/></p></details>:<p className="small muted">Historical card wording was not captured for this older attempt.</p>}
          <p className="small muted">{r.committed?'Schedule updated'+(r.scheduledGrade?' using grade '+r.scheduledGrade+' ('+ratingLabel(r.scheduledGrade)+')':' (exact scheduling grade was not captured)'):'No long-term schedule update on this attempt.'}{r.scheduledDue!==undefined?' · Next due: '+stamp(r.scheduledDue):''}</p>
        </div>)}
      </section>)}
      <p className="small muted">Only saved ratings count as attempts. Skips and opening a card without rating it are not logged. Undo removes an accidental rating. Typed answers are optional and sync with your review history.</p>
    </div>;
  }
  const filtered=rows.filter(r=>(filter==='all'||(filter==='rated'&&r.attempts.length>0)||(filter==='unrated'&&!!r.card&&!r.attempts.length)||(filter==='deleted'&&!r.card))&&[r.front,r.deckName].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  return <div className="stack"><div className="row between"><h1>Card history</h1><div className="row"><Link href="/retention">Recall analytics</Link><Link href="/">Dashboard</Link></div></div>
    <section className="panel stack"><p>All saved ratings across sessions, including cards you have never rated and retained records from deleted cards.</p><div className="row"><span className="badge">{cards.length} active cards</span><span className="badge">{reviews.length} saved ratings</span><span className="badge">{rows.filter(r=>!!r.card&&!r.attempts.length).length} never rated</span></div>
    <label>Search questions or deck names<input value={search} onChange={e=>{setSearch(e.target.value);setLimit(100);}} placeholder="Search history"/></label>
    <label>Filter<select value={filter} onChange={e=>{setFilter(e.target.value as typeof filter);setLimit(100);}}><option value="all">All cards</option><option value="rated">Rated</option><option value="unrated">Never rated</option><option value="deleted">Deleted cards with history</option></select></label></section>
    <section className="panel stack"><p className="small muted">Showing {Math.min(limit,filtered.length)} of {filtered.length} cards</p><ul className="list">{filtered.slice(0,limit).map(r=><li key={r.id}><Link href={'/history?card='+encodeURIComponent(r.id)}><b>{r.front}</b></Link><p className="small muted">{r.deckName}{!r.card?' · Deleted':''} · {r.attempts.length} rated attempts{r.latest?' · Latest: '+r.latest.rating+' ('+ratingLabel(r.latest.rating)+') · '+stamp(r.latest.ts):' · Never rated'}</p></li>)}</ul>
    {limit<filtered.length&&<button className="btn" onClick={()=>setLimit(n=>n+100)}>Show more</button>}</section>
  </div>;
}
export default function HistoryPage(){return <Suspense fallback={<p>Loading history…</p>}><History/></Suspense>;}
