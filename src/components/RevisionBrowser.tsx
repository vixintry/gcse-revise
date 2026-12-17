'use client';
import {useMemo,useState} from 'react';
import type {CardRec,Deck,Folder} from '@/lib/db';
import {browserRows,revisionTree,revisionFolderPaths,type RevisionNode,type BrowserFilter,type CardHistorySummary} from '@/lib/scheduler/revision-browser';
import {byPosition} from '@/lib/order';
import {State} from '@/lib/scheduler/fsrs';
import {currentCardId,isFinished,type Session} from '@/lib/scheduler/session';

const labels=['','Again','Hard','Good','Easy'];
const date=(ts:number)=>new Date(ts).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const filters:{id:BrowserFilter;label:string}[]=[{id:'all',label:'All cards'},{id:'studied',label:'Previously studied'},{id:'due',label:'Due now'},{id:'new',label:'Unseen'},{id:'weak',label:'Needs practice'},{id:'batch',label:'This batch'}];
type Row=ReturnType<typeof browserRows>[number];
type Props={cards:CardRec[];decks:ReadonlyMap<string,Deck>;folders:Folder[];folderId:string|null;deckId:string|null;scopeName:string;history:ReadonlyMap<string,CardHistorySummary>;session:Session;previous:ReadonlySet<string>;practiceActive:boolean;onPractice:(ids:string[])=>void;onScheduled:(id:string)=>void;onClose:()=>void;onReorder:(card:CardRec,delta:number)=>void};
type Summary={total:number;studied:number;matches:number;deckCount:number;active:boolean};

