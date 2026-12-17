'use client';
import {useEffect,useRef,useState} from 'react';
import type {CardRec,Deck} from '@/lib/db';
import {createSession,currentCardId,rate,skipCurrent,undo} from '@/lib/scheduler/session';
import type {Grade} from '@/lib/scheduler/fsrs';
import {Rich} from './Rich';
import {StudyProgress} from './StudyVisuals';
const grades:{grade:Grade;label:string;cls:string}[]=[{grade:1,label:'Again',cls:'again'},{grade:2,label:'Hard',cls:'hard'},{grade:3,label:'Good',cls:'good'},{grade:4,label:'Easy',cls:'easy'}];
export function ExtraPractice({ids,cards,decks,onReturn}:{ids:string[];cards:ReadonlyMap<string,CardRec>;decks:ReadonlyMap<string,Deck>;onReturn:()=>void}){
  const [session,setSession]=useState(()=>createSession(ids.filter(id=>cards.has(id)),[]));
  const [revealed,setRevealed]=useState(false);
  const [answer,setAnswer]=useState('');
  const title=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{title.current?.focus();},[]);
  const card=cards.get(currentCardId(session)??'');
  const difficult=Object.entries(session.progress).filter(([,p])=>p.grades.some(g=>g<=2)).map(([id])=>id);
  function reset(){setRevealed(false);setAnswer('');}
  function flipAnswer(){setRevealed(value=>!value);title.current?.focus({preventScroll:true});}
  function mark(grade:Grade){if(!revealed||!card)return;setSession(s=>rate(s,grade,'practice-'+s.steps.length).session);reset();}
  function skip(){setSession(s=>skipCurrent(s,'practice-'+s.steps.length));reset();}
  function back(){setSession(s=>undo(s)?.session??s);reset();}
  useEffect(()=>{
    const listener=(e:KeyboardEvent)=>{
      const target=e.target instanceof HTMLElement?e.target:null;
      if(e.defaultPrevented||e.isComposing||e.metaKey||e.altKey||e.ctrlKey||e.repeat||target?.closest('#study-card-list,textarea,input,button,a,select,summary,[contenteditable]'))return;
      if(card&&e.key===' '){e.preventDefault();setRevealed(value=>!value);}
      else if(card&&!revealed&&e.key==='Enter'){e.preventDefault();setRevealed(true);}
      else if(card&&revealed&&/^[1-4]$/.test(e.key)){e.preventDefault();mark(Number(e.key) as Grade);}
      else if(e.key==='Escape')onReturn();
    };
    window.addEventListener('keydown',listener);return()=>window.removeEventListener('keydown',listener);
  },[card,revealed,session,onReturn]);
  return <div className="study stack">
    <div className="row between"><h1 ref={title} tabIndex={-1}>Extra practice</h1><button type="button" className="btn" onClick={onReturn}>Return to revision</button></div>
    <p className="small muted">Your scheduled session is paused. Practice answers and self-ratings stay in this temporary session; no review history or due dates are changed.</p>
    <div className="row between"><span>{session.done.length} of {session.total} practised · {session.skipped.length} skipped</span><button type="button" className="btn sm" disabled={!session.steps.length} onClick={back}>Undo practice action</button></div>
    <StudyProgress label="Extra practice progress" done={session.done.length} skipped={session.skipped.length} total={session.total}/>
    {card?<><div className="panel review-card"><div className="card-face"><div className="card-face-toolbar"><span className="small muted">{decks.get(card.deckId)?.name}</span></div><div key={card.id} className="question-block"><div className="card-label">Question</div><div className="card-q"><Rich text={card.front}/></div></div>{revealed&&<div className="card-a"><div className="card-label">Answer</div><Rich text={card.back}/></div>}</div></div>
      {!revealed?<><textarea aria-label="Practice answer (optional)" placeholder="Try to recall your answer…" maxLength={12000} value={answer} rows={2} onChange={e=>setAnswer(e.target.value)}/><div className="row"><button type="button" className="btn primary" aria-keyshortcuts="Space" onClick={flipAnswer}>Show practice answer <kbd>Space</kbd></button><button type="button" className="btn" onClick={skip}>Skip practice card</button></div></>:<><div className="rates" role="group" aria-label="How well did you recall this practice card?">{grades.map(g=><button key={g.grade} type="button" className={'btn '+g.cls} onClick={()=>mark(g.grade)}>{g.label} <kbd>{g.grade}</kbd></button>)}</div><div className="row"><button type="button" className="btn sm" onClick={flipAnswer} aria-keyshortcuts="Space">Hide practice answer <kbd>Space</kbd></button></div>{answer&&<p className="small muted">Your answer: {answer}</p>}</>}
      </>:<section className="panel stack completion-panel"><span className="completion-mark" aria-hidden="true"/><h2>Extra practice complete</h2><p>{session.done.length} cards finished. {difficult.length>0&&<>{difficult.length} {difficult.length===1?'card needed':'cards needed'} extra work. </>}Your original revision session and spaced-repetition schedule are unchanged.</p><div className="row"><button type="button" className="btn primary" onClick={onReturn}>Resume scheduled revision</button>{difficult.length>0&&<button type="button" className="btn" onClick={()=>{setSession(createSession(difficult,[]));reset();}}>Retry difficult cards ({difficult.length})</button>}<button type="button" className="btn" onClick={()=>{setSession(createSession(ids.filter(id=>cards.has(id)),[]));reset();}}>Practise again</button></div></section>}
  </div>;
}


