/** Bounded in-memory backstop; hosted integrations also require a durable quota. */
export function makeLimiter(limit:number,windowMs:number,now:()=>number=Date.now,maxKeys=10000){
  const hits=new Map<string,number[]>();
  let lastSweep=now();
  return (key:string):boolean=>{
    const t=now();
    if(t-lastSweep>=windowMs||(!hits.has(key)&&hits.size>=maxKeys)){
      for(const [k,values] of hits){
        const live=values.filter(x=>t-x<windowMs);
        if(live.length)hits.set(k,live);else hits.delete(k);
      }
      lastSweep=t;
    }
    // Fail closed rather than evict an active bucket and reset its quota.
    if(!hits.has(key)&&hits.size>=maxKeys)return false;
    const recent=(hits.get(key)??[]).filter(x=>t-x<windowMs);
    if(recent.length>=limit){hits.set(key,recent);return false;}
    recent.push(t);hits.set(key,recent);return true;
  };
}
