import { PUBLIC_MODE } from './public-mode';
/** Not enabled until the operator has published approved terms and deployed the migration. */
export const TERMS_ENABLED=PUBLIC_MODE&&process.env.NEXT_PUBLIC_RETAIN_TERMS==='1';
export interface TermsVersion {version:string;body:string;published_at:string}
export function parseTermsVersion(value:unknown):TermsVersion|null{
  if(!Array.isArray(value)||value.length!==1)return null;
  const v=value[0];
  if(!v||typeof v.version!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(v.version)||typeof v.body!=='string'||!v.body.trim()||v.body.length>30000||typeof v.published_at!=='string'||!Number.isFinite(Date.parse(v.published_at)))return null;
  return {version:v.version,body:v.body,published_at:v.published_at};
}
export function hasAcceptedVersion(value:unknown,version:string):boolean{
  return Array.isArray(value)&&value.some(v=>v&&v.version===version&&typeof v.accepted_at==='string'&&Number.isFinite(Date.parse(v.accepted_at)));
}
