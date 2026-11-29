import { describe, expect, it, vi } from 'vitest';
import { loadAuthConfig, makeAuthenticator, type AuthConfig } from '@/lib/ai/auth';
import { createGuard } from '@/lib/ai/http';

const URL_ = 'https://proj.supabase.co';
const TOKEN = 'eyJhbGciOiJIUzI1NiJ9.payload.signature';
const required: AuthConfig = { mode: 'required', url: URL_, anonKey: 'anon', perMinute: 10, perDay: 300 };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const req = (headers: Record<string, string> = {}, body = '{"a":1}', ip?: string) =>
  new Request('http://localhost/api/generate', { method: 'POST', headers: { ...(ip ? { 'x-forwarded-for': ip } : {}), ...headers }, body });
const bearer = (t = TOKEN) => ({ authorization: `Bearer ${t}` });

function setup(respond: (url: string) => Response | Promise<Response> = () => json({ id: 'user-1' }), cfg = required) {
  let now = 1_000_000;
  const fetchMock = vi.fn(async (u: string, _i?: RequestInit) => respond(String(u)));
  const deps = { fetch: fetchMock as unknown as typeof fetch, now: () => now };
  return { fetchMock, deps, authenticate: makeAuthenticator(cfg, deps), advance: (ms: number) => { now += ms; }, cfg };
}

describe('configuration', () => {
  it('local installs are open; once cloud sync is configured logins are required', () => {
    expect(loadAuthConfig({}).mode).toBe('off');
    expect(loadAuthConfig({ NEXT_PUBLIC_SUPABASE_URL: URL_ + '/', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'k' })).toMatchObject({ mode: 'required', url: URL_, anonKey: 'k' });
  });
  it('AI_AUTH overrides the default either way', () => {
    expect(loadAuthConfig({ AI_AUTH: 'required' }).mode).toBe('required');
    expect(loadAuthConfig({ AI_AUTH: 'off', NEXT_PUBLIC_SUPABASE_URL: URL_ }).mode).toBe('off');
  });
  it('limits have safe defaults and ignore nonsense', () => {
    expect(loadAuthConfig({})).toMatchObject({ perMinute: 10, perDay: 300 });
    expect(loadAuthConfig({ AI_PER_MINUTE: '3', AI_DAILY_LIMIT: '50' })).toMatchObject({ perMinute: 3, perDay: 50 });
    expect(loadAuthConfig({ AI_PER_MINUTE: 'lots', AI_DAILY_LIMIT: '-5' })).toMatchObject({ perMinute: 10, perDay: 300 });
  });
});

