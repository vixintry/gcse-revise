import type { AppDB } from './db';
import { SYNC_TABLES, fromData, updatedOf } from './sync/serialize';
import { assemblePlan, replacePlan, type PlannerRecord } from './planner-store';
import { parsePlan } from './revision-plan';

const object=(v:unknown):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const dateOk=(v:unknown)=>v instanceof Date&&Number.isFinite(v.getTime());
export function prepareBackup(raw:string){
  const b:unknown=JSON.parse(raw);
  if(!object(b)||!Array.isArray(b.decks)||!Array.isArray(b.cards)||!Array.isArray(b.reviews))throw new Error('Not a Retain full backup.');
  const unsupported=Object.keys(b).filter(k=>!['meta','tombstones','localPlan',...SYNC_TABLES].includes(k)&&(!Array.isArray(b[k])||b[k].length>0));
  if(unsupported.length)throw new Error('This version cannot restore these backup stores: '+unsupported.join(', ')+'. Keep the original backup.');
  const rows=SYNC_TABLES.map(table=>{
    const source=b[table]??[];
    if(!Array.isArray(source))throw new Error('Invalid backup store: '+table);
    const ids=new Set<string>();
    const records=source.map((r:unknown)=>{
      if(!object(r)||typeof r.id!=='string'||!r.id||r.id.length>100||ids.has(r.id))throw new Error('Invalid or duplicate record in '+table);
      ids.add(r.id);
      const clean=fromData(table,r);
      if((table==='decks'||table==='folders')&&typeof clean.name!=='string')throw new Error('Invalid deck or folder.');
      if(table==='cards'&&(!dateOk(clean.fsrs?.due)||typeof clean.deckId!=='string'||typeof clean.front!=='string'||typeof clean.back!=='string'||!Number.isFinite(clean.due)))throw new Error('Invalid flashcard or schedule.');
      if(table==='reviews'&&(!Number.isFinite(clean.ts)||typeof clean.cardId!=='string'||(clean.prevFsrs&&!dateOk(clean.prevFsrs.due))))throw new Error('Invalid review.');
      if(!Number.isFinite(updatedOf(table,clean)))throw new Error('Invalid timestamp.');
      if(new TextEncoder().encode(JSON.stringify(clean)).length>150000)throw new Error('A backup record exceeds the cloud size limit.');
      return {...clean,dirty:1 as const};
    });
    return {table,records};
  });
  const planner=rows.find(x=>x.table==='planner_records')!.records as unknown as PlannerRecord[];
  if(planner.length){
    const p=assemblePlan(planner);
    if(!p)throw new Error('Backup has an incomplete revision planner.');
    parsePlan(JSON.stringify(p));
  }
  const legacy=typeof b.localPlan==='string'&&b.localPlan?parsePlan(b.localPlan):null;
  return {rows,legacy:planner.length?null:legacy};
}

/** Restore only to a newly signed-in, empty destination. Never import session, cursors, owner IDs or deletion queue. */
export async function restoreBackup(db:AppDB,raw:string,guard?:{owner:string;isCurrent:()=>boolean}){
  const {rows,legacy}=prepareBackup(raw);
  const tables=SYNC_TABLES.map(t=>db.table(t));
  await db.transaction('rw',[...tables,db.meta,db.tombstones],async()=>{
    const owner=(await db.meta.get('userId'))?.value;
    if(guard&&(owner!==guard.owner||!guard.isCurrent()))throw new Error('Account changed. No backup was restored.');
    if(!owner||!(await db.meta.get('lastSyncAt'))?.value)throw new Error('Sign into the new account and complete its first sync before restoring.');
    if((await Promise.all(tables.map(t=>t.count()))).some(Boolean)||await db.tombstones.count())throw new Error('Destination is not empty. No existing records were changed.');
    for(const {table,records} of rows)if(records.length)await db.table(table).bulkAdd(records);
    if(legacy)await replacePlan(db,legacy,true);
    if(guard&&!guard.isCurrent())throw new Error('Account changed. No backup was restored.');
  });
  return rows.map(({table,records})=>({table,count:records.length}));
}
