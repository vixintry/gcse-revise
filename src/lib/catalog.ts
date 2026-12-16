import raw from '../content/catalog.json';
import { parseTopicBatch, nameKey } from './topic-batch';

export interface CatalogEntry {
  id:string; qualification:string; tier:string; reviewedAt:string; source:string;
}
/** The owner publishes only manually authored and audited topic payloads.
 * No private user exports, schedules or AI-created sample content belong here.
 */
export function validateCatalog(input:unknown) {
  if(!Array.isArray(input))throw new Error('Catalogue must be an array.');
  const ids=new Set<string>();
  const destinations=new Set<string>();
  return input.map((value:unknown)=>{
    if(!value||typeof value!=='object')throw new Error('Invalid catalogue entry.');
    const e=value as CatalogEntry;
    if(typeof e.id!=='string'||!/^[a-z0-9-]{1,80}$/.test(e.id)||ids.has(e.id)||
      typeof e.qualification!=='string'||!e.qualification.trim()||e.qualification.length>25||
      typeof e.tier!=='string'||!e.tier.trim()||e.tier.length>20||
      typeof e.reviewedAt!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(e.reviewedAt)||
      !Number.isFinite(Date.parse(e.reviewedAt))||new Date(e.reviewedAt).toISOString().slice(0,10)!==e.reviewedAt||
      typeof e.source!=='string')throw new Error('Invalid or duplicate catalogue entry.');
    ids.add(e.id);
    const batch=parseTopicBatch(e.source);
    if(!batch.subject||!batch.topic||!batch.examBoard||batch.examBoard.length>40||batch.topic.length>80||batch.duplicates)throw new Error('Catalogue needs valid metadata and unique questions.');
    const destination=[batch.subject,batch.examBoard,e.qualification,e.tier].join(' · ');
    if(destination.length>80)throw new Error('Catalogue subject folder is too long.');
    const key=nameKey(destination)+'/'+nameKey(batch.topic);
    if(destinations.has(key))throw new Error('Duplicate catalogue destination.');
    destinations.add(key);
    return {...e,batch:{...batch,subject:destination},subject:batch.subject,topic:batch.topic,examBoard:batch.examBoard,cards:batch.decks.reduce((n,d)=>n+d.cards.length,0)};
  });
}
export const catalog=validateCatalog(raw);
