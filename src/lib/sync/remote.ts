import type { SyncTable } from '../db';
import {parseAccountExport} from '../account-export';
import { validNewPassword } from '../account-recovery';
import { parseTermsVersion, hasAcceptedVersion, type TermsVersion } from '../terms';
import { parsePrivacyChoices,validPrivacyChoice,type PrivacyChoices,type PrivacyPurpose,type PrivacyChoice } from '../account-privacy';

export type SyncErrorCode = 'not_signed_in' | 'offline' | 'auth_expired' | 'rate_limited' | 'server' | 'setup_needed' | 'different_account' | 'rejected';

export class SyncError extends Error {
  constructor(public code: SyncErrorCode, message: string, public retryable = false) {
    super(message);
    this.name = 'SyncError';
  }
}

export interface RemoteRow { id: string; updated_at: number; deleted_at: number | null; data: Record<string, any>; server_updated_at: string }
export interface PushRow { id: string; updated_at: number; deleted_at: number | null; data: Record<string, any> }

/** What the sync engine needs from the cloud. The real one talks to Supabase; tests use an in-memory fake. */
export interface Remote {
  /** Hosted profiles must never silently adopt study data without a known owner. */
  readonly requireEmptyUnbound?: boolean;
  userId(): Promise<string>;
  pull(table: SyncTable, since: string | null, offset: number, limit: number): Promise<RemoteRow[]>;
  push(table: SyncTable, rows: PushRow[], mode: 'merge' | 'ignore'): Promise<void>;
  /** server time minus this device's clock, in ms (optional: older database setups do not have it) */
  clockOffsetMs?(): Promise<number>;
}

export type SupportKind='feedback'|'deletion'|'privacy_rights'|'privacy_complaint';
export interface SupportReceipt {kind:SupportKind;request_day:string;created_at:string;status:'received'|'acknowledged'|'closed';acknowledged_at:string|null;resolved_at:string|null}
export interface Session { access_token: string; refresh_token: string; expires_at: number; user: { id: string; email?: string } }
export interface KV { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; generation?(): string }

const SESSION_KEY = 'retain.session';

export class SupabaseRemote implements Remote {
  private pinnedOwner?: string;
  private sessionEpoch = 0;
  private refreshing: {token:string;task:Promise<Session>}|null=null;
  constructor(private cfg: { url: string; anonKey: string; storage: KV; fetch?: typeof fetch; now?: () => number; lockAccount?: boolean; ownerId?: string }) {
    this.pinnedOwner = cfg.ownerId;
    this.cfg.url = cfg.url.replace(/\/+$/, '');
  }

  private now = () => (this.cfg.now ?? Date.now)();
  private doFetch = (url: string, init: RequestInit) => (this.cfg.fetch ?? ((u: string, i: RequestInit) => fetch(u, i)))(url, init);

  // ---------- session ----------
  session(): Session | null {
    try {
      const raw = this.cfg.storage.getItem(SESSION_KEY);
      const session = raw ? (JSON.parse(raw) as Session) : null;
      if (this.cfg.lockAccount && session) {
        if (!session.user?.id || (this.pinnedOwner && this.pinnedOwner !== session.user.id)) return null;
        this.pinnedOwner ??= session.user.id;
      }
      return session;
    } catch { return null; }
  }
  private save(s: Session) {
    if (this.cfg.lockAccount) {
      if (this.pinnedOwner && this.pinnedOwner !== s.user.id) throw new SyncError('different_account', 'This browser profile belongs to a different Retain account. Use a separate browser profile.');
      this.pinnedOwner = s.user.id;
    }
    this.cfg.storage.setItem(SESSION_KEY, JSON.stringify(s));
  }
  private clear() { this.sessionEpoch++; this.cfg.storage.removeItem(SESSION_KEY); }
  private stamp(){return {epoch:this.sessionEpoch,generation:this.cfg.storage.generation?.()};}
  private unchanged(stamp:{epoch:number;generation?:string}){return stamp.epoch===this.sessionEpoch&&stamp.generation===this.cfg.storage.generation?.();}
  /** Reject a late response after this tab or another tab signed out. */
  private assertCurrent(stamp:{epoch:number;generation?:string},owner?:string){
    if(this.cfg.lockAccount&&(!this.unchanged(stamp)||(owner!==undefined&&this.session()?.user.id!==owner)))throw new SyncError('auth_expired','Your login changed. Sign in again.');
  }

