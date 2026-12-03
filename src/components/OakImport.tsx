'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { postAI } from '@/lib/aiClient';
import { isDuplicate } from '@/lib/ai/validate';
import { SOURCE_MAX } from '@/lib/ai/generate';
import type { Deck } from '@/lib/db';
import type { NewCard } from '@/lib/repo';
import { keywordCards, lessonNotes, type OakCard, type OakLesson, type OakUnit, type OakUnitDetail } from '@/lib/oak/normalise';

type Preview = OakCard & { selected: boolean; duplicate: boolean };
const MAX_LESSONS = 25;

export function OakImport({ deck, existingFronts, onAdd, onUseAsNotes }: {
  deck: Deck;
  existingFronts: string[];
  onAdd: (cards: NewCard[]) => Promise<void>;
  onUseAsNotes: (text: string, attribution: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [subjects, setSubjects] = useState<{ slug: string; title: string }[]>([]);
  const [keyStage, setKeyStage] = useState<'ks4' | 'ks3'>('ks4');
  const [subject, setSubject] = useState('science');
  const [board, setBoard] = useState('');
  const [filter, setFilter] = useState('');
  const [units, setUnits] = useState<OakUnit[] | null>(null);
  const [unit, setUnit] = useState<OakUnitDetail | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [preview, setPreview] = useState<Preview[] | null>(null);
  const stale = useRef(0);

  async function call<T>(body: object): Promise<T> {
    const res = await postAI('/api/oak', body);
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error?.message ?? `Oak import failed (${res.status}).`);
    return data as T;
  }

  // Nothing is requested from Oak until the panel is opened, so ordinary deck pages use none of Oak's request allowance.
  useEffect(() => {
    if (!open || subjects.length) return;
    call<{ subjects: { slug: string; title: string }[] }>({ action: 'subjects' })
      .then((d) => { setSubjects(d.subjects); if (!d.subjects.some((s) => s.slug === 'science') && d.subjects[0]) setSubject(d.subjects[0].slug); })
      .catch((e: Error) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const id = ++stale.current;
    setUnits(null); setUnit(null); setPicked(new Set()); setPreview(null); setError(null); setBoard(''); setFilter('');
    call<{ units: OakUnit[] }>({ action: 'units', keyStage, subject })
      .then((d) => { if (id === stale.current) setUnits(d.units); })
      .catch((e: Error) => { if (id === stale.current) { setUnits([]); setError(e.message); } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, keyStage, subject]);

  const boards = useMemo(() => {
    const m = new Map<string, string>();
    units?.forEach((u) => u.boards.forEach((b) => m.set(b.slug, b.title)));
    return [...m].sort((a, b) => a[1].localeCompare(b[1]));
  }, [units]);
  const shown = useMemo(
    () => (units ?? []).filter((u) => (!board || u.boards.length === 0 || u.boards.some((b) => b.slug === board)) && u.title.toLowerCase().includes(filter.trim().toLowerCase())),
    [units, board, filter],
  );

  async function openUnit(slug: string) {
    setBusy('unit'); setError(null); setNotice(null); setPreview(null);
    try {
      const d = await call<{ unit: OakUnitDetail }>({ action: 'unit', unit: slug });
      setUnit(d.unit);
      setPicked(new Set(d.unit.lessons.slice(0, MAX_LESSONS).map((l) => l.slug)));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load that unit.'); }
    finally { setBusy(null); }
  }

  async function loadLessons(): Promise<OakLesson[] | null> {
    const d = await call<{ lessons: OakLesson[]; failed: { slug: string; reason: string }[] }>({ action: 'lessons', lessons: [...picked] });
    if (d.failed.length) setNotice(`${d.failed.length} lesson${d.failed.length === 1 ? '' : 's'} could not be loaded and ${d.failed.length === 1 ? 'was' : 'were'} skipped.`);
    if (!d.lessons.length) { setError('None of the chosen lessons could be loaded.'); return null; }
    return d.lessons;
  }

  async function makeKeywordCards() {
    if (!unit || busy) return;
    setBusy('lessons'); setError(null); setNotice(null);
    try {
      const lessons = await loadLessons();
      if (!lessons) return;
      const cards = keywordCards(lessons, unit.title);
      if (!cards.length) { setNotice('These lessons have no keyword definitions to turn into cards. Try “Use as notes for AI cards” instead.'); return; }
      setPreview(cards.map((c) => { const duplicate = isDuplicate(c.front, existingFronts); return { ...c, duplicate, selected: !duplicate }; }));
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load the lessons.'); }
    finally { setBusy(null); }
  }

  async function useAsNotes() {
    if (!unit || busy) return;
    setBusy('lessons'); setError(null);
    try {
      const lessons = await loadLessons();
      if (!lessons) return;
      const { text, truncated } = lessonNotes(lessons, SOURCE_MAX);
      onUseAsNotes(text, `Oak National Academy, unit “${unit.title}”. Open Government Licence v3.0.`);
      setNotice(`Sent ${lessons.length} lesson${lessons.length === 1 ? '' : 's'} to the card generator below.${truncated ? ' There was too much to fit, so the last lessons were left out. Choose fewer lessons for the rest.' : ''}`);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not load the lessons.'); }
    finally { setBusy(null); }
  }

  async function addSelected() {
    const chosen = (preview ?? []).filter((c) => c.selected && c.front.trim() && c.back.trim());
    if (!chosen.length) return;
    try {
      await onAdd(chosen.map((c) => ({ front: c.front, back: c.back, topic: c.topic, sourceQuote: c.sourceQuote, attribution: c.attribution, sourceUrl: c.sourceUrl })));
      setNotice(`Added ${chosen.length} card${chosen.length === 1 ? '' : 's'} to ${deck.name}.`);
      setPreview(null);
    } catch { setError('Could not save the cards to this device. Nothing was added.'); }
  }

  const patch = (i: number, p: Partial<Preview>) => setPreview((r) => r && r.map((c, j) => (j === i ? { ...c, ...p } : c)));
  const tooMany = picked.size > MAX_LESSONS;

  if (!open) {
    return (
      <section className="panel row between">
        <div><h2 style={{ margin: 0 }}>Import from Oak National Academy</h2><p className="small muted" style={{ margin: 0 }}>Free, openly licensed lessons. Turn a unit's keywords into flashcards.</p></div>
        <button className="btn" onClick={() => setOpen(true)}>Browse lessons</button>
      </section>
    );
  }

  return (
    <section className="panel stack">
      <div className="row between"><h2 style={{ margin: 0 }}>Import from Oak National Academy</h2><button className="btn sm" onClick={() => setOpen(false)}>Close</button></div>
      <div className="row">
        <div><label htmlFor="oks">Level</label><select id="oks" value={keyStage} onChange={(e) => setKeyStage(e.target.value as 'ks3' | 'ks4')}><option value="ks4">GCSE (Key Stage 4)</option><option value="ks3">Key Stage 3</option></select></div>
        <div><label htmlFor="osub">Subject</label><select id="osub" value={subject} onChange={(e) => setSubject(e.target.value)}>{(subjects.length ? subjects : [{ slug: subject, title: subject }]).map((s) => <option key={s.slug} value={s.slug}>{s.title}</option>)}</select></div>
        <div><label htmlFor="obd">Exam board</label><select id="obd" value={board} onChange={(e) => setBoard(e.target.value)}><option value="">Any</option>{boards.map(([slug, title]) => <option key={slug} value={slug}>{title}</option>)}</select></div>
        <div style={{ flex: 1, minWidth: 160 }}><label htmlFor="ofl">Search units</label><input id="ofl" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="e.g. respiration" /></div>
      </div>
      {error && <div className="banner err" role="alert">{error}</div>}
      {notice && <div className="banner warn" role="status">{notice}</div>}

      {units === null && !error && <p className="muted">Loading units…</p>}
      {units && units.length === 0 && !error && <p className="muted">No units found for that subject.</p>}
      {units && units.length > 0 && (
        <div style={{ maxHeight: 220, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 8 }}>
          <ul className="list" style={{ padding: '0 0.75rem' }}>
            {shown.length === 0 && <li className="muted small">No units match.</li>}
            {shown.map((u) => (
              <li key={u.slug} className="row between" style={{ padding: '0.5rem 0' }}>
                <span>{u.title} <span className="small muted">{u.year}{u.boards.length ? ` · ${u.boards.map((b) => b.title).join(', ')}` : ''}</span></span>
                <button className={`btn sm ${unit?.slug === u.slug ? 'primary' : ''}`} disabled={busy !== null} onClick={() => openUnit(u.slug)}>{unit?.slug === u.slug ? 'Selected' : 'Open'}</button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {busy === 'unit' && <p className="muted">Loading lessons…</p>}
      {unit && busy !== 'unit' && (
        <div className="stack">
          <div><b>{unit.title}</b>{unit.description && <p className="small muted" style={{ marginBottom: 0 }}>{unit.description}</p>}</div>
          <div className="row">
            <button className="btn sm" onClick={() => setPicked(new Set(unit.lessons.slice(0, MAX_LESSONS).map((l) => l.slug)))}>Select all</button>
            <button className="btn sm" onClick={() => setPicked(new Set())}>Select none</button>
            <span className="small muted">{picked.size} of {unit.lessons.length} lessons selected (up to {MAX_LESSONS} at a time)</span>
          </div>
          <ul className="list">
            {unit.lessons.map((l) => (
              <li key={l.slug}><label className="row" style={{ margin: 0, color: 'inherit' }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={picked.has(l.slug)} onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(l.slug); else n.delete(l.slug); return n; })} /> {l.title}
              </label></li>
            ))}
          </ul>
          <div className="row">
            <button className="btn primary" disabled={busy !== null || picked.size === 0 || tooMany} onClick={makeKeywordCards}>{busy === 'lessons' ? 'Loading…' : 'Make keyword cards (no AI)'}</button>
            <button className="btn" disabled={busy !== null || picked.size === 0 || tooMany} onClick={useAsNotes}>Use as notes for AI cards</button>
          </div>
          <p className="small muted">Keyword cards use Oak's own definitions word for word. “Use as notes” sends the lesson text to the generator below, which can write richer questions and double-check them against the lesson.</p>
        </div>
      )}

      {preview && (
        <div className="stack">
          <div className="row between">
            <b>{preview.length} card{preview.length === 1 ? '' : 's'} to review</b>
            <button className="btn primary" onClick={addSelected} disabled={!preview.some((c) => c.selected)}>Add {preview.filter((c) => c.selected).length} selected</button>
          </div>
          <ul className="list">
            {preview.map((c, i) => (
              <li key={i} className="stack">
                <div className="row between">
                  <label className="row" style={{ margin: 0, color: 'inherit' }}><input type="checkbox" style={{ width: 'auto' }} checked={c.selected} onChange={(e) => patch(i, { selected: e.target.checked })} /> Keep</label>
                  {c.duplicate && <span className="badge warn">Similar card already in this deck</span>}
                </div>
                <input aria-label="Question" value={c.front} onChange={(e) => patch(i, { front: e.target.value })} />
                <textarea aria-label="Answer" rows={2} value={c.back} onChange={(e) => patch(i, { back: e.target.value })} />
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="small muted">Lesson content © Oak National Academy, used under the <a href="https://www.thenational.academy/legal/terms-and-conditions" target="_blank" rel="noreferrer noopener">Open Government Licence v3.0</a>. Every card keeps a credit line and a link to its lesson.</p>
    </section>
  );
}
