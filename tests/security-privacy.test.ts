import { describe, expect, it, vi } from 'vitest';
import { SupabaseRemote, type Session } from '@/lib/sync/remote';

const now=1800000000000;
const session:Session={access_token:'test-access',refresh_token:'test-refresh',expires_at:now/1000+3600,user:{id:'test-owner'}};
const response=(s:Session)=>new Response(JSON.stringify(s));
function fixture(initial:Session|null,fetcher:typeof fetch){
  const map=new Map<string,string>();
  const key='retain.session';
  if(initial)map.set(key,JSON.stringify(initial));
  const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);}};
  const remote=new SupabaseRemote({url:'https://example.invalid',anonKey:'fake-public-key',storage,fetch:fetcher,now:()=>now,lockAccount:true});
  return {remote,storage,key};
}
describe('hosted authentication safety using synthetic sessions',()=>{
  it('does not restore a login after local sign-out during a pending sign-in',async()=>{
    let finish!:(r:Response)=>void;
    const fetcher=vi.fn<typeof fetch>().mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
    const {remote}=fixture(null,fetcher);
    const login=remote.signIn('test@example.invalid','test-password');
    await remote.signOut();
    finish(response(session));
    await expect(login).rejects.toMatchObject({code:'auth_expired'});
    expect(remote.session()).toBeNull();
  });
  it('preserves a newer same-owner session when a stale refresh fails',async()=>{
    let finish!:(r:Response)=>void;
    const fetcher=vi.fn<typeof fetch>().mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
    const {remote,storage,key}=fixture({...session,expires_at:0},fetcher);
    const token=remote.accessToken();
    storage.setItem(key,JSON.stringify({...session,access_token:'new-access',refresh_token:'new-refresh'}));
    finish(new Response('{}',{status:400}));
    expect(await token).toBe('new-access');
    expect(remote.session()?.refresh_token).toBe('new-refresh');
  });
  it('disallows credential-bearing redirects and caching',async()=>{
    const fetcher=vi.fn<typeof fetch>().mockResolvedValue(response(session));
    const {remote}=fixture(null,fetcher);
    await remote.signIn('test@example.invalid','test-password');
    expect(fetcher.mock.calls[0][1]).toMatchObject({cache:'no-store',redirect:'error'});
  });
});

import { patternTrackingEnabled, savedTypedAnswer, setPatternTracking, writtenAnswersEnabled, setWrittenAnswers } from '@/lib/study-privacy';
describe('optional study privacy controls',()=>{
  it('does not enable hosted pattern tracking by default or on storage failure',()=>{
    expect(patternTrackingEnabled(true,{getItem:()=>null})).toBe(false);
    expect(patternTrackingEnabled(true,{getItem:()=>{throw new Error('blocked')}})).toBe(false);
    expect(patternTrackingEnabled(false)).toBe(true);
  });
  it('honours deliberate on and off choices',()=>{
    let preference:string|null=null;
    const storage={getItem:()=>preference,setItem:(_k:string,v:string)=>{preference=v;}};
    setPatternTracking(true,storage);expect(patternTrackingEnabled(true,storage)).toBe(true);
    setPatternTracking(false,storage);expect(patternTrackingEnabled(true,storage)).toBe(false);
  });
  it('does not keep written answers without the per-run choice',()=>{
    expect(savedTypedAnswer('synthetic answer',false)).toBeUndefined();
    expect(savedTypedAnswer('synthetic answer',true)).toBe('synthetic answer');
  });
});

describe('remembered written-answer choices',()=>{
  it('defaults off on hosted mode, including inaccessible storage; local remains unchanged',()=>{
    expect(writtenAnswersEnabled(true,{getItem:()=>null})).toBe(false);
    expect(writtenAnswersEnabled(true,{getItem:()=>{throw new Error('blocked')}})).toBe(false);
    expect(writtenAnswersEnabled(false)).toBe(true);
  });
  it('remembers the choice independently of pattern analysis and supports withdrawal',()=>{
    const values=new Map<string,string>();const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);}};
    setWrittenAnswers(true,storage);
    expect(writtenAnswersEnabled(true,storage)).toBe(true);
    expect(patternTrackingEnabled(true,storage)).toBe(false);
    setWrittenAnswers(false,storage);
    expect(savedTypedAnswer('synthetic response',writtenAnswersEnabled(true,storage))).toBeUndefined();
  });
});

import {parseTermsVersion,hasAcceptedVersion} from '@/lib/terms';
describe('service terms evidence',()=>{
  const published={version:'test-v1',body:'Synthetic approved text',published_at:'2026-12-16T00:00:00Z'};
  it('requires exactly one well-formed published version',()=>{
    expect(parseTermsVersion([])).toBeNull();
    expect(parseTermsVersion([published,published])).toBeNull();
    expect(parseTermsVersion([{...published,body:' '}])).toBeNull();
    expect(parseTermsVersion([published])).toEqual(published);
  });
  it('does not treat an older version or invalid timestamp as acceptance',()=>{
    expect(hasAcceptedVersion([{version:'test-v1',accepted_at:'2026-12-16T00:00:00Z'}],'test-v2')).toBe(false);
    expect(hasAcceptedVersion([{version:'test-v2',accepted_at:'invalid'}],'test-v2')).toBe(false);
    expect(hasAcceptedVersion([{version:'test-v2',accepted_at:'2026-12-16T00:00:00Z'}],'test-v2')).toBe(true);
  });
});
