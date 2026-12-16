import {describe,it,expect} from 'vitest';
import {parseAccountExport,EXPORT_TABLES} from '@/lib/account-export';
const fixture=()=>({owner:'a',exported_at:'2026-12-16T00:00:00Z',records:Object.fromEntries(EXPORT_TABLES.map(t=>[t,[{user_id:'a',id:'synthetic'}]]))});
describe('account export validation',()=>{
  it('requires every category and rejects mismatched ownership',()=>{
    expect(Object.keys(parseAccountExport(fixture(),'a').records)).toHaveLength(10);
    expect(()=>parseAccountExport(fixture(),'b')).toThrow();
    const incomplete=fixture();delete incomplete.records.cards;
    expect(()=>parseAccountExport(incomplete,'a')).toThrow();
    const cross=fixture();cross.records.cards=[{user_id:'b',id:'synthetic'}];
    expect(()=>parseAccountExport(cross,'a')).toThrow();
  });
});
