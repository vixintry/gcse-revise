import { NextResponse } from 'next/server';
import { AIError } from './client';
import { loadAuthConfig, makeAuthenticator, type AuthConfig, type AuthDeps } from './auth';
import { hostedMode, hostedAdmission } from './public-quota';
import { makeLimiter } from '../rateLimit';

const MAX_BODY = 120_000;

/** Bound bytes while reading, not just after allocating the entire request. */
export async function boundedJson(req:Request):Promise<unknown|Response>{
  const declared=req.headers.get('content-length');
  if(declared!==null&&Number(declared)>MAX_BODY)return fail('invalid_input','Request is too large.',413);
  if(!req.body)return fail('invalid_input','Request body must be JSON.');
  const reader=req.body.getReader();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,text='';
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      size+=value.byteLength;
      if(size>MAX_BODY){void reader.cancel().catch(()=>{});return fail('invalid_input','Request is too large.',413);}
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
    return JSON.parse(text);
  }catch{void reader.cancel().catch(()=>{});return fail('invalid_input','Request body must be valid JSON.');}
  finally{reader.releaseLock();}
}

const STATUS: Record<string, number> = {
  not_configured: 503, rate_limited: 429, timeout: 504, network: 502, upstream: 502, bad_output: 502, invalid_input: 400,
};

export const fail = (code: string, message: string, status?: number) =>
  NextResponse.json({ error: { code, message } }, { status: status ?? STATUS[code] ?? 500 });

/**
 * Everything an AI request must pass before any work is done, in this order:
 * IP limit (cheap backstop) -> login check -> per-user limits (minute and day) -> body size -> valid JSON.
 * Returns the parsed body, or a ready-made error response.
 */
export function createGuard(cfg: AuthConfig, deps?: AuthDeps & { clock?: () => number }) {
  const authenticate = makeAuthenticator(cfg, deps);
  const clock = deps?.clock;
  // Behind a shared network many people look like one IP, so the IP limit is generous once logins are required.
  const ipLimit = makeLimiter(cfg.mode === 'required' ? 120 : 30, 10 * 60_000, clock);
  const userMinute = makeLimiter(cfg.perMinute, 60_000, clock);
  const userDay = makeLimiter(cfg.perDay, 24 * 60 * 60_000, clock);

  return async function readBody(req: Request): Promise<unknown | Response> {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    if (!ipLimit(ip)) return fail('rate_limited', 'Too many AI requests. Wait a few minutes.');

    const auth = await authenticate(req);
    if (!auth.ok) return fail(auth.code, auth.message, auth.status);
    if (!userMinute(auth.userId)) return fail('rate_limited', 'Too many AI requests in a minute. Wait a moment.');
    if (!userDay(auth.userId)) return fail('rate_limited', 'You have reached today\'s AI limit. It resets over the next 24 hours.');

    if (hostedMode()) {
      if (cfg.mode !== 'required') return fail('not_configured', 'Hosted integrations require authentication.', 503);
      const admission = await hostedAdmission(auth.userId);
      if (admission === 'disabled') return fail('not_configured', 'Online AI and lesson integrations are disabled during beta.', 503);
      if (admission === 'limited') return fail('rate_limited', 'The beta integration quota has been reached. Try again later.', 429);
      if (admission !== 'allowed') return fail('not_configured', 'Online integrations are temporarily unavailable.', 503);
    }
    return boundedJson(req);
  };
}

const guard = createGuard(loadAuthConfig());
export const readBody = (req: Request): Promise<unknown | Response> => guard(req);

export function handleError(e: unknown) {
  if (e instanceof AIError) return fail(e.code, e.message);
  // Log only the error name: never the student's text or any key.
  console.error('AI route error:', e instanceof Error ? e.name : 'unknown');
  return fail('upstream', 'Something went wrong. Revision still works. Try again later.', 500);
}
