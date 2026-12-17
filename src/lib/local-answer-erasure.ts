import type {AppDB} from './db';
/** Remove written answers from this browser only, after confirmed cloud erasure.
 * The account guard is checked inside the same transaction. Ratings and schedules stay.
 */
export async function eraseLocalWrittenAnswers(db:AppDB,owner:string,isCurrent:()=>boolean){
  return db.transaction('rw',db.meta,db.reviews,async()=>{
    if((await db.meta.get('userId'))?.value!==owner||!isCurrent())throw Error('Account changed.');
    const changed=await db.reviews.filter(r=>r.typedAnswer!==undefined).modify(r=>{
      delete r.typedAnswer;
      r.writtenAnswerErased=true;
    });
    if(!isCurrent())throw Error('Account changed.');
    return changed;
  });
}
