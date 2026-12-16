import {describe,it,expect} from 'vitest';
import {mergeRecord} from '@/lib/sync/merge';
describe('written-answer erasure convergence',()=>{
  it('removes a stale local response and preserves the review',()=>{
    const local={id:'r',rating:3,ts:5,typedAnswer:'private synthetic'};
    expect(mergeRecord('reviews',local,{id:'r',rating:3,ts:5,writtenAnswerErased:true})).toEqual({id:'r',rating:3,ts:5,writtenAnswerErased:true});
    expect(mergeRecord('reviews',{id:'r',rating:3,ts:5,writtenAnswerErased:true},local)).toEqual({id:'r',rating:3,ts:5,writtenAnswerErased:true});
  });
});
