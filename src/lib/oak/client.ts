import { OakError } from './errors';

export interface OakConfig { apiKey?: string; baseUrl: string; timeoutMs: number; maxRetries: number }
export interface OakDeps { fetch: typeof fetch; sleep: (ms: number) => Promise<void>; now: () => number }
const realDeps: OakDeps = { fetch: (...a) => fetch(...a), sleep: (ms) => new Promise((r) => setTimeout(r, ms)), now: () => Date.now() };

export function loadOakConfig(env: Record<string, string | undefined> = process.env): OakConfig {
  return {
    apiKey: env.OAK_API_KEY?.trim() || undefined,
    baseUrl: (env.OAK_API_BASE_URL || 'https://open-api.thenational.academy/api/v0').replace(/\/+$/, ''),
    timeoutMs: 20_000,
    maxRetries: 2,
  };
}

const CACHE_MS = 6 * 60 * 60_000;
const CACHE_MAX = 400;

/**
 * Server-side client for the Oak Curriculum API. The key is only ever used here, in the Authorization header:
 * it is never returned to the browser, never put in a URL and never included in an error message.
 * Successful answers are cached, because Oak limits each key to about 1,000 requests.
 */
export function createOakClient(cfg: OakConfig, deps: OakDeps = realDeps) {
  const cache = new Map<string, { exp: number; value: unknown }>();

  async function get(path: string): Promise<unknown> {
    if (!cfg.apiKey) throw new OakError('not_configured', 'Oak import is not set up. Add OAK_API_KEY to .env.local and restart the app.');
    const hit = cache.get(path);
    if (hit && hit.exp > deps.now()) return hit.value;

    let last = new OakError('upstream', 'Oak is not responding right now.', true);
    for (let attempt = 0; attempt <= cfg.maxRetries; attempt++) {
      let wait = Math.min(500 * 2 ** attempt, 8_000);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), cfg.timeoutMs);
      try {
        const res = await deps.fetch(`${cfg.baseUrl}${path}`, { headers: { Authorization: `Bearer ${cfg.apiKey}`, Accept: 'application/json' }, signal: ctrl.signal });
        if (res.ok) {
          const value = await res.json().catch(() => { throw new OakError('bad_format', 'Oak returned something that was not valid data.'); });
          if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
          cache.set(path, { exp: deps.now() + CACHE_MS, value });
          return value;
        }
        if (res.status === 401 || res.status === 403) throw new OakError('unauthorised', 'Oak did not accept the API key. Check OAK_API_KEY in .env.local.');
        if (res.status === 404) throw new OakError('not_found', 'Oak does not have that item.');
        if (res.status === 429) {
          const ra = Number(res.headers.get('retry-after'));
          if (Number.isFinite(ra) && ra > 0) wait = Math.min(ra * 1000, 8_000);
          last = new OakError('rate_limited', 'Oak\'s request limit has been reached. Try again later.', true);
        } else if (res.status >= 500) {
          last = new OakError('upstream', `Oak had a problem (${res.status}).`, true);
        } else {
          throw new OakError('rejected', 'Oak could not return that.');
        }
      } catch (e) {
        if (e instanceof OakError) { if (!e.retryable) throw e; last = e; }
        else if (e instanceof Error && e.name === 'AbortError') last = new OakError('timeout', 'Oak took too long to respond.', true);
        else last = new OakError('network', 'Could not reach Oak.', true);
      } finally {
        clearTimeout(timer);
      }
      if (attempt < cfg.maxRetries) await deps.sleep(wait);
    }
    throw last;
  }
  return { get, cacheSize: () => cache.size };
}
export type OakClient = ReturnType<typeof createOakClient>;