describe('login check', () => {
  it('local mode lets requests through as the local user', async () => {
    const { authenticate, fetchMock } = setup(undefined, { ...required, mode: 'off' });
    expect(await authenticate(req())).toEqual({ ok: true, userId: 'local' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('no token, or a malformed one: refused without contacting Supabase', async () => {
    const { authenticate, fetchMock } = setup();
    for (const h of [{}, { authorization: 'Bearer' }, { authorization: 'Bearer short' }, { authorization: `Basic ${TOKEN}` }, { authorization: `Bearer ${'a'.repeat(5000)}` }] as Record<string, string>[]) {
      expect(await authenticate(req(h))).toMatchObject({ ok: false, status: 401, code: 'not_signed_in' });
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a valid login is accepted, and Supabase is asked who the token belongs to', async () => {
    const { authenticate, fetchMock } = setup();
    expect(await authenticate(req(bearer()))).toEqual({ ok: true, userId: 'user-1' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${URL_}/auth/v1/user`);
    expect(init.headers).toMatchObject({ apikey: 'anon', Authorization: `Bearer ${TOKEN}` });
  });

  it('a recently checked token is remembered for a minute, then checked again', async () => {
    const { authenticate, fetchMock, advance } = setup();
    await authenticate(req(bearer())); await authenticate(req(bearer()));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    advance(61_000);
    await authenticate(req(bearer()));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('a rejected token is refused and not remembered', async () => {
    const { authenticate, fetchMock } = setup(() => json({ msg: 'invalid JWT' }, 401));
    expect(await authenticate(req(bearer()))).toMatchObject({ ok: false, status: 401, code: 'invalid_token' });
    await authenticate(req(bearer()));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('FAILS CLOSED: if Supabase cannot be reached or answers badly, nobody gets in', async () => {
    const down = setup(() => { throw new TypeError('fetch failed'); });
    expect(await down.authenticate(req(bearer()))).toMatchObject({ ok: false, status: 503, code: 'auth_unavailable' });
    const broken = setup(() => json({}, 500));
    expect(await broken.authenticate(req(bearer()))).toMatchObject({ ok: false, status: 503 });
    const nonsense = setup(() => json({ unexpected: true }));
    expect(await nonsense.authenticate(req(bearer()))).toMatchObject({ ok: false, status: 503 });
    const noId = setup(() => json({ id: 12345 }));
    expect(await noId.authenticate(req(bearer()))).toMatchObject({ ok: false, status: 503 });
  });

  it('required but not configured is an error, never a free pass', async () => {
    const { authenticate } = setup(undefined, { ...required, url: undefined });
    expect(await authenticate(req(bearer()))).toMatchObject({ ok: false, status: 500, code: 'misconfigured' });
  });
});

describe('request guard', () => {
  const guardFor = (cfg: AuthConfig = required, respond?: (u: string) => Response) => {
    const s = setup(respond, cfg);
    let t = 5_000_000;
    return { ...s, guard: createGuard(cfg, { ...s.deps, clock: () => t }), tick: (ms: number) => { t += ms; } };
  };
  const status = async (r: unknown) => (r instanceof Response ? { status: r.status, code: (await r.json()).error.code } : { ok: r });

  it('unauthenticated requests are refused before the body is even read', async () => {
    const { guard } = guardFor();
    expect(await status(await guard(req()))).toEqual({ status: 401, code: 'not_signed_in' });
  });

  it('an authenticated request gets its body through', async () => {
    const { guard } = guardFor();
    expect(await guard(req(bearer(), '{"hello":"world"}'))).toEqual({ hello: 'world' });
  });

  it('limits each user per minute, without affecting other users', async () => {
    const { guard, tick } = guardFor({ ...required, perMinute: 2 }, (u) => json({ id: 'x' }));
    expect(await status(await guard(req(bearer())))).toEqual({ ok: { a: 1 } });
    expect(await status(await guard(req(bearer())))).toEqual({ ok: { a: 1 } });
    expect(await status(await guard(req(bearer())))).toEqual({ status: 429, code: 'rate_limited' });
    tick(61_000);
    expect(await status(await guard(req(bearer())))).toEqual({ ok: { a: 1 } });
  });

  it('user limits are per user', async () => {
    const tokens: Record<string, string> = { [TOKEN]: 'alice', [TOKEN + 'b']: 'bob' };
    const s = setup((u) => json({ id: 'unused' }), { ...required, perMinute: 1 });
    s.fetchMock.mockImplementation(async (_u: string, init?: RequestInit) => json({ id: tokens[(init!.headers as Record<string, string>).Authorization.slice(7)] }));
    const guard = createGuard({ ...required, perMinute: 1 }, { ...s.deps, clock: () => 1 });
    expect(await status(await guard(req(bearer(TOKEN))))).toEqual({ ok: { a: 1 } });
    expect(await status(await guard(req(bearer(TOKEN))))).toEqual({ status: 429, code: 'rate_limited' });
    expect(await status(await guard(req(bearer(TOKEN + 'b'))))).toEqual({ ok: { a: 1 } });
  });

  it('has a daily cap', async () => {
    const { guard, tick } = guardFor({ ...required, perMinute: 100, perDay: 3 });
    for (let i = 0; i < 3; i++) { expect(await status(await guard(req(bearer())))).toEqual({ ok: { a: 1 } }); tick(120_000); }
    const r = await guard(req(bearer())) as Response;
    expect(r.status).toBe(429);
    expect((await r.json()).error.message).toMatch(/today/);
  });

  it('rejects oversized bodies and invalid JSON', async () => {
    const { guard } = guardFor();
    expect(await status(await guard(req(bearer(), 'x'.repeat(130_000))))).toEqual({ status: 413, code: 'invalid_input' });
    expect(await status(await guard(req(bearer(), 'not json')))).toEqual({ status: 400, code: 'invalid_input' });
  });

  it('still limits by IP as a backstop', async () => {
    const { guard } = guardFor({ ...required, mode: 'off', perMinute: 1000, perDay: 100000 });
    let blocked = 0;
    for (let i = 0; i < 40; i++) { const r = await guard(req({}, '{"a":1}', '9.9.9.9')); if (r instanceof Response) blocked++; }
    expect(blocked).toBe(10); // local mode allows 30 per 10 minutes per IP
  });
});
