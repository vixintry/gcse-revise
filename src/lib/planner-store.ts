import type { AppDB } from './db';
import { systemClock } from './clock';
import { parsePlan, type PlanTask, type PlanWeek, type RevisionPlan } from './revision-plan';
import { catchUpMoves } from './planner-schedule';

type Base = { id: string; generation: string; updatedAt: number; dirty: 0|1 };
type Header = Base & { kind:'header'; plan: Omit<RevisionPlan,'weeks'>; weeks: Omit<PlanWeek,'tasks'>[]; count:number };
type Task = Base & { kind:'task'; task:PlanTask; editAt:number; doneAt:number };
export type PlannerRecord = Header | Task;
const HEADER='active-plan';
const nextStamp=(r:PlannerRecord)=>Math.max(systemClock.now(),r.updatedAt+1);

export function assemblePlan(records: PlannerRecord[]): RevisionPlan|null {
  const h=records.find((r):r is Header=>r.id===HEADER&&r.kind==='header');
  if(!h)return null;
  const tasks=records.filter((r):r is Task=>r.kind==='task'&&r.generation===h.generation);
  if(tasks.length!==h.count)return null; // wait for a complete cloud download
  return {...h.plan,weeks:h.weeks.map(w=>({...w,tasks:tasks.filter(r=>r.task.day>=w.start&&r.task.day<=w.end).map(r=>r.task)}))};
}

export async function replacePlan(db:AppDB, input:RevisionPlan, onlyIfEmpty=false):Promise<boolean>{
  const p=parsePlan(JSON.stringify(input));
  const {weeks,...metadata}=p;
  const generation=typeof crypto!=='undefined'&&'randomUUID' in crypto?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
  return db.transaction('rw',db.planner_records,db.tombstones,async()=>{
    const previous=await db.planner_records.get(HEADER);
    if(previous&&onlyIfEmpty)return false;
    const now=previous?nextStamp(previous):systemClock.now();
    const tasks=weeks.flatMap(w=>w.tasks);
    const h:Header={id:HEADER,kind:'header',generation,updatedAt:now,dirty:1,plan:metadata,weeks:weeks.map(({tasks:_tasks,...w})=>w),count:tasks.length};
    const rows:PlannerRecord[]=[h,...tasks.map((task,i):Task=>({id:generation+':'+i,kind:'task',generation,updatedAt:now,dirty:1,task,editAt:now,doneAt:now}))];
    if(rows.some(r=>new TextEncoder().encode(JSON.stringify(r)).length>150000))throw new Error('A plan record exceeds the cloud size limit.');
    const old=(await db.planner_records.toArray()).filter(r=>r.id!==HEADER);
    if(old.length){
      await db.tombstones.bulkPut(old.map(r=>({key:'planner_records:'+r.id,table:'planner_records' as const,id:r.id,deletedAt:Math.max(now,r.updatedAt+1)})));
      await db.planner_records.bulkDelete(old.map(r=>r.id));
    }
    await db.planner_records.bulkPut(rows);
    return true;
  });
}

export async function patchPlanTask(db:AppDB, generation:string, taskId:string, patch:Partial<Omit<PlanTask,'id'>>){
  await db.transaction('rw',db.planner_records,async()=>{
    const header=await db.planner_records.get(HEADER);
    if(header?.kind!=='header'||header.generation!==generation)throw new Error('The plan changed on another device. Reload the task.');
    const row=(await db.planner_records.where('generation').equals(generation).toArray()).find((r):r is Task=>r.kind==='task'&&r.task.id===taskId);
    if(!row)throw new Error('This task no longer exists.');
    const task={...row.task,...patch};
    const w=header.weeks.find(w=>w.start<=task.day&&task.day<=w.end);
    if(!w)throw new Error('Choose a date within the plan.');
    parsePlan(JSON.stringify({...header.plan,weeks:[{...w,tasks:[task]}]}));
    if(new TextEncoder().encode(JSON.stringify(task)).length>145000)throw new Error('Task exceeds the cloud size limit.');
    const now=nextStamp(row);
    const {done,...edit}=patch;
    await db.planner_records.put({...row,task,updatedAt:now,dirty:1,editAt:Object.keys(edit).length?now:row.editAt,doneAt:done!==undefined?now:row.doneAt});
  });
}

export async function rescheduleLate(db:AppDB,today:string,nowMinutes:number){
  return db.transaction('rw',db.planner_records,async()=>{
    const records=await db.planner_records.toArray();
    const p=assemblePlan(records);
    if(!p)return 0;
    const h=records.find((r):r is Header=>r.kind==='header'&&r.id===HEADER)!;
    const moves=catchUpMoves(p,today,nowMinutes);
    const byId=new Map(moves.map(m=>[m.taskId,m]));
    const rows=records.flatMap((r):Task[]=>{
      if(r.kind!=='task'||r.generation!==h.generation)return [];
      const m=byId.get(r.task.id);
      if(!m)return [];
      const now=nextStamp(r);
      return [{...r,task:{...r.task,day:m.day,time:m.time,originalDay:m.originalDay},updatedAt:now,editAt:now,dirty:1}];
    });
    if(rows.length)await db.planner_records.bulkPut(rows);
    return rows.length;
  });
}
