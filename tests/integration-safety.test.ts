import {describe,expect,it,vi,afterEach} from 'vitest';
import {boundedJson} from '@/lib/ai/http';
import {postAI,setTokenProvider} from '@/lib/aiClient';

const request=(body:string,headers?:Record<string,string>)=>new Request('https://example.invalid/api/tutor',{method:'POST',body,headers});
describe('bounded integration requests',()=>{
  it('accepts ordinary JSON including Unicode',async()=>{
    expect(await boundedJson(request(JSON.stringify({text:'Physics Ω'})))).toEqual({text:'Physics Ω'});
  });
  it('rejects oversized bodies even when no content-length is supplied',async()=>{
    const result=await boundedJson(request(JSON.stringify({text:'Ω'.repeat(61000)})));
    expect(result).toBeInstanceOf(Response);expect((result as Response).status).toBe(413);
  });
  it('rejects oversized declared bodies and invalid JSON',async()=>{
    expect((await boundedJson(request('{}',{'content-length':'120001'})) as Response).status).toBe(413);
    expect((await boundedJson(request('{')) as Response).status).toBe(400);
  });
});
describe('integration client credential safety',()=>{
  afterEach(()=>{setTokenProvider(null);vi.unstubAllGlobals();});
  it('does not retrieve or send credentials for external endpoints',async()=>{
    const provider=vi.fn(async()=> 'synthetic-token');const fetcher=vi.fn();
    setTokenProvider(provider);vi.stubGlobal('fetch',fetcher);
    await expect(postAI('https://example.invalid/api/tutor',{})).rejects.toThrow();
    await expect(postAI('//example.invalid/api/tutor',{})).rejects.toThrow();
    expect(provider).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();
  });
  it('uses only an internal route and rejects redirects',async()=>{
    const fetcher=vi.fn().mockResolvedValue(new Response('{}'));
    setTokenProvider(async()=> 'synthetic-token');vi.stubGlobal('fetch',fetcher);
    await postAI('/api/tutor',{});
    expect(fetcher.mock.calls[0][0]).toBe('/api/tutor');
    expect(fetcher.mock.calls[0][1]).toMatchObject({redirect:'error',cache:'no-store',credentials:'same-origin',headers:{Authorization:'Bearer synthetic-token'}});
  });
});
