import {describe,it,expect} from 'vitest';
import {browserRows,latestCardHistory} from '@/lib/scheduler/revision-browser';
import {newFsrsCard,State} from '@/lib/scheduler/fsrs';
import {createSession,rate} from '@/lib/scheduler/session';
import type {CardRec,Deck} from '@/lib/db';
const now=Date.UTC(2026,11,17);
function card(id:string,front:string,seen=false,due=now+86400000):CardRec{
  return {id,deckId:'d',front,back:'answer',createdAt:now,updatedAt:now,due,fsrs:{...newFsrsCard(new Date(due)),state:seen?State.Review:State.New},position:id.charCodeAt(0)};
}
const deck:Deck={id:'d',name:'Physics',subject:'Physics',examBoard:'AQA',createdAt:now,updatedAt:now};
const decks=new Map([['d',deck]]);
const cards=[card('a','Yesterday question',true),card('b','New question'),card('c','Due question',true,now-1)];
const history=latestCardHistory([{id:'r1',cardId:'a',ts:now-86400000,rating:2},{id:'r0',cardId:'a',ts:now-172800000,rating:4}]);
const main=createSession(['b','c'],['b']);
const rows=(filter:Parameters<typeof browserRows>[5],search='')=>browserRows(cards,decks,history,main,new Set(),filter,search,now);
describe('cross-day revision browser',()=>{
  it('finds already studied cards outside the current queue, with their latest rating',()=>{
    const studied=rows('studied');expect(studied.map(r=>r.card.id)).toEqual(['a','c']);
    expect(studied[0].last?.rating).toBe(2);expect(studied[0].status).toBe('Previously studied');
    expect(rows('weak').map(r=>r.card.id)).toEqual(['a']);
    expect(rows('due').map(r=>r.card.id)).toEqual(['c']);
    expect(rows('new').map(r=>r.card.id)).toEqual(['b']);
  });
  it('searches the question and deck, not hidden answers, and identifies the current batch',()=>{
    expect(rows('all','physics yesterday').map(r=>r.card.id)).toEqual(['a']);
    expect(rows('all','answer')).toHaveLength(0);
    expect(rows('batch').map(r=>r.card.id)).toEqual(['b','c']);
  });
  it('can browse previous cards even when the scheduled queue is empty',()=>{
    expect(browserRows(cards,decks,history,createSession([],[]),new Set(),'studied','',now).map(r=>r.card.id)).toContain('a');
  });
  it('an independent practice queue does not mutate the scheduled session',()=>{
    const snapshot=JSON.stringify(main);
    let practice=createSession(['a'],[]);
    practice=rate(practice,1,'p1').session;
    practice=rate(practice,3,'p2').session;
    practice=rate(practice,3,'p3').session;
    expect(practice.done).toEqual(['a']);expect(JSON.stringify(main)).toBe(snapshot);
  });
});
