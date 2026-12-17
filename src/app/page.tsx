'use client';
import Link from 'next/link';
import { PUBLIC_MODE } from '@/lib/public-mode';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDB } from '@/lib/db';
import { makeRepo } from '@/lib/repo';
import { GapsPanel } from '@/components/GapsPanel';
import { FolderTree } from '@/components/FolderTree';
import { TopicImport } from '@/components/TopicImport';
import { useSync } from '@/components/SyncProvider';
import { DAY, accuracyByDay, countCards, deckAccuracy, estimatedRetention, recommend, upcomingWorkload } from '@/lib/stats';

export default function Dashboard() {
  const {mgr,snap}=useSync();
  const [storageError, setStorageError] = useState<string | null>(null);
  const decks = useLiveQuery(() => getDB().decks.toArray(), []);
  const folders = useLiveQuery(() => getDB().folders.toArray(), []);
  const cards = useLiveQuery(() => getDB().cards.toArray(), []);
  const reviews = useLiveQuery(() => getDB().reviews.where('ts').above(Date.now() - 30 * DAY).toArray(), []);
  const [form, setForm] = useState({ name: '', subject: '', examBoard: '', folderId: '' });
  const [folderForm, setFolderForm] = useState({ name: '', parentId: '' });
  const [folderError, setFolderError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    try { getDB(); } catch { setStorageError('This browser is blocking local storage (private mode?). Cards and progress cannot be saved here.'); return; }
    navigator.storage?.persist?.().catch(() => {}); // ask the browser not to evict our data
  }, []);

  // Re-check review history for recurring weak topics (idempotent, local only)
  useEffect(() => {
    if (!cards || !reviews || !decks) return;
    makeRepo(getDB()).runDetection().catch(() => {});
  }, [cards, reviews, decks]);

  const now = useMemo(() => new Date(), [cards, reviews]);
  const counts = useMemo(() => countCards(cards ?? [], now), [cards, now]);
  const workload = useMemo(() => upcomingWorkload(cards ?? [], now), [cards, now]);
  const accuracy = useMemo(() => accuracyByDay(reviews ?? [], now), [reviews, now]);
  const retention = useMemo(() => estimatedRetention(cards ?? [], now), [cards, now]);
  const perDeck = useMemo(() => deckAccuracy(reviews ?? [], now.getTime() - 30 * DAY), [reviews, now]);
  const weakDecks = useMemo(
    () => (decks ?? []).flatMap((d) => { const a = perDeck.get(d.id); return a && a.rate < 0.7 ? [{ name: d.name, ...a }] : []; }),
    [decks, perDeck],
  );
  const tips = recommend({ counts, weakDecks });
  const totalAttempts = accuracy.reduce((s, d) => s + d.attempts, 0);
  const totalPassed = accuracy.reduce((s, d) => s + d.passed, 0);
  const maxWork = Math.max(1, ...workload);
  const dayLabel = (i: number) => (i === 0 ? 'Today' : new Date(now.getTime() + i * DAY).toLocaleDateString('en-GB', { weekday: 'short' }));

  async function createDeck(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    try { await makeRepo(getDB()).createDeck({ ...form, folderId: form.folderId || undefined }); setForm({ name: '', subject: '', examBoard: '', folderId: '' }); }
    catch (err) { setFormError(err instanceof Error ? err.message : 'Could not create the deck'); }
  }

  const folderLabel = (id: string) => {
    const names: string[] = [];
    let current = folders?.find((folder) => folder.id === id);
    let guard = 0;
    while (current && guard++ < 50) {
      names.unshift(current.name);
      current = current.parentId ? folders?.find((folder) => folder.id === current!.parentId) : undefined;
    }
    return names.join(' / ');
  };

  if (!decks || !cards || !folders) return <p className="muted">Loading your library…</p>;

  return (
    <div className="dashboard">
      {storageError && <div className="banner err" role="alert">{storageError}</div>}
      <header className="dashboard-intro">
        <div>
          <h1>Dashboard</h1>
          <p className="muted">{counts.due > 0 ? `${counts.due} card${counts.due === 1 ? '' : 's'} due` : 'Nothing due right now'}</p>
          <p className="small muted">{snap.state==='idle'&&snap.lastSyncAt&&snap.pending===0?'Your local library is synced to the cloud.':snap.state==='unconfigured'||snap.state==='signed_out'?'Data is stored on this device. Sign in to enable cloud sync.':'Data is saved on this device. Check Cloud sync for upload status.'}</p>
        </div>
        <div className="row dashboard-actions">
          <Link className="btn primary" href="/review?mode=due">Start revision <span aria-hidden="true">→</span></Link>
          <Link className="btn" href="/review?mode=weak">Weak cards</Link>
        </div>
      </header>

      <div className="panel stats num dashboard-stats">
        {([['Total', counts.total], ['New', counts.new], ['Learning', counts.learning], ['Young', counts.young], ['Mature', counts.mature]] as const).map(([k, v]) => (
          <div className="stat" key={k}><b>{v}</b><span>{k}</span></div>
        ))}
      </div>

      {PUBLIC_MODE&&cards.length===0&&<section className="panel stack"><h2>Start with your first topic</h2><p>Import a question-and-answer collection, create a deck manually, or browse the reviewed GCSE library. Your progress belongs to your account.</p><div className="row"><Link className="btn primary" href="/catalog">Browse GCSE library</Link><Link className="btn" href="/plan/create">Create revision plan</Link></div></section>}

      <div className="dashboard-columns">
      <section className="panel stack dashboard-library">
        <div className="row between"><h2>My library</h2><div className="row"><a className="btn" href="#library-management">Add or import</a><Link className="btn" href="/retention">Recall analytics</Link><Link className="btn" href="/history">Card history</Link></div></div>
        {folderError && <div className="banner err" role="alert">{folderError}</div>}
        <FolderTree
          folders={folders}
          decks={decks}
          cards={cards}
          onAppearance={(item, patch) => makeRepo(getDB()).setLibraryAppearance(item, patch).catch((err) => setFolderError(err instanceof Error ? err.message : 'Could not save appearance'))}
          onReorder={(parentId, source, target) => makeRepo(getDB()).reorderLibrary(parentId, source, target).catch((err) => setFolderError(err instanceof Error ? err.message : 'Could not reorder library'))}
          onMoveDeck={(id, folderId) => makeRepo(getDB()).moveDeck(id, folderId).catch((err) => setFolderError(err instanceof Error ? err.message : 'Could not move deck'))}
          onRenameDeck={(id, name) => makeRepo(getDB()).renameDeck(id, name).catch((err) => setFolderError(err instanceof Error ? err.message : 'Could not rename deck'))}
          onDeleteDeck={async (id, name) => {
            setFolderError(null);
            if (snap.state === 'different_account') { setFolderError('Resolve the cloud account mismatch before deleting decks.'); return; }
            try {
              const db = getDB();
              const count = await db.cards.where('deckId').equals(id).count();
              if (!window.confirm('Delete "' + name + '" and its ' + count + ' card' + (count === 1 ? '' : 's') + '? This cannot be undone in Retain. Past review statistics are kept. The deletion will sync to your other devices.')) return;
              await makeRepo(db).deleteDeck(id);
              void mgr?.refreshPending();
              mgr?.requestSync(100);
            } catch (err) {
              setFolderError(err instanceof Error ? err.message : 'Could not delete deck');
            }
          }}
          onMoveFolder={(id, parentId) => makeRepo(getDB()).moveFolder(id, parentId).catch((err) => setFolderError(err instanceof Error ? err.message : 'Could not move folder'))}
          onRenameFolder={(id, name) => makeRepo(getDB()).renameFolder(id, name).catch((err) => setFolderError(err instanceof Error ? err.message : 'Could not rename folder'))}
          onDeleteFolder={(id, name) => { if (confirm('Delete "' + name + '"? Its contents will be moved to its parent, not deleted.')) makeRepo(getDB()).deleteFolder(id).catch((err) => setFolderError(err instanceof Error ? err.message : 'Could not delete folder')); }}
        />
        <div className="library-management stack" id="library-management">
        <TopicImport folders={folders} decks={decks} cards={cards}/>
        <details className="library-create"><summary>Create folder</summary>
        <form className="row library-create-form" onSubmit={async (e) => {
          e.preventDefault(); setFolderError(null);
          try { await makeRepo(getDB()).createFolder({ name: folderForm.name, parentId: folderForm.parentId || undefined }); setFolderForm({ name: '', parentId: '' }); }
          catch (err) { setFolderError(err instanceof Error ? err.message : 'Could not create folder'); }
        }}>
          <input aria-label="New folder name" value={folderForm.name} onChange={(e) => setFolderForm({ ...folderForm, name: e.target.value })} placeholder="New folder name" maxLength={80} required />
          <select aria-label="Parent folder" value={folderForm.parentId} onChange={(e) => setFolderForm({ ...folderForm, parentId: e.target.value })}>
            <option value="">Create at root</option>
            {folders.map((f) => <option key={f.id} value={f.id}>{folderLabel(f.id)}</option>)}
          </select>
          <button className="btn" type="submit">Create folder</button>
        </form></details>
        <details className="library-create"><summary>Create a deck</summary>
        <form onSubmit={createDeck} className="stack">
          <div className="row">
            <div style={{ flex: 2, minWidth: 180 }}><label htmlFor="dn">Deck name</label><input id="dn" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Homeostasis" maxLength={80} required /></div>
            <div style={{ flex: 1, minWidth: 120 }}><label htmlFor="ds">Subject</label><input id="ds" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} placeholder="Biology" maxLength={60} /></div>
            <div style={{ flex: 1, minWidth: 100 }}><label htmlFor="db">Exam board</label><input id="db" value={form.examBoard} onChange={(e) => setForm({ ...form, examBoard: e.target.value })} placeholder="AQA" maxLength={40} /></div>
          </div>
          <div><label htmlFor="df">Folder</label><select id="df" value={form.folderId} onChange={(e) => setForm({ ...form, folderId: e.target.value })}><option value="">Unfiled (root)</option>{folders.map((f) => <option key={f.id} value={f.id}>{folderLabel(f.id)}</option>)}</select></div>
          {formError && <div className="banner err" role="alert">{formError}</div>}
          <button className="btn primary" type="submit">Create deck</button>
        </form></details>
        </div>
      </section>
      <aside className="dashboard-insights" aria-label="Revision insights">
        <h2>Study insights</h2>
      <div className="grid dashboard-charts">
        <section className="panel">
          <h2>Recall, last 14 days</h2>
          <div className="bars" role="img" aria-label={`First-try recall per day. ${totalAttempts ? Math.round((100 * totalPassed) / totalAttempts) + '% overall' : 'No reviews yet'}`}>
            {accuracy.map((d) => (
              <div key={d.date} className={d.attempts ? '' : 'empty'} style={{ height: d.attempts ? `${Math.max(4, (100 * d.passed) / d.attempts)}%` : undefined }}
                title={d.attempts ? `${d.date}: ${d.passed}/${d.attempts} recalled first time` : `${d.date}: no reviews`} />
            ))}
          </div>
          <p className="small muted" style={{ marginTop: 8 }}>
            {totalAttempts ? `${Math.round((100 * totalPassed) / totalAttempts)}% recalled first time (${totalPassed} of ${totalAttempts}). Hard counts as recalled.` : 'No reviews yet.'}
          </p>
        </section>
        <section className="panel">
          <h2>Next 7 days</h2>
          <div className="bars" role="img" aria-label={`Reviews due over the next 7 days: ${workload.join(', ')}`}>
            {workload.map((n, i) => <div key={i} className={n ? '' : 'empty'} style={{ height: n ? `${Math.max(6, (100 * n) / maxWork)}%` : undefined }} title={`${dayLabel(i)}: ${n}`} />)}
          </div>
          <div className="bar-labels">{workload.map((_, i) => <span key={i}>{dayLabel(i)}</span>)}</div>
          <p className="small muted" style={{ marginTop: 8 }}>
            Estimated retention: {retention === null ? 'not enough data' : `${Math.round(retention * 100)}%`} <span className="badge">model estimate</span> It is the scheduler's prediction, not a test result.
          </p>
        </section>
      </div>

      <section className="panel">
        <h2>What to do next</h2>
        <ul className="list">{tips.map((t) => <li key={t}>{t}</li>)}</ul>
      </section>

      <GapsPanel decks={decks} cards={cards} />
      </aside>
      </div>
    </div>
  );
}

