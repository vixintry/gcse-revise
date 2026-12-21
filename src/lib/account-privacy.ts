/** Account-scoped optional settings; deliberately separate from terms and legal consent. */
export type PrivacyPurpose='written_answers'|'learning_patterns'|'recall_checks';
export type PrivacyChoice='off'|'on'|'rare'|'adaptive';
export type PrivacyRecall='off'|'rare'|'adaptive';
export type PrivacyChoices={writtenAnswers:boolean;patterns:boolean;recall:PrivacyRecall};
export const offPrivacy=():PrivacyChoices=>({writtenAnswers:false,patterns:false,recall:'off'});

export function validPrivacyChoice(purpose:unknown,choice:unknown):boolean{
  if(purpose==='written_answers'||purpose==='learning_patterns')return choice==='off'||choice==='on';
  return purpose==='recall_checks'&&(choice==='off'||choice==='rare'||choice==='adaptive');
}
export function parsePrivacyChoices(raw:unknown):PrivacyChoices|null{
  if(!Array.isArray(raw)||raw.length>3)return null;
  const result=offPrivacy();
  const seen=new Set<string>();
  for(const row of raw){
    if(!row||typeof row!=='object'||!validPrivacyChoice(row.purpose,row.choice)||seen.has(row.purpose)||
      typeof row.updated_at!=='string'||!Number.isFinite(Date.parse(row.updated_at)))return null;
    seen.add(row.purpose);
    if(row.purpose==='written_answers')result.writtenAnswers=row.choice==='on';
    if(row.purpose==='learning_patterns')result.patterns=row.choice==='on';
    if(row.purpose==='recall_checks')result.recall=row.choice as PrivacyRecall;
  }
  return result;
}
type Reader=()=>Promise<PrivacyChoices>;
let reader:Reader|null=null;
let revision=0;
let pendingChanges=0;
export function setPrivacyReader(next:Reader|null){
  reader=next;
  revision++;
}
/** A change in this tab invalidates in-flight reads and temporarily pauses optional processing. */
export function beginPrivacyChange():()=>void{
  pendingChanges++;revision++;
  let ended=false;
  return ()=>{if(!ended){ended=true;pendingChanges--;revision++;}};
}
/** No cached opt-in authorises processing. Failure/timeout/session change always means off. */
export async function readPrivacyForProcessing(timeoutMs=1500):Promise<PrivacyChoices>{
  const current=reader,version=revision;
  if(!current||pendingChanges)return offPrivacy();
  let timer:ReturnType<typeof setTimeout>|undefined;
  try{
    const result=await Promise.race([current(),new Promise<PrivacyChoices>(resolve=>{
      timer=setTimeout(()=>resolve(offPrivacy()),timeoutMs);
    })]);
    return reader===current&&revision===version&&!pendingChanges?result:offPrivacy();
  }catch{return offPrivacy();}
  finally{if(timer!==undefined)clearTimeout(timer);}
}
export class RecallPreferenceUnavailable extends Error{
  constructor(){super('Optional recall checks are off or the account preference could not be verified.');this.name='RecallPreferenceUnavailable';}
}
