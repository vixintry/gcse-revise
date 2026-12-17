import type { AppDB } from '../db';
import {eraseLocalWrittenAnswers} from '../local-answer-erasure';
import type { PrivacyPurpose,PrivacyChoice } from '../account-privacy';
import { systemClock, type Clock } from '../clock';
import { lastSyncAt, pendingCount, syncOnce, migrateLocalAccount, type SyncReport } from './engine';
import { SyncError, type SupabaseRemote, type SupportKind, type SupportReceipt } from './remote';

export type SyncState = 'unconfigured' | 'signed_out' | 'idle' | 'syncing' | 'offline' | 'error' | 'setup_needed' | 'auth_expired' | 'different_account';
export interface SyncSnapshot { state: SyncState; pending: number; lastSyncAt?: number; email?: string; message?: string; clockOffsetMs?: number }

/** Delay before retry number `failures` (1, 2, 3...): bounded, so a long outage never turns into a retry storm. */
export const backoffMs = (failures: number): number => [5_000, 15_000, 60_000, 300_000][Math.min(Math.max(failures, 1) - 1, 3)];

/** Errors where retrying automatically makes no sense: the person has to do something. */
const NEEDS_PERSON: SyncState[] = ['setup_needed', 'auth_expired', 'different_account', 'signed_out', 'unconfigured'];

export interface Timers { setTimeout: (fn: () => void, ms: number) => unknown; clearTimeout: (h: unknown) => void; now: () => number }
const realTimers: Timers = { setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), now: () => Date.now() };

/**
 * Keeps the local database and the cloud in step in the background. The app never waits for it:
 * revision always works from local data, and this just uploads/downloads whenever it can.
 */
export class SyncManager {
  private snap: SyncSnapshot;
  private listeners = new Set<() => void>();
  private running = false;
  private stopped = false;
  private accountGeneration = 0;
  private again = false;
  private failures = 0;
  private timer: unknown = null;
  private retryTimer: unknown = null;
  private interval: ReturnType<typeof setInterval> | null = null;
  private cleanup: (() => void)[] = [];

  constructor(
    private db: AppDB,
    private remote: SupabaseRemote | null,
    private timers: Timers = realTimers,
    private sync: (db: AppDB, remote: SupabaseRemote) => Promise<SyncReport> = (d, r) => syncOnce(d, r, undefined, systemClock),
    private clock: Clock = systemClock,
  ) {
    this.snap = { state: remote ? (remote.session() ? 'idle' : 'signed_out') : 'unconfigured', pending: 0, email: remote?.session()?.user.email };
  }

  // ---- store interface for React ----
  subscribe = (l: () => void) => { this.listeners.add(l); return () => void this.listeners.delete(l); };
  getSnapshot = (): SyncSnapshot => this.snap;
  private set(patch: Partial<SyncSnapshot>) { this.snap = { ...this.snap, ...patch }; this.listeners.forEach((l) => l()); }

  get accountId() { return this.remote?.session()?.user.id; }
  get configured() { return this.remote !== null; }

  // ---- lifecycle ----
  start(): void {
    this.stopped=false;
    void this.refreshPending().then(async () => {
      const saved = (await this.db.meta.get('clockOffset').catch(() => undefined))?.value;
      if (typeof saved === 'number') this.clock.setOffset(saved);
      this.set({ lastSyncAt: await lastSyncAt(this.db), clockOffsetMs: this.clock.offset() });
    });
    if (this.remote?.session()) this.requestSync(500);
    if (typeof window === 'undefined') return;
    const onOnline = () => this.requestSync(0);
    const onVisible = () => { if (document.visibilityState === 'visible') this.requestSync(500); };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    this.cleanup.push(() => window.removeEventListener('online', onOnline), () => document.removeEventListener('visibilitychange', onVisible));
    this.interval = setInterval(() => void this.tick(), 10_000);
  }

