'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDB } from '@/lib/db';
import { useSync } from '@/components/SyncProvider';
import { assemblePlan, replacePlan, patchPlanTask, rescheduleLate } from '@/lib/planner-store';
import { isLate, canCarry } from '@/lib/planner-schedule';
import { PLAN_KEY, parsePlan, currentWeek, localDate, progress, type PlanTask } from '@/lib/revision-plan';

const fmt = (n: number) => `${Math.floor(n/60)}h ${n%60}m`;
const dayLabel = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', {weekday:'long', day:'numeric', month:'short'});
export default function Planner() {
  const {mgr,snap}=useSync();
  const data=useLiveQuery(async()=>{
    const db=getDB();
    const records=await db.planner_records.toArray();
    return {plan:assemblePlan(records),header:records.find(r=>r.kind==='header'&&r.id==='active-plan'),pulled:!!(await db.meta.get('plannerPulled'))?.value};
  },[]);
  const plan=data?.plan??null;
  const generation=data?.header?.generation;
  const [weekId,setWeekId]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [editing,setEditing]=useState<PlanTask|null>(null);
  const [onlyOpen,setOnlyOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [now,setNow]=useState(()=>new Date());
  const [legacy,setLegacy]=useState<string|null>(null);
  const today=localDate(now), nowMinutes=now.getHours()*60+now.getMinutes();
  const ready=!!data&&!!mgr&&(!mgr.configured||data.pulled||!!plan);
  const cloudReady=!!mgr&&(!mgr.configured||!!data?.pulled);
  const request=()=>{void mgr?.refreshPending();mgr?.requestSync(100);};
  useEffect(()=>{
    try{setLegacy(localStorage.getItem(PLAN_KEY));}catch{/* storage blocked */}
    const id=setInterval(()=>setNow(new Date()),60_000);
    return()=>clearInterval(id);
  },[]);
  useEffect(()=>{
    if(plan&&!plan.weeks.some(w=>w.id===weekId)){setWeekId(currentWeek(plan,today));setEditing(null);}
  },[plan,weekId,today]);
  useEffect(()=>{
    if(!legacy||!data||data.header||!cloudReady)return;
    let cancelled=false;
    void (async()=>{
      try{
        const migrated=await replacePlan(getDB(),parsePlan(legacy),true);
        if(migrated){localStorage.removeItem(PLAN_KEY);setLegacy(null);if(!cancelled)setNotice('Previous local plan migrated.');mgr?.requestSync(100);}
      }catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Could not migrate old plan.');}
    })();
    return()=>{cancelled=true;};
  },[legacy,data,cloudReady,mgr]);
  useEffect(()=>{
    if(!plan||!cloudReady||editing||snap.state==='syncing'||snap.state==='different_account')return;
    // Wait for the initial cloud pull. Afterwards local transactions keep offline work safe.
    void rescheduleLate(getDB(),today,nowMinutes).then(n=>{if(n){setNotice(`${n} overdue task${n===1?'':'s'} moved to available study time.`);mgr?.requestSync(100);}}).catch(e=>setError(String(e)));
  },[plan,today,nowMinutes,cloudReady,snap.state,mgr,editing]);
  async function patch(task:PlanTask,change:Partial<Omit<PlanTask,'id'>>){
    if(!generation||snap.state==='different_account')return false;
    try{await patchPlanTask(getDB(),generation,task.id,change);setError('');request();return true;}
    catch(e){setError(e instanceof Error?e.message:'Could not save task.');return false;}
  }
  async function load(file:File){
    if(busy||!ready)return;
    setBusy(true);
    try{
      if(file.size>5_000_000)throw new Error('Plan file must be smaller than 5 MB.');
      const p=parsePlan(await file.text());
      if(data?.header&&!window.confirm('Replace your current plan and its progress on all synced devices? Export a backup first if needed.'))return;
      await replacePlan(getDB(),p);
      setWeekId(currentWeek(p,today));setEditing(null);setError('');setNotice('Plan saved.');request();
    }catch(e){setError(e instanceof Error?e.message:'Could not import the file.');}
    finally{setBusy(false);}
  }
  function download(){
    if(!plan)return;
    const url=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='retain-revision-plan.json';a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const week=plan?.weeks.find(w=>w.id===weekId);
  const stats=progress(week?.tasks??[]);
  const overall=progress(plan?.weeks.flatMap(w=>w.tasks)??[]);
  const late=plan?.weeks.flatMap(w=>w.tasks.filter(t=>isLate(t,today,nowMinutes)&&(canCarry(t)||t.day===today)).map(t=>({t,w})))??[];
  const days=week?[...new Set(week.tasks.map(t=>t.day))].sort():[];
  return <div className="stack">
    <div className="row between"><div><h1>Revision planner</h1><p className="muted">Weekly timetable, specific deliverables and exam preparation.</p></div><Link className="btn" href="/">Flashcards dashboard</Link></div>
    <section className="panel stack">
      <div className="row between"><div><h2>Manage plan</h2>{!plan&&<Link className="btn primary" href="/plan/create">Create a plan</Link>}<p className="small muted">Your plan, task edits, completion and rescheduled dates use the same account sync as your flashcards. Offline edits queue for upload.</p></div>
        {plan&&<button className="btn" onClick={download}>Export plan</button>}</div>
      <label htmlFor="plan-import">Import a revision plan (.json)</label>
      <input id="plan-import" type="file" accept=".json,application/json" disabled={!ready||busy||snap.state==='different_account'} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void load(f);}}/>
      {!cloudReady&&mgr?.configured&&<p className="banner warn">Waiting for the first planner sync. Sign in or run Sync now in <Link href="/account">Cloud sync</Link>. If setup is needed, run migration 0005 first.</p>}
      {notice&&<p className="banner warn" role="status">{notice}</p>}
      {legacy&&data?.header&&<p className="small muted">An older local plan still exists. <button className="btn sm" onClick={()=>{const u=URL.createObjectURL(new Blob([legacy],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='retain-old-plan.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}}>Export old plan</button></p>}
      {error&&<p className="banner err" role="alert">{error}</p>}
    </section>
    {!ready||data?.header&&!plan?<p className="muted">Loading planner data…</p>:!plan?<section className="panel"><h2>No plan imported yet</h2><p>Import your personalised JSON plan to see your daily tasks and weekly targets.</p></section>:<>
      <section className="panel stack">
        <div className="row between"><div><h2>{plan.title}</h2><p className="small muted">Provisional next deadline: {plan.deadline}</p></div><span className="badge">{overall.done}/{overall.count} tasks complete</span></div>
        <label htmlFor="plan-week">Choose week</label><select id="plan-week" value={weekId} onChange={e=>{setWeekId(e.target.value);setEditing(null);}}>{plan.weeks.map(w=><option key={w.id} value={w.id}>{w.label} ({w.start} – {w.end})</option>)}</select>
        <div className="row between"><button className="btn sm" onClick={()=>{setWeekId(currentWeek(plan,today));setEditing(null);}}>Current week</button>
          <label className="row"><input style={{width:'auto'}} type="checkbox" checked={onlyOpen} onChange={e=>setOnlyOpen(e.target.checked)}/> Hide completed</label></div>
        <div className="row between"><b>{stats.done}/{stats.count} tasks complete</b><span>{fmt(stats.completed)} / {fmt(stats.total)} planned</span></div>
        <progress aria-label="Weekly task completion" style={{width:'100%',accentColor:'var(--accent)'}} max={Math.max(1,stats.count)} value={stats.done}/>
        <p className="small muted">Completion is self-reported. Missed study tasks move into available slots automatically while this page is open; tasks without space remain overdue. Daily recall and weekly review do not pile up.</p>
      </section>
      {late.length>0&&<section className="panel stack" style={{borderColor:'var(--again)'}}>
        <div className="row between"><h2 style={{color:'var(--again)'}}>{late.length} overdue task{late.length===1?'':'s'}</h2><button className="btn sm" onClick={async()=>{try{const n=await rescheduleLate(getDB(),today,nowMinutes);setNotice(n?`Moved ${n} task(s).`:'No safe free slots; remaining tasks stay overdue.');request();}catch(e){setError(String(e));}}}>Find catch-up slots</button></div>
        <p className="small muted">Across all weeks. Older routine flashcard and review sessions remain in their original week. Catch-up slots respect the plan’s selected study windows and protected rest days.</p>
        {late.slice(0,30).map(({t,w})=><div key={t.id} className="row between"><span>{t.subject}: {t.topic} <span className="small muted">({dayLabel(t.day)})</span></span><div className="row"><button className="btn sm" onClick={()=>{setWeekId(w.id);setOnlyOpen(false);setEditing({...t});}}>Open</button><button className="btn sm" onClick={()=>void patch(t,{done:true})}>Done</button></div></div>)}
        {late.length>30&&<p className="small muted">Showing the first 30; select earlier weeks to see the rest.</p>}
      </section>}
      {week&&days.map(day=><section key={day} className="panel stack">
        <div className="row between"><h2>{dayLabel(day)} {day===today&&<span className="badge">Today</span>}</h2><span className="small muted">{fmt(progress(week.tasks.filter(t=>t.day===day)).total)}</span></div>
        {week.tasks.filter(t=>t.day===day&&(!onlyOpen||!t.done)).sort((a,b)=>a.time.localeCompare(b.time)).map(t=><div key={t.id} style={{borderTop:'1px solid var(--line)',padding:'10px 8px',borderLeft:isLate(t,today,nowMinutes)?'3px solid var(--again)':t.originalDay&&!t.done?'3px solid var(--hard)':undefined,background:isLate(t,today,nowMinutes)?'var(--err-bg)':undefined}}>
          <div className="row between"><label className="row" style={{fontSize:'1rem',color:'var(--ink)',flex:1}}><input type="checkbox" style={{width:'auto'}} checked={t.done} disabled={t.subject==='Rest'||snap.state==='different_account'} onChange={e=>void patch(t,{done:e.target.checked})}/><b style={{textDecoration:t.done?'line-through':'none'}}>{t.subject}: {t.topic}</b></label><button className="btn sm" onClick={()=>setEditing(editing?.id===t.id?null:{...t})}>Edit</button></div>
          <p className="small muted">{t.time} · {t.minutes} min {isLate(t,today,nowMinutes)&&<span className="badge" style={{color:'var(--again)'}}>Overdue</span>} {t.originalDay&&<span className="badge warn">Rescheduled from {dayLabel(t.originalDay)}</span>}</p><p>{t.deliverable}</p>
          {t.subject==='Retain'&&<Link className="btn sm" href="/review?mode=due">Review due cards</Link>}
          {!['Retain','Rest','Weekly review','Spanish','Russian','English Literature'].includes(t.subject)&&<a className="btn sm" href="https://www.savemyexams.com/gcse/" target="_blank" rel="noreferrer">Save My Exams ↗</a>}
          {editing?.id===t.id&&<form className="stack" onSubmit={async e=>{e.preventDefault();if(await patch(t,{subject:editing.subject,topic:editing.topic,deliverable:editing.deliverable,day:editing.day,time:editing.time,minutes:editing.minutes}))setEditing(null);}}>
            <label>Subject<input required value={editing.subject} onChange={e=>setEditing({...editing,subject:e.target.value})}/></label>
            <label>Topic<input required value={editing.topic} onChange={e=>setEditing({...editing,topic:e.target.value})}/></label>
            <label>Deliverable<textarea required value={editing.deliverable} onChange={e=>setEditing({...editing,deliverable:e.target.value})}/></label>
            <div className="row"><label>Day<input type="date" min={plan.weeks[0].start} max={plan.weeks[plan.weeks.length-1].end} required value={editing.day} onChange={e=>setEditing({...editing,day:e.target.value})}/></label>
              <label>Start time<input type="time" required value={editing.time} onChange={e=>setEditing({...editing,time:e.target.value})}/></label>
              <label>Minutes<input type="number" min={0} max={1440} required value={editing.minutes} onChange={e=>setEditing({...editing,minutes:e.target.valueAsNumber})}/></label></div>
            <div className="row"><button className="btn primary">Save changes</button><button type="button" className="btn" onClick={()=>setEditing(null)}>Cancel</button></div>
          </form>}
        </div>)}
        {onlyOpen&&week.tasks.filter(t=>t.day===day).every(t=>t.done)&&<p className="muted">All tasks completed.</p>}
      </section>)}
      <details className="panel"><summary><b>Subjects and priorities</b></summary><div className="stack">{plan.subjects.map(s=><div key={s.name} style={{borderBottom:'1px solid var(--line)',padding:'10px 0'}}><div className="row between"><b>{s.name}</b><span className="badge">{s.priority}</span></div><p className="small muted">{s.board} · Current: {s.current} · Target: {s.target}</p><p>{s.method}</p></div>)}</div></details>
      <details className="panel"><summary><b>Roadmap and exam strategy</b></summary><div className="stack">{plan.phases.map((p,i)=><div key={i}><b>{p.period}</b><p>{p.goal}</p></div>)}<h2>Revision guidance</h2><ul>{plan.guidance.map((g,i)=><li key={i}>{g}</li>)}</ul><h2>Assumptions and dates to confirm</h2><ul>{plan.assumptions.map((a,i)=><li key={i}>{a}</li>)}</ul></div></details>
    </>}
  </div>;
}
