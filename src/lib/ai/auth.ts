export interface AuthConfig {
  /** 'required' = every AI request must carry a valid login. 'off' = single-user local mode. */
  mode: 'off' | 'required';
  url?: string;
  anonKey?: string;
  fresh?: boolean;
  perMinute: number;
  perDay: number;
}

const int = (v: string | undefined, d: number) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.floor(n) : d; };

/**
 * AI_AUTH=required|off decides explicitly. Without it: required whenever cloud sync (Supabase) is configured,
 * off otherwise (a purely local install, where only you can reach the server).
 */
export function loadAuthConfig(env: Record<string, string | undefined> = process.env): AuthConfig {
  const url = (env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '') || undefined;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || undefined;
  const hosted = env.NEXT_PUBLIC_RETAIN_PUBLIC === '1' || env.VERCEL === '1';
  const mode = hosted ? 'required' : env.AI_AUTH === 'off' ? 'off' : env.AI_AUTH === 'required' ? 'required' : url ? 'required' : 'off';
  return { mode, url, anonKey, fresh: hosted, perMinute: int(env.AI_PER_MINUTE, 10), perDay: int(env.AI_DAILY_LIMIT, 300) };
}

export type AuthResult = { ok: true; userId: string } | { ok: false; status: number; code: string; message: string };
export interface AuthDeps { fetch: typeof fetch; now: () => number }
const realDeps: AuthDeps = { fetch: (...a) => fetch(...a), now: () => Date.now() };

const CACHE_MS = 60_000;
const CACHE_MAX = 500;

/**
 * Checks the caller's Supabase login by asking Supabase who the token belongs to. Fails CLOSED: if the login
 * cannot be checked, the request is refused rather than allowed.
 */
export function makeAuthenticator(cfg: AuthConfig, deps: AuthDeps = realDeps) {
  const cache = new Map<string, { userId: string; exp: number }>();

  return async (req: Request): Promise<AuthResult> => {
    if (cfg.mode === 'off') return { ok: true, userId: 'local' };
    if (!cfg.url || !cfg.anonKey) return { ok: false, status: 500, code: 'misconfigured', message: 'Login is required for AI features but the server is not set up to check logins.' };

    const m = /^Bearer\s+([\w.~+/=-]{20,4096})$/.exec(req.headers.get('authorization') ?? '');
    if (!m) return { ok: false, status: 401, code: 'not_signed_in', message: 'Sign in on the Account page to use AI features.' };
    const token = m[1];

    const hit = cache.get(token);
    if (!cfg.fresh && hit && hit.exp > deps.now()) return { ok: true, userId: hit.userId };

    let res: Response;
    try {
      res = await deps.fetch(`${cfg.url}/auth/v1/user`, { headers: { apikey: cfg.anonKey, Authorization: `Bearer ${token}` }, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000) });
    } catch {
      return { ok: false, status: 503, code: 'auth_unavailable', message: 'Could not check your login right now. Try again shortly.' };
    }
    if (res.status === 401 || res.status === 403) return { ok: false, status: 401, code: 'invalid_token', message: 'Your login is no longer valid. Sign in again.' };
    if (!res.ok) return { ok: false, status: 503, code: 'auth_unavailable', message: 'Could not check your login right now. Try again shortly.' };
    const user = await res.json().catch(() => null) as { id?: unknown } | null;
    if (typeof user?.id !== 'string' || !user.id) return { ok: false, status: 503, code: 'auth_unavailable', message: 'Could not check your login right now. Try again shortly.' };

    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    if (!cfg.fresh) cache.set(token, { userId: user.id, exp: deps.now() + CACHE_MS });
    return { ok: true, userId: user.id };
  };
}
