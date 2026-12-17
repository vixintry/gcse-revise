import type { KV } from './sync/remote';
export const SESSION_KEY='retain.session';
export const LOGOUT_KEY='retain.logout-generation';
const TAB_GENERATION='retain.tab-generation';
/** Credentials are tab-scoped. The shared logout generation contains no identity or credentials. */
export function hostedSessionStorage(tab:KV,shared:KV,newGeneration=()=>crypto.randomUUID()):KV{
  shared.removeItem(SESSION_KEY); // Never migrate persistent credentials.
  function current(){
    const generation=shared.getItem(LOGOUT_KEY)??'';
    if(tab.getItem(TAB_GENERATION)!==generation){
      tab.removeItem(SESSION_KEY);
      tab.setItem(TAB_GENERATION,generation);
    }
  }
  current();
  return {
    generation(){return shared.getItem(LOGOUT_KEY)??'';},
    getItem(key){current();return tab.getItem(key);},
    setItem(key,value){current();tab.setItem(key,value);},
    removeItem(key){
      tab.removeItem(key);
      if(key===SESSION_KEY){
        const generation=newGeneration();
        shared.setItem(LOGOUT_KEY,generation);
        tab.setItem(TAB_GENERATION,generation);
      }
    }
  };
}
