'use client';
import Link from 'next/link';
import {useState} from 'react';
import {createRecovery,RECOVERY_ENABLED,validNewPassword} from '@/lib/account-recovery';
import {useSync} from '@/components/SyncProvider';

export default function RecoveryPage(){
  const {mgr}=useSync();
  const [email,setEmail]=useState('');
  const [code,setCode]=useState('');
  const [password,setPassword]=useState('');
  const [confirmation,setConfirmation]=useState('');
  const [stage,setStage]=useState<'request'|'reset'|'done'>('request');
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  if(!RECOVERY_ENABLED)return <p>Online recovery is not enabled in this beta. Use the approved contact on the <Link href="/privacy">privacy page</Link>. Never send your password to support.</p>;
  if(!mgr)return <p>Loading…</p>;
  if(mgr.accountId)return <p>Sign out from <Link href="/account">Account</Link> before starting recovery. Sync any pending work first.</p>;
  async function submit(){
    if(busy||stage==='done')return;
    setBusy(true);setError('');
    try{
      const recovery=createRecovery({url:process.env.NEXT_PUBLIC_SUPABASE_URL??'',anonKey:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY??''});
      if(stage==='request'){setNotice(await recovery.send(email));setStage('reset');}
      else{
        if(password!==confirmation||!validNewPassword(password))throw new Error('Use a matching new password of at least 12 characters (maximum 72 UTF-8 bytes).');
        const result=await recovery.reset(email,code,password);
        setNotice(result.revoked?'Password changed. Other refresh sessions were revoked. Previously issued access tokens may remain valid until expiry.':'Password changed, but session revocation could not be confirmed. Contact account support if you suspect unauthorised access.');
        setStage('done');
      }
    }catch(e){setError(e instanceof Error?e.message:'Recovery unavailable.');}
    finally{setBusy(false);setCode('');setPassword('');setConfirmation('');}
  }
  return <div className="stack"><h1>Reset your password</h1><p>Use a code sent to your account email. Never share the code or password with anyone. Recovery does not load or transfer your study library.</p>
    {stage!=='done'&&<form className="panel stack" onSubmit={e=>{e.preventDefault();void submit();}}>
      <label htmlFor="recovery-email">Account email</label><input id="recovery-email" type="email" autoComplete="email" maxLength={254} required disabled={busy||stage==='reset'} value={email} onChange={e=>setEmail(e.target.value)}/>
      {stage==='reset'&&<><label htmlFor="recovery-code">Email recovery code</label><input id="recovery-code" autoComplete="one-time-code" inputMode="numeric" maxLength={10} required value={code} onChange={e=>setCode(e.target.value)}/>
        <label htmlFor="new-pw">New password (at least 12 characters)</label><input id="new-pw" type="password" autoComplete="new-password" minLength={12} maxLength={128} required value={password} onChange={e=>setPassword(e.target.value)}/>
        <label htmlFor="repeat-pw">Repeat new password</label><input id="repeat-pw" type="password" autoComplete="new-password" required maxLength={128} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></>}
      <button className="btn primary" disabled={busy} type="submit">{busy?'Working…':stage==='request'?'Send recovery code':'Change password'}</button>
      {stage==='reset'&&<button className="btn" type="button" disabled={busy} onClick={()=>{setStage('request');setCode('');setPassword('');setConfirmation('');setError('');setNotice('');}}>Start again</button>}
    </form>}
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
    <Link href="/account">Return to sign in</Link><Link href="/privacy">Privacy and account support</Link>
  </div>;
}