  stop(): void {
    this.stopped=true;this.accountGeneration++;this.again=false;
    if (this.interval) clearInterval(this.interval);
    this.interval=null;
    this.cleanup.forEach((f) => f());
    this.cleanup = [];
    if (this.timer) this.timers.clearTimeout(this.timer);
    if (this.retryTimer) this.timers.clearTimeout(this.retryTimer);
    this.timer=null;this.retryTimer=null;
  }

  /** Every 10s: update the unsynced count, and sync if there is something to send or it has been a minute. */
  async tick(): Promise<void> {
    await this.refreshPending();
    if (this.stopped || !this.remote?.session() || this.running || this.retryTimer || NEEDS_PERSON.includes(this.snap.state)) return;
    if (this.snap.pending > 0 || this.timers.now() - (this.snap.lastSyncAt ?? 0) > 60_000) this.requestSync(0);
  }

  async refreshPending(): Promise<void> {
    if(this.stopped)return;
    try { const pending=await pendingCount(this.db);if(!this.stopped)this.set({ pending }); } catch { /* database closed: ignore */ }
  }

  requestSync(delayMs = 1500): void {
    if(this.stopped)return;
    if (this.timer) this.timers.clearTimeout(this.timer);
    this.timer = this.timers.setTimeout(() => { this.timer = null; void this.syncNow(); }, delayMs);
  }

  /** Run one sync now. Never throws: problems are reported through the snapshot. */
  async syncNow(): Promise<void> {
    if (this.stopped||!this.remote) return;
    if (this.running) { this.again = true; return; }
    if (!this.remote.session()) { this.set({ state: 'signed_out', email: undefined }); return; }
    if (this.retryTimer) { this.timers.clearTimeout(this.retryTimer); this.retryTimer = null; }
    this.running = true;
    const generation = this.accountGeneration;
    this.set({ state: 'syncing', message: undefined, email: this.remote.session()?.user.email });
    try {
      await this.sync(this.db, this.remote);
      const syncedAt = await lastSyncAt(this.db);
      if (generation !== this.accountGeneration || !this.remote.session()) return;
      this.failures = 0;
      this.set({ state: 'idle', message: undefined, lastSyncAt: syncedAt, clockOffsetMs: this.clock.offset() });
    } catch (e) {
      if (generation === this.accountGeneration) this.fail(e instanceof SyncError ? e : new SyncError('server', 'Something went wrong while syncing.', true));
    } finally {
      this.running = false;
      await this.refreshPending();
      if (!this.stopped&&this.again) { this.again = false; this.requestSync(0); }
    }
  }

  private fail(err: SyncError): void {
    const state: SyncState = err.code === 'offline' ? 'offline'
      : err.code === 'setup_needed' ? 'setup_needed'
      : err.code === 'different_account' ? 'different_account'
      : err.code === 'auth_expired' || err.code === 'not_signed_in' ? 'auth_expired'
      : 'error';
    this.set({ state, message: err.message });
    if (err.retryable) {
      this.failures++;
      this.retryTimer = this.timers.setTimeout(() => { this.retryTimer = null; void this.syncNow(); }, backoffMs(this.failures));
    }
  }

  // ---- explicit account migration ----
  get projectHost(): string | undefined { return this.remote?.projectHost; }

  async migrateToCurrentAccount(expectedHost: string, expectedEmail: string): Promise<void> {
    const remote = this.remote;
    if (!remote || this.running || this.snap.state !== 'different_account') throw new Error('Migration is not available right now. Click Sync now first.');
    if (remote.projectHost !== expectedHost) throw new Error('The project does not match. Check your new project URL.');
    this.running = true;
    try {
      const user = await remote.verifiedUser();
      if (user.email.toLowerCase() !== expectedEmail.trim().toLowerCase()) throw new Error('The signed-in email does not match. No data was moved.');
      await migrateLocalAccount(this.db, remote, user.id);
      this.clock.setOffset(0);
      this.set({ state: 'idle', message: undefined, lastSyncAt: undefined, clockOffsetMs: 0 });
      await this.refreshPending();
    } finally { this.running = false; }
    await this.syncNow();
  }

