'use client';
import {useState} from 'react';
import {useSync} from './SyncProvider';
import {RECOVERY_ENABLED,validNewPassword} from '@/lib/account-recovery';

export function AccountSecurity(){
  const {mgr}=useSync();
  const [current,setCurrent]=useState('');
  const [next,setNext]=useState('');
  const [repeat,setRepeat]=useState('');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  async function action(change:boolean){
    if(!mgr||busy)return;
    setBusy(true);setNotice('');setError('');
    try{
      if(change){
        if(!current||next!==repeat||!validNewPassword(next)||next===current)throw new Error('Check your current password and choose a different matching new password (at least 12 characters, maximum 72 UTF-8 bytes).');
        const r=await mgr.changePassword(current,next);
        setNotice(r.revoked?'Password changed and other refresh sessions revoked.':'Password changed, but other-session revocation could not be confirmed.');
      }else{
        await mgr.revokeOtherSessions();
        setNotice('Other refresh sessions revoked. This browser remains signed in.');
      }
    }catch{setError('Could not complete the security action. Check your connection and credentials, or contact account support.');}
    finally{setBusy(false);setCurrent('');setNext('');setRepeat('');}
  }
  return <section className="panel stack"><h2>Account security</h2><p>Sign out other devices if you no longer recognise them. Previously issued access tokens may remain valid until they expire. Offline study copies are not erased remotely.</p>
    <button type="button" className="btn" disabled={busy} onClick={()=>void action(false)}>Sign out other devices</button>
    {RECOVERY_ENABLED&&<form className="stack" onSubmit={e=>{e.preventDefault();void action(true);}}>
      <h3>Change password</h3>
      <label htmlFor="current-pw">Current password</label><input id="current-pw" type="password" required autoComplete="current-password" value={current} onChange={e=>setCurrent(e.target.value)}/>
      <label htmlFor="change-pw">New password (at least 12 characters)</label><input id="change-pw" type="password" minLength={12} maxLength={128} required autoComplete="new-password" value={next} onChange={e=>setNext(e.target.value)}/>
      <label htmlFor="repeat-change-pw">Repeat new password</label><input id="repeat-change-pw" type="password" required autoComplete="new-password" value={repeat} onChange={e=>setRepeat(e.target.value)}/>
      <button className="btn primary" disabled={busy} type="submit">Change password</button>
    </form>}
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  </section>;
}
