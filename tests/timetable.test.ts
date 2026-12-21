import { describe, expect, it } from 'vitest';
import { timetable, duration, subjectColours, timeRange, rangeLabel } from '../src/lib/timetable';
import type { PlanTask, PlanWeek } from '../src/lib/revision-plan';

const task: PlanTask = {
  id: 'a',
  subject: 'Biology',
  day: '2027-03-28',
  time: '17:00',
  minutes: 45,
  topic: 'Cells',
  deliverable: 'Quiz',
  done: false,
};
const week: PlanWeek = { id: '1', label: 'Week 1', start: '2027-03-27', end: '2027-03-29', tasks: [task] };

describe('Revision timetable', () => {
  it('preserves partial weeks and open days across the UK clock change', () => {
    expect(timetable(week, false).days).toEqual(['2027-03-27', '2027-03-28', '2027-03-29']);
    expect(rangeLabel(week)).toBe('27 – 29 Mar 2027');
  });
  it('keeps simultaneous sessions accessible and sorts by start time without changing input', () => {
    const tasks = [task, { ...task, id: 'b', time: '09:00' }, { ...task, id: 'c' }];
    const { rows, byDay } = timetable({ ...week, tasks }, false);
    expect(rows.map(([time]) => time)).toEqual(['09:00', '17:00']);
    expect(rows[1][1].get(task.day)?.map((t) => t.id)).toEqual(['a', 'c']);
    expect(byDay.get(task.day)?.map((t) => t.id)).toEqual(['b', 'a', 'c']);
    expect(tasks[0]).toEqual(task);
  });
  it('filters completed work without hiding protected rest or changing the plan', () => {
    const tasks = [
      { ...task, done: true },
      { ...task, id: 'rest', subject: 'Rest', minutes: 0, done: true },
    ];
    const view = timetable({ ...week, tasks }, true);
    expect(view.byDay.get(task.day)).toEqual([tasks[1]]);
    expect(tasks).toHaveLength(2);
  });
  it('includes later sessions from imported periods longer than seven days', () => {
    const later = { ...task, day: '2027-04-15', id: 'b' };
    expect(timetable({ ...week, end: later.day, tasks: [task, later] }, false).days).toEqual([
      task.day,
      later.day,
    ]);
  });
  it('formats time spans including midnight and zero-minute reminders', () => {
    expect(timeRange(task)).toBe('17:00–17:45');
    expect(timeRange({ ...task, time: '23:45' })).toBe('23:45–00:30 +1d');
    expect(timeRange({ ...task, minutes: 0 })).toBe('17:00');
    expect([0, 15, 60, 85].map(duration)).toEqual(['0m', '15m', '1h', '1h 25m']);
  });
  it('honours top-level folder colours while ignoring nested names and auto defaults', () => {
    const folder = { id: 'a', name: ' Biology ', createdAt: 0, updatedAt: 0 };
    const colour = subjectColours(
      ['Biology', 'Maths'],
      [
        { ...folder, appearance: { colour: 'orange' } },
        { ...folder, id: 'b', parentId: 'a', appearance: { colour: 'pink' } },
      ],
    );
    expect(colour('BIOLOGY')).toBe('orange');
    expect(colour('maths')).toBe('teal');
    expect(colour('Rest')).toBe('slate');
  });
});
