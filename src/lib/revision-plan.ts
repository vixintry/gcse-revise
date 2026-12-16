export type PlanTask = { id: string; day: string; time: string; minutes: number; subject: string; topic: string; deliverable: string; done: boolean; originalDay?: string };
export type PlanWeek = { id: string; label: string; start: string; end: string; tasks: PlanTask[] };
export type PlanAvailability = { days: number[]; start: string; minutes: number };
export type RevisionPlan = {
  availability?: PlanAvailability;
  version: 1;
  title: string;
  deadline: string;
  assumptions: string[];
  subjects: { name: string; board: string; current: string; target: string; priority: string; method: string }[];
  phases: { period: string; goal: string }[];
  guidance: string[];
  weeks: PlanWeek[];
};
export const PLAN_KEY = 'retain.revision-plan.v1';
const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string');
const fields = (v: unknown, keys: string[]) => obj(v) && keys.every(k => typeof v[k] === 'string');
const date = (v: unknown): v is string => {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
export function parsePlan(raw: string): RevisionPlan {
  const p: unknown = JSON.parse(raw);
  if (!obj(p) || p.version !== 1 || typeof p.title !== 'string' || !date(p.deadline) ||
      !strings(p.assumptions) || !strings(p.guidance) ||
      !Array.isArray(p.subjects) || !p.subjects.every(x => fields(x, ['name','board','current','target','priority','method'])) ||
      !Array.isArray(p.phases) || !p.phases.every(x => fields(x, ['period','goal'])) ||
      !Array.isArray(p.weeks) || !p.weeks.length) throw new Error('Invalid revision plan format.');
  if(p.availability!==undefined){
    const a=p.availability;
    if(!obj(a)||!Array.isArray(a.days)||a.days.length<1||a.days.length>7||new Set(a.days).size!==a.days.length||
      !a.days.every(d=>Number.isInteger(d)&&d>=0&&d<=6)||typeof a.start!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(a.start)||
      typeof a.minutes!=='number'||!Number.isInteger(a.minutes)||a.minutes<15||a.minutes>180||
      Number(a.start.slice(0,2))*60+Number(a.start.slice(3))+a.minutes>1440)throw new Error('Invalid availability.');
  }
  const weeks = new Set<string>(), tasks = new Set<string>();
  let lastEnd = '';
  for (const w of p.weeks) {
    if (!obj(w) || typeof w.id !== 'string' || weeks.has(w.id) || typeof w.label !== 'string' ||
        !date(w.start) || !date(w.end) || w.start > w.end || w.start <= lastEnd || !Array.isArray(w.tasks)) throw new Error('Invalid or duplicate week.');
    weeks.add(w.id);
    lastEnd = w.end;
    for (const t of w.tasks) {
      if (!obj(t) || typeof t.id !== 'string' || tasks.has(t.id) || !date(t.day) || t.day < w.start || t.day > w.end ||
          (t.originalDay !== undefined && !date(t.originalDay)) || !fields(t, ['time','subject','topic','deliverable']) || typeof t.time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t.time) || typeof t.minutes !== 'number' ||
          !Number.isInteger(t.minutes) || t.minutes < 0 || t.minutes > 1440 || typeof t.done !== 'boolean') throw new Error('Invalid or duplicate task.');
      tasks.add(t.id);
    }
  }
  return p as unknown as RevisionPlan;
}
export function localDate(d = new Date()): string {
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
}
export function currentWeek(plan: RevisionPlan, today: string): string {
  return plan.weeks.find(w => w.start <= today && today <= w.end)?.id ??
    plan.weeks.find(w => w.start > today)?.id ?? plan.weeks[plan.weeks.length - 1].id;
}
export function progress(tasks: PlanTask[]) {
  const work = tasks.filter(t=>t.subject!=='Rest');
  const total = work.reduce((n,t) => n+t.minutes,0);
  return { count: work.length, done: work.filter(t=>t.done).length, total, completed: work.filter(t=>t.done).reduce((n,t)=>n+t.minutes,0) };
}
export function updateTask(plan: RevisionPlan, weekId: string, taskId: string, patch: Partial<Pick<PlanTask,'done'|'topic'|'deliverable'|'day'|'time'|'minutes'|'subject'>>): RevisionPlan {
  return { ...plan, weeks: plan.weeks.map(w => w.id === weekId ? { ...w, tasks: w.tasks.map(t => t.id === taskId ? {...t,...patch} : t) } : w) };
}
