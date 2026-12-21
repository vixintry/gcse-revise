import {describe,expect,it,vi} from 'vitest';
import {createRecovery,RECOVERY_NOTICE,validNewPassword} from '@/lib/account-recovery';
import {SupabaseRemote} from '@/lib/sync/remote';

const config={url:'https://example.invalid',anonKey:'test-public-key'};
const email='learner@example.invalid';
const password='synthetic-password';
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status});
describe('provider recovery with synthetic data',()=>{
  it('gives the same public notice for success, denial and network failure',async()=>{
    for(const status of [200,400,429,503]){
      const fetcher=vi.fn<typeof fetch>().mockResolvedValue(json({},status));
      expect(await createRecovery({...config,fetcher}).send(email)).toBe(RECOVERY_NOTICE);
    }
    expect(await createRecovery({...config,fetcher:vi.fn<typeof fetch>().mockRejectedValue(new Error('offline'))}).send(email)).toBe(RECOVERY_NOTICE);
  });
  it('requires valid inputs without contacting auth',async()=>{
    const fetcher=vi.fn<typeof fetch>();
    await expect(createRecovery({...config,fetcher}).reset(email,'invalid',password)).rejects.toThrow();
    await expect(createRecovery({...config,fetcher}).reset(email,'123456','short')).rejects.toThrow();
    expect(validNewPassword('😀'.repeat(30))).toBe(false);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('only changes password after provider recovery verification and revokes sessions',async()=>{
    const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(json({access_token:'test-token',user:{email}})).mockResolvedValueOnce(json({})).mockResolvedValueOnce(new Response(null,{status:204}));
    expect(await createRecovery({...config,fetcher}).reset(email,'123456',password)).toEqual({revoked:true});
    expect(fetcher.mock.calls.map(c=>String(c[0]))).toEqual(['https://example.invalid/auth/v1/verify','https://example.invalid/auth/v1/user','https://example.invalid/auth/v1/logout?scope=global']);
    expect(JSON.parse(String(fetcher.mock.calls[0][1]?.body))).toEqual({email,token:'123456',type:'recovery'});
    expect(fetcher.mock.calls[1][1]).toMatchObject({method:'PUT',headers:{Authorization:'Bearer test-token'},cache:'no-store',redirect:'error'});
  });
  it('never updates a password after failed verification',async()=>{
    const fetcher=vi.fn<typeof fetch>().mockResolvedValue(json({},400));
    await expect(createRecovery({...config,fetcher}).reset(email,'123456',password)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('rejects a mismatched recovery identity and cleans up only the temporary session',async()=>{
    const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(json({access_token:'test-token',user:{email:'other@example.invalid'}})).mockResolvedValueOnce(new Response(null,{status:204}));
    await expect(createRecovery({...config,fetcher}).reset(email,'123456',password)).rejects.toThrow();
    expect(fetcher.mock.calls.map(c=>String(c[0]))).toEqual(['https://example.invalid/auth/v1/verify','https://example.invalid/auth/v1/logout?scope=local']);
  });
  it('reports unsuccessful revocation separately from password change',async()=>{
    const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(json({access_token:'test-token',user:{email}})).mockResolvedValueOnce(json({})).mockResolvedValueOnce(json({},503));
    expect(await createRecovery({...config,fetcher}).reset(email,'123456',password)).toEqual({revoked:false});
  });
});
describe('hosted session controls',()=>{
  it('normal sign-out only ends the current refresh session',async()=>{
    const fetcher=vi.fn<typeof fetch>().mockResolvedValue(new Response(null,{status:204}));
    let value:string|null=JSON.stringify({access_token:'test-token',refresh_token:'test-refresh',expires_at:9999999999,user:{id:'test-user',email}});
    const remote=new SupabaseRemote({...config,fetch:fetcher,lockAccount:true,storage:{getItem:()=>value,setItem:(_k,v)=>{value=v;},removeItem:()=>{value=null;}}});
    await remote.revokeOtherSessions();
    expect(remote.session()).not.toBeNull();
    expect(String(fetcher.mock.calls[0][0])).toMatch(/logout\?scope=others$/);
    await remote.signOut();
    expect(remote.session()).toBeNull();
    expect(String(fetcher.mock.calls[1][0])).toMatch(/logout\?scope=local$/);
  });
});
