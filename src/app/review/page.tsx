'use client';
import Link from 'next/link';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { getDB, type CardRec, type Deck, type Folder } from '@/lib/db';
import { makeRepo, uid } from '@/lib/repo';
import { buildSession, currentCardId, isFinished, jumpTo, rate, skipCurrent, undo, cancelPendingRecallChecks, type Session } from '@/lib/scheduler/session';
import { State, type Grade } from '@/lib/scheduler/fsrs';
import { Rich } from '@/components/Rich';
import { byPosition } from '@/lib/order';
import { relevantMemories } from '@/lib/learning/misconceptions';
import type { Memory } from '@/lib/db';
import { postAI } from '@/lib/aiClient';
import { PUBLIC_MODE } from '@/lib/public-mode';
import { readPrivacyForProcessing,RecallPreferenceUnavailable } from '@/lib/account-privacy';
import { addRecallChecks, readRecallSetting } from '@/lib/scheduler/adaptive-recall';
import {latestCardHistory,type CardHistorySummary} from '@/lib/scheduler/revision-browser';
import {RevisionBrowser} from '@/components/RevisionBrowser';
import {ExtraPractice} from '@/components/ExtraPractice';
import {StudyProgress} from '@/components/StudyVisuals';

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
  const browseInitially=params.get('browse')==='1';

  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [session, setSession] = useState<Session | null>(null);
  const [previousIds, setPreviousIds] = useState<Set<string>>(() => new Set());
  const [scopeIds, setScopeIds] = useState<Set<string>>(() => new Set());
  const [batchNumber, setBatchNumber] = useState(1);
  const [continuing, setContinuing] = useState(false);
  const [noMore, setNoMore] = useState(false);
  const loadToken = useRef(0);
  const [cards, setCards] = useState<Map<string, CardRec>>(new Map());
  const [decks, setDecks] = useState<Map<string, Deck>>(new Map());
  const [folders,setFolders]=useState<Folder[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [navigatorOpen, setNavigatorOpen] = useState(false);
  const [scopeName,setScopeName]=useState('All revision cards');
  const desktop=()=>window.matchMedia('(min-width: 1000px)').matches;
  const focusRevision=()=>requestAnimationFrame(()=>document.getElementById('revision-content')?.focus());
  const [practiceIds,setPracticeIds]=useState<string[]|null>(null);
  const [historySummary,setHistorySummary]=useState<Map<string,CardHistorySummary>>(()=>new Map());
  const closeBrowser=useCallback(()=>{setNavigatorOpen(false);requestAnimationFrame(()=>document.getElementById('browse-revision-cards')?.focus());},[]);
  const leavePractice=useCallback(()=>{setPracticeIds(null);requestAnimationFrame(()=>document.getElementById('revision-content')?.focus());},[]);
  const refreshHistory=useCallback(async(id:string)=>{
    const token=loadToken.current;
    try{
      const db=getDB();
      const [reviews,updated]=await Promise.all([db.reviews.where('cardId').equals(id).toArray(),db.cards.get(id)]);
      const last=latestCardHistory(reviews).get(id);
      if(token===loadToken.current){
        setHistorySummary(prev=>{const next=new Map(prev);if(last)next.set(id,last);else next.delete(id);return next;});
        if(updated)setCards(prev=>prev.has(id)?new Map(prev).set(id,updated):prev);
      }
    }catch{/* The persisted rating remains valid; refresh on next batch. */}
  },[]);
  const [editing, setEditing] = useState<{ id: string; front: string; back: string; topic: string } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [answer, setAnswer] = useState('');
  const [variant,setVariant] = useState<{id:string;front:string}|null>(null);
  const [variantBusy,setVariantBusy] = useState(false);
  const variantToken=useRef(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [ai, setAi] = useState<AIState>(null);
  const [question, setQuestion] = useState('');
  const busy = useRef(false);
  const sessionId = useRef(uid());
  const repo = useMemo(() => (typeof indexedDB === 'undefined' ? null : makeRepo(getDB())), []);

  const resetCardUi = useCallback(() => { variantToken.current++; setVariant(null); setVariantBusy(false); setRevealed(false); setAnswer(''); setAi(null); setQuestion(''); }, []);

  // Always reload saved schedules and history before constructing a new batch.
  // Exclude every card in earlier batches, including skipped cards, for this revision run.
  const loadBatch = useCallback(async (excluded: ReadonlySet<string>) => {
    const db = getDB();
    const [allCards, ds, folderRows, history, notes] = await Promise.all([
      db.cards.toArray(), db.decks.toArray(), db.folders.toArray(), db.reviews.toArray(),
      db.memories.toArray().catch(() => [] as Memory[]),
    ]);
    let all = allCards;
    if (folderId) {
      const descendants = new Set<string>([folderId]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const folder of folderRows) if (folder.parentId && descendants.has(folder.parentId) && !descendants.has(folder.id)) { descendants.add(folder.id); changed = true; }
      }
      const folderDeckIds = new Set(ds.filter(d => d.folderId && descendants.has(d.folderId)).map(d => d.id));
      all = all.filter(c => folderDeckIds.has(c.deckId));
    } else if (deckId) all = all.filter(c => c.deckId === deckId);
    const now = new Date();
    const regular = buildSession(all, { now, newLimit, maxCards: folderId ? all.length : 60, mode, excludeIds: excluded });
    const recall=PUBLIC_MODE?(mode==='due'&&regular.queue.length>=25?(await readPrivacyForProcessing()).recall:'off'):readRecallSetting();
    const planned = mode === 'due' ? addRecallChecks(regular, allCards.filter(c => !excluded.has(c.id)), all, ds, history, now, recall, now.getTime() | 0) : regular;
    const extras = new Set(Object.keys(planned.recallChecks ?? {}));
    return {
      planned, notes, historySummary:latestCardHistory(history),
      scopeName:folderId?folderRows.find(f=>f.id===folderId)?.name??'Revision folder':deckId?ds.find(d=>d.id===deckId)?.name??'Revision deck':'All revision cards',
      scope: new Set(all.map(c => c.id)),
      cards: new Map([...all, ...allCards.filter(c => extras.has(c.id))].map(c => [c.id, c])),
      decks: new Map(ds.map(d => [d.id, d])),
      folders:folderRows,
    };
  }, [deckId, folderId, mode, newLimit]);

  const applyBatch = useCallback((batch: Awaited<ReturnType<typeof loadBatch>>) => {
    sessionId.current = uid();
    resetCardUi();
    setPreviewId(null); setPracticeIds(null); setEditing(null); setSaveError(null);
    setScopeName(batch.scopeName);
    setHistorySummary(batch.historySummary);
    setCards(batch.cards); setDecks(batch.decks); setFolders(batch.folders); setScopeIds(batch.scope); setMemories(batch.notes);
    setSession(batch.planned); setNoMore(false); setPhase('ready');
  }, [resetCardUi]);

  useEffect(() => {
    const token = ++loadToken.current;
    setPhase('loading'); setPreviousIds(new Set()); setBatchNumber(1); setContinuing(false); busy.current = false;
    void loadBatch(new Set()).then(batch => {
      if (loadToken.current === token){applyBatch(batch);setNavigatorOpen(browseInitially||window.matchMedia('(min-width: 1000px)').matches);}
    }).catch(() => { if (loadToken.current === token) setPhase('error'); });
    return () => { loadToken.current++; };
  }, [loadBatch, applyBatch,browseInitially]);

  async function continueBatch() {
    if (!session || !isFinished(session) || busy.current || noMore) return;
    const excluded = new Set([...previousIds, ...session.order]);
    const token = loadToken.current;
    busy.current = true; setContinuing(true); setSaveError(null);
    try {
      const batch = await loadBatch(excluded);
      if (token !== loadToken.current) return;
      if (!batch.planned.total) { setNoMore(true); return; }
      setPreviousIds(excluded); setBatchNumber(n => n + 1);
      applyBatch(batch);
    } catch {
      if (token === loadToken.current) setSaveError('Could not load the next batch. Your previous ratings are saved; try again.');
    } finally {
      if (token === loadToken.current) { busy.current = false; setContinuing(false); }
    }
  }

  const onRate = useCallback(async (grade: Grade) => {
    if (!session || !repo || busy.current || !revealed || previewId || editing) return;
    const id = currentCardId(session);
    if (!id) return;
    busy.current = true; setSaveError(null);
    const eventId = uid();
    const r = rate(session, grade, eventId);
    try {
      await repo.recordRating({ id: eventId, cardId: id, sessionId: sessionId.current, attempt: (session.progress[id]?.grades.length ?? 0) + 1, rating: grade, commit: r.commit, typedAnswer: PUBLIC_MODE?(answer||undefined):answer, recallCheck: session.recallChecks?.[id], presentedQuestion: variant?.id===id?variant.front:undefined });
      setSession(r.session); resetCardUi(); void refreshHistory(id);
    } catch (e) {
      if(e instanceof RecallPreferenceUnavailable){
        const next=cancelPendingRecallChecks(session);
        setSession(next);
        setCards(prev=>new Map([...prev].filter(([id])=>scopeIds.has(id)||next.order.includes(id))));
        resetCardUi();
        setSaveError('Optional recall checks were paused because the account preference could not be confirmed or is off. Your normal ratings are unchanged.');
      }else setSaveError('This rating could not be saved on this device, so it was not counted. Press the rating again to retry.');
    } finally { busy.current = false; }
  }, [session, repo, revealed, previewId, editing, answer, variant, scopeIds, resetCardUi, refreshHistory]);

  const onUndo = useCallback(async () => {
    if (!session || !repo || busy.current || editing) return;
    const u = undo(session);
    if (!u) return;
    setNoMore(false);
    if (u.step.kind === 'skip') { setSession(u.session); setPreviewId(null); resetCardUi(); return; }
    busy.current = true; setSaveError(null);
    try { await repo.undoRating(u.step.eventId); setSession(u.session); setPreviewId(null); resetCardUi(); void refreshHistory(u.step.cardId); }
    catch { setSaveError('Could not undo that rating. It stays recorded.'); }
    finally { busy.current = false; }
  }, [session, repo, editing,resetCardUi,refreshHistory]);

  const flipAnswer = () => {
    if (busy.current || variantBusy) return;
    setRevealed(value => !value);
    // The show/hide buttons are replaced when the face changes. Return focus
    // to the stable workspace so Space and the rating keys still work.
    document.getElementById('revision-content')?.focus({preventScroll:true});
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target instanceof HTMLElement ? e.target : null;
      const typing = Boolean(t?.closest('textarea, input, [contenteditable]'));
      if (phase !== 'ready' || !session || practiceIds || editing || variantBusy || busy.current ||
          e.defaultPrevented || e.repeat || e.isComposing || e.metaKey || e.altKey ||
          t?.closest('#study-card-list, button, a, select, summary')) return;
      if (typing && !(e.key === 'Enter' && e.ctrlKey && t?.id === 'recall-answer')) return;
      if (e.ctrlKey && e.key !== 'Enter') return;
      const hasCard = !isFinished(session) && Boolean(previewId ?? currentCardId(session));
      if (hasCard && e.key === ' ') { e.preventDefault(); setRevealed(value => !value); }
      else if (hasCard && !revealed && e.key === 'Enter') { e.preventDefault(); setRevealed(true); }
      else if (hasCard && revealed && !previewId && ['1', '2', '3', '4'].includes(e.key)) { e.preventDefault(); void onRate(Number(e.key) as Grade); }
      else if (e.key.toLowerCase() === 'z' && !typing) void onUndo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase,session,revealed,previewId,onRate,onUndo,editing,variantBusy,practiceIds]);

  const areaCards=useMemo(()=>Array.from(cards.values()).filter(c=>scopeIds.has(c.id)),[cards,scopeIds]);
  const activeId = session ? (previewId ?? currentCardId(session)) : undefined;
  const card = activeId ? cards.get(activeId) : undefined;

  function selectSessionCard(id: string) {
    if (!session || busy.current || editing) return;
    if (previousIds.has(id) || session.done.includes(id) || session.skipped.includes(id)) {
      resetCardUi();
      setPreviewId(id);
      setRevealed(true);
      setAi(null);
      setAnswer('');
      setQuestion('');
    } else {
      if(session.recallChecks?.[id] && currentCardId(session)!==id) return;
      const selected = cards.get(id);
      setSession(jumpTo(session, id, selected?.fsrs.state === State.New, Boolean(selected)));
      setPreviewId(null);
      resetCardUi();
    }
    if(!desktop())setNavigatorOpen(false);
    focusRevision();
  }

  function skipCurrentCard() {
    if (!session || previewId || busy.current || editing) return;
    setSession(skipCurrent(session, uid()));
    resetCardUi();
  }

  async function saveCardEdit() {
    if (!editing || !repo || busy.current) return;
    busy.current = true; setSavingEdit(true); setSaveError(null);
    try {
      await repo.updateCard(editing.id, editing);
      const updated = await getDB().cards.get(editing.id);
      if (!updated) throw new Error('Card no longer exists');
      setCards(prev => new Map(prev).set(updated.id, updated));
      setEditing(null); resetCardUi();
    } catch (e) { setSaveError(e instanceof Error ? e.message : 'Could not save card'); }
    finally { busy.current = false; setSavingEdit(false); }
  }

  async function reorderCard(item: CardRec, delta: number) {
    if (!repo || busy.current) return;
    const siblings = Array.from(cards.values()).filter(c => c.deckId === item.deckId).sort(byPosition);
    const target = siblings[siblings.findIndex(c => c.id === item.id) + delta];
    if (!target) return;
    busy.current = true; setSaveError(null);
    try {
      await repo.reorderCards(item.deckId, item.id, target.id);
      const updated = await getDB().cards.where('deckId').equals(item.deckId).toArray();
      setCards(prev => { const next = new Map(prev); for (const c of updated) if (next.has(c.id)) next.set(c.id, c); return next; });
    } catch (e) { setSaveError(e instanceof Error ? e.message : 'Could not reorder card'); }
    finally { busy.current = false; }
  }

  async function varyQuestion() {
    if(!card||revealed||variantBusy||answer.trim()||previewId)return;
    const token=++variantToken.current;
    setVariantBusy(true);setSaveError(null);
    try {
      const d=decks.get(card.deckId);
      const res=await postAI('/api/tutor',{mode:'vary',front:card.front,back:card.back,subject:d?.subject,examBoard:d?.examBoard},AbortSignal.timeout(60000));
      const data=await res.json();
      if(token!==variantToken.current)return;
      if(!res.ok||typeof data.text!=='string'||!data.text.trim())throw new Error('Question variation unavailable. Use the original card.');
      setVariant({id:card.id,front:data.text.trim().slice(0,1000)});
    }catch(e){if(token===variantToken.current)setSaveError(e instanceof Error?e.message:'Question variation unavailable.');}
    finally{if(token===variantToken.current)setVariantBusy(false);}
  }

  async function askAI(mode: 'hint' | 'explain' | 'check' | 'ask') {
    if (!card || ai?.loading) return;
    const deck = decks.get(card.deckId);
    setAi({ kind: mode, loading: true });
    try {
      const res = await postAI('/api/tutor', { mode, front: variant?.id===card.id?variant.front:card.front, back: card.back, subject: deck?.subject, examBoard: deck?.examBoard, userAnswer: answer || undefined, question: question || undefined, learningContext: relevantMemories(memories, card.topic, deck?.name) }, AbortSignal.timeout(60_000));
      const data = await res.json().catch(() => null);
      if (!res.ok) setAi({ kind: mode, error: data?.error?.message ?? 'The AI is unavailable. Carry on revising without it.' });
      else setAi({ kind: mode, text: data.text, verdict: data.check?.verdict });
    } catch { setAi({ kind: mode, error: 'Could not reach the AI. Carry on revising without it.' }); }
  }

  if (phase === 'loading') return <p className="muted">Building your session…</p>;
  if (phase === 'error' || !session) return <div className="banner err" role="alert">Could not open local storage, so revision cannot start in this browser. <Link href="/">Back</Link></div>;

  const finished = isFinished(session);
  function startPractice(ids:string[]){
    if(busy.current||editing||continuing)return;
    const valid=[...new Set(ids)].filter(id=>scopeIds.has(id)&&cards.has(id)&&!(session?.recallChecks?.[id]&&session.queue.includes(id)));
    if(valid.length){setPracticeIds(valid);if(!desktop())setNavigatorOpen(false);}
  }
  const browseButton=<button id="browse-revision-cards" className="btn" type="button" aria-expanded={navigatorOpen} aria-controls={navigatorOpen?'study-card-list':undefined} disabled={continuing} onClick={()=>{if(navigatorOpen)closeBrowser();else{setNavigatorOpen(true);requestAnimationFrame(()=>document.getElementById('revision-card-search')?.focus());}}}>{navigatorOpen?'Hide navigator':folderId||!deckId?'Browse topics':'Browse flashcards'}</button>;
  const browser=navigatorOpen?<RevisionBrowser key={folderId??deckId??'all'} cards={areaCards} decks={decks} folders={folders} folderId={folderId} deckId={deckId} scopeName={scopeName} history={historySummary} session={session} previous={previousIds} practiceActive={Boolean(practiceIds)||Boolean(editing)} onPractice={startPractice} onScheduled={selectSessionCard} onClose={closeBrowser} onReorder={(item,delta)=>void reorderCard(item,delta)}/>:null;
  const workspace=(content:React.ReactNode)=><div className={'revision-workspace'+(navigatorOpen?' with-browser':'')}>
    <header className="revision-workspace-header">
      <div className="revision-breadcrumb"><Link href="/">Dashboard</Link><span aria-hidden="true">/</span><span>{scopeName}</span><span aria-hidden="true">/</span><strong>Flashcards</strong></div>
      {browseButton}
    </header>
    {browser&&<aside className="revision-sidebar" aria-label="Cards in this revision area">{browser}</aside>}
    <div className="revision-content" id="revision-content" tabIndex={-1}>{content}</div>
  </div>;
  if(practiceIds)return workspace(<ExtraPractice ids={practiceIds} cards={cards} decks={decks} onReturn={leavePractice}/>);

  if (session.total === 0) {
    return workspace(
      <div className="panel stack study">
        <h1>{mode === 'weak' ? 'No weak cards yet' : 'Nothing to revise right now'}</h1>
        <p className="muted">{mode === 'weak' ? 'Cards you forget or find hard will show up here.' : 'No scheduled cards in this batch. Browse the entire revision area to practise earlier cards, or come back when more cards are due.'}</p>
        <div className="row"><Link className="btn primary" href="/">Dashboard</Link></div>
      </div>
    );
  }

  if (finished) {
    const excluded = new Set([...previousIds, ...session.order]);
    const remaining = buildSession(Array.from(cards.values()).filter(c => scopeIds.has(c.id)), { now: new Date(), newLimit, maxCards: folderId ? scopeIds.size : 60, mode, excludeIds: excluded }).total;
    const first = Object.entries(session.progress).filter(([id])=>!session.recallChecks?.[id]).map(([,p])=>p.grades[0]);
    const checks=Object.entries(session.progress).filter(([id])=>session.recallChecks?.[id]).map(([,p])=>p.grades[0]);
    const ok = first.filter((g) => g >= 3).length;
    const difficult=Object.entries(session.progress).filter(([id,p])=>scopeIds.has(id)&&p.grades.some(g=>g<=2)).map(([id])=>id);
    return workspace(
      <div className="panel stack study completion-panel">
        <span className="completion-mark" aria-hidden="true" />
        <h1>Batch {batchNumber} complete</h1>
        <p>{session.done.length} of {session.total} cards completed; {session.skipped.length} skipped. You rated {ok} of {first.length} regular cards Good/Easy first time{first.length ? ` (${Math.round((100 * ok) / first.length)}%)` : ''}.</p>
        {checks.length>0&&<p>Adaptive recall checks: {checks.filter(g=>g>=3).length}/{checks.length} Good or Easy. Weak checks are scheduled for follow-up.</p>}
        <p className="muted small">Your progress is saved on this device. Cards you struggled with will come back sooner.</p>
        {saveError && <div className="banner err" role="alert">{saveError}</div>}
        {noMore ? <p role="status">No more eligible cards in this revision area right now.</p> : <p className="muted small">{remaining > 0 ? 'More cards are available in this revision area. Continue without returning to the dashboard.' : 'You can check for any remaining eligible cards without leaving revision.'}</p>}
        <div className="row">
          {!noMore && <button type="button" className="btn primary" onClick={() => void continueBatch()} disabled={continuing}>{continuing ? 'Loading next batch…' : 'Continue with next set'}</button>}
          {difficult.length>0&&<button type="button" className="btn" disabled={continuing} onClick={()=>startPractice(difficult)}>Retry difficult cards ({difficult.length})</button>}
          <Link className={noMore ? 'btn primary' : 'btn'} href="/">Finish revision</Link>
          <button className="btn" onClick={onUndo} disabled={continuing || !session.steps.length}>Undo last action</button>
        </div>
      </div>
    );
  }

  if (!card) return <div className="banner err">A card in this session was deleted. <Link href="/review">Restart</Link></div>;

  if (editing && editing.id === card.id) return workspace(<div className="study stack">
    <div className="row between"><h1>Edit flashcard</h1><span className="badge">Revision paused</span></div>
    <form className="panel stack card-editor" onSubmit={e => { e.preventDefault(); void saveCardEdit(); }}>
      <p className="small muted">Your revision progress and scheduling will be preserved.</p>
      <div><label htmlFor="edit-front">Question</label><textarea id="edit-front" rows={3} value={editing.front} required disabled={savingEdit} onChange={e => setEditing({ ...editing, front: e.target.value })} /></div>
      <div><label htmlFor="edit-back">Answer</label><textarea id="edit-back" rows={5} value={editing.back} required disabled={savingEdit} onChange={e => setEditing({ ...editing, back: e.target.value })} /></div>
      <div><label htmlFor="edit-topic">Topic (optional)</label><input id="edit-topic" maxLength={60} value={editing.topic} disabled={savingEdit} onChange={e => setEditing({ ...editing, topic: e.target.value })} /></div>
      {saveError && <div className="banner err" role="alert">{saveError}</div>}
      <div className="row"><button type="submit" className="btn primary" disabled={savingEdit}>{savingEdit ? 'Saving…' : 'Save and resume'}</button><button type="button" className="btn" disabled={savingEdit} onClick={() => { setEditing(null); setSaveError(null); }}>Cancel</button></div>
    </form>
  </div>);

  return workspace(
    <div className="study stack">
      <div className="revision-title row between"><div><p className="small muted revision-mode">{mode==='weak'?'Weak-card revision':'Scheduled revision'}</p><h1>{scopeName}</h1></div><Link className="btn sm" href="/">End session</Link></div>
      <div className="row between revision-progress-copy small muted"><span className="num">Batch {batchNumber} · Card {Math.max(1, session.order.indexOf(card.id) + 1)} of {session.total}</span><span className="num">{session.done.length} done · {session.skipped.length} skipped</span></div>
      <StudyProgress done={session.done.length} skipped={session.skipped.length} total={session.total}/>

      {previewId && <div className="banner warn row between"><span>Previewing a card you have already completed or skipped. It will not be rated again.</span><button className="btn sm" onClick={() => { setPreviewId(null); resetCardUi(); }}>Return to current card</button></div>}
      <div className="panel review-card">
      <div className="card-face" aria-live="polite">
        <div className="row between card-face-toolbar"><span className="small muted">{decks.get(card.deckId)?.name}</span><button type="button" className="btn sm" disabled={ai?.loading||variantBusy} onClick={() => { if (!busy.current) { setSaveError(null); if(!desktop())setNavigatorOpen(false); setEditing({ id: card.id, front: card.front, back: card.back, topic: card.topic ?? '' }); } }}>Edit card</button></div>
        {session.recallChecks?.[card.id]&&<div className="small muted"><span className="badge">Recall check</span> A quick verification from earlier revision. Good/Easy won't move the due date.</div>}
        <div key={card.id} className="question-block"><div className="card-label">Question</div><div className="card-q"><Rich text={variant?.id===card.id?variant.front:card.front} /></div></div>
        {variant?.id===card.id&&<div className="small muted">AI rewording (may be imperfect). {!revealed&&<button className="btn sm" onClick={()=>{setVariant(null);setAnswer('');}}>Use original</button>}</div>}
        {revealed && <div className="card-a"><div className="card-label">Answer</div><Rich text={card.back} /></div>}
        {revealed && card.attribution && <div className="small muted">Source: {/^https:\/\//.test(card.sourceUrl ?? '') ? <a href={card.sourceUrl} target="_blank" rel="noreferrer noopener">{card.attribution}</a> : card.attribution}</div>}
        {revealed && card.unverified && <div className="small"><span className="badge warn">Unverified AI card: check it against your notes</span></div>}
      </div>

      {!revealed && !previewId && (
        <>
          <div className="recall-input"><label htmlFor="recall-answer">Your answer (optional)</label><textarea id="recall-answer" aria-label="Your answer (optional)" placeholder={PUBLIC_MODE?"Type your answer (optional)":"Type your answer (optional; saved with your rating)"} maxLength={12000} rows={2} value={answer} disabled={variantBusy} onChange={(e) => setAnswer(e.target.value)} /></div>
          {PUBLIC_MODE&&<p className="small muted">Written answers are saved only when enabled in your account and the choice can be checked when you rate. <Link href="/privacy/settings">Privacy settings</Link>. Do not enter personal details.</p>}
          <div className="row recall-actions">
            <button type="button" className="btn primary" disabled={variantBusy} onClick={flipAnswer} aria-keyshortcuts="Space">Show answer <kbd>Space</kbd></button>
            <button className="btn" onClick={skipCurrentCard}>Skip card</button>
            {session.recallChecks?.[card.id]&&!variant&&<button className="btn" disabled={variantBusy||Boolean(answer.trim())} onClick={()=>void varyQuestion()}>{variantBusy?'Rewording…':'Try AI rewording (optional)'}</button>}
            <button className="btn" onClick={() => askAI('hint')} disabled={ai?.loading}>Hint</button>
            <button className="btn" onClick={onUndo} disabled={!session.steps.length}>Undo <kbd>Z</kbd></button>
          </div>
        </>
      )}

      </div>

      {previewId && <button type="button" className="btn sm" onClick={flipAnswer} aria-keyshortcuts="Space">{revealed?'Hide answer':'Show answer'} <kbd>Space</kbd></button>}

      {revealed && !previewId && (
        <section className="rating-section stack">
          <div className="rates" role="group" aria-label="How well did you recall this?">
            {RATINGS.map((r) => (
              <button key={r.grade} className={`btn ${r.cls}`} onClick={() => onRate(r.grade)} aria-keyshortcuts={String(r.grade)}>
                <span>{r.label} <kbd>{r.grade}</kbd></span><small>{r.hint}</small>
              </button>
            ))}
          </div>
          <div className="row">
            <button type="button" className="btn sm" onClick={flipAnswer} aria-keyshortcuts="Space">Hide answer <kbd>Space</kbd></button>
            <button className="btn sm" onClick={() => askAI('explain')} disabled={ai?.loading}>Explain</button>
            <button className="btn sm" onClick={skipCurrentCard}>Skip without rating</button>
            {answer.trim() && <button className="btn sm" onClick={() => askAI('check')} disabled={ai?.loading}>Check my answer with AI</button>}
            <button className="btn sm" onClick={onUndo} disabled={!session.steps.length}>Undo <kbd>Z</kbd></button>
          </div>
          <div className="row">
            <input aria-label="Ask a follow-up question" placeholder="Ask a follow-up question…" value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && question.trim()) askAI('ask'); }} style={{ flex: 1 }} />
            <button className="btn sm" onClick={() => askAI('ask')} disabled={!question.trim() || ai?.loading}>Ask</button>
          </div>
        </section>
      )}

      {previewId && <p className="small muted">You can correct this card without changing its previous rating. Return to the current card to continue revising.</p>}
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


