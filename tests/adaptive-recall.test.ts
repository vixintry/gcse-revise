import { describe,it,expect } from 'vitest';
import { addRecallChecks, delayedFirsts, retentionReport, DAY_MS } from '@/lib/scheduler/adaptive-recall';
import { createSession, rate, undo, cancelPendingRecallChecks } from '@/lib/scheduler/session';
import { newFsrsCard, scheduleCard } from '@/lib/scheduler/fsrs';
import type { CardRec, ReviewRec } from '@/lib/db';

describe('adaptive recall',()=>{
  const now=new Date('2026-12-15T12:00:00Z');
  const old=now.getTime()-3*DAY_MS;
  const fsrs=scheduleCard(newFsrsCard(new Date(old)),4,new Date(old));
  const card:CardRec={id:'extra',deckId:'d',front:'Question',back:'Answer',createdAt:old,updatedAt:old,fsrs,due:now.getTime()+DAY_MS};
  const history:ReviewRec[]=[{id:'r',cardId:'extra',deckId:'d',sessionId:'s',attempt:1,rating:1,ts:old,committed:false},{id:'r2',cardId:'extra',deckId:'d',sessionId:'s',attempt:2,rating:4,ts:old+1000,committed:true}];
  const regular=createSession(Array.from({length:80},(_,i)=>'regular'+i),[]);
  it('never adds checks to short sessions or when off',()=>{
    expect(addRecallChecks(createSession(['a'],[]),[card],[card],[],history,now,'adaptive').queue).toEqual(['a']);
    expect(addRecallChecks(regular,[card],[card],[],history,now,'off')).toBe(regular);
  });
  it('inserts only eligible extras and never displaces regular cards',()=>{
    const s=addRecallChecks(regular,[card],[card],[],history,now,'adaptive');
    expect(s.queue.indexOf('extra')).toBe(25);
    expect(s.queue.filter(id=>id!=='extra')).toEqual(regular.queue);
    expect(s.total).toBe(81);
    expect(addRecallChecks(regular,[{...card,due:now.getTime()}],[card],[],history,now,'adaptive').queue).toEqual(regular.queue);
  });
  it('good checks do not reschedule; weak checks do and undo restores queue',()=>{
    const s={...createSession(['extra'],[]),recallChecks:{extra:{risk:50,reasons:[]}}};
    const good=rate(s,3,'good');
    expect(good.commit).toBeNull();
    expect(good.session.done).toEqual(['extra']);
    const bad=rate(s,1,'bad');
    expect(bad.commit).toBe(1);
    expect(bad.session.queue).toEqual([]);
    expect(undo(bad.session)?.session.queue).toEqual(['extra']);
  });
  it('removes pending checks without reviving them through normal undo',()=>{
    const s=addRecallChecks(regular,[card],[card],[],history,now,'adaptive');
    const rated=rate(s,4,'normal').session;
    const cancelled=cancelPendingRecallChecks(rated);
    expect(cancelled.queue).not.toContain('extra');
    expect(cancelled.done).toEqual(rated.done);
    expect(cancelled.total).toBe(80);
    expect(undo(cancelled)?.session.queue).not.toContain('extra');
  });
  it('keeps aggregate history but skips optional risk scoring when off',()=>{
    const off=retentionReport([card],history,now,false);
    expect(off.fragile).toEqual([]);
    expect(off.decks.get('d')?.fragile).toBe(0);
    expect(off.decks.get('d')?.cards).toBe(1);
    expect(retentionReport([card],history,now,true).fragile).toHaveLength(1);
  });
  it('does not count immediate retries as delayed recall',()=>{
    expect(delayedFirsts(history)).toEqual([]);
    expect(delayedFirsts([...history,{...history[0],id:'later',sessionId:'later',ts:old+2*DAY_MS,rating:3}]).map(r=>r.id)).toEqual(['later']);
  });
});
