'use client';
import Link from 'next/link';
import { useEffect,useState } from 'react';
import { PUBLIC_MODE } from '@/lib/public-mode';
import { beginPrivacyChange,type PrivacyChoices,type PrivacyPurpose,type PrivacyChoice } from '@/lib/account-privacy';
import { useSync } from '@/components/SyncProvider';

export default function PrivacySettings(){
  const {mgr}=useSync();
  const owner=mgr?.accountId;
  const [choices,setChoices]=useState<PrivacyChoices|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [retry,setRetry]=useState(0);
  const [notice,setNotice]=useState('');
  const [eraseConfirmation,setEraseConfirmation]=useState('');
  useEffect(()=>{
    let active=true;
    setChoices(null);setError('');
    if(PUBLIC_MODE&&mgr&&owner)void mgr.privacyChoices().then(c=>{
      if(active&&mgr.accountId===owner)setChoices(c);
    }).catch(()=>{if(active)setError('Could not check your account settings. Optional processing is paused when these cannot be verified.');});
    return()=>{active=false;};
  },[mgr,owner,retry]);
  async function change(purpose:PrivacyPurpose,choice:PrivacyChoice){
    if(!mgr||!owner||!choices||busy)return;
    setBusy(true);setError('');
    const finish=beginPrivacyChange();
    try{
      await mgr.setPrivacyChoice(purpose,choice);
      const current=await mgr.privacyChoices();
      if(mgr.accountId!==owner)throw new Error('Account changed.');
      setChoices(current);
    }catch{
      setChoices(null);
      setError('Could not confirm this change. It may not have been saved to your account. Reconnect and check your settings before trying again.');
    }finally{finish();setBusy(false);}
  }
  async function erase(){
    if(!mgr||!owner||busy||eraseConfirmation!=='ERASE')return;
    setBusy(true);setError('');setNotice('');
    const finish=beginPrivacyChange();
    try{
      const result=await mgr.eraseWrittenAnswers();
      setEraseConfirmation('');
      setNotice(result.count+' cloud and '+result.localCount+' local written answers erased. Saving new written answers is off. '+(result.synced?'A sync completed on this device; other devices need to reconnect.':'This device still needs to sync. Do not assume all copies are erased.'));
      setRetry(n=>n+1);
    }catch{setError('Erasure could not be confirmed. It may have completed in the cloud. Reconnect, check your settings and contact the operator if needed.');}
    finally{finish();setBusy(false);}
  }
  if(!PUBLIC_MODE)return <p>These settings are for the hosted beta. <Link href="/">Dashboard</Link></p>;
  return <div className="stack">
    <div className="row between"><h1>Privacy settings</h1><Link href="/">Dashboard</Link></div>
    <p>Choose once for your account and change your mind whenever you want. Each optional choice is independent. Normal flashcards, ratings, scheduling and sync work with all three off. Changes require a connection; other devices check your account before new optional processing.</p>
    {choices?<fieldset className="stack" disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>
      <section className="panel stack"><h2>Written answers</h2><p>Keep answers you type during revision alongside your ratings and sync them to your account. If off, you can still type answers without saving them.</p>
        <label><input type="checkbox" checked={choices.writtenAnswers} onChange={e=>void change('written_answers',e.target.checked?'on':'off')}/> Save my written answers</label></section>
      <section className="panel stack"><h2>Automatic learning notes</h2><p>Use earlier ratings to identify recurring difficulties and suggest learning notes. If off, no new automatic analysis is started. You can still write your own notes.</p>
        <label><input type="checkbox" checked={choices.patterns} onChange={e=>void change('learning_patterns',e.target.checked?'on':'off')}/> Identify recurring difficulties</label></section>
      <section className="panel stack"><h2>Extra recall checks</h2><p>Occasionally revisit cards from earlier revision based on your results. Separate from normal spaced repetition.</p>
        <label htmlFor="recall-frequency">Frequency for future revision batches</label><select id="recall-frequency" value={choices.recall} onChange={e=>void change('recall_checks',e.target.value as PrivacyChoice)}><option value="off">Off</option><option value="rare">Rare</option><option value="adaptive">Adaptive</option></select></section>
    </fieldset>:!error?<p role="status">Checking account preferences…</p>:null}
    {busy&&<p role="status">Updating privacy data…</p>}
    {notice&&<p role="status">{notice}</p>}
    {error&&<p role="alert" className="banner err">{error}</p>}
    <button type="button" className="btn" disabled={busy} onClick={()=>setRetry(n=>n+1)}>Refresh account settings</button>
    <section className="panel stack"><h2>Erase earlier written answers</h2><p>Remove previously saved typed answers from your cloud review history and turn off future written-answer saving. Ratings, schedules and cards remain. Other devices need to sync; downloaded backups are separate. This does not delete your cards, learning notes or provider backups. Type ERASE to confirm.</p><label htmlFor="erase-answers">Type ERASE</label><input id="erase-answers" value={eraseConfirmation} onChange={e=>setEraseConfirmation(e.target.value)}/><button type="button" className="btn danger" disabled={busy||!choices||eraseConfirmation!=='ERASE'} onClick={()=>void erase()}>Erase saved written answers</button></section>
    <p>When your choice cannot be checked, optional processing pauses; ordinary revision remains available. Turning a setting off affects new processing, not existing study history or notes. <Link href="/privacy">Privacy information</Link> · <Link href="/support">Data requests and help</Link></p>
  </div>;
}
