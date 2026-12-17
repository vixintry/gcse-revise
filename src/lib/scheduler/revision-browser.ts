import type {CardRec,Deck,ReviewRec} from '../db';
import {byPosition} from '../order';
import {State,type Grade} from './fsrs';
import {currentCardId,type Session} from './session';

export type CardHistorySummary={ts:number;rating:Grade;id:string};
export type BrowserFilter='all'|'studied'|'due'|'new'|'weak'|'batch';
export function latestCardHistory(reviews:Pick<ReviewRec,'id'|'cardId'|'ts'|'rating'>[]):Map<string,CardHistorySummary>{
  const latest=new Map<string,CardHistorySummary>();
  for(const r of reviews){
    const old=latest.get(r.cardId);
    if(!old||r.ts>old.ts||(r.ts===old.ts&&r.id>old.id))latest.set(r.cardId,{id:r.id,ts:r.ts,rating:r.rating});
  }
  return latest;
}

export function browserRows(cards:CardRec[],decks:ReadonlyMap<string,Deck>,history:ReadonlyMap<string,CardHistorySummary>,session:Session,previous:ReadonlySet<string>,filter:BrowserFilter,search:string,now:number){
  const terms=search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const queued=new Set(session.queue),done=new Set(session.done),skipped=new Set(session.skipped),current=currentCardId(session);
  return cards.map(card=>{
    const last=history.get(card.id);
    const studied=Boolean(last)||card.fsrs.state!==State.New;
    const due=card.fsrs.state!==State.New&&card.due<=now;
    const weak=Boolean(last&&last.rating<=2)||card.fsrs.lapses>0||(card.fsrs.state!==State.New&&card.fsrs.difficulty>=7);
    const status=current===card.id?'Current':done.has(card.id)?'Done this batch':skipped.has(card.id)?'Skipped this batch':queued.has(card.id)?'Up next':previous.has(card.id)?'Earlier batch':due?'Due':studied?'Previously studied':'New';
    const blocked=Boolean(session.recallChecks?.[card.id]&&queued.has(card.id));
    return {card,last,studied,due,weak,status,blocked,deck:decks.get(card.deckId)?.name??''};
  }).filter(row=>{
    const {card,studied,due,weak}=row;
    const matches=filter==='all'||(filter==='studied'&&studied)||(filter==='due'&&due)||(filter==='new'&&!studied)||(filter==='weak'&&weak)||(filter==='batch'&&(queued.has(card.id)||done.has(card.id)||skipped.has(card.id)));
    const haystack=[card.front,card.topic??'',row.deck].join(' ').toLowerCase();
    return matches&&terms.every(t=>haystack.includes(t));
  }).sort((a,b)=>(filter==='studied'||filter==='weak'?((b.last?.ts??b.card.fsrs.last_review?.getTime()??0)-(a.last?.ts??a.card.fsrs.last_review?.getTime()??0)):0)||a.deck.localeCompare(b.deck)||a.card.deckId.localeCompare(b.card.deckId)||byPosition(a.card,b.card));
}
