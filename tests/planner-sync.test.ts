import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { assemblePlan, replacePlan, patchPlanTask, rescheduleLate } from '@/lib/planner-store';
import { catchUpMoves, isLate } from '@/lib/planner-schedule';
import { syncOnce, pendingCount } from '@/lib/sync/engine';
import { FakeCloud, device, type Device } from './fakeCloud';
import type { PlanTask, RevisionPlan } from '@/lib/revision-plan';

const task=(id:string,day:string,time:string,extra:Partial<PlanTask>={}):PlanTask=>({id,day,time,minutes:45,subject:'Physics',topic:'Waves',deliverable:'Questions',done:false,...extra});
const plan=(tasks:PlanTask[]):RevisionPlan=>({version:1,title:'Test',deadline:'2027-02-15',assumptions:[],subjects:[],phases:[],guidance:[],weeks:[{id:'w',label:'Week',start:'2027-01-04',end:'2027-01-10',tasks},{id:'w2',label:'Week 2',start:'2027-01-11',end:'2027-01-17',tasks:[]}]});
const open:Device[]=[];
const dev=(c:FakeCloud,user?:string)=>{const d=device(c,user);open.push(d);return d;};
afterEach(()=>{while(open.length)open.pop()!.db.close();});
const sync=(d:Device)=>syncOnce(d.db,d.remote);
const read=async(d:Device)=>assemblePlan(await d.db.planner_records.toArray());
const generation=async(d:Device)=>(await d.db.planner_records.get('active-plan'))!.generation;

describe('planner cloud sync',()=>{
  it('imports, downloads and retains offline completion across devices',async()=>{
    const c=new FakeCloud(),a=dev(c),b=dev(c);
    const p=plan([task('one','2027-01-05','17:00'),task('two','2027-01-06','17:00')]);
    await replacePlan(a.db,p);await sync(a);await sync(b);
    expect(await read(b)).toEqual(p);
    c.online=false;
    await patchPlanTask(b.db,await generation(b),'one',{done:true});
    expect(await pendingCount(b.db)).toBeGreaterThan(0);
    await expect(sync(b)).rejects.toMatchObject({code:'offline'});
    c.online=true;await sync(b);await sync(a);
    expect((await read(a))!.weeks[0].tasks.find(t=>t.id==='one')?.done).toBe(true);
    expect(await pendingCount(b.db)).toBe(0);
  });
  it('merges completion separately from a schedule edit',async()=>{
    const c=new FakeCloud(),a=dev(c),b=dev(c);
    await replacePlan(a.db,plan([task('one','2027-01-05','17:00')]));
    await sync(a);await sync(b);
    await patchPlanTask(a.db,await generation(a),'one',{done:true});
    await patchPlanTask(b.db,await generation(b),'one',{day:'2027-01-12',time:'18:00'});
    await sync(a);await sync(b);await sync(a);
    for(const d of [a,b])expect((await read(d))!.weeks[1].tasks[0]).toMatchObject({id:'one',done:true,day:'2027-01-12',time:'18:00'});
  });
  it('replacing a plan does not mix generations and a different account receives none',async()=>{
    const c=new FakeCloud(),a=dev(c),b=dev(c),other=dev(c,'user-2');
    await replacePlan(a.db,plan([task('one','2027-01-05','17:00')]));
    await sync(a);await sync(b);
    const p=plan([task('new','2027-01-08','17:00')]);
    await replacePlan(a.db,p);await sync(a);await sync(b);await sync(other);
    expect(await read(b)).toEqual(p);expect(await read(other)).toBeNull();
    expect(await replacePlan(b.db,plan([]),true)).toBe(false);
  });
  it('persists a cross-week catch-up date and syncs it',async()=>{
    const c=new FakeCloud(),a=dev(c),b=dev(c);
    await replacePlan(a.db,plan([task('one','2027-01-10','10:00')]));
    expect(await rescheduleLate(a.db,'2027-01-11',0)).toBe(1);
    await sync(a);await sync(b);
    expect((await read(b))!.weeks[1].tasks[0]).toMatchObject({day:'2027-01-12',originalDay:'2027-01-10',done:false});
  });
});
describe('catch-up rules',()=>{
  it('skips Mondays, protected days, completed work and recurring review',()=>{
    const p=plan([task('late','2027-01-04','17:00'),task('done','2027-01-04','18:00',{done:true}),task('recall','2027-01-04','19:00',{subject:'Retain'}),task('rest','2027-01-05','00:00',{subject:'Rest',minutes:0}),task('occupied','2027-01-06','17:00')]);
    const moves=catchUpMoves(p,'2027-01-04',20*60);
    expect(moves).toEqual([{taskId:'late',day:'2027-01-06',time:'17:55',originalDay:'2027-01-04'}]);
    expect(isLate(p.weeks[0].tasks[1],'2027-01-05')).toBe(false);
  });
  it('leaves work late if there is no space, and does not move it after the mock deadline',()=>{
    const p=plan([task('late','2027-01-04','17:00',{minutes:180}),task('occupied','2027-01-05','17:00',{minutes:90})]);
    p.deadline='2027-01-05';
    expect(catchUpMoves(p,'2027-01-05',0)).toEqual([]);
  });
});
