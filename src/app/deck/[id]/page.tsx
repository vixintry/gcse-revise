'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getDB, type CardRec } from '@/lib/db';
import { makeRepo } from '@/lib/repo';
import { State } from '@/lib/scheduler/fsrs';
import { GeneratePanel } from '@/components/GeneratePanel';
import { BulkCardImport } from '@/components/BulkCardImport';
import { OakImport } from '@/components/OakImport';
import { Rich } from '@/components/Rich';
import { byPosition } from '@/lib/order';

export default function DeckPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const deck = useLiveQuery(() => getDB().decks.get(id), [id]);
  const cards = useLiveQuery(async () => (await getDB().cards.where('deckId').equals(id).toArray()).sort(byPosition), [id]);
  const [dragCard, setDragCard] = useState<string | null>(null);
  const [dropCard, setDropCard] = useState<string | null>(null);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [topic, setTopic] = useState('');
  const [editing, setEditing] = useState<{ id: string; front: string; back: string; topic: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [incoming, setIncoming] = useState<{ text: string; attribution?: string; n: number } | null>(null);
  // Resolved lazily: IndexedDB only exists in the browser, never during server rendering.
  const repo = () => makeRepo(getDB());
  const now = Date.now();

  if (deck === undefined || cards === undefined) return <p className="muted">Loading…</p>;
  if (!deck) return <div className="panel"><p>That deck does not exist.</p><Link href="/">Back to dashboard</Link></div>;

  const run = async (fn: () => Promise<unknown>, fallback: string) => {
    setError(null);
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : fallback); }
  };

  return (
    <div className="deck-page stack">
      <div className="row between deck-page-header">
        <div>
          <Link href="/" className="small">← Dashboard</Link>
          <h1>{deck.name}</h1>
          <p className="muted">{[deck.subject, deck.examBoard].filter(Boolean).join(' · ') || 'No subject set'} · {cards.length} cards</p>
        </div>
        <div className="row">
          <Link className="btn primary" href={`/review?deck=${deck.id}&mode=due`}>Revise this deck</Link>
          <Link className="btn" href={`/review?deck=${deck.id}&browse=1&mode=due`}>Browse and practise cards</Link>
          <a className="btn" href="#deck-tools">Add or import cards</a>
          <button className="btn danger" onClick={() => {
            if (confirm(`Delete "${deck.name}" and its ${cards.length} cards? Review history is kept. This cannot be undone.`))
              run(async () => { await repo().deleteDeck(deck.id); router.push('/'); }, 'Could not delete deck');
          }}>Delete deck</button>
        </div>
      </div>
      {error && <div className="banner err" role="alert">{error}</div>}

      <div className="deck-columns">
      <section className="panel deck-cards">
        <div className="row between"><h2>Cards</h2><span className="small muted">Drag or use arrows to reorder</span></div>
        {cards.length === 0 && <p className="muted">No cards yet. Add one manually or import a set.</p>}
        <ul className="list">
          {cards.map((c: CardRec, i) => (
            <li key={c.id} className={dropCard === c.id ? 'drop-target' : ''}
              onDragOver={e => { if (dragCard && dragCard !== c.id) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropCard(c.id); } }}
              onDragLeave={() => setDropCard(v => v === c.id ? null : v)}
              onDrop={e => { e.preventDefault(); if (dragCard && dragCard !== c.id) run(() => repo().reorderCards(id, dragCard, c.id), 'Could not reorder cards'); setDragCard(null); setDropCard(null); }}>
              {editing?.id === c.id ? (
                <form className="stack" onSubmit={(e) => { e.preventDefault(); run(async () => { await repo().updateCard(c.id, editing); setEditing(null); }, 'Could not save'); }}>
                  <input aria-label="Question" value={editing.front} onChange={(e) => setEditing({ ...editing, front: e.target.value })} />
                  <textarea aria-label="Answer" rows={2} value={editing.back} onChange={(e) => setEditing({ ...editing, back: e.target.value })} />
                  <input aria-label="Topic" placeholder="Topic (optional)" value={editing.topic} onChange={(e) => setEditing({ ...editing, topic: e.target.value })} maxLength={60} />
                  <div className="row"><button className="btn primary sm" type="submit">Save</button><button className="btn sm" type="button" onClick={() => setEditing(null)}>Cancel</button></div>
                </form>
              ) : (
                <div className="row between" style={{ alignItems: 'flex-start' }}>
                  <div>
                    <div><b><Rich text={c.front} /></b></div>
                    <div className="muted"><Rich text={c.back} /></div>
                    {c.attribution && <div className="small muted">Source: {/^https:\/\//.test(c.sourceUrl ?? '') ? <a href={c.sourceUrl} target="_blank" rel="noreferrer noopener">{c.attribution}</a> : c.attribution}</div>}
                    <div className="row" style={{ marginTop: 4 }}>
                      {c.fsrs.state === State.New ? <span className="badge">new</span> : c.due <= now ? <span className="badge">due</span> : <span className="badge">due {new Date(c.due).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>}
                      {c.topic && <span className="badge">{c.topic}</span>}
                      {c.unverified && <span className="badge warn">unverified AI card</span>}
                      {c.fsrs.lapses > 0 && <span className="badge warn">{c.fsrs.lapses} lapse{c.fsrs.lapses === 1 ? '' : 's'}</span>}
                    </div>
                  </div>
                  <div className="row card-actions">
                    <span className="drag-grip" draggable aria-hidden="true" title="Drag to reorder" onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id); setDragCard(c.id); }} onDragEnd={() => { setDragCard(null); setDropCard(null); }}>⠿</span>
                    <button className="btn sm icon-btn" aria-label={'Move card ' + (i + 1) + ' up'} disabled={i === 0} onClick={() => run(() => repo().reorderCards(id, c.id, cards[i - 1].id), 'Could not reorder cards')}>↑</button>
                    <button className="btn sm icon-btn" aria-label={'Move card ' + (i + 1) + ' down'} disabled={i === cards.length - 1} onClick={() => run(() => repo().reorderCards(id, c.id, cards[i + 1].id), 'Could not reorder cards')}>↓</button>
                    <Link className="btn sm" href={'/history?card=' + encodeURIComponent(c.id)}>History</Link>
                    <button className="btn sm" onClick={() => setEditing({ id: c.id, front: c.front, back: c.back, topic: c.topic ?? '' })}>Edit</button>
                    <button className="btn sm danger" onClick={() => { if (confirm('Delete this card?')) run(() => repo().deleteCard(c.id), 'Could not delete'); }}>Delete</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
      <aside id="deck-tools" className="deck-tools stack" aria-label="Add and import flashcards">
      <section className="panel stack">
        <h2>Add a card</h2>
        <form className="stack" onSubmit={(e) => { e.preventDefault(); run(async () => { await repo().addCards(deck.id, [{ front, back, topic }]); setFront(''); setBack(''); }, 'Could not add card'); }}>
          <div><label htmlFor="f">Question</label><input id="f" value={front} onChange={(e) => setFront(e.target.value)} placeholder="What is the function of the nucleus?  (maths: $x^2$)" maxLength={300} required /></div>
          <div><label htmlFor="b">Answer</label><textarea id="b" rows={2} value={back} onChange={(e) => setBack(e.target.value)} maxLength={600} required /></div>
          <div><label htmlFor="t">Topic (optional)</label><input id="t" list="topics" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. negative feedback" maxLength={60} /><datalist id="topics">{[...new Set(cards.map((c) => c.topic).filter(Boolean))].map((t) => <option key={t} value={t} />)}</datalist><p className="small muted" style={{ marginTop: 4 }}>Cards with the same topic are grouped so the app can spot recurring weak areas.</p></div>
          <div><button className="btn primary" type="submit">Add card</button></div>
        </form>
      </section>

      <OakImport
        deck={deck} existingFronts={cards.map((c) => c.front)}
        onAdd={(items) => repo().addCards(deck.id, items).then(() => undefined)}
        onUseAsNotes={(text, attribution) => {
          setIncoming({ text, attribution, n: Date.now() });
          setTimeout(() => document.getElementById('src')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 60);
        }}
      />

      <BulkCardImport existingFronts={cards.map(c=>c.front)} onAdd={items=>repo().addCards(deck.id,items).then(()=>undefined)} />
      <GeneratePanel deck={deck} existingFronts={cards.map((c) => c.front)} incoming={incoming} onAdd={(items) => repo().addCards(deck.id, items).then(() => undefined)} />

      </aside>
      </div>
    </div>
  );
}

