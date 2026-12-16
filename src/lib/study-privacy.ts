import { PUBLIC_MODE } from './public-mode';

const PATTERNS_KEY='retain.optional-patterns';
/** Extra inference is opt-in for hosted profiles; preserve personal local app behaviour. */
export function patternTrackingEnabled(hosted=PUBLIC_MODE, storage?: Pick<Storage,'getItem'>): boolean {
  if(!hosted)return true;
  try{return (storage??localStorage).getItem(PATTERNS_KEY)==='on';}catch{return false;}
}
export function setPatternTracking(enabled:boolean,storage:Pick<Storage,'setItem'>=localStorage){
  storage.setItem(PATTERNS_KEY,enabled?'on':'off');
}
/** Only keep optional written answers when deliberately selected. Ratings always persist. */
export function savedTypedAnswer(answer:string,keep:boolean):string|undefined{
  return keep?answer:undefined;
}

const ANSWERS_KEY='retain.optional-written-answers.v1';
/** Persistent browser-profile choice; absence or inaccessible storage means off in hosted mode. */
export function writtenAnswersEnabled(hosted=PUBLIC_MODE,storage?:Pick<Storage,'getItem'>):boolean{
  if(!hosted)return true;
  try{return (storage??localStorage).getItem(ANSWERS_KEY)==='on';}catch{return false;}
}
export function setWrittenAnswers(enabled:boolean,storage:Pick<Storage,'setItem'>=localStorage){
  storage.setItem(ANSWERS_KEY,enabled?'on':'off');
}
