import type { PlanTask, RevisionPlan } from './revision-plan';

export type Move = { taskId: string; day: string; time: string; originalDay: string };
const minute = (t: string) => Number(t.slice(0,2))*60+Number(t.slice(3));
const hhmm = (m: number) => `${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
const datePlus = (d: string, n: number) => { const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10); };
export const isLate = (task: PlanTask, today: string, nowMinutes = 0) =>
  task.subject !== 'Rest' && !task.done && (task.day < today || (task.day === today && minute(task.time)+task.minutes <= nowMinutes));
export const canCarry = (t: PlanTask) => !['Rest','Retain','Weekly review'].includes(t.subject) && t.minutes>0;
const windows = (day: string, plan: RevisionPlan): { spans: [number,number][]; cap: number } => {
  const dow=new Date(day+'T00:00:00Z').getUTCDay();
  if(plan.availability){
    const a=plan.availability;
    if(!a.days.includes(dow))return {spans:[],cap:0};
    const start=minute(a.start);
    return {spans:[[start,start+a.minutes]],cap:a.minutes};
  }
  if(dow===1)return {spans:[],cap:0}; // volleyball/rest
  if(dow===5)return {spans:[[1020,1065],[1170,1230]],cap:90}; // Muay Thai
  if(dow===0||dow===6)return {spans:[[600,750],[840,990]],cap:240};
  return {spans:[[1020,1230]],cap:180};
};

/** Pure, deterministic catch-up suggestions. Never moves completed tasks, rest or recurring reviews.
 * Only searches the existing plan's dates up to two weeks ahead; unplaced tasks remain visible as late.
 * Avoids overlapping sessions and leaves a 10-minute gap between sessions.
 */
export function catchUpMoves(plan: RevisionPlan, today: string, nowMinutes = 0): Move[] {
  const tasks=plan.weeks.flatMap(w=>w.tasks);
  const late=tasks.filter(t=>isLate(t,today,nowMinutes)&&canCarry(t)).sort((a,b)=>(a.originalDay??a.day).localeCompare(b.originalDay??b.day)||a.time.localeCompare(b.time)||a.id.localeCompare(b.id));
  const days=new Map<string,PlanTask[]>();
  for(const t of tasks){const arr=days.get(t.day)??[];arr.push(t);days.set(t.day,arr);}
  const moves: Move[]=[];
  for(const t of late){
    for(let offset=0;offset<=14;offset++){
      const day=datePlus(today,offset);
      if(!plan.weeks.some(w=>w.start<=day&&day<=w.end))continue;
      // Do not push mock preparation beyond the provisional deadline while it is still ahead.
      if(today<=plan.deadline&&(t.originalDay??t.day)<=plan.deadline&&day>plan.deadline)break;
      const list=days.get(day)??[];
      if(list.some(x=>x.subject==='Rest'))continue;
      const {spans,cap}=windows(day,plan);
      const occupied=list.filter(x=>x.minutes>0&&x.id!==t.id);
      if(occupied.reduce((sum,x)=>sum+x.minutes,0)+t.minutes>cap)continue;
      let slot: number|undefined;
      for(const [lo,hi] of spans){
        const earliest=offset===0?Math.max(lo,Math.ceil((nowMinutes+10)/5)*5):lo;
        for(let start=earliest;start+t.minutes<=hi;start+=5){
          if(occupied.every(x=>start+t.minutes+10<=minute(x.time)||start>=minute(x.time)+x.minutes+10)){slot=start;break;}
        }
        if(slot!==undefined)break;
      }
      if(slot===undefined)continue;
      const originalDay=t.originalDay??t.day,time=hhmm(slot);
      moves.push({taskId:t.id,day,time,originalDay});
      days.set(t.day,(days.get(t.day)??[]).filter(x=>x.id!==t.id));
      days.set(day,[...(days.get(day)??[]),{...t,day,time,originalDay}]);
      break;
    }
  }
  return moves;
}
