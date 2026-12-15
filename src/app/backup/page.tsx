'use client';
import Link from 'next/link';
import { useState } from 'react';

function openExisting(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open('gcse-revise');
    r.onupgradeneeded=()=>{r.transaction?.abort();};
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error??new Error('No existing Retain database found.'));
    r.onblocked=()=>reject(new Error('Database is blocked. Close other Retain tabs.'));
  });
}
async function snapshot(): Promise<Record<string,unknown>> {
  const db=await openExisting();
  try {
    const names=Array.from(db.objectStoreNames);
    if(!names.includes('cards')||!names.includes('decks'))throw new Error('Retain data stores not found.');
    const result: Record<string,unknown>={};
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(names,'readonly');
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error??new Error('Backup interrupted.'));
      tx.onerror=()=>reject(tx.error??new Error('Backup failed.'));
      for(const name of names){
        const req=tx.objectStore(name).getAll();
        req.onsuccess=()=>{result[name]=req.result;};
      }
    });
    result.localPlan=localStorage.getItem('retain.revision-plan.v1');
    return result;
  } finally {db.close();}
}
export default function BackupPage(){
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  async function download(){
    setBusy(true);setMessage('');setError('');
    try{
      const data=await snapshot();
      const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;a.download='retain-full-backup.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage('Backup downloaded. Check your Downloads folder and keep the file private.');
    }catch(e){setError(e instanceof Error?e.message:'Could not export backup.');}
    finally{setBusy(false);}
  }
  return <div className="stack"><div className="row between"><h1>Back up Retain</h1><Link href="/account" className="btn">Cloud sync</Link></div>
    <section className="panel stack"><p>Download a read-only snapshot of the Retain database on this browser, including local cards, schedules, history, folders and planner records where present. This does not change or delete any records and does not export the login session or passwords.</p>
    <p className="small muted">Keep the backup private. It contains your personal study data. It is a local snapshot, not a full export of records that exist only in the cloud.</p>
    <button className="btn primary" disabled={busy} onClick={()=>void download()}>{busy?'Exporting…':'Download full backup'}</button>
    {message&&<p role="status">{message}</p>}{error&&<p className="banner err" role="alert">{error}</p>}</section></div>;
}
