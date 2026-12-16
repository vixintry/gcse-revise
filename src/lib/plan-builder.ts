import { parsePlan, type RevisionPlan, type PlanAvailability, type PlanTask, type PlanWeek } from './revision-plan';
export interface PlanInput { start:string; deadline:string; availability:PlanAvailability; topics:string; sessionMinutes:number }
const dayPlus=(day:string,n:number)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const validDate=(day:string)=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;
const clock=(m:number)=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
/** Deterministic schedule, no AI, no course content generated. Users supply their own topics. */
export function buildRevisionPlan(input:PlanInput): {plan:RevisionPlan; unplaced:string[]} {
  const {start,deadline,availability:a,sessionMinutes}=input;
  if(!validDate(start)||!validDate(deadline)||deadline<start||deadline>dayPlus(start,90))throw new Error('Choose a deadline within 90 days of the start date.');
  if(!Number.isInteger(sessionMinutes)||sessionMinutes<15||sessionMinutes>90||sessionMinutes>a.minutes)throw new Error('Choose a session of 15–90 minutes that fits the daily window.');
  const topics=input.topics.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
    const i=line.indexOf(':');const subject=line.slice(0,i).trim(),topic=line.slice(i+1).trim();
    if(i<1||!subject||!topic||subject.length>60||topic.length>120||['rest','retain','weekly review'].includes(subject.toLowerCase()))throw new Error('Enter each topic as Subject: Topic (avoid reserved subject labels).');
    return {subject,topic};
  });
  if(!topics.length||topics.length>200)throw new Error('Enter 1–200 revision topics.');
  const keys=topics.map(t=>(t.subject+':'+t.topic).toLowerCase());
  if(new Set(keys).size!==keys.length)throw new Error('Remove repeated topics.');
  const plan:RevisionPlan={version:1,title:'My revision plan',deadline,availability:a,assumptions:['Topics and availability are self-reported. The deadline is the last study day.'],subjects:[...new Set(topics.map(t=>t.subject))].map(name=>({name,board:'Not specified',current:'Not specified',target:'Not specified',priority:'As entered',method:'Active recall and exam practice'})),phases:[{period:start+' to '+deadline,goal:'Work through the chosen topics, then review and practise again.'}],guidance:['Check topic coverage against your specification. Take breaks and protect rest days. Adjust the schedule as needed.'],weeks:[]};
  // Validate availability independently before arithmetic.
  parsePlan(JSON.stringify({...plan,weeks:[{id:'check',label:'Check',start,end:start,tasks:[]}]}));
  const firstMinute=Number(a.start.slice(0,2))*60+Number(a.start.slice(3));
  let cursor=0,week:PlanWeek|undefined;
  for(let day=start,offset=0;day<=deadline;day=dayPlus(day,1),offset++){
    if(offset%7===0){const end=dayPlus(day,6);week={id:'week-'+(plan.weeks.length+1),label:'Week '+(plan.weeks.length+1),start:day,end:end>deadline?deadline:end,tasks:[]};plan.weeks.push(week);}
    if(!a.days.includes(new Date(day+'T00:00:00Z').getUTCDay()))continue;
    for(let m=firstMinute;m+sessionMinutes<=firstMinute+a.minutes;m+=sessionMinutes+10){
      const t=topics[cursor%topics.length];const task:PlanTask={id:'task-'+(cursor+1),day,time:clock(m),minutes:sessionMinutes,subject:t.subject,topic:t.topic,deliverable:cursor<topics.length?'Review your notes, practise active recall and check gaps.':'Review weak cards and attempt relevant exam-style questions.',done:false};
      week!.tasks.push(task);cursor++;
    }
  }
  if(!cursor)throw new Error('There are no available study sessions before your deadline.');
  return {plan:parsePlan(JSON.stringify(plan)),unplaced:topics.slice(cursor).map(t=>t.subject+': '+t.topic)};
}
