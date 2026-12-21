'use client';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDB } from '@/lib/db';
import { useSync } from '@/components/SyncProvider';
import { assemblePlan, replacePlan, patchPlanTask, rescheduleLate } from '@/lib/planner-store';
import { isLate, canCarry } from '@/lib/planner-schedule';
import { PLAN_KEY, parsePlan, currentWeek, localDate, progress, type PlanTask } from '@/lib/revision-plan';

import { Timetable, Icon } from './Timetable';
import { dateLabel, timeRange } from '@/lib/timetable';

function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog className="tt-sheet" aria-labelledby="tt-title" ref={ref} onCancel={close}>
      <div className="row between">
        <h2 id="tt-title">{title}</h2>
        <button className="tt-arrow" aria-label="Close" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export default function Planner() {
  const { mgr, snap } = useSync();
  const data = useLiveQuery(async () => {
    const db = getDB();
    const records = await db.planner_records.toArray();
    return {
      plan: assemblePlan(records),
      header: records.find((r) => r.kind === 'header' && r.id === 'active-plan'),
      pulled: !!(await db.meta.get('plannerPulled'))?.value,
    };
  }, []);
  const plan = data?.plan ?? null;
  const generation = data?.header?.generation;
  const [weekId, setWeekId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<PlanTask | null>(null);
  const [options, setOptions] = useState(false);
  const folders = useLiveQuery(() => getDB().folders.toArray(), []);
  const [editingGeneration, setEditingGeneration] = useState<string>();
  const locked = snap.state === 'different_account';
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [legacy, setLegacy] = useState<string | null>(null);
  const today = localDate(now),
    nowMinutes = now.getHours() * 60 + now.getMinutes();
  const ready = !!data && !!mgr && (!mgr.configured || data.pulled || !!plan);
  const cloudReady = !!mgr && (!mgr.configured || !!data?.pulled);
  const request = () => {
    void mgr?.refreshPending();
    mgr?.requestSync(100);
  };
  useEffect(() => {
    try {
      setLegacy(localStorage.getItem(PLAN_KEY));
    } catch {
      /* storage blocked */
    }
    const id = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (plan && !plan.weeks.some((w) => w.id === weekId)) {
      setWeekId(currentWeek(plan, today));
      setEditing(null);
    }
  }, [plan, weekId, today]);
  useEffect(() => {
    if (!legacy || !data || data.header || !cloudReady) return;
    let cancelled = false;
    void (async () => {
      try {
        const migrated = await replacePlan(getDB(), parsePlan(legacy), true);
        if (migrated) {
          localStorage.removeItem(PLAN_KEY);
          setLegacy(null);
          if (!cancelled) setNotice('Previous local plan migrated.');
          mgr?.requestSync(100);
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Could not migrate old plan.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [legacy, data, cloudReady, mgr]);
  useEffect(() => {
    if (!plan || !cloudReady || editing || snap.state === 'syncing' || snap.state === 'different_account')
      return;
    // Wait for the initial cloud pull. Afterwards local transactions keep offline work safe.
    void rescheduleLate(getDB(), today, nowMinutes)
      .then((n) => {
        if (n) {
          setNotice(`${n} overdue task${n === 1 ? '' : 's'} moved to available study time.`);
          mgr?.requestSync(100);
        }
      })
      .catch((e) => setError(String(e)));
  }, [plan, today, nowMinutes, cloudReady, snap.state, mgr, editing]);
  async function patch(task: PlanTask, change: Partial<Omit<PlanTask, 'id'>>) {
    if (!generation || snap.state === 'different_account') return false;
    try {
      await patchPlanTask(getDB(), generation, task.id, change);
      setError('');
      request();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save task.');
      return false;
    }
  }
  async function load(file: File) {
    if (busy || !ready) return;
    setBusy(true);
    try {
      if (file.size > 5_000_000) throw new Error('Plan file must be smaller than 5 MB.');
      const p = parsePlan(await file.text());
      if (
        data?.header &&
        !window.confirm(
          'Replace your current plan and its progress on all synced devices? Export a backup first if needed.',
        )
      )
        return;
      await replacePlan(getDB(), p);
      setWeekId(currentWeek(p, today));
      setEditing(null);
      setError('');
      setOptions(false);
      setNotice('Plan saved.');
      request();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not import the file.');
    } finally {
      setBusy(false);
    }
  }
  function download() {
    if (!plan) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'retain-revision-plan.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const overall = progress(plan?.weeks.flatMap((w) => w.tasks) ?? []);
  const late =
    plan?.weeks.flatMap((w) =>
      w.tasks
        .filter((t) => isLate(t, today, nowMinutes) && (canCarry(t) || t.day === today))
        .map((t) => ({ t, w })),
    ) ?? [];
  const openTask = (task: PlanTask) => {
    setEditingGeneration(generation);
    setError('');
    setEditing({ ...task });
  };
  const close = () => {
    setOptions(false);
    setEditing(null);
    setError('');
  };
  const changeWeek = (id: string) => {
    setWeekId(id);
    setNotice('');
  };
  const importer = (
    <>
      <input
        className="tt-sr"
        id="plan-import"
        type="file"
        tabIndex={-1}
        aria-label="Import a revision plan (.json)"
        accept=".json,application/json"
        disabled={!ready || busy || locked}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) void load(f);
        }}
      />
      <button
        className="btn"
        disabled={!ready || busy || locked}
        onClick={() => document.getElementById('plan-import')?.click()}
      >
        {busy ? 'Importing…' : 'Import plan'}
      </button>
    </>
  );
  const alert = error && (
    <p className="banner err" role="alert">
      {error}
    </p>
  );
  return (
    <div className="tt-planner">
      <header className="row between tt-heading">
        <div>
          <h1>Revision planner</h1>
          {plan && (
            <p>
              {plan.title} <span>·</span> Deadline {dateLabel(plan.deadline)}
            </p>
          )}
        </div>
        {plan && (
          <button className="btn" onClick={() => setOptions(true)}>
            <Icon name="options" />
            Plan options
          </button>
        )}
      </header>
      {!cloudReady && mgr?.configured && (
        <p className="banner warn">
          Waiting for the first planner sync. Sign in or run Sync now in <Link href="/account">Cloud sync</Link>
          . If setup is needed, run migration 0005 first.
        </p>
      )}
      {notice && (
        <div className="tt-notice" role="status">
          {notice}
          <button className="tt-arrow" aria-label="Dismiss" onClick={() => setNotice('')}>
            <Icon name="close" />
          </button>
        </div>
      )}
      {!editing && !options && alert}
      {!ready || (data?.header && !plan) ? (
        <p className="muted">Loading planner data…</p>
      ) : !plan ? (
        <section className="tt-empty">
          <div className="tt-art" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <h2>Plan your first week</h2>
          <p>Choose your topics and study hours to build a timetable, or import a saved plan (.json).</p>
          <div className="row">
            <Link className="btn primary" href="/plan/create">
              Create a plan
            </Link>
            {importer}
          </div>
        </section>
      ) : (
        <>
          {late.length > 0 && (
            <details className="tt-catch">
              <summary>
                {late.length} overdue {late.length === 1 ? 'session' : 'sessions'} across all weeks
              </summary>
              <div className="stack">
                <p className="small">
                  Catch-up uses your study windows and protects rest days. Older routine reviews stay in their
                  original week.
                </p>
                <button
                  className="btn sm"
                  disabled={locked}
                  onClick={async () => {
                    try {
                      const n = await rescheduleLate(getDB(), today, nowMinutes);
                      setNotice(
                        n ? 'Moved ' + n + ' session(s).' : 'No free slots. Remaining sessions stay overdue.',
                      );
                      request();
                    } catch (e) {
                      setError(String(e));
                    }
                  }}
                >
                  Find catch-up slots
                </button>
                {late.map(({ t, w }) => (
                  <div key={t.id} className="row between">
                    <span>
                      {t.subject}: {t.topic} · {dateLabel(t.day)}
                    </span>
                    <div className="row">
                      <button
                        className="btn sm"
                        onClick={() => {
                          changeWeek(w.id);
                          openTask(t);
                        }}
                      >
                        Open
                      </button>
                      <button
                        className="btn sm"
                        disabled={locked}
                        onClick={() => void patch(t, { done: true })}
                      >
                        Done
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </details>
          )}
          <Timetable
            plan={plan}
            folders={folders}
            weekId={weekId || currentWeek(plan, today)}
            changeWeek={changeWeek}
            today={today}
            nowMinutes={nowMinutes}
            actions={{ open: openTask, toggle: (t) => void patch(t, { done: !t.done }), disabled: locked }}
          />
          {options && (
            <Sheet title="Plan options" close={close}>
              <div className="stack">
                <p>
                  {plan.title} · {overall.done} of {overall.count} sessions complete
                </p>
                <div className="row">
                  <button className="btn primary" onClick={download}>
                    Export plan
                  </button>
                  {importer}
                </div>
                {alert}
                {legacy && (
                  <button
                    className="btn sm"
                    onClick={() => {
                      const u = URL.createObjectURL(new Blob([legacy], { type: 'application/json' }));
                      const a = document.createElement('a');
                      a.href = u;
                      a.download = 'retain-old-plan.json';
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(u), 1000);
                    }}
                  >
                    Export old plan
                  </button>
                )}
                <p className="small muted">
                  Importing a JSON plan replaces your schedule and progress after confirmation. Export a backup
                  first. With cloud sync enabled, offline edits queue for upload.
                </p>
                <p className="small muted">
                  Mark sessions complete yourself. While the planner is open, missed work moves to available
                  slots. Daily recall and weekly reviews stay in place.
                </p>
                <details>
                  <summary>Subjects and priorities</summary>
                  {plan.subjects.map((s, i) => (
                    <div key={i}>
                      <strong>
                        {s.name} · {s.priority}
                      </strong>
                      <p className="small muted">
                        {s.board} · Current: {s.current} · Target: {s.target}
                      </p>
                      <p>{s.method}</p>
                    </div>
                  ))}
                </details>
                <details>
                  <summary>Roadmap and exam strategy</summary>
                  {plan.phases.map((p, i) => (
                    <div key={i}>
                      <b>{p.period}</b>
                      <p>{p.goal}</p>
                    </div>
                  ))}
                  <h3>Revision guidance</h3>
                  <ul>
                    {plan.guidance.map((g, i) => (
                      <li key={i}>{g}</li>
                    ))}
                  </ul>
                  <h3>Dates and assumptions</h3>
                  <ul>
                    {plan.assumptions.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </details>
              </div>
            </Sheet>
          )}
          {editing && (
            <Sheet title="Edit session" close={close}>
              <form
                className="stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (editingGeneration !== generation) {
                    setError('The plan changed on another device. Reopen the session.');
                    return;
                  }
                  const { subject, topic, deliverable, day, time, minutes } = editing;
                  if (await patch(editing, { subject, topic, deliverable, day, time, minutes })) {
                    const target = plan.weeks.find((w) => w.start <= day && day <= w.end);
                    if (target) setWeekId(target.id);
                    setEditing(null);
                    setNotice('Session saved for ' + dateLabel(day) + ' · ' + timeRange(editing));
                  }
                }}
              >
                <label>
                  Subject
                  <input
                    required
                    value={editing.subject}
                    onChange={(e) => setEditing({ ...editing, subject: e.target.value })}
                  />
                </label>
                <label>
                  Topic
                  <input
                    required
                    value={editing.topic}
                    onChange={(e) => setEditing({ ...editing, topic: e.target.value })}
                  />
                </label>
                <label>
                  Deliverable
                  <textarea
                    required
                    value={editing.deliverable}
                    onChange={(e) => setEditing({ ...editing, deliverable: e.target.value })}
                  />
                </label>
                <div className="tt-fields">
                  <label>
                    Day
                    <input
                      type="date"
                      min={plan.weeks[0].start}
                      max={plan.weeks[plan.weeks.length - 1].end}
                      required
                      value={editing.day}
                      onChange={(e) => setEditing({ ...editing, day: e.target.value })}
                    />
                  </label>
                  <label>
                    Start time
                    <input
                      type="time"
                      required
                      value={editing.time}
                      onChange={(e) => setEditing({ ...editing, time: e.target.value })}
                    />
                  </label>
                  <label>
                    Minutes
                    <input
                      type="number"
                      min={0}
                      max={1440}
                      required
                      value={Number.isNaN(editing.minutes) ? '' : editing.minutes}
                      onChange={(e) => setEditing({ ...editing, minutes: e.target.valueAsNumber })}
                    />
                  </label>
                </div>
                {editing.subject === 'Retain' && <Link href="/review?mode=due">Review due cards</Link>}
                {!['Retain', 'Rest', 'Weekly review', 'Spanish', 'Russian', 'English Literature'].includes(
                  editing.subject,
                ) && (
                  <a href="https://www.savemyexams.com/gcse/" target="_blank" rel="noreferrer">
                    Save My Exams ↗
                  </a>
                )}
                {alert}
                <div className="row">
                  <button className="btn primary" disabled={locked}>
                    Save changes
                  </button>
                  <button type="button" className="btn" onClick={close}>
                    Cancel
                  </button>
                </div>
              </form>
            </Sheet>
          )}
        </>
      )}
    </div>
  );
}
