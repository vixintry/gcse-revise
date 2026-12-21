import 'fake-indexeddb/auto';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {AppDB} from '@/lib/db';
import {makeRepo} from '@/lib/repo';
import {parsePrivacyChoices,offPrivacy,readPrivacyForProcessing,setPrivacyReader,beginPrivacyChange,RecallPreferenceUnavailable} from '@/lib/account-privacy';
vi.mock('@/lib/public-mode',()=>({PUBLIC_MODE:true}));

let n=0;
const dbs:AppDB[]=[];
afterEach(()=>{setPrivacyReader(null);while(dbs.length)dbs.pop()!.close();});
const row=(purpose:string,choice:string)=>({purpose,choice,updated_at:'2026-12-16T00:00:00Z'});
describe('account privacy decisions',()=>{
  it('defaults off and rejects malformed or duplicated choices',()=>{
    expect(parsePrivacyChoices([])).toEqual(offPrivacy());
    expect(parsePrivacyChoices([row('written_answers','on'),row('recall_checks','rare')])).toEqual({writtenAnswers:true,patterns:false,recall:'rare'});
    expect(parsePrivacyChoices([row('recall_checks','on')])).toBeNull();
    expect(parsePrivacyChoices([row('written_answers','on'),row('written_answers','off')])).toBeNull();
    expect(parsePrivacyChoices([{purpose:'written_answers',choice:'on'}])).toBeNull();
  });
  it('checks fresh choices and fails closed on error, timeout or provider replacement',async()=>{
    let allowed=true;
    setPrivacyReader(async()=>({...offPrivacy(),writtenAnswers:allowed}));
    expect((await readPrivacyForProcessing()).writtenAnswers).toBe(true);
    allowed=false;
    expect((await readPrivacyForProcessing()).writtenAnswers).toBe(false);
    setPrivacyReader(async()=>{throw Error('offline');});
    expect(await readPrivacyForProcessing()).toEqual(offPrivacy());
    setPrivacyReader(()=>new Promise(()=>{}));
    expect(await readPrivacyForProcessing(1)).toEqual(offPrivacy());
    let resolve!:(v:ReturnType<typeof offPrivacy>)=>void;
    setPrivacyReader(()=>new Promise(r=>{resolve=r;}));
    const pending=readPrivacyForProcessing();
    setPrivacyReader(null);
    resolve({...offPrivacy(),writtenAnswers:true});
    expect(await pending).toEqual(offPrivacy());
  });
  it('invalidates an in-flight read when a local choice is changed',async()=>{
    let resolve!:(v:ReturnType<typeof offPrivacy>)=>void;
    setPrivacyReader(()=>new Promise(r=>{resolve=r;}));
    const pending=readPrivacyForProcessing();
    const finish=beginPrivacyChange();
    try{
      resolve({...offPrivacy(),patterns:true});
      expect(await pending).toEqual(offPrivacy());
      expect(await readPrivacyForProcessing()).toEqual(offPrivacy());
    }finally{finish();}
  });
  it('enforces optional written-answer saving at the repository boundary without losing ratings',async()=>{
    const db=new AppDB('account-privacy-'+(++n));dbs.push(db);
    const repo=makeRepo(db);
    const deck=await repo.createDeck({name:'Synthetic'});
    const [card]=await repo.addCards(deck.id,[{front:'Question',back:'Answer'}]);
    const input={cardId:card.id,sessionId:'test',attempt:1,rating:3 as const,commit:null,typedAnswer:'synthetic answer'};
    await repo.recordRating({...input,id:'off'});
    expect((await db.reviews.get('off'))?.typedAnswer).toBeUndefined();
    setPrivacyReader(async()=>({...offPrivacy(),writtenAnswers:true}));
    await repo.recordRating({...input,id:'on'});
    expect((await db.reviews.get('on'))?.typedAnswer).toBe('synthetic answer');
    setPrivacyReader(async()=>offPrivacy());
    await repo.recordRating({...input,id:'withdrawn'});
    expect((await db.reviews.get('withdrawn'))?.typedAnswer).toBeUndefined();
    expect(await db.reviews.count()).toBe(3);
    await expect(repo.recordRating({...input,id:'recall',recallCheck:{risk:50,reasons:[]}})).rejects.toBeInstanceOf(RecallPreferenceUnavailable);
    expect(await db.reviews.count()).toBe(3);
    expect(await repo.runDetection()).toEqual({changed:0});
  });
});
