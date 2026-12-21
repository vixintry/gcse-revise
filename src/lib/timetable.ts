import type { Folder } from './db';
import { libraryColour, type LibraryColour } from './libraryAppearance';
import type { PlanWeek, PlanTask } from './revision-plan';

export const duration = (n: number) =>
  [n >= 60 && Math.floor(n / 60) + 'h', (n % 60 || !n) && (n % 60) + 'm'].filter(Boolean).join(' ');
export const dateLabel = (
  d: string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
) => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', options);
export function rangeLabel({ start, end }: PlanWeek) {
  if (start === end) return dateLabel(start);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const sameMonth = start.slice(0, 7) === end.slice(0, 7);
  return (
    dateLabel(start, {
      day: 'numeric',
      month: sameMonth ? undefined : 'short',
      year: sameYear ? undefined : 'numeric',
    }) +
    ' – ' +
    dateLabel(end)
  );
}

export function timeRange({ time, minutes }: PlanTask) {
  const end = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + minutes;
  const pad = (n: number) => String(n).padStart(2, '0');
  return minutes
    ? time + '–' + pad(Math.floor(end / 60) % 24) + ':' + pad(end % 60) + (end >= 1440 ? ' +1d' : '')
    : time;
}

// Builder weeks may start on any day. Imported periods can also exceed seven days.
// Keep every scheduled date in long periods without expanding arbitrary date ranges.
export function timetable(week: PlanWeek, hideDone: boolean) {
  const start = Date.parse(week.start);
  const length = 1 + (Date.parse(week.end) - start) / 86400000;
  const days =
    length > 7
      ? [...new Set(week.tasks.map((t) => t.day))].sort()
      : Array.from({ length }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10));
  const byDay = new Map(days.map((day) => [day, [] as PlanTask[]]));
  const rows = new Map<string, Map<string, PlanTask[]>>();
  for (const t of week.tasks) {
    if (hideDone && t.done && t.subject !== 'Rest') continue;
    byDay.get(t.day)?.push(t);
    const row = rows.get(t.time) ?? new Map<string, PlanTask[]>();
    rows.set(t.time, row);
    const cell = row.get(t.day) ?? [];
    cell.push(t);
    row.set(t.day, cell);
  }
  for (const tasks of byDay.values()) tasks.sort((a, b) => a.time.localeCompare(b.time));
  return { days, byDay, rows: [...rows].sort(([a], [b]) => a.localeCompare(b)) };
}

const tones: LibraryColour[] = [
  'blue',
  'teal',
  'violet',
  'orange',
  'pink',
  'indigo',
  'green',
  'cyan',
  'amber',
  'red',
];
export function subjectColours(subjects: string[], folders: Folder[]) {
  const colours = new Map<string, LibraryColour>();
  subjects.forEach((s, i) => colours.set(s.trim().toLowerCase(), tones[i % tones.length]));
  for (const folder of folders) {
    const colour = libraryColour(folder.appearance?.colour);
    if (!folder.parentId && colour !== 'auto') colours.set(folder.name.trim().toLowerCase(), colour);
  }
  return (subject: string) => {
    const key = subject.trim().toLowerCase();
    const fallback = Array.from(key).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % tones.length, 0);
    return key === 'rest' ? 'slate' : (colours.get(key) ?? tones[fallback]);
  };
}
