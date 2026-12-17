'use client';
import {useMemo,useState} from 'react';
import type {CardRec,Deck} from '@/lib/db';
import {browserRows,type BrowserFilter,type CardHistorySummary} from '@/lib/scheduler/revision-browser';
import {byPosition} from '@/lib/order';
import {State} from '@/lib/scheduler/fsrs';
import {currentCardId,isFinished,type Session} from '@/lib/scheduler/session';

const labels=['','Again','Hard','Good','Easy'];
const date=(ts:number)=>new Date(ts).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const filters:{id:BrowserFilter;label:string}[]=[{id:'all',label:'All cards'},{id:'studied',label:'Previously studied'},{id:'due',label:'Due now'},{id:'new',label:'Unseen'},{id:'weak',label:'Needs practice'},{id:'batch',label:'This batch'}];

export function RevisionBrowser({cards,decks,history,session,previous,practiceActive,onPractice,onScheduled,onClose,onReorder}:{cards:CardRec[];decks:ReadonlyMap<string,Deck>;history:ReadonlyMap<string,CardHistorySummary>;session:Session;previous:ReadonlySet<string>;practiceActive:boolean;onPractice:(ids:string[])=>void;onScheduled:(id:string)=>void;onClose:()=>void;onReorder:(card:CardRec,delta:number)=>void}){
  const [filter,setFilter]=useState<BrowserFilter>('all'),[search,setSearch]=useState(''),[reorder,setReorder]=useState(false);
  const [selecting,setSelecting]=useState(false);
  const [selected,setSelected]=useState<Set<string>>(()=>new Set());
  const [collapsed,setCollapsed]=useState<Set<string>>(()=>new Set());
  const rows=useMemo(()=>browserRows(cards,decks,history,session,previous,filter,search,Date.now()),[cards,decks,history,session,previous,filter,search]);
  const counts=useMemo(()=>browserRows(cards,decks,history,session,previous,'all','',Date.now()),[cards,decks,history,session,previous]);
  const practice=rows.filter(r=>!r.blocked).map(r=>r.card.id);
  const selectedIds=counts.filter(r=>!r.blocked&&selected.has(r.card.id)).map(r=>r.card.id);
  const groups=useMemo(()=>{const result=new Map<string,typeof rows>();for(const row of rows){const group=result.get(row.card.deckId);if(group)group.push(row);else result.set(row.card.deckId,[row]);}return [...result.entries()];},[rows]);
  return <section id="study-card-list" className="stack revision-browser" aria-label="Revision card browser" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}}}>
    <div className="row between revision-browser-heading"><h2>Flashcards</h2><button type="button" className="btn sm icon-btn browser-close" aria-label="Close browser" onClick={onClose}>×</button></div>
    <div className="revision-library-stats"><div><b>{counts.length}</b><span>Cards</span></div><div><b>{counts.filter(r=>r.studied).length}</b><span>Studied</span></div><div><b>{counts.filter(r=>r.due).length}</b><span>Due</span></div></div>
    <label htmlFor="revision-card-search" className="sr-only">Search questions, topics or decks</label><div className="revision-search"><input id="revision-card-search" type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search flashcards…"/></div>
    <div className="revision-filter-control"><label htmlFor="revision-filter">Filter flashcards</label><select id="revision-filter" value={filter} onChange={e=>setFilter(e.target.value as BrowserFilter)}>{filters.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></div>
    <div className="revision-practice-bar"><span className="small muted" role="status">{rows.length} matching cards</span><button type="button" className="btn primary" disabled={practiceActive||!practice.length} onClick={()=>onPractice(practice)}>Practise these {practice.length} {practice.length===1?'card':'cards'}</button></div>
    <p className="small muted">{practiceActive?'Finish or return from the current activity to choose another card.':'Practice does not change saved ratings or due dates.'}</p>
    <div className="revision-options"><div className="row revision-selection"><button type="button" className="btn sm" aria-pressed={selecting} onClick={()=>{setSelecting(v=>!v);if(selecting)setSelected(new Set());}}>{selecting?'Cancel selection':'Select specific cards'}</button>{selecting&&<><button type="button" className="btn primary sm" disabled={practiceActive||!selectedIds.length} onClick={()=>onPractice(selectedIds)}>Practise selected ({selectedIds.length})</button><button type="button" className="btn sm" disabled={!selectedIds.length} onClick={()=>setSelected(new Set())}>Clear selection</button><span className="small muted" role="status">{selectedIds.length} selected across filters</span></>}</div>
    <label className="revision-order"><input type="checkbox" checked={reorder} onChange={e=>setReorder(e.target.checked)}/> Show card-order controls</label></div>
    <div className="revision-groups" role="group" aria-label="Matching cards">
    {groups.map(([deckId,group])=>{
      const opened=Boolean(search.trim())||!collapsed.has(deckId);
      const done=group.filter(row=>row.studied).length;
      return <section key={deckId} className="revision-deck-group">
        <button type="button" className="revision-deck-heading" aria-expanded={opened} onClick={()=>setCollapsed(prev=>{const next=new Set(prev);if(next.has(deckId))next.delete(deckId);else next.add(deckId);return next;})} disabled={Boolean(search.trim())}>
          <span className="revision-deck-ring" aria-hidden="true">{done===group.length?'✓':'◔'}</span><span><b>{decks.get(deckId)?.name??'Deck'}</b><small>{group.length} cards · {done} studied</small></span><span aria-hidden="true">{opened?'⌃':'⌄'}</span>
        </button>
        {opened&&<ul className="revision-card-list" aria-label={decks.get(deckId)?.name??'Deck cards'}>
      {group.map(({card,last,studied,due,status,blocked})=>{
        const siblings=reorder?cards.filter(c=>c.deckId===card.deckId).sort(byPosition):[];
        const index=siblings.findIndex(c=>c.id===card.id);
        const complete=previous.has(card.id)||session.done.includes(card.id)||session.skipped.includes(card.id);
        const queued=session.queue.includes(card.id);
        return <li key={card.id} className={'revision-card-row'+(currentCardId(session)===card.id?' current':'')} aria-current={currentCardId(session)===card.id?'true':undefined}>
          {selecting&&<label><input type="checkbox" aria-label={'Select '+card.front} disabled={blocked} checked={selected.has(card.id)&&!blocked} onChange={e=>{const checked=e.target.checked;setSelected(prev=>{const next=new Set(prev);if(checked)next.add(card.id);else next.delete(card.id);return next;});}}/> Select card</label>}
          <div className="revision-card-copy"><b>{card.front}</b>{card.topic&&<span className="small muted">{card.topic}</span>}<div className="row"><span className="badge">{status}</span>{last&&<span className="small muted">Last: {date(last.ts)} · {labels[last.rating]}</span>}{!last&&studied&&<span className="small muted">Earlier study</span>}{studied&&!due&&card.fsrs.state!==State.New&&<span className="small muted">Due {date(card.due)}</span>}</div></div>
          <div className="row revision-row-actions"><button className="btn sm" type="button" disabled={practiceActive||blocked} aria-label={'Practise '+card.front} onClick={()=>onPractice([card.id])}>Practise</button>
            {!isFinished(session)&&!blocked&&<button className="btn sm" type="button" disabled={practiceActive} aria-label={(complete?'Preview/edit':queued?'Jump to card':'Add to scheduled batch')+' '+card.front} onClick={()=>onScheduled(card.id)}>{complete?'Preview/edit':queued?'Jump to card':'Add to scheduled batch'}</button>}
            {reorder&&<><button className="btn sm" type="button" disabled={practiceActive||index<=0} aria-label={'Move '+card.front+' up'} onClick={()=>onReorder(card,-1)}>↑</button><button className="btn sm" type="button" disabled={practiceActive||index<0||index>=siblings.length-1} aria-label={'Move '+card.front+' down'} onClick={()=>onReorder(card,1)}>↓</button></>}
          </div>
          {blocked&&<span className="small muted">Optional recall check already in the scheduled queue.</span>}
        </li>;
      })}
    </ul>}</section>;})}
    </div>
    {!rows.length&&<p>No matching cards. Try another filter or search.</p>}
  </section>;
}

