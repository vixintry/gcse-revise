import { PUBLIC_MODE } from '../public-mode';

export const hostedMode = () => PUBLIC_MODE || process.env.VERCEL === '1';

/** All hosted paid/external integrations are disabled unless deliberately enabled.
 * The privileged key is server-only. Never import this module from a client component.
 */
export async function hostedAdmission(userId: string, env: Record<string,string|undefined> = process.env, request: typeof fetch = fetch): Promise<'allowed'|'disabled'|'limited'|'unavailable'> {
  if (env.RETAIN_ENABLE_HOSTED_INTEGRATIONS !== '1') return 'disabled';
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
  const key = env.RETAIN_SERVICE_ROLE_KEY;
  if (!url || !key || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) return 'unavailable';
  const limit = (v: string|undefined, fallback: number, max: number) => {
    const n=Number(v); return Number.isInteger(n)&&n>0&&n<=max?n:fallback;
  };
  try {
    const response=await request(url+'/rest/v1/rpc/retain_consume_quota', {
      method:'POST', headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
      body:JSON.stringify({p_user:userId,p_minute:limit(env.RETAIN_HOSTED_PER_MINUTE,3,1000),p_day:limit(env.RETAIN_HOSTED_PER_DAY,20,10000),p_global:limit(env.RETAIN_HOSTED_GLOBAL_DAY,100,100000)}),
      cache:'no-store', redirect:'error', signal:AbortSignal.timeout(8000),
    });
    if(!response.ok)return 'unavailable';
    const value:unknown=await response.json();
    return value===true?'allowed':value===false?'limited':'unavailable';
  } catch { return 'unavailable'; }
}
