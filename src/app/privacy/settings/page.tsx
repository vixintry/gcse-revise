'use client';
import Link from 'next/link';
import { useEffect,useState } from 'react';
import { PUBLIC_MODE } from '@/lib/public-mode';
import { patternTrackingEnabled,setPatternTracking,writtenAnswersEnabled,setWrittenAnswers } from '@/lib/study-privacy';
import { readRecallSetting,saveRecallSetting,type RecallSetting } from '@/lib/scheduler/adaptive-recall';

export default function PrivacySettings(){
  const [ready,setReady]=useState(false);
  const [answers,setAnswers]=useState(false);
  const [patterns,setPatterns]=useState(false);
  const [recall,setRecall]=useState<RecallSetting>('off');
  const [error,setError]=useState('');
  useEffect(()=>{
    const refresh=()=>{setAnswers(writtenAnswersEnabled());setPatterns(patternTrackingEnabled());setRecall(readRecallSetting());setReady(true);};
    refresh();window.addEventListener('storage',refresh);return()=>window.removeEventListener('storage',refresh);
  },[]);
  function change(write:()=>void,update:()=>void){
    try{write();update();setError('');}catch{setError('Could not save this preference on this browser.');}
  }
  if(!PUBLIC_MODE)return <p>These settings are for the hosted beta. <Link href="/">Dashboard</Link></p>;
  return <div className="stack">
    <div className="row between"><h1>Privacy settings</h1><Link href="/">Dashboard</Link></div>
    <p>Choose once and change your mind whenever you want. These optional settings are saved on this browser and do not need to be selected every time you revise. Leave them off and normal flashcards, ratings, scheduling and cloud sync still work. Other browsers have their own settings.</p>
    {!ready?<p>Loading preferences…</p>:<>
    <section className="panel stack"><h2>Written answers</h2><p>Keep the answers you type during revision alongside your ratings, and sync them to your account. If off, you can still type answers without saving them.</p>
      <label><input type="checkbox" checked={answers} onChange={e=>{const v=e.target.checked;change(()=>setWrittenAnswers(v),()=>setAnswers(v));}}/> Save my written answers</label></section>
    <section className="panel stack"><h2>Automatic learning notes</h2><p>Use earlier ratings to identify recurring difficulties and suggest learning notes. If off, no new automatic analysis is run on this browser. You can still write your own notes.</p>
      <label><input type="checkbox" checked={patterns} onChange={e=>{const v=e.target.checked;change(()=>setPatternTracking(v),()=>setPatterns(v));}}/> Identify recurring difficulties</label></section>
    <section className="panel stack"><h2>Extra recall checks</h2><p>Occasionally revisit cards from earlier revision based on your results. These checks are separate from normal spaced repetition.</p>
      <label htmlFor="recall-frequency">Frequency for future revision batches</label><select id="recall-frequency" value={recall} onChange={e=>{const v=e.target.value as RecallSetting;change(()=>saveRecallSetting(v),()=>setRecall(v));}}><option value="off">Off</option><option value="rare">Rare</option><option value="adaptive">Adaptive</option></select></section>
    </>}
    {error&&<p role="alert" className="banner err">{error}</p>}
    <p>Turning a setting off affects future processing on this browser; it does not erase your existing study history or notes. <Link href="/privacy">Privacy information</Link> · <Link href="/support">Data requests and help</Link></p>
  </div>;
}
