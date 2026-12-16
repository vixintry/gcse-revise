'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { PUBLIC_MODE } from '@/lib/public-mode';

export default function SupportPage(){
  const {mgr}=useSync();
  const [message,setMessage]=useState('');
  const [confirmation,setConfirmation]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  async function send(kind:'feedback'|'deletion'){
    if(!mgr||busy)return;
    if(kind==='deletion'&&(confirmation!=='DELETE'||!window.confirm('Request permanent deletion of this cloud account and all its cloud study records? Download a backup first if needed. An operator will review this request.')))return;
    setBusy(true);setNotice('');setError('');
    try{await mgr.submitSupport(kind,kind==='deletion'?'Please delete my cloud account and study data.':message.trim());setNotice(kind==='deletion'?'Deletion requested. Your account is not deleted yet; the beta operator must process this request.':'Feedback submitted.');setMessage('');setConfirmation('');}
    catch{setError('Could not submit the request. Check your connection, or try again tomorrow if you already submitted one today.');}finally{setBusy(false);}
  }
  if(!PUBLIC_MODE)return <p>Support is available on the hosted beta. <Link href="/">Dashboard</Link></p>;
  return <div className="stack"><h1>Feedback and account help</h1><p><Link href="/privacy">Privacy and data</Link> · <Link href="/account">Account</Link></p>
    <section className="panel stack"><h2>Report a bug, privacy concern or suggestion</h2><label>Feedback or privacy concern (do not include names, school, passwords or private revision answers)<textarea maxLength={1000} value={message} onChange={e=>setMessage(e.target.value)}/></label><button className="btn primary" disabled={busy||!message.trim()} onClick={()=>void send('feedback')}>Send feedback</button></section>
    <section className="panel stack"><h2>Privacy rights and complaints</h2><p>You can use the feedback form to ask about your data or make a privacy complaint. If you cannot sign in or need to send another request today, use the operator contact on the <Link href="/privacy">privacy page</Link>. The operator must review requests; sending a message does not automatically exercise a right or change your data.</p></section><section className="panel stack"><h2>Request account deletion</h2><p>This is a manual request, not an immediate deletion. The operator will need to remove your cloud account and records. Local data and exported files on your devices are separate. <Link href="/backup">Download your backup</Link> first if you want to keep it.</p><label>Type DELETE to request deletion<input value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label><button className="btn danger" disabled={busy||confirmation!=='DELETE'} onClick={()=>void send('deletion')}>Request deletion</button></section>
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</div>;
}
