import {describe,it,expect} from 'vitest';
import {parseCardPairs} from '@/lib/card-pairs';
describe('direct card import',()=>{
  it('reads Markdown without its header and divider',()=>{
    expect(parseCardPairs('| Question | Answer |\n|---|---|\n| Q? | A |').cards).toEqual([{front:'Q?',back:'A'}]);
  });
  it('reads TSV and skips existing and repeated questions',()=>{
    const p=parseCardPairs('Question\tAnswer\nOld?\tA\nNew?\tB\nnew?\tC',['OLD?']);
    expect(p.cards).toEqual([{front:'New?',back:'B'}]);expect(p.duplicates).toBe(2);
  });
  it('reports invalid lines rather than inventing answers',()=>{
    expect(parseCardPairs('no answer\nQ\tA').skipped).toEqual([1]);
  });
});
