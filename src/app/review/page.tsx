'use client';
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { getDB, type CardRec, type Deck } from '@/lib/db';
import { makeRepo, uid } from '@/lib/repo';
import { buildSession, currentCardId, isFinished, jumpTo, rate, skipCurrent, undo, type Session } from '@/lib/scheduler/session';
import { State, type Grade } from '@/lib/scheduler/fsrs';
import { Rich } from '@/components/Rich';
import { relevantMemories } from '@/lib/learning/misconceptions';
import type { Memory } from '@/lib/db';
import { postAI } from '@/lib/aiClient';

type AIState = { kind: string; text?: string; verdict?: string; error?: string; loading?: boolean } | null;

const RATINGS: { grade: Grade; label: string; cls: string; hint: string }[] = [
  { grade: 1, label: 'Again', cls: 'again', hint: 'Forgot' },
  { grade: 2, label: 'Hard', cls: 'hard', hint: 'Struggled' },
  { grade: 3, label: 'Good', cls: 'good', hint: 'Recalled' },
  { grade: 4, label: 'Easy', cls: 'easy', hint: 'Instant' },
];
const VERDICT: Record<string, string> = { correct: 'Looks correct', partly_correct: 'Partly correct', incorrect: 'Looks incorrect', unclear: 'Unclear' };

