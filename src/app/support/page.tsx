'use client';
import Link from 'next/link';
import { useEffect,useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { PUBLIC_MODE } from '@/lib/public-mode';
import type { SupportKind,SupportReceipt } from '@/lib/sync/remote';

const labels:Record<SupportKind,string>={feedback:'Feedback',deletion:'Account deletion',privacy_rights:'Data rights request',privacy_complaint:'Privacy complaint'};
const date=(value:string)=>new Date(value).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});

export default function SupportPage(){
  const {mgr}=useSync();
  const owner=mgr?.accountId;
  const [kind,setKind]=useState<Exclude<SupportKind,'deletion'>>('feedback');
  const [message,setMessage]=useState('');
  const [confirmation,setConfirmation]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const [receipts,setReceipts]=useState<SupportReceipt[]>([]);
  const [receiptError,setReceiptError]=useState(false);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;setReceipts([]);setReceiptError(false);
    if(PUBLIC_MODE&&mgr&&owner)void mgr.supportReceipts().then(rows=>{if(active)setReceipts(rows);}).catch(()=>{if(active)setReceiptError(true);});
    return()=>{active=false;};
  },[mgr,owner,revision]);
  async function send(selected:SupportKind){
    if(!mgr||busy)return;
    if(selected==='deletion'&&confirmation!=='DELETE')return;
    setBusy(true);setNotice('');setError('');
    try{
      await mgr.submitSupport(selected,selected==='deletion'?'Please delete my cloud account and study data.':message.trim());
      setNotice(selected==='deletion'?'Deletion requested. Your account is not deleted yet; the operator must review it.':'Request received. The operator must review it.');
      setMessage('');setConfirmation('');setRevision(n=>n+1);
    }catch{setError('Could not submit your request. If you already sent one of this kind today, or cannot use this form, use the privacy contact. Do not delay an urgent request.');}
    finally{setBusy(false);}
  }
  if(!PUBLIC_MODE)return <p>Support is available on the hosted beta. <Link href="/">Dashboard</Link></p>;
  return <div className="stack"><h1>Feedback and account help</h1><p><Link href="/privacy">Privacy and data</Link> · <Link href="/account">Account</Link></p>
    <section className="panel stack"><h2>Send a request</h2><label htmlFor="support-kind">What do you need help with?</label><select id="support-kind" value={kind} onChange={e=>setKind(e.target.value as Exclude<SupportKind,'deletion'>)}><option value="feedback">Feedback or bug</option><option value="privacy_rights">My personal data or rights</option><option value="privacy_complaint">Privacy complaint</option></select>
    <label htmlFor="support-message">Message (do not include passwords, recovery codes or unnecessary personal details)</label><textarea id="support-message" maxLength={1000} value={message} onChange={e=>setMessage(e.target.value)}/><button className="btn primary" disabled={busy||!message.trim()} onClick={()=>void send(kind)}>Send request</button><p>For urgent requests, extra requests or help when signed out, use the contact on the <Link href="/privacy">privacy page</Link>.</p></section>
    <section className="panel stack"><h2>Request account deletion</h2><p>The operator reviews this request before deleting your cloud account and records. Local copies and exported files are separate. <Link href="/backup">Download a study backup</Link> first if you want to keep it. Type DELETE only if you want to submit this request.</p><label htmlFor="delete-confirm">Type DELETE</label><input id="delete-confirm" value={confirmation} onChange={e=>setConfirmation(e.target.value)}/><button className="btn danger" disabled={busy||confirmation!=='DELETE'} onClick={()=>void send('deletion')}>Request deletion</button></section>
    <section className="panel stack"><h2>Recent request receipts</h2><button className="btn" onClick={()=>setRevision(n=>n+1)}>Refresh receipts</button>{receiptError?<p role="alert">Receipts unavailable. Contact the operator if needed.</p>:receipts.length?<ul className="list">{receipts.map(row=><li key={row.kind+row.request_day}><b>{labels[row.kind]}</b> · {date(row.created_at)} · {row.status}{row.acknowledged_at&&<p>Acknowledged {date(row.acknowledged_at)}</p>}{row.resolved_at&&<p>Closed {date(row.resolved_at)}. This does not by itself prove data was deleted.</p>}</li>)}</ul>:<p>No recent requests loaded.</p>}</section>
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</div>;
}
