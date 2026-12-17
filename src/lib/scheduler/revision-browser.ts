import type {CardRec,Deck,Folder,ReviewRec} from '../db';
import {byPosition,visibleParents} from '../order';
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

export function browserRows(cards:CardRec[],decks:ReadonlyMap<string,Deck>,history:ReadonlyMap<string,CardHistorySummary>,session:Session,previous:ReadonlySet<string>,filter:BrowserFilter,search:string,now:number,folderPaths:ReadonlyMap<string,string>=new Map()){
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
    const haystack=[card.front,card.topic??'',row.deck,folderPaths.get(card.deckId)??''].join(' ').toLowerCase();
    return matches&&terms.every(t=>haystack.includes(t));
  }).sort((a,b)=>(filter==='studied'||filter==='weak'?((b.last?.ts??b.card.fsrs.last_review?.getTime()??0)-(a.last?.ts??a.card.fsrs.last_review?.getTime()??0)):0)||a.deck.localeCompare(b.deck)||a.card.deckId.localeCompare(b.card.deckId)||byPosition(a.card,b.card));
}


/** The navigator reflects the saved library, not an alphabetical list of card topics.
 * A folder review starts at that folder's children; a deck review shows only that deck.
 * Missing parents and cycles are handled without changing stored folder relationships.
 */
export type RevisionNode =
  | {kind:'folder';id:string;name:string;children:RevisionNode[]}
  | {kind:'deck';id:string;name:string};
export function revisionTree(folders:readonly Folder[],decks:readonly Deck[],scope:{folderId?:string|null;deckId?:string|null},cardDeckIds:readonly string[]=[]):RevisionNode[]{
  const ds=new Map(decks.map(d=>[d.id,d]));
  if(scope.deckId&&!scope.folderId){
    const deck=ds.get(scope.deckId);
    return deck||cardDeckIds.includes(scope.deckId)?[{kind:'deck',id:scope.deckId,name:deck?.name??'Deck'}]:[];
  }
  const visible=visibleParents(folders);
  const folderChildren=new Map<string|undefined,Folder[]>();
  const deckChildren=new Map<string|undefined,Deck[]>();
  for(const folder of folders){
    // Selected folder sessions use the same raw descendants as the scheduler.
    const parent=scope.folderId?folder.parentId:visible.folder(folder);
    const group=folderChildren.get(parent)??[];group.push(folder);folderChildren.set(parent,group);
  }
  for(const deck of decks){
    const parent=scope.folderId?deck.folderId:visible.deck(deck);
    const group=deckChildren.get(parent)??[];group.push(deck);deckChildren.set(parent,group);
  }
  const visited=new Set<string>(scope.folderId?[scope.folderId]:[]);
  const included=new Set<string>();
  function children(parent?:string):RevisionNode[]{
    const entries=[...(folderChildren.get(parent)??[]).map(item=>({kind:'folder' as const,item})),...(deckChildren.get(parent)??[]).map(item=>({kind:'deck' as const,item}))].sort((a,b)=>byPosition(a.item,b.item));
    const nodes:RevisionNode[]=[];
    for(const {kind,item} of entries){
      if(kind==='folder'){
        if(visited.has(item.id))continue;
        visited.add(item.id);nodes.push({kind,id:item.id,name:item.name,children:children(item.id)});
      }else if(!included.has(item.id)){
        included.add(item.id);nodes.push({kind,id:item.id,name:item.name});
      }
    }
    return nodes;
  }
  const nodes=children(scope.folderId??undefined);
  // Keep orphaned in-scope cards accessible without showing unrelated library decks.
  for(const id of new Set(cardDeckIds))if(!included.has(id)){included.add(id);nodes.push({kind:'deck',id,name:ds.get(id)?.name??'Deck'});}
  return nodes;
}

export function revisionFolderPaths(nodes:readonly RevisionNode[],root=''):Map<string,string>{
  const paths=new Map<string,string>();
  function walk(items:readonly RevisionNode[],ancestors:string[]){
    for(const item of items){
      if(item.kind==='folder')walk(item.children,[...ancestors,item.name]);
      else paths.set(item.id,ancestors.join(' '));
    }
  }
  walk(nodes,root?[root]:[]);
  return paths;
}
