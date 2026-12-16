import {describe,it,expect} from 'vitest';
import {hostedSessionStorage,SESSION_KEY,LOGOUT_KEY} from '@/lib/hosted-session-storage';
import {strictCsp} from '@/lib/security/csp';
import {SupabaseRemote} from '@/lib/sync/remote';
const storage=()=>{const m=new Map<string,string>();return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);},removeItem:(k:string)=>{m.delete(k);}};};
describe('hosted session storage',()=>{
  it('does not migrate old credentials; reload preserves tab credentials but new tabs have none',()=>{
    const shared=storage(),tab=storage();shared.setItem(SESSION_KEY,'legacy');
    const a=hostedSessionStorage(tab,shared);
    expect(a.getItem(SESSION_KEY)).toBeNull();
    a.setItem(SESSION_KEY,'synthetic');
    expect(shared.getItem(SESSION_KEY)).toBeNull();
    expect(hostedSessionStorage(tab,shared).getItem(SESSION_KEY)).toBe('synthetic');
    expect(hostedSessionStorage(storage(),shared).getItem(SESSION_KEY)).toBeNull();
  });
  it('invalidates other tabs with no credentials in the shared marker',()=>{
    const shared=storage(),a=hostedSessionStorage(storage(),shared,()=> 'new-generation'),b=hostedSessionStorage(storage(),shared);
    a.setItem(SESSION_KEY,'a');b.setItem(SESSION_KEY,'b');a.removeItem(SESSION_KEY);
    expect(shared.getItem(LOGOUT_KEY)).toBe('new-generation');
    expect(b.getItem(SESSION_KEY)).toBeNull();
  });
  it('coalesces simultaneous refresh requests in one remote',async()=>{
    const kv=storage();kv.setItem(SESSION_KEY,JSON.stringify({access_token:'old',refresh_token:'old-r',expires_at:0,user:{id:'a'}}));
    let calls=0;
    const remote=new SupabaseRemote({url:'https://example.invalid',anonKey:'synthetic',storage:kv,lockAccount:true,fetch:async()=>{
      calls++;return new Response(JSON.stringify({access_token:'new',refresh_token:'new-r',expires_in:3600,user:{id:'a'}}));
    }});
    expect(await Promise.all([remote.accessToken(),remote.accessToken()])).toEqual(['new','new']);
    expect(calls).toBe(1);
  });
});
describe('nonce CSP',()=>{
  const nonce='12345678-1234-1234-1234-123456789abc';
  it('restricts scripts and connections without permitting arbitrary inline script',()=>{
    const p=strictCsp(nonce,'https://example.invalid/path');
    const script=p.split(';').find(x=>x.startsWith(' script-src'))!;
    expect(script).toContain("'nonce-"+nonce+"'");
    expect(script).not.toContain('unsafe-inline');
    expect(p).toContain("connect-src 'self' https://example.invalid");
    expect(p).toContain("base-uri 'none'");
  });
  it('rejects invalid nonce or insecure provider configuration',()=>{
    expect(()=>strictCsp('invalid','https://example.invalid')).toThrow();
    expect(()=>strictCsp(nonce,'http://example.invalid')).toThrow();
    expect(()=>strictCsp(nonce,'https://user:password@example.invalid')).toThrow();
  });
});