  private toSession(d: any): Session {
    if (typeof d?.access_token!=='string'||!d.access_token||typeof d?.refresh_token!=='string'||!d.refresh_token||typeof d?.user?.id!=='string'||!d.user.id) throw new SyncError('rejected', 'Unexpected response from the sign-in service.');
    return {
      access_token: d.access_token, refresh_token: d.refresh_token,
      expires_at: d.expires_at ?? Math.floor(this.now() / 1000) + (d.expires_in ?? 3600),
      user: { id: d.user.id, email: d.user.email },
    };
  }

  async signUp(email: string, password: string): Promise<{ needsConfirmation: boolean }> {
    const res = await this.request('/auth/v1/signup', { method: 'POST', body: JSON.stringify({ email, password }) }, false);
    const data = await res.json().catch(() => null);
    if (data?.access_token) { this.save(this.toSession(data)); return { needsConfirmation: false }; }
    return { needsConfirmation: true };
  }

  async signIn(email: string, password: string): Promise<Session> {
    const stamp=this.stamp();
    const prior = this.cfg.storage.getItem(SESSION_KEY);
    const res = await this.request('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password }) }, false);
    const s = this.toSession(await res.json().catch(() => null));
    if (this.cfg.lockAccount && (!this.unchanged(stamp) || prior !== this.cfg.storage.getItem(SESSION_KEY))) throw new SyncError('auth_expired', 'Your login changed. Sign in again.');
    this.save(s);
    return s;
  }

  async signOut(): Promise<void> {
    const s = this.session();
    this.clear(); // local sign-out always succeeds, even offline
    if (s) await this.doFetch(`${this.cfg.url}/auth/v1/logout${this.cfg.lockAccount?'?scope=local':''}`, { method: 'POST', cache: 'no-store', redirect: 'error', headers: { apikey: this.cfg.anonKey, Authorization: `Bearer ${s.access_token}` } }).catch(() => {});
  }

  private refresh(s:Session):Promise<Session>{
    if(this.refreshing?.token===s.refresh_token)return this.refreshing.task;
    const task=this.refreshOnce(s);
    this.refreshing={token:s.refresh_token,task};
    const cleanup=()=>{if(this.refreshing?.task===task)this.refreshing=null;};
    void task.then(cleanup,cleanup);
    return task;
  }

  private async refreshOnce(s: Session): Promise<Session> {
    const stamp=this.stamp();
    let res: Response;
    try {
      res = await this.request('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: s.refresh_token }) }, false);
    } catch (e) {
      this.assertCurrent(stamp,s.user.id);
      if (e instanceof SyncError && e.code === 'rejected') {
        const current = this.session();
        if (this.cfg.lockAccount && current && current.user.id === s.user.id && current.refresh_token !== s.refresh_token) return current;
        if (!this.cfg.lockAccount || current?.refresh_token === s.refresh_token) this.clear();
        throw new SyncError('auth_expired', 'Your login expired. Sign in again.');
      }
      throw e;
    }
    const next = this.toSession(await res.json().catch(() => null));
    this.assertCurrent(stamp,s.user.id);
    if (this.cfg.lockAccount && this.session()?.refresh_token !== s.refresh_token) {
      // Never resurrect a session after sign-out or overwrite a newer refresh in another tab.
      const current=this.session();
      if(current&&current.user.id===s.user.id)return current;
      throw new SyncError('auth_expired','Your login changed. Sign in again.');
    }
    this.save(next);
    return next;
  }

  private async validSession(): Promise<Session> {
    const s = this.session();
    if (!s) throw new SyncError('not_signed_in', 'Sign in to sync.');
    return s.expires_at - this.now() / 1000 < 60 ? this.refresh(s) : s;
  }

  async userId(): Promise<string> { return (await this.validSession()).user.id; }

  get requireEmptyUnbound(): boolean { return this.cfg.lockAccount === true; }

  get projectHost(): string { return new URL(this.cfg.url).hostname; }

  /** Verify the session against the configured project, not the cached browser user. */
  async verifiedUser(): Promise<{ id: string; email: string }> {
    const res = await this.request('/auth/v1/user', { method: 'GET' }, true);
    const u = await res.json();
    if (typeof u?.id !== 'string' || typeof u?.email !== 'string' || u.id !== this.session()?.user.id) {
      throw new SyncError('rejected', 'Could not verify this account. Sign out and sign into the intended project again.');
    }
    return { id: u.id, email: u.email };
  }

  /** A valid access token for calling this app's own server (AI features), or null when signed out. */
  async accessToken(): Promise<string | null> {
    try { return (await this.validSession()).access_token; } catch { return null; }
  }

  /** How far this device's clock is from the cloud's (server minus device). Needs migration 0002. */
  async clockOffsetMs(): Promise<number> {
    const t0 = this.now();
    const res = await this.request('/rest/v1/rpc/server_time', { method: 'POST', body: '{}' }, true);
    const t1 = this.now();
    const server = Number(await res.json().catch(() => NaN));
    if (!Number.isFinite(server)) throw new SyncError('server', 'Unexpected response from the cloud.', true);
    return server - (t0 + t1) / 2;
  }

  // ---------- HTTP ----------
  /** One request with consistent error mapping. `auth` adds the signed-in user's token and retries once after a refresh. */
  private async request(path: string, init: RequestInit, auth: boolean, retried = false): Promise<Response> {
    const headers: Record<string, string> = { apikey: this.cfg.anonKey, 'Content-Type': 'application/json', ...(init.headers as Record<string, string> | undefined) };
    const stamp=this.stamp();
    const sentSession = auth ? await this.validSession() : undefined;
    if(sentSession)this.assertCurrent(stamp,sentSession.user.id);
    if (sentSession) headers.Authorization = `Bearer ${sentSession.access_token}`;
    let res: Response;
    try {
      res = await this.doFetch(`${this.cfg.url}${path}`, { ...init, headers, cache: 'no-store', redirect: 'error', credentials:'omit', referrerPolicy:'no-referrer', signal:init.signal??AbortSignal.timeout(20000) });
    } catch {
      throw new SyncError('offline', 'Could not reach the cloud. Your changes are saved on this device.', true);
    }
    if(sentSession)this.assertCurrent(stamp,sentSession.user.id);
    if (res.ok) return res;
    if (res.status === 401 && auth) {
      const s = this.session();
      if (this.cfg.lockAccount && (!s || s.user.id !== sentSession?.user.id)) throw new SyncError('auth_expired', 'Your login changed. Sign in again.');
      if (retried) {
        if (!this.cfg.lockAccount || s?.access_token === sentSession?.access_token) this.clear();
        throw new SyncError('auth_expired', 'Your login expired. Sign in again.');
      }
      if (this.cfg.lockAccount && s?.access_token !== sentSession?.access_token) return this.request(path, init, auth, true);
      if (s) await this.refresh(s);
      return this.request(path, init, auth, true);
    }
    const body = await res.json().catch(() => null);
    const msg: string = body?.message ?? body?.msg ?? body?.error_description ?? body?.error ?? `Request failed (${res.status})`;
    if (res.status === 429) throw new SyncError('rate_limited', 'The cloud is rate limiting requests. Retrying shortly.', true);
    if (res.status >= 500) throw new SyncError('server', 'The cloud had a problem. Retrying shortly.', true);
    if (path.startsWith('/rest/') && (res.status === 404 || body?.code === 'PGRST205' || body?.code === '42P01')) throw new SyncError('setup_needed', `Cloud setup error: ${new URL(this.cfg.url).hostname} · ${path.split('?')[0]} · HTTP ${res.status}${typeof body?.code === 'string' && /^[A-Z0-9_]{1,20}$/.test(body.code) ? ` (${body.code})` : ''}. Check that this is your intended project, that the SQL migrations were applied, and that the endpoint is available to authenticated users.`);
    throw new SyncError('rejected', this.cfg.lockAccount ? (path.startsWith('/auth/')?'Could not complete the account request. Check your credentials or contact support.':'The cloud rejected the request. Check your connection or contact support.') : msg);
  }

  /** Revoke other refresh sessions without clearing this device's current session. */
  async revokeOtherSessions():Promise<void>{
    await this.request('/auth/v1/logout?scope=others',{method:'POST'},true);
  }

  /** Provider verifies current password; never store either password or replace the local session. */
  async changePassword(current:string,next:string):Promise<{revoked:boolean}>{
    if(!current||!validNewPassword(next)||current===next)throw new SyncError('rejected','Choose a different new password of at least 12 characters (maximum 72 UTF-8 bytes).');
    await this.verifiedUser();
    await this.request('/auth/v1/user',{method:'PUT',body:JSON.stringify({current_password:current,password:next})},true);
    try{await this.revokeOtherSessions();return {revoked:true};}catch{return {revoked:false};}
  }

  async submitSupport(kind: SupportKind, message: string): Promise<void> {
    await this.request('/rest/v1/retain_support', {method:'POST',headers:{Prefer:'return=minimal'},body:JSON.stringify({kind,message})}, true);
  }

  async supportReceipts():Promise<SupportReceipt[]>{
    const res=await this.request('/rest/v1/retain_support?select=kind,request_day,created_at,status,acknowledged_at,resolved_at&order=created_at.desc&limit=50',{method:'GET'},true);
    const rows:unknown=await res.json();
    if(!Array.isArray(rows))throw new Error('Could not load request receipts.');
    return rows as SupportReceipt[];
  }

  async termsStatus():Promise<{terms:TermsVersion;accepted:boolean}>{
    const owner=await this.userId();
    const res=await this.request('/rest/v1/retain_terms_versions?select=version,body,published_at&active=eq.true', {method:'GET'},true);
    const terms=parseTermsVersion(await res.json());
    if(!terms)throw new Error('Approved service terms are not available.');
    const q=new URLSearchParams({select:'version,accepted_at',version:'eq.'+terms.version});
    const receipt=await this.request('/rest/v1/retain_terms_acceptances?'+q,{method:'GET'},true);
    const accepted=hasAcceptedVersion(await receipt.json(),terms.version);
    if(this.session()?.user.id!==owner)throw new Error('Account changed.');
    return {terms,accepted};
  }

  async acceptTerms(version:string):Promise<void>{
    if(!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(version))throw new Error('Invalid version.');
    await this.request('/rest/v1/retain_terms_acceptances?on_conflict=user_id,version',{
      method:'POST',headers:{Prefer:'resolution=ignore-duplicates,return=minimal'},body:JSON.stringify({version})
    },true);
  }

  /** Read current account choices; never use browser-local opt-ins as cloud permission. */
  async privacyChoices():Promise<PrivacyChoices>{
    const owner=await this.userId(),epoch=this.sessionEpoch;
    const res=await this.request('/rest/v1/retain_privacy_preferences?select=purpose,choice,updated_at',{method:'GET',signal:AbortSignal.timeout(2000)},true);
    const choices=parsePrivacyChoices(await res.json());
    if(!choices||this.session()?.user.id!==owner||this.sessionEpoch!==epoch)throw new Error('Could not verify account privacy settings.');
    return choices;
  }
  async setPrivacyChoice(purpose:PrivacyPurpose,choice:PrivacyChoice):Promise<void>{
    if(!validPrivacyChoice(purpose,choice))throw new Error('Invalid privacy setting.');
    const owner=await this.userId(),epoch=this.sessionEpoch;
    await this.request('/rest/v1/rpc/retain_set_privacy_choice',{method:'POST',signal:AbortSignal.timeout(10000),body:JSON.stringify({p_purpose:purpose,p_choice:choice})},true);
    if(this.session()?.user.id!==owner||this.sessionEpoch!==epoch)throw new Error('Account changed.');
  }

  async eraseWrittenAnswers():Promise<number>{
    const owner=await this.userId(),epoch=this.sessionEpoch;
    const res=await this.request('/rest/v1/rpc/retain_erase_written_answers',{method:'POST',body:'{}',signal:AbortSignal.timeout(30000)},true);
    const count=await res.json();
    if(this.session()?.user.id!==owner||this.sessionEpoch!==epoch||!Number.isSafeInteger(count)||count<0)throw Error('Could not verify erasure.');
    return count;
  }

  async exportAccountData(){
    const epoch=this.sessionEpoch;
    const account=await this.verifiedUser();
    const res=await this.request('/rest/v1/rpc/retain_export_my_data',{method:'POST',signal:AbortSignal.timeout(30000),body:'{}'},true);
    const cloud=parseAccountExport(await res.json(),account.id);
    if(this.session()?.user.id!==account.id||this.sessionEpoch!==epoch)throw Error('Account changed. No data was exported.');
    return {account,cloud};
  }

  // ---------- data ----------
  async pull(table: SyncTable, since: string | null, offset: number, limit: number): Promise<RemoteRow[]> {
    const q = new URLSearchParams({ select: 'id,updated_at,deleted_at,data,server_updated_at', order: 'server_updated_at.asc,id.asc', limit: String(limit), offset: String(offset) });
    if (since) q.set('server_updated_at', `gte.${since}`);
    const res = await this.request(`/rest/v1/${table}?${q}`, { method: 'GET' }, true);
    const stamp=this.stamp(),owner=this.session()?.user.id;
    const rows = await res.json().catch(() => null);
    this.assertCurrent(stamp,owner);
    if (!Array.isArray(rows)) throw new SyncError('server', 'Unexpected response from the cloud.', true);
    return rows as RemoteRow[];
  }

  async push(table: SyncTable, rows: PushRow[], mode: 'merge' | 'ignore'): Promise<void> {
    if (!rows.length) return;
    const user_id = await this.userId();
    await this.request(`/rest/v1/${table}?on_conflict=user_id,id`, {
      method: 'POST',
      headers: { Prefer: `resolution=${mode === 'merge' ? 'merge' : 'ignore'}-duplicates,return=minimal` },
      body: JSON.stringify(rows.map((r) => ({ user_id, ...r }))),
    }, true);
  }
}
