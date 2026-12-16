'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {useSync} from './SyncProvider';
import type {TermsVersion} from '@/lib/terms';

export function TermsGate({children}:{children:React.ReactNode}){
  const {mgr}=useSync();
  const owner=mgr?.accountId;
  const [record,setRecord]=useState<{owner:string;terms:TermsVersion;accepted:boolean}|null>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;setRecord(null);setError('');
    if(mgr&&owner)void mgr.termsStatus().then(r=>{if(active&&mgr.accountId===owner)setRecord({owner,...r});}).catch(()=>{if(active)setError('Could not check the approved service terms. Try again when connected.');});
    return()=>{active=false;};
  },[mgr,owner,attempt]);
  async function accept(){
    if(!mgr||!owner||record?.owner!==owner||busy)return;
    setBusy(true);setError('');
    try{
      await mgr.acceptTerms(record.terms.version);
      const current=await mgr.termsStatus();
      if(mgr.accountId!==owner)return;
      setRecord({owner,...current});
      if(!current.accepted)setError('The service terms changed. Read the current version before accepting.');
    }catch{setError('Could not record acceptance. No acceptance has been confirmed. Try again.');}
    finally{setBusy(false);}
  }
  if(record?.owner===owner&&record?.accepted)return children;
  return <section className="panel stack">
    <h1>Retain service terms</h1>
    {record?.owner===owner&&record?<><p>Read the terms before continuing. You only need to accept this version once per account.</p><p className="small muted">Version {record.terms.version}</p><div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{record.terms.body}</div>
      <p>Optional learning settings are separate. You can use ordinary revision without enabling them. <Link href="/privacy">Read how Retain uses your data.</Link></p>
      <button className="btn primary" disabled={busy} onClick={()=>void accept()}>Accept service terms and continue</button></>:!error?<p>Checking your account…</p>:null}
    {error&&<p role="alert">{error}</p>}
    {error&&<button className="btn" disabled={busy} onClick={()=>setAttempt(v=>v+1)}>Retry</button>}
    <div className="row"><Link href="/account">Account and sign out</Link><Link href="/backup">Export study data</Link><Link href="/support">Account help</Link></div>
  </section>;
}
