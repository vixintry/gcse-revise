import 'fake-indexeddb/auto';
import {AppDB} from '@/lib/db';
import {eraseLocalWrittenAnswers} from '@/lib/local-answer-erasure';
import {describe,it,expect} from 'vitest';
import {mergeRecord} from '@/lib/sync/merge';
describe('written-answer erasure convergence',()=>{
  it('removes a stale local response and preserves the review',()=>{
    const local={id:'r',rating:3,ts:5,typedAnswer:'private synthetic'};
    expect(mergeRecord('reviews',local,{id:'r',rating:3,ts:5,writtenAnswerErased:true})).toEqual({id:'r',rating:3,ts:5,writtenAnswerErased:true});
    expect(mergeRecord('reviews',{id:'r',rating:3,ts:5,writtenAnswerErased:true},local)).toEqual({id:'r',rating:3,ts:5,writtenAnswerErased:true});
  });
});

describe('local written-answer removal',()=>{
  it('preserves ratings and dirty state, and refuses a mismatched account',async()=>{
    const db=new AppDB('erasure-test-'+Date.now());
    try{
      await db.meta.put({key:'userId',value:'a'});
      const review={id:'r',cardId:'c',deckId:'d',sessionId:'s',attempt:1,rating:3 as const,ts:100,committed:true,dirty:1 as const,typedAnswer:'synthetic'};
      await db.reviews.put(review);
      await expect(eraseLocalWrittenAnswers(db,'b',()=>true)).rejects.toThrow('Account changed');
      expect((await db.reviews.get('r'))?.typedAnswer).toBe('synthetic');
      let checks=0;
      await expect(eraseLocalWrittenAnswers(db,'a',()=>++checks===1)).rejects.toThrow('Account changed');
      expect((await db.reviews.get('r'))?.typedAnswer).toBe('synthetic');
      expect(await eraseLocalWrittenAnswers(db,'a',()=>true)).toBe(1);
      const {typedAnswer,...expected}=review;
      expect(await db.reviews.get('r')).toEqual({...expected,writtenAnswerErased:true});
    }finally{await db.delete();}
  });
});
