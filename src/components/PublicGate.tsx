'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDB } from '@/lib/db';
import { PUBLIC_MODE } from '@/lib/public-mode';
import { TERMS_ENABLED } from '@/lib/terms';
import { TermsGate } from './TermsGate';
import { useSync } from './SyncProvider';

function Welcome() {
  return <div className="stack">
    <section className="panel retain-hero stack">
      <span className="badge">Invite-only beta</span>
      <h1>Revision that remembers how you learn.</h1>
      <p>Retain combines active recall, spaced repetition and a personal revision planner. Build your own flashcards, revise at your pace and see which topics need attention.</p>
      <div className="row"><Link className="btn primary" href="/account">Sign in to your invited account</Link><Link href="/privacy">Privacy and data</Link></div>
      <p className="small muted">Use your own browser profile. The beta is not a guarantee of exam results; AI features may be unavailable.</p>
    </section>
    <div className="grid cols-2">
      {[
        ['Study smarter', 'Spaced repetition and short learning batches.'],
        ['See your progress', 'Individual attempts and occasional recall checks.'],
        ['Organise your subjects', 'Create decks or import your own notes and question tables.'],
        ['Plan your revision', 'Choose your topics and available study days.'],
      ].map(([title, description])=><section className="panel" key={title}><h2>{title}</h2><p>{description}</p></section>)}
    </div>
  </div>;
}

function HostedGate({children}:{children:React.ReactNode}) {
  const path=usePathname();
  const {mgr,snap}=useSync();
  const local=useLiveQuery(async()=>({owner:(await getDB().meta.get('userId'))?.value,last:(await getDB().meta.get('lastSyncAt'))?.value}),[]);
  if(path==='/privacy'||path==='/terms'||path==='/account/recovery')return children;
  if(!mgr||!local)return <section className="panel"><h1>Opening Retain</h1><p>Checking local storage. If this does not load, enable browser storage and reload.</p></section>;
  if(!mgr.configured)return <section className="panel"><h1>Beta unavailable</h1><p>Cloud setup is not complete.</p></section>;
  if(snap.state==='signed_out'||snap.state==='auth_expired'||!mgr.accountId){
    return path==='/account'?children:<Welcome/>;
  }
  if(snap.state==='different_account'||(local.owner&&local.owner!==mgr.accountId)){
    return <section className="panel stack"><h1>Different account</h1><p>{snap.state==='different_account'&&snap.message?snap.message:'This browser profile contains study data that is not verified as belonging to your account. Retain will not show or transfer it. Sign out and use a separate browser profile.'}</p><button className="btn" onClick={()=>void mgr.signOut()}>Sign out</button></section>;
  }
  if(local.owner!==mgr.accountId||!local.last){
    return <section className="panel stack"><h1>Preparing your library</h1><p>Complete the first cloud sync before opening your study data.</p>{snap.message&&<p role="alert">{snap.message}</p>}<div className="row"><button className="btn" disabled={snap.state==='syncing'} onClick={()=>void mgr.syncNow()}>Retry sync</button><button className="btn" onClick={()=>void mgr.signOut()}>Sign out</button></div></section>;
  }
  // Do not hold data access, privacy settings, export or account help hostage to terms acceptance.
  const exempt=['/account','/support','/backup','/privacy/settings','/terms'];
  return TERMS_ENABLED&&!exempt.includes(path)?<TermsGate>{children}</TermsGate>:children;
}

export function PublicGate({children}:{children:React.ReactNode}) {
  return PUBLIC_MODE?<HostedGate>{children}</HostedGate>:children;
}
