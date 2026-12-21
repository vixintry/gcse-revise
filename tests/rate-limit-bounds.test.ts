import {describe,it,expect} from 'vitest';
import {makeLimiter} from '@/lib/rateLimit';
describe('bounded request rate limiter',()=>{
  it('does not reset an existing quota to admit a new identity',()=>{
    let t=0;const allow=makeLimiter(1,100,()=>t,2);
    expect(allow('a')).toBe(true);expect(allow('b')).toBe(true);
    expect(allow('c')).toBe(false);expect(allow('a')).toBe(false);
    t=101;expect(allow('c')).toBe(true);expect(allow('a')).toBe(true);
  });
  it('reclaims expired keys without affecting active buckets',()=>{
    let t=0;const allow=makeLimiter(1,100,()=>t,2);
    expect(allow('a')).toBe(true);t=50;expect(allow('b')).toBe(true);
    t=101;expect(allow('c')).toBe(true);expect(allow('b')).toBe(false);
  });
});
