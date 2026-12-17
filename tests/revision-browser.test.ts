import {describe,it,expect} from 'vitest';
import {browserRows,latestCardHistory,revisionTree,revisionFolderPaths} from '@/lib/scheduler/revision-browser';
import {newFsrsCard,State} from '@/lib/scheduler/fsrs';
import {createSession,rate} from '@/lib/scheduler/session';
import type {CardRec,Deck,Folder} from '@/lib/db';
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


describe('revision topic hierarchy',()=>{
  const folder=(id:string,name:string,parentId?:string,position=0):Folder=>({id,name,parentId,position,createdAt:now,updatedAt:now});
  const physics=folder('physics','Physics');
  const forces=folder('forces','Forces','physics',1);
  const energy=folder('energy','Energy','physics',0);
  const motion=folder('motion','Motion','forces');
  const other=folder('chem','Chemistry');
  const nested=[physics,forces,energy,motion,other];
  const d1={...deck,id:'d',name:'Newton’s laws',folderId:'motion',position:0};
  const d2={...deck,id:'e',name:'Energy transfers',folderId:'energy',position:0};
  const d3={...deck,id:'c',name:'Atomic structure',folderId:'chem',position:0};
  it('keeps the selected subject’s real topic/deck nesting and manual order',()=>{
    const tree=revisionTree(nested,[d1,d2,d3],{folderId:'physics'});
    expect(tree.map(n=>n.id)).toEqual(['energy','forces']);
    expect(tree[1]).toMatchObject({kind:'folder',id:'forces',children:[{id:'motion',kind:'folder',children:[{id:'d',kind:'deck'}]}]});
    expect(JSON.stringify(tree)).not.toContain('Atomic structure');
    expect(revisionFolderPaths(tree,'Physics').get('d')).toBe('Physics Forces Motion');
  });
  it('keeps empty folders and restricts deck-only review to the chosen deck',()=>{
    const tree=revisionTree(nested,[d1],{folderId:'physics'});
    expect(tree[0]).toMatchObject({id:'energy',children:[]});
    expect(revisionTree(nested,[d1,d2,d3],{deckId:'d'})).toEqual([{kind:'deck',id:'d',name:'Newton’s laws'}]);
  });
  it('searches real ancestor folder names without revealing answers',()=>{
    const tree=revisionTree(nested,[d1,d2,d3],{folderId:'physics'});
    expect(browserRows(cards,new Map([['d',d1]]),history,main,new Set(),'all','forces yesterday',now,revisionFolderPaths(tree,'Physics')).map(r=>r.card.id)).toEqual(['a']);
    expect(browserRows(cards,new Map([['d',d1]]),history,main,new Set(),'all','answer',now,revisionFolderPaths(tree)).length).toBe(0);
  });
  it('handles cyclic or missing parents and preserves access to in-scope orphan cards',()=>{
    const bad=[folder('a','A','b'),folder('b','B','a'),folder('orphan','Orphan','missing')];
    const tree=revisionTree(bad,[{...deck,id:'cyclic',folderId:'b'},{...deck,id:'unfiled',folderId:'missing'}],{},['missing-deck']);
    const paths=revisionFolderPaths(tree);
    expect(paths.has('cyclic')).toBe(true);expect(paths.has('unfiled')).toBe(true);expect(paths.has('missing-deck')).toBe(true);
    expect(revisionTree(bad,[{...deck,id:'cyclic',folderId:'b'}],{folderId:'a'})).toMatchObject([{id:'b',children:[{id:'cyclic'}]}]);
  });
});
