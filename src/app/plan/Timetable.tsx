'use client';
import { useState } from 'react';
import type { PlanTask, RevisionPlan } from '@/lib/revision-plan';
import { progress, currentWeek } from '@/lib/revision-plan';
import type { Folder } from '@/lib/db';
import { isLate } from '@/lib/planner-schedule';
import { dateLabel, duration, rangeLabel, subjectColours, timeRange, timetable } from '@/lib/timetable';
import './planner.css';

const paths = {
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  close: 'M6 6l12 12M6 18L18 6',
  week: 'M3 5h18v15H3z M3 10h18 M8 3v4 M16 3v4 M9 10v10 M15 10v10',
  agenda: 'M8 6h13M8 12h13M8 18h13 M3 6h.5M3 12h.5M3 18h.5',
  options: 'M3 7h4m4 0h10M3 17h10m4 0h4 M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
  check: 'M5 12l5 5 9-10',
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}
type Actions = {
  open: (task: PlanTask) => void;
  toggle: (task: PlanTask) => void;
  disabled: boolean;
};
type Props = {
  plan: RevisionPlan;
  weekId: string;
  changeWeek: (id: string) => void;
  today: string;
  nowMinutes: number;
  folders?: Folder[];
  actions?: Actions;
};
export function Timetable({ plan, weekId, changeWeek, today, nowMinutes, folders = [], actions }: Props) {
  const [agenda, setAgenda] = useState(false);
  const [hideDone, setHideDone] = useState(false);
  const [picked, setPicked] = useState('');
  const index = Math.max(
    0,
    plan.weeks.findIndex((w) => w.id === weekId),
  );
  const week = plan.weeks[index];
  const { days, rows, byDay } = timetable(week, hideDone);
  const selected = days.includes(picked)
    ? picked
    : days.includes(today)
      ? today
      : (days.find((d) => week.tasks.some((t) => t.day === d)) ?? days[0]);
  const colour = subjectColours(
    plan.subjects.map((s) => s.name),
    folders,
  );
  const stats = progress(week.tasks);
  const go = (id: string, day = '') => {
    setPicked(day);
    changeWeek(id);
  };
  const longDay = (day: string) => dateLabel(day, { weekday: 'long', day: 'numeric', month: 'short' });
  const hasToday = plan.weeks.some((w) => w.start <= today && today <= w.end);
  const list = agenda || days.length > 7;
  const renderTask = (t: PlanTask) => {
    const late = actions && isLate(t, today, nowMinutes);
    const rest = t.subject === 'Rest';
    const label = t.subject + ' · ' + t.topic + ' · ' + longDay(t.day) + ' · ' + timeRange(t);
    const content = (
      <>
        <strong>{t.subject}</strong>
        <span className="tt-topic">{t.topic}</span>
        <span className="tt-time">{timeRange(t)}</span>
        {late && <b className="tt-late">Overdue</b>}
        {t.originalDay && (
          <span className="tt-moved">
            Moved from {dateLabel(t.originalDay, { day: 'numeric', month: 'short' })}
          </span>
        )}
        {list && <span className="tt-brief">{t.deliverable}</span>}
      </>
    );
    return (
      <article
        key={t.id}
        className={'tt-block' + (t.done && !rest ? ' is-done' : '')}
        data-colour={colour(t.subject)}
      >
        {actions ? (
          <button className="tt-open" title={label} onClick={() => actions.open(t)}>
            {content}
            <span className="tt-sr">Edit session for {longDay(t.day)}</span>
          </button>
        ) : (
          <div className="tt-open">{content}</div>
        )}
        {actions && !rest && (
          <button
            className="tt-check"
            role="checkbox"
            aria-checked={t.done}
            aria-label={'Completed ' + label}
            onClick={() => actions.toggle(t)}
            disabled={actions.disabled}
          >
            <span>{t.done && <Icon name="check" />}</span>
          </button>
        )}
      </article>
    );
  };
  const dayHead = (day: string) => {
    const minutes = progress(week.tasks.filter((t) => t.day === day)).total;
    return (
      <>
        <span className="tt-dow">{dateLabel(day, { weekday: 'short' })}</span>
        <b>{Number(day.slice(-2))}</b>
        <small>
          {minutes
            ? duration(minutes)
            : week.tasks.some((t) => t.day === day && t.subject === 'Rest')
              ? 'Rest'
              : '—'}
        </small>
      </>
    );
  };
  return (
    <section className="tt-board" aria-label="Study timetable">
      <div className="tt-toolbar">
        <div className="tt-dates">
          <button
            className="tt-arrow"
            aria-label="Previous week"
            disabled={!index}
            onClick={() => go(plan.weeks[index - 1].id)}
          >
            <Icon name="left" />
          </button>
          <div className="tt-range">
            <span aria-live="polite">{rangeLabel(week)}</span>
            <Icon name="down" />
            <select
              id="plan-week"
              aria-label="Choose week"
              value={week.id}
              onChange={(e) => go(e.target.value)}
            >
              {plan.weeks.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.label} · {rangeLabel(w)}
                </option>
              ))}
            </select>
          </div>
          <button
            className="tt-arrow"
            aria-label="Next week"
            disabled={index === plan.weeks.length - 1}
            onClick={() => go(plan.weeks[index + 1].id)}
          >
            <Icon name="right" />
          </button>
          {hasToday && (
            <button
              className="btn sm tt-today"
              onClick={() => {
                go(currentWeek(plan, today), today);
                setAgenda(false);
              }}
            >
              Today
            </button>
          )}
        </div>
        <div className="tt-tools">
          {actions && (
            <label>
              <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide
              completed
            </label>
          )}
          {days.length <= 7 && (
            <div className="tt-segment" role="group" aria-label="View">
              <button aria-pressed={!agenda} onClick={() => setAgenda(false)}>
                <Icon name="week" />
                Week
              </button>
              <button aria-pressed={agenda} onClick={() => setAgenda(true)}>
                <Icon name="agenda" />
                Agenda
              </button>
            </div>
          )}
        </div>
      </div>
      {!list && (
        <>
          <div className="tt-wide">
            <table aria-label={week.label + ' timetable'}>
              <thead>
                <tr>
                  <th scope="col">
                    <Icon name="clock" />
                    <span className="tt-sr">Start</span>
                  </th>
                  {days.map((day) => (
                    <th key={day} scope="col" aria-current={day === today ? 'date' : undefined}>
                      <div className="tt-day">{dayHead(day)}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(([time, row]) => (
                  <tr key={time}>
                    <th scope="row">{time}</th>
                    {days.map((day) => (
                      <td key={day} data-today={day === today}>
                        {row.get(day)?.map(renderTask)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="tt-compact">
            <div className="tt-days">
              {days.map((day) => (
                <button
                  key={day}
                  className="tt-day"
                  title={longDay(day)}
                  aria-pressed={selected === day}
                  aria-current={day === today ? 'date' : undefined}
                  onClick={() => setPicked(day)}
                >
                  {dayHead(day)}
                </button>
              ))}
            </div>
            {rows.length > 0 && (
              <div className="tt-daily" aria-live="polite">
                <h3>{longDay(selected)}</h3>
                {byDay.get(selected)?.length ? (
                  byDay.get(selected)?.map(renderTask)
                ) : (
                  <p className="muted">No {hideDone ? 'open ' : ''}sessions for this day.</p>
                )}
              </div>
            )}
          </div>
        </>
      )}
      {list &&
        days.map(
          (day) =>
            !!byDay.get(day)?.length && (
              <section className="tt-daily" key={day}>
                <h3>
                  {longDay(day)}
                  {day === today && <span>Today</span>}
                </h3>
                {byDay.get(day)?.map(renderTask)}
              </section>
            ),
        )}
      {!rows.length && (
        <p className="tt-none">
          {hideDone && week.tasks.length ? 'All sessions completed.' : 'No sessions planned this week.'}
        </p>
      )}
      <footer className="tt-foot">
        <span>
          {week.label} · {duration(stats.total)} planned
        </span>
        {actions && (
          <div>
            <progress aria-label="Weekly task completion" max={Math.max(1, stats.count)} value={stats.done} />
            {stats.done} of {stats.count} complete · {duration(stats.completed)}
          </div>
        )}
      </footer>
    </section>
  );
}
