'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {CardRec,Deck} from '@/lib/db';
import {browserRows,type BrowserFilter,type CardHistorySummary} from '@/lib/scheduler/revision-browser';
import {byPosition} from '@/lib/order';
import {State} from '@/lib/scheduler/fsrs';
import {currentCardId,isFinished,type Session} from '@/lib/scheduler/session';

const labels=['','Again','Hard','Good','Easy'];
const date=(ts:number)=>new Date(ts).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const filters:{id:BrowserFilter;label:string}[]=[{id:'all',label:'All cards'},{id:'studied',label:'Previously studied'},{id:'due',label:'Due now'},{id:'new',label:'Unseen'},{id:'weak',label:'Needs practice'},{id:'batch',label:'This batch'}];

export function RevisionBrowser({cards,decks,history,session,previous,onPractice,onScheduled,onClose,onReorder}:{cards:CardRec[];decks:ReadonlyMap<string,Deck>;history:ReadonlyMap<string,CardHistorySummary>;session:Session;previous:ReadonlySet<string>;onPractice:(ids:string[])=>void;onScheduled:(id:string)=>void;onClose:()=>void;onReorder:(card:CardRec,delta:number)=>void}){
  const [filter,setFilter]=useState<BrowserFilter>('all'),[search,setSearch]=useState(''),[reorder,setReorder]=useState(false);
  const [selecting,setSelecting]=useState(false);
  const [selected,setSelected]=useState<Set<string>>(()=>new Set());
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{input.current?.focus();},[]);
  const rows=useMemo(()=>browserRows(cards,decks,history,session,previous,filter,search,Date.now()),[cards,decks,history,session,previous,filter,search]);
  const counts=useMemo(()=>browserRows(cards,decks,history,session,previous,'all','',Date.now()),[cards,decks,history,session,previous]);
  const practice=rows.filter(r=>!r.blocked).map(r=>r.card.id);
  const selectedIds=counts.filter(r=>!r.blocked&&selected.has(r.card.id)).map(r=>r.card.id);
  return <section id="study-card-list" className="panel stack revision-browser" aria-label="Revision card browser" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}}}>
    <div className="row between"><h2>Browse revision cards</h2><button type="button" className="btn sm" onClick={onClose}>Close browser</button></div>
    <p className="small muted">{counts.length} cards in this area · {counts.filter(r=>r.studied).length} previously studied · {counts.filter(r=>r.due).length} due now. Previously studied includes earlier days, not just this batch.</p>
    <label htmlFor="revision-card-search">Search questions, topics or decks</label><input id="revision-card-search" ref={input} type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find a card…"/>
    <div className="row revision-filters" role="group" aria-label="Filter revision cards">{filters.map(f=><button key={f.id} type="button" className={'btn sm'+(filter===f.id?' primary':'')} aria-pressed={filter===f.id} onClick={()=>setFilter(f.id)}>{f.label}</button>)}</div>
    <div className="row between"><span className="small muted" role="status">{rows.length} matching cards</span><button type="button" className="btn primary" disabled={!practice.length} onClick={()=>onPractice(practice)}>Practise these {practice.length} {practice.length===1?'card':'cards'}</button></div>
    <p className="small muted">Practice is separate from scheduled revision. It starts question-first and does not change your saved ratings or due dates. You can return to your current card at any time.</p>
    <div className="row"><button type="button" className="btn sm" aria-pressed={selecting} onClick={()=>{setSelecting(v=>!v);if(selecting)setSelected(new Set());}}>{selecting?'Cancel selection':'Select specific cards'}</button>{selecting&&<><button type="button" className="btn primary sm" disabled={!selectedIds.length} onClick={()=>onPractice(selectedIds)}>Practise selected ({selectedIds.length})</button><button type="button" className="btn sm" disabled={!selectedIds.length} onClick={()=>setSelected(new Set())}>Clear selection</button><span className="small muted" role="status">{selectedIds.length} selected across filters</span></>}</div>
    <label><input type="checkbox" checked={reorder} onChange={e=>setReorder(e.target.checked)}/> Show card-order controls</label>
    <ul className="revision-card-list" aria-label="Matching cards">
      {rows.map(({card,last,studied,due,status,blocked,deck})=>{
        const siblings=reorder?cards.filter(c=>c.deckId===card.deckId).sort(byPosition):[];
        const index=siblings.findIndex(c=>c.id===card.id);
        const complete=previous.has(card.id)||session.done.includes(card.id)||session.skipped.includes(card.id);
        const queued=session.queue.includes(card.id);
        return <li key={card.id} className={'revision-card-row'+(currentCardId(session)===card.id?' current':'')}>
          {selecting&&<label><input type="checkbox" aria-label={'Select '+card.front} disabled={blocked} checked={selected.has(card.id)&&!blocked} onChange={e=>{const checked=e.target.checked;setSelected(prev=>{const next=new Set(prev);if(checked)next.add(card.id);else next.delete(card.id);return next;});}}/> Select card</label>}
          <div className="revision-card-copy"><b>{card.front}</b><span className="small muted">{[deck,card.topic].filter(Boolean).join(' · ')}</span><div className="row"><span className="badge">{status}</span>{last&&<span className="small muted">Last: {date(last.ts)} · {labels[last.rating]}</span>}{!last&&studied&&<span className="small muted">Earlier study</span>}{studied&&!due&&card.fsrs.state!==State.New&&<span className="small muted">Due {date(card.due)}</span>}</div></div>
          <div className="row"><button className="btn sm" type="button" disabled={blocked} onClick={()=>onPractice([card.id])}>Practise <span className="sr-only">{card.front}</span></button>
            {!isFinished(session)&&!blocked&&<button className="btn sm" type="button" onClick={()=>onScheduled(card.id)}>{complete?'Preview/edit':queued?'Jump to card':'Add to scheduled batch'}<span className="sr-only"> {card.front}</span></button>}
            {reorder&&<><button className="btn sm" type="button" disabled={index<=0} aria-label={'Move '+card.front+' up'} onClick={()=>onReorder(card,-1)}>↑</button><button className="btn sm" type="button" disabled={index<0||index>=siblings.length-1} aria-label={'Move '+card.front+' down'} onClick={()=>onReorder(card,1)}>↓</button></>}
          </div>
          {blocked&&<span className="small muted">Optional recall check already in the scheduled queue.</span>}
        </li>;
      })}
    </ul>
    {!rows.length&&<p>No matching cards. Try another filter or search.</p>}
  </section>;
}
