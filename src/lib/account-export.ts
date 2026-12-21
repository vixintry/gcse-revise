import {SYNC_TABLES} from './sync/serialize';
export const EXPORT_TABLES=[...SYNC_TABLES,'retain_support','retain_terms_acceptances','retain_privacy_preferences'] as const;
export type AccountExport={owner:string;exported_at:string;records:Record<string,unknown[]>};
export function parseAccountExport(raw:unknown,owner:string):AccountExport{
  if(!raw||typeof raw!=='object')throw Error('Invalid account export.');
  const value=raw as Record<string,unknown>;
  if(value.owner!==owner||typeof value.exported_at!=='string'||!Number.isFinite(Date.parse(value.exported_at))||!value.records||typeof value.records!=='object')throw Error('Invalid account export.');
  const records=value.records as Record<string,unknown>;
  const safe:Record<string,unknown[]>={};
  for(const table of EXPORT_TABLES){
    const rows=records[table];
    if(!Array.isArray(rows)||rows.some(r=>!r||typeof r!=='object'||r.user_id!==owner))throw Error('Account export could not be verified.');
    safe[table]=rows;
  }
  return {owner,exported_at:value.exported_at,records:safe};
}
