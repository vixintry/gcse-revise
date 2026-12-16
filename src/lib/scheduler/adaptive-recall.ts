import { PUBLIC_MODE } from '../public-mode';
import type { CardRec, Deck, ReviewRec } from '../db';
import { groupCardReviews } from '../review-history';
import { retrievability, State } from './fsrs';
import type { Session } from './session';

export const DAY_MS = 86400000;
export type RecallCheck = { risk: number; reasons: string[]; features?: number[] };
const DEFAULT_WEIGHTS=[.30,.25,.15,.15,.10,.05];
/** Conservative personal calibration: reweight features associated with actual check failures, only with enough mixed outcomes. */
export function personalWeights(reviews: ReviewRec[], now: Date): number[] {
  const samples=reviews.filter(r=>r.attempt===1&&r.ts<=now.getTime()&&r.ts>=now.getTime()-120*DAY_MS&&r.recallCheck?.features?.length===6&&r.recallCheck.features.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
  const weak=samples.filter(r=>r.rating<3),good=samples.filter(r=>r.rating>=3);
  if(samples.length<20||weak.length<5||good.length<5)return [...DEFAULT_WEIGHTS];
  const mean=(rs:ReviewRec[],i:number)=>rs.reduce((s,r)=>s+r.recallCheck!.features![i],0)/rs.length;
  const raw=DEFAULT_WEIGHTS.map((w,i)=>w*(1+Math.max(-.25,Math.min(.25,(mean(weak,i)-mean(good,i))*.5))));
  const sum=raw.reduce((a,b)=>a+b,0);return raw.map(w=>w/sum);
}
export type RecallSetting = 'off' | 'rare' | 'adaptive';
const KEY = 'retain.recall-checks';
export function readRecallSetting(): RecallSetting {
  const fallback = PUBLIC_MODE ? 'off' : 'adaptive';
  try { const v=localStorage.getItem(KEY); return v==='off'||v==='rare'||v==='adaptive'?v:fallback; } catch { return fallback; }
}
export function saveRecallSetting(v: RecallSetting) { localStorage.setItem(KEY,v); }
const clamp=(n:number)=>Math.min(1,Math.max(0,n));
export function reviewsByCard(reviews: ReviewRec[]) {
  const out=new Map<string,ReviewRec[]>();
  for(const r of reviews){const a=out.get(r.cardId);if(a)a.push(r);else out.set(r.cardId,[r]);}
  return out;
}
/** Only a first attempt after >=24h without another attempt is evidence of delayed recall. */
export function delayedFirsts(reviews: ReviewRec[]) {
  const sessions=groupCardReviews(reviews).reverse();
  return sessions.flatMap((s,i)=>i>0 && s.firstAt-sessions[i-1].lastAt>=DAY_MS && s.attempts[0].attempt===1 ? [s.attempts[0]] : []);
}
export function recallRisk(card: CardRec, reviews: ReviewRec[], now: Date, weights=DEFAULT_WEIGHTS): RecallCheck | undefined {
  const sessions=groupCardReviews(reviews.filter(r=>r.ts<=now.getTime())).slice(0,8);
  if(!sessions.length||card.fsrs.state===State.New||now.getTime()-sessions[0].lastAt<DAY_MS)return;
  const first=sessions.map(s=>s.attempts[0]).filter(r=>r.attempt===1);
  if(!first.length)return;
  const delayed=delayedFirsts(reviews.filter(r=>r.ts<=now.getTime())).slice(-6).reverse();
  const sample=delayed.length?delayed:first;
  const weighted=(f:(r:ReviewRec)=>number)=>sample.reduce((v,r,i)=>v+f(r)*Math.pow(.75,i),0)/sample.reduce((v,_,i)=>v+Math.pow(.75,i),0);
  const weak=weighted(r=>r.rating===1?1:r.rating===2?.65:0);
  const repeats=sessions.reduce((v,s,i)=>v+clamp((s.attempts.length-1)/3)*Math.pow(.75,i),0)/sessions.reduce((v,_,i)=>v+Math.pow(.75,i),0);
  const lastSuccess=reviews.filter(r=>r.rating>=3&&r.ts<=now.getTime()).reduce((v,r)=>Math.max(v,r.ts),0);
  const age=lastSuccess?clamp((now.getTime()-lastSuccess)/(21*DAY_MS)):1;
  const failures=new Set(sample.filter(r=>r.rating<3).map(r=>Math.floor(r.ts/DAY_MS))).size;
  const inconsistent=sample.some(r=>r.rating<3)&&sample.some(r=>r.rating>=3)?1:0;
  const retr=clamp(1-retrievability(card.fsrs,now));
  const features=[retr,weak,repeats,age,clamp(failures/3),inconsistent];
  const risk=Math.round(100*features.reduce((sum,x,i)=>sum+x*weights[i],0));
  const reasons:string[]=[];
  if(weak>.15)reasons.push('Previous first-attempt difficulty');
  if(repeats>.12)reasons.push('Needed repeated attempts');
  if(failures>=2)reasons.push('Difficulty on separate days');
  if(age>.25)reasons.push('Time since successful recall');
  if(retr>.08)reasons.push('Estimated forgetting risk');
  if(!reasons.length)reasons.push('Occasional retention verification');
  return {risk,reasons,features};
}
export function checkGap(reviews: ReviewRec[], setting: RecallSetting, now: Date) {
  const checks=reviews.filter(r=>r.recallCheck&&r.attempt===1&&r.ts<=now.getTime()&&r.ts>=now.getTime()-60*DAY_MS);
  if(setting==='rare')return 35;
  if(checks.length>=8 && checks.filter(r=>r.rating>=3).length/checks.length>=.85)return 35;
  return 25;
}
/** Extras never displace regular cards. No fresh, due, recently rated or already queued card is inserted. */
export function addRecallChecks(session: Session, all: CardRec[], scope: CardRec[], decks: Deck[], reviews: ReviewRec[], now: Date, setting: RecallSetting, seed=0): Session {
  if(setting==='off')return session;
  const gap=checkGap(reviews,setting,now);
  const count=Math.min(3,Math.floor(session.queue.length/gap));
  if(!count)return session;
  const used=new Set(session.order), scopeIds=new Set(scope.map(c=>c.id));
  const byDeck=new Map(decks.map(d=>[d.id,d]));
  const subject=(d:Deck|undefined)=>d?.subject.trim().toLowerCase()||'';
  const topicParents=new Set(scope.map(c=>byDeck.get(c.deckId)?.folderId).filter(Boolean));
  const subjects=new Set(scope.map(c=>subject(byDeck.get(c.deckId))).filter(Boolean));
  const byCard=reviewsByCard(reviews);
  const weights=personalWeights(reviews,now);
  const candidates=all.flatMap(c=>{
    if(used.has(c.id)||c.due<=now.getTime())return [];
    const score=recallRisk(c,byCard.get(c.id)??[],now,weights);
    if(!score||score.risk<15)return [];
    const d=byDeck.get(c.deckId);
    const tier=scopeIds.has(c.id)||(d?.folderId&&topicParents.has(d.folderId))?0:subjects.has(subject(d))?1:2;
    return [{id:c.id,tier,score}];
  }).sort((a,b)=>b.score.risk-a.score.risk||a.id.localeCompare(b.id));
  const checks:Record<string,RecallCheck>={};const order:string[]=[];
  for(let i=0;i<session.queue.length;i++){
    order.push(session.queue[i]);
    if((i+1)%gap!==0||Object.keys(checks).length>=count)continue;
    // Deterministic pseudo-random bucket; fall back to relevant available candidates.
    const roll=((Math.imul(seed+i+1,2654435761)>>>0)%100);
    const preferred=roll<50?0:roll<85?1:2;
    const index=candidates.findIndex(c=>c.tier===preferred);
    const fallback=[0,1,2].map(t=>candidates.findIndex(c=>c.tier===t)).find(j=>j>=0);
    const pick=index>=0?index:fallback;
    if(pick===undefined)continue;
    const [chosen]=candidates.splice(pick,1);
    checks[chosen.id]=chosen.score;order.push(chosen.id);
  }
  return {...session,queue:order,order:[...order],total:order.length,recallChecks:checks};
}
export function retentionReport(cards:CardRec[],reviews:ReviewRec[],now:Date,includeRisk=true){
  const byCard=reviewsByCard(reviews);
  const decks=new Map<string,{cards:number;tested:number;attempts:number;good:number;previousAttempts:number;previousGood:number;fragile:number}>();
  const fragile:{id:string;deckId:string;front:string;risk:number;reasons:string[]}[]=[];
  const weights=includeRisk?personalWeights(reviews,now):undefined;
  for(const c of cards){
    const rs=(byCard.get(c.id)??[]).filter(r=>r.ts<=now.getTime());
    const d=decks.get(c.deckId)??{cards:0,tested:0,attempts:0,good:0,previousAttempts:0,previousGood:0,fragile:0};
    d.cards++;
    const delayed=delayedFirsts(rs);
    const recent=delayed.filter(r=>r.ts>=now.getTime()-30*DAY_MS);
    const previous=delayed.filter(r=>r.ts>=now.getTime()-60*DAY_MS&&r.ts<now.getTime()-30*DAY_MS);
    if(recent.length)d.tested++;
    d.attempts+=recent.length;d.good+=recent.filter(r=>r.rating>=3).length;
    d.previousAttempts+=previous.length;d.previousGood+=previous.filter(r=>r.rating>=3).length;
    if(includeRisk){
      const sessions=groupCardReviews(rs).slice(0,6);
      const falseMastery=sessions.some(s=>s.attempts[0].attempt===1&&s.attempts[0].rating<3&&s.attempts.slice(1).some(r=>r.rating>=3));
      const risk=recallRisk(c,rs,now,weights);
      if(falseMastery&&(!recent.length||recent[recent.length-1].rating<3))d.fragile++;
      if(risk)fragile.push({id:c.id,deckId:c.deckId,front:c.front,...risk});
    }
    decks.set(c.deckId,d);
  }
  return {decks,fragile:fragile.sort((a,b)=>b.risk-a.risk)};
}
