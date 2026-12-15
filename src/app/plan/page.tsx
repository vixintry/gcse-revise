'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PLAN_KEY, parsePlan, currentWeek, localDate, progress, updateTask, type RevisionPlan, type PlanTask } from '@/lib/revision-plan';

const fmt = (n: number) => `${Math.floor(n/60)}h ${n%60}m`;
const dayLabel = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', {weekday:'long', day:'numeric', month:'short'});
export default function Planner() {
  const [plan,setPlan] = useState<RevisionPlan|null>(null);
  const [weekId,setWeekId] = useState('');
  const [error,setError] = useState('');
  const [ready,setReady] = useState(false);
  const [editing,setEditing] = useState<PlanTask|null>(null);
  const [onlyOpen,setOnlyOpen] = useState(false);
  useEffect(()=>{
    try {
      const saved=localStorage.getItem(PLAN_KEY);
      if(saved){const p=parsePlan(saved);setPlan(p);setWeekId(currentWeek(p,localDate()));}
    } catch {setError('Could not load the saved plan. You can import a backup below.');}
    setReady(true);
  },[]);
  function save(p: RevisionPlan) {
    try {
      const verified=parsePlan(JSON.stringify(p));
      localStorage.setItem(PLAN_KEY,JSON.stringify(verified));
      setPlan(verified);setError('');return true;
    } catch(e){setError(e instanceof Error?e.message:'Could not save the plan.');return false;}
  }
  async function load(file: File) {
    try {
      if(file.size>5_000_000)throw new Error('Plan file must be smaller than 5 MB.');
      const p=parsePlan(await file.text());
      if(plan&&!window.confirm('Replace this device’s current plan and its progress? Export it first if needed.'))return;
      if(save(p)){setWeekId(currentWeek(p,localDate()));setEditing(null);}
    } catch(e){setError(e instanceof Error?e.message:'Could not import the file.');}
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
  const today=localDate();
  const days=week?[...new Set(week.tasks.map(t=>t.day))].sort():[];
  return <div className="stack">
    <div className="row between"><div><h1>Revision planner</h1><p className="muted">Weekly timetable, specific deliverables and exam preparation.</p></div><Link className="btn" href="/">Flashcards dashboard</Link></div>
    <section className="panel stack">
      <div className="row between"><div><h2>Manage plan</h2><p className="small muted">Your planner is stored in this browser only, separately from synced flashcards. Export a backup or use it to transfer your plan.</p></div>
        {plan&&<button className="btn" onClick={download}>Export plan</button>}</div>
      <label htmlFor="plan-import">Import a revision plan (.json)</label>
      <input id="plan-import" type="file" accept=".json,application/json" disabled={!ready} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void load(f);}}/>
      {error&&<p className="banner err" role="alert">{error}</p>}
    </section>
    {!ready?<p className="muted">Loading…</p>:!plan?<section className="panel"><h2>No plan imported yet</h2><p>Import your personalised JSON plan to see your daily tasks and weekly targets.</p></section>:<>
      <section className="panel stack">
        <div className="row between"><div><h2>{plan.title}</h2><p className="small muted">Provisional next deadline: {plan.deadline}</p></div><span className="badge">{overall.done}/{overall.count} tasks complete</span></div>
        <label htmlFor="plan-week">Choose week</label><select id="plan-week" value={weekId} onChange={e=>{setWeekId(e.target.value);setEditing(null);}}>{plan.weeks.map(w=><option key={w.id} value={w.id}>{w.label} ({w.start} – {w.end})</option>)}</select>
        <div className="row between"><button className="btn sm" onClick={()=>{setWeekId(currentWeek(plan,today));setEditing(null);}}>Current week</button>
          <label className="row"><input style={{width:'auto'}} type="checkbox" checked={onlyOpen} onChange={e=>setOnlyOpen(e.target.checked)}/> Hide completed</label></div>
        <div className="row between"><b>{stats.done}/{stats.count} tasks complete</b><span>{fmt(stats.completed)} / {fmt(stats.total)} planned</span></div>
        <progress aria-label="Weekly task completion" style={{width:'100%',accentColor:'var(--accent)'}} max={Math.max(1,stats.count)} value={stats.done}/>
        <p className="small muted">Completion is self-reported, not a measure of grades or topic mastery. Missed tasks do not automatically roll over.</p>
      </section>
      {week&&days.map(day=><section key={day} className="panel stack">
        <div className="row between"><h2>{dayLabel(day)} {day===today&&<span className="badge">Today</span>}</h2><span className="small muted">{fmt(progress(week.tasks.filter(t=>t.day===day)).total)}</span></div>
        {week.tasks.filter(t=>t.day===day&&(!onlyOpen||!t.done)).sort((a,b)=>a.time.localeCompare(b.time)).map(t=><div key={t.id} style={{borderTop:'1px solid var(--line)',paddingTop:10}}>
          <div className="row between"><label className="row" style={{fontSize:'1rem',color:'var(--ink)',flex:1}}><input type="checkbox" style={{width:'auto'}} checked={t.done} onChange={e=>save(updateTask(plan,week.id,t.id,{done:e.target.checked}))}/><b style={{textDecoration:t.done?'line-through':'none'}}>{t.subject}: {t.topic}</b></label><button className="btn sm" onClick={()=>setEditing(editing?.id===t.id?null:{...t})}>Edit</button></div>
          <p className="small muted">{t.time} · {t.minutes} min</p><p>{t.deliverable}</p>
          {t.subject==='Retain'&&<Link className="btn sm" href="/review?mode=due">Review due cards</Link>}
          {!['Retain','Rest','Weekly review','Spanish','Russian','English Literature'].includes(t.subject)&&<a className="btn sm" href="https://www.savemyexams.com/gcse/" target="_blank" rel="noreferrer">Save My Exams ↗</a>}
          {editing?.id===t.id&&<form className="stack" onSubmit={e=>{e.preventDefault();if(save(updateTask(plan,week.id,t.id,{subject:editing.subject,topic:editing.topic,deliverable:editing.deliverable,day:editing.day,time:editing.time,minutes:editing.minutes})))setEditing(null);}}>
            <label>Subject<input required value={editing.subject} onChange={e=>setEditing({...editing,subject:e.target.value})}/></label>
            <label>Topic<input required value={editing.topic} onChange={e=>setEditing({...editing,topic:e.target.value})}/></label>
            <label>Deliverable<textarea required value={editing.deliverable} onChange={e=>setEditing({...editing,deliverable:e.target.value})}/></label>
            <div className="row"><label>Day<input type="date" min={week.start} max={week.end} required value={editing.day} onChange={e=>setEditing({...editing,day:e.target.value})}/></label>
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
