'use client';
import { useState,useEffect } from 'react';
import {getDB} from '@/lib/db';
import Link from 'next/link';
import { PUBLIC_MODE } from '@/lib/public-mode';
import { RECOVERY_ENABLED } from '@/lib/account-recovery';
import { AccountSecurity } from '@/components/AccountSecurity';
import { useSync } from '@/components/SyncProvider';

const when = (ts?: number) => (ts ? new Date(ts).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'never');

export default function AccountPage() {
  const { mgr, snap } = useSync();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [backupConfirmed,setBackupConfirmed] = useState(false);
  const [targetHost,setTargetHost] = useState('');
  const [clearConfirmation,setClearConfirmation]=useState('');
  useEffect(()=>{const status=new URLSearchParams(window.location.search).get('device-clear');if(status==='requested')setNotice('Local clearing requested. Check your browser’s site-data settings for any remaining Retain storage. Your cloud account was not deleted.');if(status==='manual')setNotice('Automatic local clearing was not confirmed. Close other Retain tabs and remove this site’s data in browser settings. Your cloud account was not deleted.');},[]);

  if (!mgr) return <p className="muted">Loading…</p>;

  if (!mgr.configured) {
    return (
      <div className="stack">
        <div className="row between"><h1>Cloud sync</h1><Link href="/backup" className="btn">Back up data</Link></div>
        <div className="panel stack">
          <p>Cloud sync is not set up yet, so everything is stored on this device only.</p>
          <p className="muted small">To turn it on, create a free Supabase project, run the SQL setup file, and add <code>NEXT_PUBLIC_SUPABASE_URL</code> and <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to <code>.env.local</code>. The README has step-by-step instructions. Restart the app after saving the file.</p>
        </div>
      </div>
    );
  }

  const run = async (fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong'); } finally { setBusy(false); }
  };
  const signedOut = snap.state === 'signed_out' || snap.state === 'auth_expired' || (PUBLIC_MODE && !mgr.accountId);

  return (
    <div className="stack">
      <div className="row between"><h1>Cloud sync</h1>{(!PUBLIC_MODE||!signedOut)&&<Link href="/backup" className="btn">Back up data</Link>}</div>

      {signedOut && (
        <section className="panel stack">
          <h2>{PUBLIC_MODE?'Sign in to your invited account':'Sign in or create an account'}</h2>
          {PUBLIC_MODE&&<p className="small">Invite-only beta. Read <Link href="/privacy">privacy and data information</Link> first. Use a private browser profile. Hosted sign-in is stored in this tab; other tabs may need their own sign-in. Browser session restoration can retain it. Sign out explicitly on shared devices.</p>}
          <p className="muted small">Your cards and progress are saved to your account so they follow you to your phone or another computer. Everything on this device stays here and keeps working offline.</p>
          <form className="stack" onSubmit={(e) => {
            e.preventDefault();
            if(busy||!email||password.length<8)return;
            const entered=password;
            setPassword('');
            void run(()=>mgr.signIn(email,entered));
          }}>
            <div><label htmlFor="em">Email</label><input id="em" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
            <div><label htmlFor="pw">Password (at least 8 characters)</label><input id="pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} required /></div>
            {error && <div className="banner err" role="alert">{error}</div>}
            {notice && <div className="banner warn" role="status">{notice}</div>}
            <div className="row">
              <button className="btn primary" type="submit" disabled={busy || !email || password.length < 8}>{busy ? 'Working…' : 'Sign in'}</button>
              {!PUBLIC_MODE&&<button className="btn" type="button" disabled={busy || !email || password.length < 8}
                onClick={() => {const entered=password;setPassword('');void run(async () => { const confirm = await mgr.signUp(email, entered); if (confirm) setNotice('Account created. Check your email and click the confirmation link, then come back and press Sign in.'); });}}>Create account</button>}
            </div>
          </form>
          {PUBLIC_MODE&&<Link href={RECOVERY_ENABLED?'/account/recovery':'/privacy'}>Forgot password?</Link>}
        </section>
      )}

      {!signedOut && (
        <section className="panel stack">
          <h2>Signed in as {snap.email ?? 'your account'}</h2>
          <div className="stats num">
            <div className="stat"><b>{snap.state === 'syncing' ? '…' : snap.pending}</b><span>changes not in the cloud yet</span></div>
            <div className="stat"><b style={{ fontSize: '1.05rem' }}>{when(snap.lastSyncAt)}</b><span>last successful sync</span></div>
          </div>
          {Math.abs(snap.clockOffsetMs ?? 0) > 30_000 && (
            <div className="banner warn" role="status">Your device clock is about {Math.max(1, Math.round(Math.abs(snap.clockOffsetMs!) / 60_000))} minute{Math.round(Math.abs(snap.clockOffsetMs!) / 60_000) === 1 ? '' : 's'} {snap.clockOffsetMs! < 0 ? 'fast' : 'slow'}. Retain corrects for this automatically when it saves changes, but fixing your device's date and time is still a good idea.</div>
          )}
          {snap.state === 'idle' && snap.pending === 0 && <div className="banner warn" role="status">Everything on this device is also saved in the cloud.</div>}
          {snap.state === 'offline' && <div className="banner warn" role="status">You're offline. Your work is saved on this device and will upload automatically when you're back online.</div>}
          {snap.message && snap.state !== 'offline' && <div className="banner err" role="alert">{snap.message}</div>}
          {error && <div className="banner err" role="alert">{error}</div>}
          <div className="row">
            <button className="btn primary" disabled={busy || snap.state === 'syncing'} onClick={() => run(() => mgr.syncNow())}>{snap.state === 'syncing' ? 'Syncing…' : 'Sync now'}</button>
            <button className="btn" disabled={busy} onClick={() => { if (snap.pending === 0 || confirm(`${snap.pending} changes are not in the cloud yet. They stay on this device, but will not reach your other devices until you sign in again. Sign out anyway?`)) run(() => mgr.signOut()); }}>Sign out</button>
          </div>
          {PUBLIC_MODE&&<Link className="btn" href="/privacy/settings">Privacy settings</Link>}
          <p className="small muted">Signing out keeps your data on this device. {PUBLIC_MODE&&<>On a shared computer use a separate browser profile; <Link href="/support">account help and deletion requests</Link>.</>}</p>
          {PUBLIC_MODE&&<details className="stack"><summary>Remove study data from this browser</summary><p>To remove the local copy without deleting your cloud account: sync first, verify that there are no pending changes, download a private study backup if wanted, then sign out. Close other Retain tabs and use your browser’s site-data settings to clear Retain’s data. This removes the offline copy on this browser only. Do not clear data with unsynced work unless you intend to lose those changes.</p></details>}
          <p className="small muted">Connected project: <code>{mgr.projectHost}</code></p>
          {!PUBLIC_MODE && snap.state === 'different_account' && (
            <div className="stack">
              <h3>Move my local study data to my new cloud account</h3>
              <p>Only use this if both the local data and the new account belong to you. Close other Retain tabs. Your existing cards, reviews, decks and planner records will stay on this browser. The new account must be empty. Nothing is deleted from the old cloud.</p>
              <Link href="/backup" className="btn">Download a fresh full backup first</Link>
              <label><input type="checkbox" checked={backupConfirmed} onChange={e=>setBackupConfirmed(e.target.checked)}/> I have saved a full backup and own both accounts.</label>
              <label htmlFor="target-host">Type the new project hostname from your Supabase dashboard (without https://)</label>
              <input id="target-host" value={targetHost} onChange={e=>setTargetHost(e.target.value)} placeholder="your-new-project.supabase.co"/>
              <button className="btn primary" disabled={busy || !backupConfirmed || targetHost.trim()!==mgr.projectHost || !snap.email} onClick={()=>{
                const destination=snap.email;
                if(destination && window.confirm('Move the local study records to '+destination+' on '+targetHost.trim()+'? Only continue if this is your new account.')) void run(()=>mgr.migrateToCurrentAccount(targetHost.trim(),destination));
              }}>Move local data to new account</button>
            </div>
          )}
        </section>
      )}

      {PUBLIC_MODE&&<section className="panel stack"><h2>Clear study data from this device</h2><p>Close other Retain tabs first. Sync and save a backup of anything you want to keep. This signs you out and asks the browser to remove this site's local data; it does not delete your cloud account or downloaded files. {snap.pending>0&&<strong>{snap.pending} local changes are waiting to sync and may be permanently lost from this device.</strong>}</p>
      <form className="stack" method="post" action="/api/clear-device" onSubmit={e=>{
        e.preventDefault();
        if(busy||clearConfirmation!=='CLEAR')return;
        setBusy(true);
        // Sign out locally immediately and stop scheduled work before navigating.
        void (async()=>{
          try{
            await Promise.race([mgr.signOut(),new Promise<void>(resolve=>setTimeout(resolve,1500))]);
            mgr.stop();
            getDB().close();
            // Fetch avoids a navigation race while the browser clears its storage.
            const res=await fetch('/api/clear-device',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
            if(!res.ok)throw Error('Browser storage clearing could not be requested.');
            window.location.replace('/account?device-clear=requested');
          }catch{window.location.replace('/account?device-clear=manual');}
        })();
      }}><label htmlFor="clear-device-confirm">Type CLEAR to confirm</label><input id="clear-device-confirm" value={clearConfirmation} onChange={e=>setClearConfirmation(e.target.value)} autoComplete="off"/><button type="submit" className="btn danger" disabled={busy||clearConfirmation!=='CLEAR'}>Sign out and clear this device</button></form>
      <p className="small muted">If your browser does not support automatic clearing, use its site-data settings. Keep your browser profile private.</p></section>}
      {PUBLIC_MODE&&!signedOut&&<AccountSecurity/>}
      <section className="panel stack">
        <h2>What is stored in the cloud</h2>
        <p className="small muted">Your folders, library order, colours, decks, cards, review history (including typed responses only when you choose to save them in hosted mode, and the question/answer at the time of each new rating), optional hosted knowledge-gap patterns, learning notes, revision timetable, task completion and rescheduled dates, in a database designed to restrict learner access to their own records. Authorised operators may access records for necessary support and security. {PUBLIC_MODE?'External AI and lesson integrations are disabled during this private beta.':'The text you paste to generate cards is sent to your AI provider to make the cards, but is not stored by this app. AI requests are processed by the configured provider; server credentials are not exposed to the browser.'} You sign in with your password; it is handled by Supabase and never stored by this app.</p>
      </section>
    </div>
  );
}
