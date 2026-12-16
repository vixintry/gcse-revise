import { describe, expect, it, vi } from 'vitest';
import { hostedAdmission } from '@/lib/ai/public-quota';
import { loadAuthConfig } from '@/lib/ai/auth';
import { validateCatalog } from '@/lib/catalog';
import { buildRevisionPlan } from '@/lib/plan-builder';
import { catchUpMoves } from '@/lib/planner-schedule';
import { SupabaseRemote } from '@/lib/sync/remote';

const uid='aaaaaaaa-0000-0000-0000-000000000001';
const other='bbbbbbbb-0000-0000-0000-000000000002';
describe('hosted integrations',()=>{
  it('forces login even with the old local bypass flag',()=>{
    expect(loadAuthConfig({NEXT_PUBLIC_RETAIN_PUBLIC:'1',AI_AUTH:'off'})).toMatchObject({mode:'required',fresh:true});
    expect(loadAuthConfig({VERCEL:'1',AI_AUTH:'off'}).mode).toBe('required');
  });
  it('does not contact the database when disabled or missing credentials',async()=>{
    const fetcher=vi.fn<typeof fetch>();
    expect(await hostedAdmission(uid,{},fetcher)).toBe('disabled');
    expect(await hostedAdmission(uid,{RETAIN_ENABLE_HOSTED_INTEGRATIONS:'1'},fetcher)).toBe('unavailable');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('fails closed and honours the shared durable quota',async()=>{
    const env={RETAIN_ENABLE_HOSTED_INTEGRATIONS:'1',NEXT_PUBLIC_SUPABASE_URL:'https://example.supabase.co',RETAIN_SERVICE_ROLE_KEY:'fake-server-key'};
    for(const [body,status,expected] of [['true',200,'allowed'],['false',200,'limited'],['{}',200,'unavailable'],['{}',500,'unavailable']] as const){
      const fetcher=vi.fn<typeof fetch>().mockResolvedValue(new Response(body,{status}));
      expect(await hostedAdmission(uid,env,fetcher)).toBe(expected);
      expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toMatchObject({p_user:uid,p_global:100});
    }
  });
});
describe('owner-reviewed catalogue',()=>{
  it('accepts an intentionally empty catalogue and rejects malformed entries',()=>{
    expect(validateCatalog([])).toEqual([]);
    expect(()=>validateCatalog([{id:'broken'}])).toThrow();
  });
});
describe('personal plan builder',()=>{
  const input={start:'2027-01-04',deadline:'2027-01-11',availability:{days:[1,3],start:'17:00',minutes:60},sessionMinutes:25,topics:'Subject A: Topic A\nSubject B: Topic B'};
  it('respects chosen days, breaks and deadline',()=>{
    const {plan,unplaced}=buildRevisionPlan(input);
    const tasks=plan.weeks.flatMap(w=>w.tasks);
    expect(tasks).toHaveLength(6);
    expect(tasks.map(t=>t.day)).toEqual(['2027-01-04','2027-01-04','2027-01-06','2027-01-06','2027-01-11','2027-01-11']);
    expect(tasks.map(t=>t.time)).toEqual(['17:00','17:35','17:00','17:35','17:00','17:35']);
    expect(unplaced).toEqual([]);
  });
  it('reports topics that do not fit rather than silently dropping them',()=>{
    const {unplaced}=buildRevisionPlan({...input,deadline:'2027-01-04',topics:'A: One\nA: Two\nA: Three'});
    expect(unplaced).toEqual(['A: Three']);
  });
  it('catch-up respects custom availability instead of old personal commitments',()=>{
    const {plan}=buildRevisionPlan({...input,availability:{days:[1],start:'17:00',minutes:60}});
    const tasks=plan.weeks.flatMap(w=>w.tasks);
    // Remove a future task to leave room for catch-up.
    plan.weeks[1].tasks=[];
    const moves=catchUpMoves(plan,'2027-01-05');
    expect(tasks.length).toBe(4);
    expect(moves.map(m=>m.day)).toEqual(['2027-01-11','2027-01-11']);
  });
});
describe('hosted browser account pinning',()=>{
  it('rejects a session for a different user and does not overwrite the old storage',async()=>{
    const data=new Map<string,string>();
    const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);},removeItem:(k:string)=>{data.delete(k);}};
    const fetcher=vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({access_token:'token',refresh_token:'refresh',user:{id:other,email:'test@example.invalid'}})));
    const remote=new SupabaseRemote({url:'https://example.supabase.co',anonKey:'anon',storage,fetch:fetcher,lockAccount:true,ownerId:uid});
    await expect(remote.signIn('test@example.invalid','test-password')).rejects.toMatchObject({code:'different_account'});
    expect(data.size).toBe(0);
  });
});
