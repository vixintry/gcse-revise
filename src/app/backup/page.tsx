'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useSync } from '@/components/SyncProvider';
import { getDB } from '@/lib/db';
import { PUBLIC_MODE } from '@/lib/public-mode';
import { SYNC_TABLES } from '@/lib/sync/serialize';
import { prepareBackup, restoreBackup } from '@/lib/backup-restore';

function openExisting(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const r=indexedDB.open('gcse-revise');
    r.onupgradeneeded=()=>{r.transaction?.abort();};
    r.onsuccess=()=>resolve(r.result);
    r.onerror=()=>reject(r.error??new Error('No existing Retain database found.'));
    r.onblocked=()=>reject(new Error('Database is blocked. Close other Retain tabs.'));
  });
}
async function snapshot(expectedOwner?:string): Promise<Record<string,unknown>> {
  const db=await openExisting();
  try {
    const names=Array.from(db.objectStoreNames).filter(name=>!PUBLIC_MODE||SYNC_TABLES.some(t=>t===name));
    if(!names.includes('cards')||!names.includes('decks'))throw new Error('Retain data stores not found.');
    const result: Record<string,unknown>={};
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(expectedOwner?[...names,'meta']:names,'readonly');
      tx.oncomplete=()=>resolve();
      tx.onabort=()=>reject(tx.error??new Error('Backup interrupted.'));
      tx.onerror=()=>reject(tx.error??new Error('Backup failed.'));
      const readStudy=()=>{
        for(const name of names){
          const req=tx.objectStore(name).getAll();
          req.onsuccess=()=>{result[name]=req.result;};
        }
      };
      if(expectedOwner){
        const owner=tx.objectStore('meta').get('userId');
        owner.onsuccess=()=>{
          if(owner.result?.value!==expectedOwner){reject(new Error('Account changed. No backup was exported.'));tx.abort();return;}
          readStudy();
        };
      }else readStudy();
    });
    if(!PUBLIC_MODE)result.localPlan=localStorage.getItem('retain.revision-plan.v1');
    return result;
  } finally {db.close();}
}
export default function BackupPage(){
  const {mgr,snap}=useSync();
  const [file,setFile]=useState<File|null>(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  async function download(){
    setBusy(true);setMessage('');setError('');
    try{
      const owner=mgr?.accountId;
      if(PUBLIC_MODE&&!owner)throw new Error('Sign in before exporting study data.');
      const data=await snapshot(PUBLIC_MODE?owner:undefined);
      if(PUBLIC_MODE&&mgr?.accountId!==owner)throw new Error('Account changed. No backup was exported.');
      const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
      const url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;a.download='retain-full-backup.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage('Backup downloaded. Check your Downloads folder and keep the file private.');
    }catch(e){setError(e instanceof Error?e.message:'Could not export backup.');}
    finally{setBusy(false);}
  }
  async function downloadAccount(){
    if(!mgr||!PUBLIC_MODE||busy)return;
    setBusy(true);setMessage('');setError('');
    try{
      const owner=mgr.accountId;
      if(!owner)throw Error('Sign in first.');
      const data=await mgr.exportAccountData();
      if(mgr.accountId!==owner)throw Error('Account changed.');
      const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='retain-account-data.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage('Cloud account data downloaded. Keep it private.');
    }catch{setError('Cloud account export could not be completed. Try again or contact the privacy operator for access. No partial file was downloaded.');}
    finally{setBusy(false);}
  }
  async function restore(){
    if(!file||!mgr||snap.state!=='idle'||snap.pending!==0||!snap.lastSyncAt||!snap.email)return;
    setBusy(true);setMessage('');setError('');
    try{
      const owner=mgr.accountId;
      if(PUBLIC_MODE&&!owner)throw new Error('Sign in before restoring study data.');
      if(file.size>50_000_000)throw new Error('Backup is larger than 50 MB.');
      const raw=await file.text();
      const prepared=prepareBackup(raw);
      const counts=prepared.rows.map(r=>r.table+': '+r.records.length).join(', ');
      if(!window.confirm('Restore your private backup into '+snap.email+'? '+counts+'. Only an empty destination is allowed.'))return;
      // Refresh before writing, so an existing cloud plan or deck is not overlooked.
      await mgr.syncNow();
      const latest=mgr.getSnapshot();
      if(latest.state!=='idle'||latest.email!==snap.email||latest.pending!==0||(PUBLIC_MODE&&mgr.accountId!==owner))throw new Error('Cloud sync is not ready. No backup was restored.');
      const result=await restoreBackup(getDB(),raw,PUBLIC_MODE&&owner?{owner,isCurrent:()=>mgr.accountId===owner&&mgr.getSnapshot().state==='idle'}:undefined);
      setFile(null);
      setMessage('Restored locally: '+result.map(r=>r.table+': '+r.count).join(', ')+'. Check Cloud sync for upload status.');
      await mgr.refreshPending();
      await mgr.syncNow();
    }catch(e){setError(e instanceof Error?e.message:'Could not restore backup.');}
    finally{setBusy(false);}
  }
  return <div className="stack"><div className="row between"><h1>Back up Retain</h1><Link href="/account" className="btn">Cloud sync</Link></div>
    <section className="panel stack"><p>Download a read-only snapshot of the Retain database on this browser, including local cards, schedules, history, folders and planner records where present. This does not change or delete any records and does not export the login session or passwords. {PUBLIC_MODE&&'The hosted study backup excludes internal account and sync metadata and deletion queues.'}</p>
    <p className="small muted">Keep the backup private. It contains your personal study data. It is a local snapshot, not a full export of records that exist only in the cloud.</p>
    <button className="btn primary" disabled={busy} onClick={()=>void download()}>{busy?'Exporting…':(PUBLIC_MODE?'Download study backup':'Download full backup')}</button>
    </section>
    {PUBLIC_MODE&&<section className="panel stack"><h2>Download cloud account data</h2><p>Includes your verified account ID and email, cloud study records (including deletion markers), support messages, terms receipts and privacy preferences. It excludes passwords, sessions and provider logs. Unsynced study records are in the separate local backup above. This file is for access, not restoration. Ask the privacy operator for any additional records, or if the download fails.</p><button className="btn" disabled={busy} onClick={()=>void downloadAccount()}>Download cloud account data</button></section>}
    <section className="panel stack"><h2>Restore into a new account</h2><p>Use an empty browser profile or a new local app port, sign into the new cloud account and sync first. Existing data will not be overwritten. Login credentials and old cloud account identifiers are not imported.</p><label htmlFor="restore-file">Select your private Retain backup</label><input id="restore-file" type="file" accept=".json,application/json" disabled={busy} onChange={e=>setFile(e.target.files?.[0]??null)}/><button className="btn primary" disabled={busy||!file||snap.state!=='idle'||snap.pending!==0||!snap.lastSyncAt||!snap.email} onClick={()=>void restore()}>Restore to signed-in account</button>{snap.state!=='idle'&&<p className="small muted">Sign in and complete cloud sync to enable restoration.</p>}{message&&<p role="status">{message}</p>}{error&&<p className="banner err" role="alert">{error}</p>}</section></div>;
}
