import 'fake-indexeddb/auto';
import { describe,it,expect } from 'vitest';
import { FakeCloud,device } from './fakeCloud';
import { syncOnce } from '@/lib/sync/engine';
import { groupCardReviews } from '@/lib/review-history';
import { createSession,rate } from '@/lib/scheduler/session';

describe('full card attempt history',()=>{
  it('records 1 → 3 → 4 separately, syncs typed answers and preserves snapshots after edits and deletion',async()=>{
    const cloud=new FakeCloud(),a=device(cloud),b=device(cloud);
    try{
      const d=await a.repo.createDeck({name:'Forces',subject:'Physics',examBoard:'AQA'});
      const [c]=await a.repo.addCards(d.id,[{front:'Original question',back:'Original answer'}]);
      let s=createSession([c.id],[c.id]);
      for(const [i,grade] of ([1,3,4] as const).entries()){
        const event='attempt-'+(i+1);
        const next=rate(s,grade,event);
        await a.repo.recordRating({id:event,cardId:c.id,sessionId:'session-a',attempt:i+1,rating:grade,commit:next.commit,typedAnswer:['wrong','partial','correct'][i]});
        s=next.session;
      }
      await a.repo.updateCard(c.id,{front:'Edited question',back:'Edited answer'});
      await syncOnce(a.db,a.remote);await syncOnce(b.db,b.remote);
      const group=groupCardReviews(await b.db.reviews.where('cardId').equals(c.id).toArray())[0];
      expect(group.attempts.map(r=>r.rating)).toEqual([1,3,4]);
      expect(group.attempts.map(r=>r.typedAnswer)).toEqual(['wrong','partial','correct']);
      expect(group.attempts.map(r=>r.committed)).toEqual([false,false,true]);
      expect(group.attempts[2].scheduledGrade).toBe(1);
      expect(group.attempts[2].scheduledDue).toBeTypeOf('number');
      expect(group.attempts[0].cardSnapshot).toMatchObject({front:'Original question',back:'Original answer',deckName:'Forces'});
      await a.repo.deleteDeck(d.id);
      await syncOnce(a.db,a.remote);await syncOnce(b.db,b.remote);
      expect(await b.db.cards.get(c.id)).toBeUndefined();
      expect(await b.db.reviews.where('cardId').equals(c.id).count()).toBe(3);
    }finally{await a.db.delete();await b.db.delete();}
  });
});
