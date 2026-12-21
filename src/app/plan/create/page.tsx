'use client';
import Link from 'next/link';
import { Timetable } from '../Timetable';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { buildRevisionPlan } from '@/lib/plan-builder';
import { localDate } from '@/lib/revision-plan';
import { getDB } from '@/lib/db';
import { replacePlan } from '@/lib/planner-store';
import { useSync } from '@/components/SyncProvider';

export default function PlanBuilder() {
  const { mgr, snap } = useSync();
  const router = useRouter();
  const [start, setStart] = useState(() => localDate());
  const [deadline, setDeadline] = useState('');
  const [days, setDays] = useState<number[]>([2, 3, 4, 6]);
  const [time, setTime] = useState('17:00');
  const [minutes, setMinutes] = useState(60);
  const [session, setSession] = useState(25);
  const [topics, setTopics] = useState('');
  const [preview, setPreview] = useState<ReturnType<typeof buildRevisionPlan> | null>(null);
  const [weekId, setWeekId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const invalidate = () => {
    setWeekId('');
    setPreview(null);
    setError('');
  };
  async function save() {
    if (!preview || busy || !mgr || snap.state === 'different_account') return;
    setBusy(true);
    setError('');
    try {
      if (mgr.configured) {
        if (!mgr.accountId) throw new Error('Sign in and sync before saving a plan.');
        await mgr.syncNow();
        if (mgr.getSnapshot().state !== 'idle' || !mgr.getSnapshot().lastSyncAt)
          throw new Error('Cloud sync must finish before saving a new plan.');
      }
      if (await getDB().planner_records.get('active-plan'))
        throw new Error(
          'A plan already exists. Export it and use the existing planner import flow if you intend to replace it.',
        );
      const saved = await replacePlan(getDB(), preview.plan, true);
      if (!saved) throw new Error('A plan already exists. No changes were made.');
      await mgr.refreshPending();
      mgr.requestSync(100);
      router.push('/plan');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save plan.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="tt-planner tt-builder">
      <div className="row between">
        <h1>Create a revision plan</h1>
        <Link href="/plan">Back to planner</Link>
      </div>
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            setPreview(
              buildRevisionPlan({
                start,
                deadline,
                availability: { days, start: time, minutes },
                topics,
                sessionMinutes: session,
              }),
            );
            setError('');
          } catch (e) {
            setWeekId('');
            setPreview(null);
            setError(e instanceof Error ? e.message : 'Check the inputs.');
          }
        }}
      >
        <p>
          Choose your own topics and realistic study windows. Retain builds a plan without AI or pre-made course
          content. You can edit individual tasks later.
        </p>
        <div className="grid cols-2">
          <label>
            Start date
            <input
              type="date"
              required
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                invalidate();
              }}
            />
          </label>
          <label>
            Last study day
            <input
              type="date"
              required
              min={start}
              value={deadline}
              onChange={(e) => {
                setDeadline(e.target.value);
                invalidate();
              }}
            />
          </label>
        </div>
        <fieldset>
          <legend>Available study days</legend>
          <div className="row">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => (
              <label key={d} className="row">
                <input
                  type="checkbox"
                  style={{ width: 'auto' }}
                  checked={days.includes(i)}
                  onChange={(e) => {
                    setDays((old) => (e.target.checked ? [...old, i] : old.filter((x) => x !== i)));
                    invalidate();
                  }}
                />
                {d}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid cols-2">
          <label>
            Start time on selected days
            <input
              type="time"
              value={time}
              required
              onChange={(e) => {
                setTime(e.target.value);
                invalidate();
              }}
            />
          </label>
          <label>
            Daily study window (minutes)
            <input
              type="number"
              min={15}
              max={180}
              value={minutes}
              required
              onChange={(e) => {
                setMinutes(e.target.valueAsNumber);
                invalidate();
              }}
            />
          </label>
          <label>
            Minutes per session
            <input
              type="number"
              min={15}
              max={90}
              value={session}
              required
              onChange={(e) => {
                setSession(e.target.valueAsNumber);
                invalidate();
              }}
            />
          </label>
        </div>
        <label>
          Topics (one per line: Subject: Topic)
          <textarea
            rows={7}
            required
            maxLength={30000}
            value={topics}
            onChange={(e) => {
              setTopics(e.target.value);
              invalidate();
            }}
          />
        </label>
        <button className="btn primary" disabled={busy}>
          Preview plan
        </button>
      </form>
      {preview && (
        <section className="stack">
          <h2>Preview</h2>
          <p>
            {preview.plan.weeks.length} weeks · {preview.plan.weeks.flatMap((w) => w.tasks).length} study
            sessions, with 10-minute gaps.
          </p>
          {preview.unplaced.length > 0 && (
            <p className="banner warn">
              Not enough time for every topic. Unscheduled: {preview.unplaced.join('; ')}. Adjust the plan or
              accept partial coverage.
            </p>
          )}
          <Timetable
            plan={preview.plan}
            weekId={weekId}
            changeWeek={setWeekId}
            today={localDate()}
            nowMinutes={0}
          />
          <button className="btn primary" disabled={busy || !mgr} onClick={() => void save()}>
            {busy ? 'Saving…' : 'Save as my plan'}
          </button>
        </section>
      )}
      {error && (
        <p role="alert" className="banner err">
          {error}
        </p>
      )}
    </div>
  );
}