function Review() {
  const params = useSearchParams();
  const deckId = params.get('deck');
  const folderId = params.get('folder');
  const mode = params.get('mode') === 'weak' ? 'weak' : 'due';
  const newLimit = Math.min(50, Math.max(0, Number(params.get('new') ?? 10) || 0));

  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [cards, setCards] = useState<Map<string, CardRec>>(new Map());
  const [decks, setDecks] = useState<Map<string, Deck>>(new Map());
  const [memories, setMemories] = useState<Memory[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [answer, setAnswer] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [ai, setAi] = useState<AIState>(null);
  const [question, setQuestion] = useState('');
  const busy = useRef(false);
  const sessionId = useRef(uid());
  const repo = useMemo(() => (typeof indexedDB === 'undefined' ? null : makeRepo(getDB())), []);

  useEffect(() => {
    (async () => {
      try {
        const db = getDB();
        const [allCards, ds, folderRows] = await Promise.all([db.cards.toArray(), db.decks.toArray(), db.folders.toArray()]);
        let all = allCards;
        if (folderId) {
          const descendants = new Set<string>([folderId]);
          let changed = true;
          while (changed) {
            changed = false;
            for (const folder of folderRows) if (folder.parentId && descendants.has(folder.parentId) && !descendants.has(folder.id)) { descendants.add(folder.id); changed = true; }
          }
          const folderDeckIds = new Set(ds.filter((d) => d.folderId && descendants.has(d.folderId)).map((d) => d.id));
          all = all.filter((c) => folderDeckIds.has(c.deckId));
        } else if (deckId) all = all.filter((c) => c.deckId === deckId);
        setMemories(await db.memories.toArray().catch(() => []));
        setCards(new Map(all.map((c) => [c.id, c])));
        setDecks(new Map(ds.map((d) => [d.id, d])));
        setSession(buildSession(all.map((c) => ({ id: c.id, deckId: c.deckId, createdAt: c.createdAt, fsrs: c.fsrs })), { now: new Date(), newLimit, maxCards: folderId ? all.length : 60, mode }));
        setPhase('ready');
      } catch { setPhase('error'); }
    })();
  }, [deckId, folderId, mode, newLimit]);

  const resetCardUi = () => { setRevealed(false); setAnswer(''); setAi(null); setQuestion(''); };

  const onRate = useCallback(async (grade: Grade) => {
    if (!session || !repo || busy.current || !revealed || previewId) return;
    const id = currentCardId(session);
    if (!id) return;
    busy.current = true; setSaveError(null);
    const eventId = uid();
    const r = rate(session, grade, eventId);
    try {
      await repo.recordRating({ id: eventId, cardId: id, sessionId: sessionId.current, attempt: (session.progress[id]?.grades.length ?? 0) + 1, rating: grade, commit: r.commit });
      setSession(r.session); resetCardUi();
    } catch {
      setSaveError('This rating could not be saved on this device, so it was not counted. Press the rating again to retry.');
    } finally { busy.current = false; }
  }, [session, repo, revealed, previewId]);

  const onUndo = useCallback(async () => {
    if (!session || !repo || busy.current) return;
    const u = undo(session);
    if (!u) return;
    if (u.step.kind === 'skip') { setSession(u.session); setPreviewId(null); resetCardUi(); return; }
    busy.current = true; setSaveError(null);
    try { await repo.undoRating(u.step.eventId); setSession(u.session); resetCardUi(); }
    catch { setSaveError('Could not undo that rating. It stays recorded.'); }
    finally { busy.current = false; }
  }, [session, repo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.tagName === 'TEXTAREA' || t.tagName === 'INPUT';
      if (e.metaKey || e.altKey) return;
      if (typing && !(e.key === 'Enter' && (e.ctrlKey || e.metaKey))) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setRevealed(true); }
      else if (revealed && ['1', '2', '3', '4'].includes(e.key)) onRate(Number(e.key) as Grade);
      else if (e.key.toLowerCase() === 'z' && !typing) onUndo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [revealed, onRate, onUndo]);

  const activeId = session ? (previewId ?? currentCardId(session)) : undefined;
  const card = activeId ? cards.get(activeId) : undefined;

  function selectSessionCard(id: string) {
    if (!session) return;
    if (session.done.includes(id) || session.skipped.includes(id)) {
      setPreviewId(id);
      setRevealed(true);
      setAi(null);
      setAnswer('');
      setQuestion('');
    } else {
      const selected = cards.get(id);
      setSession(jumpTo(session, id, selected?.fsrs.state === State.New, Boolean(selected)));
      setPreviewId(null);
      resetCardUi();
    }
    setNavigatorOpen(false);
  }

  function skipCurrentCard() {
    if (!session || previewId) return;
    setSession(skipCurrent(session, uid()));
    resetCardUi();
  }

  async function askAI(mode: 'hint' | 'explain' | 'check' | 'ask') {
    if (!card || ai?.loading) return;
    const deck = decks.get(card.deckId);
    setAi({ kind: mode, loading: true });
    try {
      const res = await postAI('/api/tutor', { mode, front: card.front, back: card.back, subject: deck?.subject, examBoard: deck?.examBoard, userAnswer: answer || undefined, question: question || undefined, learningContext: relevantMemories(memories, card.topic, deck?.name) }, AbortSignal.timeout(60_000));
      const data = await res.json().catch(() => null);
      if (!res.ok) setAi({ kind: mode, error: data?.error?.message ?? 'The AI is unavailable. Carry on revising without it.' });
      else setAi({ kind: mode, text: data.text, verdict: data.check?.verdict });
    } catch { setAi({ kind: mode, error: 'Could not reach the AI. Carry on revising without it.' }); }
  }

  if (phase === 'loading') return <p className="muted">Building your session…</p>;
  if (phase === 'error' || !session) return <div className="banner err" role="alert">Could not open local storage, so revision cannot start in this browser. <Link href="/">Back</Link></div>;

  const finished = isFinished(session);
  const pct = session.total ? Math.round((100 * (session.done.length + session.skipped.length)) / session.total) : 0;

  if (session.total === 0) {
    return (
      <div className="panel stack study">
        <h1>{mode === 'weak' ? 'No weak cards yet' : 'Nothing to revise right now'}</h1>
        <p className="muted">{mode === 'weak' ? 'Cards you forget or find hard will show up here.' : 'No cards are due and there are no new cards. Add cards to a deck or come back later.'}</p>
        <div className="row"><Link className="btn primary" href="/">Dashboard</Link></div>
      </div>
    );
  }

  if (finished) {
    const first = Object.values(session.progress).map((p) => p.grades[0]);
    const ok = first.filter((g) => g >= 2).length;
    return (
      <div className="panel stack study">
        <h1>Session complete</h1>
        <p>{session.done.length} of {session.total} cards completed; {session.skipped.length} skipped. You recalled {ok} of {first.length} rated cards first time{first.length ? ` (${Math.round((100 * ok) / first.length)}%)` : ''}.</p>
        <p className="muted small">Your progress is saved on this device. Cards you struggled with will come back sooner.</p>
        <div className="row">
          <Link className="btn primary" href="/">Dashboard</Link>
          <button className="btn" onClick={onUndo}>Undo last action</button>
        </div>
      </div>
    );
  }

  if (!card) return <div className="banner err">A card in this session was deleted. <Link href="/review">Restart</Link></div>;

  return (
    <div className="study stack">
      <div className="row between small muted">
        <Link href="/">← End session</Link>
        <div className="row">
          <span className="num">Card {Math.max(1, session.order.indexOf(card.id) + 1)} of {session.total} · {session.done.length} done · {session.skipped.length} skipped</span>
          <div className="study-nav">
            <button className="btn sm" type="button" aria-expanded={navigatorOpen} aria-controls="study-card-list" onClick={() => setNavigatorOpen((v) => !v)} onMouseEnter={() => setNavigatorOpen(true)}>Browse cards ▾</button>
            {navigatorOpen && <div id="study-card-list" className="study-nav-panel" onMouseLeave={() => setNavigatorOpen(false)}>
              <div className="row between"><b>All cards in this revision area</b><button className="btn sm" type="button" onClick={() => setNavigatorOpen(false)}>Close</button></div>
              <div className="study-nav-list">
                {Array.from(cards.values()).sort((a, b) => (decks.get(a.deckId)?.name ?? '').localeCompare(decks.get(b.deckId)?.name ?? '') || a.createdAt - b.createdAt).map((item, i) => {
                  const id = item.id;
                  const status = previewId === id ? 'Preview' : session.done.includes(id) ? 'Done' : session.skipped.includes(id) ? 'Skipped' : currentCardId(session) === id ? 'Current' : session.queue.includes(id) ? 'Up next' : 'Not scheduled';
                  return <button key={id} type="button" className={`study-nav-item ${status === 'Current' ? 'current' : status === 'Preview' ? 'preview' : ''}`} onClick={() => selectSessionCard(id)}>
                    <span className="study-nav-number">{i + 1}</span><span className="study-nav-question">{item.front}<small className="study-nav-deck">{decks.get(item.deckId)?.name}</small></span><span className="study-nav-status">{status}</span>
                  </button>;
                })}
              </div>
            </div>}
          </div>
        </div>
      </div>
      <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Session progress"><i style={{ width: `${pct}%` }} /></div>

      {previewId && <div className="banner warn row between"><span>Previewing a card you have already completed or skipped. It will not be rated again.</span><button className="btn sm" onClick={() => { setPreviewId(null); resetCardUi(); }}>Return to current card</button></div>}
      <div className="panel card-face" aria-live="polite">
        <div className="small muted">{decks.get(card.deckId)?.name}</div>
        <div className="card-q"><Rich text={card.front} /></div>
        {revealed && <div className="card-a"><Rich text={card.back} /></div>}
        {revealed && card.attribution && <div className="small muted">Source: {/^https:\/\//.test(card.sourceUrl ?? '') ? <a href={card.sourceUrl} target="_blank" rel="noreferrer noopener">{card.attribution}</a> : card.attribution}</div>}
        {revealed && card.unverified && <div className="small"><span className="badge warn">Unverified AI card: check it against your notes</span></div>}
      </div>

      {!revealed && !previewId && (
        <>
          <textarea aria-label="Your answer (optional)" placeholder="Type your answer (optional)" rows={2} value={answer} onChange={(e) => setAnswer(e.target.value)} />
          <div className="row">
            <button className="btn primary" onClick={() => setRevealed(true)}>Show answer <kbd>Space</kbd></button>
            <button className="btn" onClick={skipCurrentCard}>Skip card</button>
            <button className="btn" onClick={() => askAI('hint')} disabled={ai?.loading}>Hint</button>
            <button className="btn" onClick={onUndo} disabled={!session.steps.length}>Undo <kbd>Z</kbd></button>
          </div>
        </>
      )}

      {revealed && !previewId && (
        <>
          <div className="rates" role="group" aria-label="How well did you recall this?">
            {RATINGS.map((r) => (
              <button key={r.grade} className={`btn ${r.cls}`} onClick={() => onRate(r.grade)} aria-keyshortcuts={String(r.grade)}>
                <span>{r.label} <kbd>{r.grade}</kbd></span><small>{r.hint}</small>
              </button>
            ))}
          </div>
          <div className="row">
            <button className="btn sm" onClick={() => askAI('explain')} disabled={ai?.loading}>Explain</button>
            <button className="btn sm" onClick={skipCurrentCard}>Skip without rating</button>
            {answer.trim() && <button className="btn sm" onClick={() => askAI('check')} disabled={ai?.loading}>Check my answer with AI</button>}
            <button className="btn sm" onClick={onUndo} disabled={!session.steps.length}>Undo <kbd>Z</kbd></button>
          </div>
          <div className="row">
            <input aria-label="Ask a follow-up question" placeholder="Ask a follow-up question…" value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && question.trim()) askAI('ask'); }} style={{ flex: 1 }} />
            <button className="btn sm" onClick={() => askAI('ask')} disabled={!question.trim() || ai?.loading}>Ask</button>
          </div>
        </>
      )}

      {previewId && <p className="small muted">This is read-only history. Return to the current card to continue revising.</p>}
      {saveError && <div className="banner err" role="alert">{saveError}</div>}
      {ai && (
        <div className="ai-box" role="status">
          <div className="tag">AI {ai.kind === 'check' ? 'feedback' : ai.kind}: not part of your grade. You choose the rating.</div>
          {ai.loading && 'Thinking…'}
          {ai.error && <span>{ai.error}</span>}
          {ai.verdict && <div><b>{VERDICT[ai.verdict]}</b> (AI's opinion, could be wrong)</div>}
          {ai.text && <Rich text={ai.text} />}
        </div>
      )}
    </div>
  );
}

export default function ReviewPage() {
  return <Suspense fallback={<p className="muted">Loading…</p>}><Review /></Suspense>;
}
