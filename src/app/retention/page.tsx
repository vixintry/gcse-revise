'use client';
import Link from 'next/link';
import { useEffect,useMemo,useState } from 'react';
import { PUBLIC_MODE } from '@/lib/public-mode';
import { readPrivacyForProcessing } from '@/lib/account-privacy';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDB } from '@/lib/db';
import { retentionReport, readRecallSetting, saveRecallSetting, type RecallSetting } from '@/lib/scheduler/adaptive-recall';
export default function RetentionPage(){
  const cards=useLiveQuery(()=>getDB().cards.toArray(),[]);
  const decks=useLiveQuery(()=>getDB().decks.toArray(),[]);
  const reviews=useLiveQuery(()=>getDB().reviews.toArray(),[]);
  const [setting,setSetting]=useState<RecallSetting>('off');
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    const refresh=()=>{if(PUBLIC_MODE){setSetting('off');void readPrivacyForProcessing().then(p=>{if(active)setSetting(p.recall);});}else setSetting(readRecallSetting());};
    refresh();window.addEventListener('focus',refresh);
    return()=>{active=false;window.removeEventListener('focus',refresh);};
  },[]);
  const includeRisk=!PUBLIC_MODE||setting!=='off';
  const report=useMemo(()=>retentionReport(cards??[],reviews??[],new Date(),includeRisk),[cards,reviews,includeRisk]);
  if(!cards||!decks||!reviews)return <p className="muted">Loading recall analytics…</p>;
  const checks=reviews.filter(r=>r.recallCheck&&r.attempt===1);
  const weak=checks.filter(r=>r.rating<3).length;
  const names=new Map(decks.map(d=>[d.id,d.name]));
  const pct=(n:number,d:number)=>d?Math.round(100*n/d)+'%':'Not enough evidence';
  return <div className="stack">
    <div className="row between"><h1>Recall analytics</h1><div className="row"><Link href="/history">Card history</Link><Link href="/">Dashboard</Link></div></div>
    <section className="panel stack"><h2>Adaptive recall checks</h2><p>Occasional extra cards from your earlier revision. Only previously rated, not-yet-due cards that have rested for at least 24 hours qualify. Normal reviews are never displaced. This extra personalisation is optional; choose Off at any time. Ordinary scheduling and existing study history remain.</p>
      {PUBLIC_MODE?<p className="small muted">Available frequency: {setting} (off if the account choice could not be checked). <Link href="/privacy/settings">Manage privacy settings</Link>.</p>:<label>Frequency (this browser; next session)<select value={setting} onChange={e=>{const v=e.target.value as RecallSetting;try{saveRecallSetting(v);setSetting(v);setError('');}catch{setError('Could not save preference on this browser.');}}}><option value="adaptive">Adaptive — one per 25–35 regular cards, max 3</option><option value="rare">Rare — one per 35 regular cards, max 3</option><option value="off">Off</option></select></label>}
      {error&&<p role="alert">{error}</p>}
      <p>{checks.length} rated checks · {weak} Again/Hard · {pct(checks.length-weak,checks.length)} Good/Easy</p>
      <p className="small muted">Frequency reduces when at least eight recent checks show strong retention. Successful early checks leave the due date alone; weak checks update scheduling. AI rewording is optional and sends the card to your configured provider only when requested.</p>
    </section>
    <section className="panel stack"><h2>Delayed recall by deck</h2><p className="small muted">First ratings after at least 24 hours without seeing the card in a rated session. Good/Easy counts as recall. Coverage and sample size matter: these are self-rated retention indicators, not predicted exam grades.</p>
      <div style={{overflowX:'auto'}}><table><thead><tr><th>Deck</th><th>Tested (30 days)</th><th>Good/Easy</th><th>Prior 30 days</th>{includeRisk&&<th>Learned then struggled / not yet verified</th>}</tr></thead><tbody>{decks.map(d=>{const a=report.decks.get(d.id);if(!a)return null;return <tr key={d.id}><td><Link href={'/deck/'+d.id}>{d.name}</Link></td><td>{a.tested}/{a.cards} cards</td><td>{pct(a.good,a.attempts)} ({a.attempts} attempts)</td><td>{pct(a.previousGood,a.previousAttempts)} ({a.previousAttempts} attempts)</td>{includeRisk&&<td>{a.fragile}</td>}</tr>;})}</tbody></table></div>
    </section>
    {includeRisk&&<section className="panel stack"><h2>Cards worth verifying</h2><p className="small muted">Risk is a heuristic, not a measured probability. After at least 20 recent checks with enough weak and strong outcomes, weights adjust conservatively to your own results. It combines FSRS, first attempts, repeats, time and recurring difficulty. Follow a card link to see exact answers and ratings.</p><ul className="list">{report.fragile.slice(0,30).map(c=><li key={c.id}><Link href={'/history?card='+encodeURIComponent(c.id)}><b>{c.front}</b></Link><p className="small muted">{names.get(c.deckId)} · {c.risk}/100 · {c.reasons.join(' · ')}</p></li>)}</ul>{!report.fragile.length&&<p>Not enough eligible review history yet.</p>}</section>}
    <section className="panel stack"><h2>Recurring mistakes</h2><p>Retain's existing knowledge-gap detection uses repeated first-attempt failures. For actual wording of mistakes, open the card history; typed responses are preserved and can be analysed with AI on request. A weak rating alone does not prove a misconception.</p><Link href="/memory">Learning notes and knowledge gaps</Link></section>
  </div>;
}
