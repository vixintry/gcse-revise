'use client';
import Link from 'next/link';
import { createContext, useContext, useEffect, useState, useSyncExternalStore } from 'react';
import { PUBLIC_MODE } from '@/lib/public-mode';
import { getDB } from '@/lib/db';
import { SyncManager, type SyncSnapshot } from '@/lib/sync/manager';
import { SupabaseRemote } from '@/lib/sync/remote';
import { setTokenProvider } from '@/lib/aiClient';
import { setPrivacyReader } from '@/lib/account-privacy';
import { hostedSessionStorage, LOGOUT_KEY, SESSION_KEY } from '@/lib/hosted-session-storage';

const Ctx = createContext<SyncManager | null>(null);
const NONE: SyncSnapshot = { state: 'unconfigured', pending: 0 };
const noopSubscribe = () => () => {};

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const [mgr, setMgr] = useState<SyncManager | null>(null);
  useEffect(() => {
    let m: SyncManager | null = null;
    let cancelled = false;
    const initialise = async () => { try {
      const db = getDB();
      const owner = PUBLIC_MODE ? (await db.meta.get('userId'))?.value : undefined;
      if (cancelled) return;
      // NEXT_PUBLIC_ values are public by design: they are protected by row-level security in the database, not by secrecy.
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      const remote = url && key ? new SupabaseRemote({ url, anonKey: key, storage: PUBLIC_MODE ? hostedSessionStorage(window.sessionStorage,window.localStorage) : window.localStorage, lockAccount: PUBLIC_MODE, ownerId: typeof owner === 'string' ? owner : undefined }) : null;
      // AI calls carry the signed-in user's login so the server can check who is asking
      setTokenProvider(remote ? () => remote.accessToken() : null);
      m = new SyncManager(db, remote);
      const manager=m;
      if(PUBLIC_MODE)setPrivacyReader(()=>manager.privacyChoices());
      m.start();
      setMgr(m);
    } catch { /* no IndexedDB: show the public gate's setup message */ } };
    void initialise();
    const onStorage = (event: StorageEvent) => {
      if(!PUBLIC_MODE||event.storageArea!==window.localStorage)return;
      if(event.key===LOGOUT_KEY||event.key===null){
        window.sessionStorage.removeItem(SESSION_KEY);
        m?.stop();
        setTokenProvider(null);setPrivacyReader(null);
        window.location.reload();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => { cancelled = true; window.removeEventListener('storage', onStorage); m?.stop(); setTokenProvider(null); if(PUBLIC_MODE)setPrivacyReader(null); };
  }, []);
  return <Ctx.Provider value={mgr}>{children}</Ctx.Provider>;
}

export function useSync() {
  const mgr = useContext(Ctx);
  const snap = useSyncExternalStore(mgr ? mgr.subscribe : noopSubscribe, mgr ? mgr.getSnapshot : () => NONE, () => NONE);
  return { mgr, snap };
}

/** Small status pill in the top bar: always says whether your work is only on this device or also in the cloud. */
export function SyncBadge() {
  const { snap } = useSync();
  const n = snap.pending;
  const [label, warn]: [string, boolean] =
    snap.state === 'unconfigured' ? ['This device only', false]
    : snap.state === 'signed_out' ? ['Not signed in', false]
    : snap.state === 'syncing' ? ['Syncing…', false]
    : snap.state === 'offline' ? [`Offline · ${n} waiting`, true]
    : snap.state === 'setup_needed' ? ['Cloud setup needed', true]
    : snap.state === 'auth_expired' ? ['Sign in again', true]
    : snap.state === 'different_account' ? ['Different account', true]
    : snap.state === 'error' ? ['Sync problem', true]
    : n > 0 ? [`${n} not in cloud yet`, true] : ['✓ In the cloud', false];
  return <Link href="/account" className={`badge ${warn ? 'warn' : ''}`} title={snap.message ?? 'Cloud sync'}>{label}</Link>;
}