  async eraseWrittenAnswers(){
    if(!this.remote||!this.accountId||this.running||this.snap.state!=='idle')throw Error('Complete cloud sync first.');
    const owner=this.accountId,generation=this.accountGeneration;
    const count=await this.remote.eraseWrittenAnswers();
    const current=()=>this.accountId===owner&&this.accountGeneration===generation;
    if(!current())throw Error('Account changed.');
    const localCount=await eraseLocalWrittenAnswers(this.db,owner,current);
    await this.syncNow();
    return {count,localCount,synced:current()&&!this.running&&this.snap.state==='idle'};
  }

  async exportAccountData(){
    if(!this.remote||!this.accountId||this.snap.state==='different_account')throw Error('Sign in first.');
    const owner=this.accountId,generation=this.accountGeneration;
    const data=await this.remote.exportAccountData();
    if(this.accountId!==owner||this.accountGeneration!==generation)throw Error('Account changed.');
    return data;
  }

  async privacyChoices(){
    if(!this.remote||!this.accountId||this.snap.state==='different_account')throw new Error('Sign in first.');
    return this.remote.privacyChoices();
  }
  async setPrivacyChoice(purpose:PrivacyPurpose,choice:PrivacyChoice){
    if(!this.remote||!this.accountId||this.snap.state==='different_account')throw new Error('Sign in first.');
    await this.remote.setPrivacyChoice(purpose,choice);
  }

  async termsStatus(){
    if(!this.remote||!this.accountId)throw new Error('Sign in first.');
    return this.remote.termsStatus();
  }
  async acceptTerms(version:string){
    if(!this.remote||!this.accountId)throw new Error('Sign in first.');
    await this.remote.acceptTerms(version);
  }

  async supportReceipts():Promise<SupportReceipt[]>{
    if(!this.remote||!this.accountId||this.snap.state==='different_account')throw new Error('Sign in first.');
    const owner=this.accountId;
    const receipts=await this.remote.supportReceipts();
    if(this.accountId!==owner)throw new Error('Account changed.');
    return receipts;
  }

  async submitSupport(kind:SupportKind, message:string):Promise<void> {
    if (!this.remote || !this.accountId || this.snap.state==='different_account') throw new Error('Sign in first.');
    await this.remote.verifiedUser();
    await this.remote.submitSupport(kind,message);
  }

  async revokeOtherSessions():Promise<void>{
    if(!this.remote||!this.accountId)throw new Error('Sign in first.');
    await this.remote.revokeOtherSessions();
  }
  async changePassword(current:string,next:string):Promise<{revoked:boolean}>{
    if(!this.remote||!this.accountId)throw new Error('Sign in first.');
    return this.remote.changePassword(current,next);
  }

  // ---- account ----
  async signIn(email: string, password: string): Promise<void> {
    if (!this.remote) throw new SyncError('rejected', 'Cloud sync is not configured.');
    await this.remote.signIn(email.trim(), password);
    this.accountGeneration++;
    this.failures = 0;
    this.set({ state: 'idle', email: email.trim(), message: undefined });
    await this.syncNow();
  }

  /** Returns true if the person must confirm their email before signing in. */
  async signUp(email: string, password: string): Promise<boolean> {
    if (!this.remote) throw new SyncError('rejected', 'Cloud sync is not configured.');
    const { needsConfirmation } = await this.remote.signUp(email.trim(), password);
    if (!needsConfirmation) { this.accountGeneration++; this.set({ state: 'idle', email: email.trim(), message: undefined }); await this.syncNow(); }
    return needsConfirmation;
  }

  /** Signs out. Data stays on this device; it just stops syncing. */
  async signOut(): Promise<void> {
    if (!this.remote) return;
    this.accountGeneration++;
    this.again = false;
    if (this.timer) { this.timers.clearTimeout(this.timer); this.timer = null; }
    const logout = this.remote.signOut();
    if (this.retryTimer) { this.timers.clearTimeout(this.retryTimer); this.retryTimer = null; }
    this.set({ state: 'signed_out', email: undefined, message: undefined });
    await logout;
  }
}
