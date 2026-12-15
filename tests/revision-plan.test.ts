import { describe, expect, it } from 'vitest';
import { parsePlan, currentWeek, progress, updateTask, type RevisionPlan } from '../src/lib/revision-plan';
const plan: RevisionPlan = {version:1,title:'Example',deadline:'2027-02-15',assumptions:[],subjects:[],phases:[],guidance:[],weeks:[
  {id:'w1',label:'Week 1',start:'2027-01-04',end:'2027-01-10',tasks:[{id:'t1',day:'2027-01-05',time:'17:00',minutes:20,subject:'Retain',topic:'Review',deliverable:'Review due cards',done:false}]},
  {id:'w2',label:'Week 2',start:'2027-01-11',end:'2027-01-17',tasks:[]}
]};
describe('revision planner',()=>{
  it('round trips a plan',()=>expect(parsePlan(JSON.stringify(plan))).toEqual(plan));
  it('rejects invalid versions, dates and duplicate task IDs',()=>{
    expect(()=>parsePlan(JSON.stringify({...plan,version:2}))).toThrow();
    expect(()=>parsePlan(JSON.stringify({...plan,deadline:'2027-02-30'}))).toThrow();
    const w=plan.weeks[0];
    expect(()=>parsePlan(JSON.stringify({...plan,weeks:[{...w,tasks:[...w.tasks,...w.tasks]}]}))).toThrow();
  });
  it('selects the current, next or final week',()=>{
    expect(currentWeek(plan,'2027-01-01')).toBe('w1');
    expect(currentWeek(plan,'2027-01-12')).toBe('w2');
    expect(currentWeek(plan,'2027-02-12')).toBe('w2');
  });
  it('updates only the selected task and counts completed minutes',()=>{
    const next=updateTask(plan,'w1','t1',{done:true});
    expect(progress(next.weeks[0].tasks)).toEqual({count:1,done:1,total:20,completed:20});
    expect(plan.weeks[0].tasks[0].done).toBe(false);
    expect(next.weeks[1]).toBe(plan.weeks[1]);
  });
});