export function RevisionBrowser({cards,decks,folders,folderId,deckId,scopeName,history,session,previous,practiceActive,onPractice,onScheduled,onClose,onReorder}:Props){
  const [filter,setFilter]=useState<BrowserFilter>('all'),[search,setSearch]=useState(''),[reorder,setReorder]=useState(false);
  const [selecting,setSelecting]=useState(false);
  const [selected,setSelected]=useState<Set<string>>(()=>new Set());
  const [openNodes,setOpenNodes]=useState<Map<string,boolean>>(()=>new Map());
  const [expandedCard,setExpandedCard]=useState<string|null>(null);
  const singleDeck=Boolean(deckId&&!folderId);
  const searching=Boolean(search.trim());
  const filtered=searching||filter!=='all';
  const current=currentCardId(session);
  const tree=useMemo(()=>revisionTree(folders,[...decks.values()],{folderId,deckId},cards.map(c=>c.deckId)),[folders,decks,folderId,deckId,cards]);
  const paths=useMemo(()=>revisionFolderPaths(tree,folderId?scopeName:''),[tree,folderId,scopeName]);
  const counts=useMemo(()=>browserRows(cards,decks,history,session,previous,'all','',Date.now()),[cards,decks,history,session,previous]);
  const rows=useMemo(()=>browserRows(cards,decks,history,session,previous,filter,search,Date.now(),paths),[cards,decks,history,session,previous,filter,search,paths]);
  const practice=rows.filter(r=>!r.blocked).map(r=>r.card.id);
  const selectedIds=counts.filter(r=>!r.blocked&&selected.has(r.card.id)).map(r=>r.card.id);
  const byDeck=useMemo(()=>{
    const result=new Map<string,Row[]>();
    for(const row of rows){const group=result.get(row.card.deckId)??[];group.push(row);result.set(row.card.deckId,group);}
    return result;
  },[rows]);
  const summaries=useMemo(()=>{
    const totalByDeck=new Map<string,Summary>();
    for(const row of counts){
      const id=row.card.deckId, prev=totalByDeck.get(id)??{total:0,studied:0,matches:0,deckCount:1,active:false};
      prev.total++;prev.studied+=Number(row.studied);prev.active||=row.card.id===current;totalByDeck.set(id,prev);
    }
    const result=new Map<string,Summary>();
    function visit(node:RevisionNode):Summary{
      const key=node.kind+':'+node.id;
      const summary=node.kind==='deck'?{...(totalByDeck.get(node.id)??{total:0,studied:0,deckCount:1,active:false}),matches:byDeck.get(node.id)?.length??0}:node.children.map(visit).reduce<Summary>((a,b)=>({total:a.total+b.total,studied:a.studied+b.studied,matches:a.matches+b.matches,deckCount:a.deckCount+b.deckCount,active:a.active||b.active}),{total:0,studied:0,matches:0,deckCount:0,active:false});
      result.set(key,summary);return summary;
    }
    tree.forEach(visit);
    return result;
  },[counts,current,byDeck,tree]);
  const studied=counts.filter(r=>r.studied).length, due=counts.filter(r=>r.due).length;
  function renderCard({card,last,studied,due,status,blocked}:Row){
    const opened=expandedCard===card.id;
    const siblings=reorder?cards.filter(c=>c.deckId===card.deckId).sort(byPosition):[];
    const index=siblings.findIndex(c=>c.id===card.id);
    const complete=previous.has(card.id)||session.done.includes(card.id)||session.skipped.includes(card.id);
    const queued=session.queue.includes(card.id);
    const action=complete?'Preview/edit':queued?'Jump to card':'Add to scheduled batch';
    return <li key={card.id} className={'revision-card-row'+(current===card.id?' current':'')} aria-current={current===card.id?'true':undefined}>
      <div className="revision-card-line">
        {selecting&&<input type="checkbox" aria-label={'Select '+card.front} disabled={blocked} checked={selected.has(card.id)&&!blocked} onChange={e=>{const checked=e.target.checked;setSelected(prev=>{const next=new Set(prev);if(checked)next.add(card.id);else next.delete(card.id);return next;});}}/>}
        <button type="button" className="revision-card-toggle revision-card-copy" aria-expanded={opened} onClick={()=>setExpandedCard(opened?null:card.id)}><span><b>{card.front}</b><small>{status}{last?' · '+labels[last.rating]:''}</small></span><span className="revision-chevron" aria-hidden="true"/></button>
      </div>
      {opened&&<div className="revision-card-detail">
        {last&&<span className="small muted">Last: {date(last.ts)} · {labels[last.rating]}</span>}{!last&&studied&&<span className="small muted">Earlier study</span>}{studied&&!due&&card.fsrs.state!==State.New&&<span className="small muted">Due {date(card.due)}</span>}
        <div className="row revision-row-actions"><button className="btn sm" type="button" disabled={practiceActive||blocked} aria-label={'Practise '+card.front} onClick={()=>onPractice([card.id])}>Practise</button>
          {!isFinished(session)&&!blocked&&<button className="btn sm" type="button" disabled={practiceActive} aria-label={action+' '+card.front} onClick={()=>onScheduled(card.id)}>{action}</button>}
          {reorder&&<><button className="btn sm" type="button" disabled={practiceActive||index<=0} aria-label={'Move '+card.front+' up'} onClick={()=>onReorder(card,-1)}>↑</button><button className="btn sm" type="button" disabled={practiceActive||index<0||index>=siblings.length-1} aria-label={'Move '+card.front+' down'} onClick={()=>onReorder(card,1)}>↓</button></>}
        </div>
        {blocked&&<span className="small muted">Optional recall check already in the scheduled queue.</span>}
      </div>}
    </li>;
  }
  function renderNode(node:RevisionNode){
    const key=node.kind+':'+node.id, summary=summaries.get(key)!;
    if(filtered&&!summary.matches)return null;
    // A folder starts collapsed even for large subjects. Searching reveals only matches;
    // a single-deck session exposes that deck directly. Explicit toggles always work.
    const opened=openNodes.get(key)??(searching||singleDeck);
    const group=node.kind==='deck'?byDeck.get(node.id)??[]:[];
    const practiseDeck=group.filter(row=>!row.blocked).map(row=>row.card.id);
    const subtitle=filtered?summary.matches+' matching '+(summary.matches===1?'card':'cards'):node.kind==='folder'?summary.deckCount+' '+(summary.deckCount===1?'deck':'decks')+' · '+summary.total+' cards':summary.total+' cards · '+summary.studied+' studied';
    return <li key={key} className={'revision-nav-node revision-nav-'+node.kind+(summary.active?' contains-current':'')}>
      <button type="button" className="revision-node-heading" aria-expanded={opened} onClick={()=>setOpenNodes(prev=>new Map(prev).set(key,!opened))}>
        <span className="revision-node-icon" aria-hidden="true"/>
        <span className="revision-node-text"><b>{node.name}</b><small>{subtitle}{summary.active?' · Current':''}</small></span><span className="revision-chevron" aria-hidden="true"/>
      </button>
      {opened&& (node.kind==='folder'?<ul className="revision-node-children" aria-label={node.name+' topics and decks'}>{node.children.length?node.children.map(renderNode):<li className="revision-empty">No decks yet</li>}</ul>:<div className="revision-deck-content">
        {practiseDeck.length>0&&<button type="button" className="btn sm revision-deck-practice" disabled={practiceActive} onClick={()=>onPractice(practiseDeck)}>{filtered?'Practise matches':'Practise deck'} ({practiseDeck.length})</button>}
        <ul className="revision-card-list" aria-label={node.name+' flashcards'}>{group.length?group.map(renderCard):<li className="revision-empty">No cards yet</li>}</ul>
      </div>)}
    </li>;
  }

  return <section id="study-card-list" className="revision-browser revision-navigator" aria-label="Revision card browser" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}}}>
    <div className="row between revision-browser-heading"><h2>{singleDeck?'Flashcards':'Topics'}</h2><button type="button" className="btn sm icon-btn browser-close" aria-label="Close browser" onClick={onClose}>×</button></div>
    <p className="revision-summary num">{counts.length} cards · {studied} studied · {due} due</p>
    <label htmlFor="revision-card-search" className="sr-only">Search questions, topics or decks</label>
    <div className="revision-search"><input id="revision-card-search" type="search" value={search} onChange={e=>{setSearch(e.target.value);setOpenNodes(new Map());}} placeholder="Search topics or cards…"/></div>
    <details className="revision-settings"><summary>Study options{filter!=='all'?' · '+filters.find(f=>f.id===filter)?.label:''}{selectedIds.length?' · '+selectedIds.length+' selected':''}</summary>
      <div className="revision-settings-body">
        <div className="revision-filter-control"><label htmlFor="revision-filter">Filter flashcards</label><select id="revision-filter" value={filter} onChange={e=>{setFilter(e.target.value as BrowserFilter);setOpenNodes(new Map());}}>{filters.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></div>
        <button type="button" className="btn sm primary" disabled={practiceActive||!practice.length} onClick={()=>onPractice(practice)}>Practise {practice.length} matching {practice.length===1?'card':'cards'}</button>
        <p className="small muted">{practiceActive?'Return from the current activity to practise more cards.':'Extra practice does not change saved ratings or due dates.'}</p>
        <div className="row revision-selection"><button type="button" className="btn sm" aria-pressed={selecting} onClick={()=>{setSelecting(v=>!v);if(selecting)setSelected(new Set());}}>{selecting?'Cancel selection':'Select specific cards'}</button>{selecting&&<><button type="button" className="btn primary sm" disabled={practiceActive||!selectedIds.length} onClick={()=>onPractice(selectedIds)}>Practise selected ({selectedIds.length})</button><button type="button" className="btn sm" disabled={!selectedIds.length} onClick={()=>setSelected(new Set())}>Clear selection</button></>}</div>
        <label className="revision-order"><input type="checkbox" checked={reorder} onChange={e=>setReorder(e.target.checked)}/> Show card-order controls</label>
      </div>
    </details>
    {filtered&&<p className="revision-match-count small muted" role="status">{rows.length} matching cards</p>}
    <ul className="revision-topic-list" aria-label={singleDeck?'Decks':'Topics and decks'}>{tree.map(renderNode)}</ul>
    {filtered&&!rows.length?<p className="small muted">No matching cards. Try another filter or search.</p>:!tree.length?<p className="small muted">No topics or decks yet.</p>:null}
  </section>;
}
