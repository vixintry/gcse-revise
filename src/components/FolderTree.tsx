'use client';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import type { CardRec, Deck, Folder } from '@/lib/db';
import { byPosition, itemKey, visibleParents, type LibraryItem } from '@/lib/order';
import { LIBRARY_COLOURS, LIBRARY_TEXT_STYLES, normaliseAppearance, type LibraryAppearance, type LibraryTextStyle } from '@/lib/libraryAppearance';

type Props = {
  folders: Folder[]; decks: Deck[]; cards: CardRec[];
  onAppearance: (item: LibraryItem, patch: LibraryAppearance) => void;
  onReorder: (parentId: string | undefined, source: LibraryItem, target: LibraryItem) => void;
  onMoveDeck: (deckId: string, folderId?: string) => void;
  onRenameDeck: (deckId: string, name: string) => void;
  onDeleteDeck: (deckId: string, name: string) => void;
  onMoveFolder: (folderId: string, parentId?: string) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string, name: string) => void;
};
const STORAGE = 'gcse-revise.collapsed-folders';
type Entry = (Folder & { kind: 'folder' }) | (Deck & { kind: 'deck' });

function LibraryIcon({ folder, closed = false }: { folder: boolean; closed?: boolean }) {
  return <svg className="library-icon" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {folder ? (closed
      ? <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
      : <><path d="M3 18V7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v2"/><path d="M3 18l2-7h17l-2 7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></>)
      : <><rect x="4" y="7" width="16" height="13" rx="2"/><path d="M7 4h10M8 11h8M8 15h5"/></>}
  </svg>;
}

export function FolderTree(props: Props) {
  const { folders, decks, cards } = props;
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [drag, setDrag] = useState<{ item: LibraryItem; parent?: string } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  useEffect(() => {
    try { const saved = JSON.parse(localStorage.getItem(STORAGE) ?? '[]'); if (Array.isArray(saved)) setCollapsed(saved.filter(x => typeof x === 'string')); } catch {}
  }, []);
  function saveCollapsed(next: string[]) {
    setCollapsed(next);
    try { localStorage.setItem(STORAGE, JSON.stringify(next)); } catch {}
  }
  const pathOf = (id: string, seen = new Set<string>()): string => {
    if (seen.has(id)) return '[folder cycle]';
    seen.add(id);
    const f = folders.find(x => x.id === id);
    return f ? (f.parentId ? pathOf(f.parentId, seen) + ' / ' : '') + f.name : '';
  };
  const descendants = (id: string): Set<string> => {
    const result = new Set([id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of folders) if (f.parentId && result.has(f.parentId) && !result.has(f.id)) { result.add(f.id); changed = true; }
    }
    return result;
  };
  const visible=visibleParents(folders);
  const displaced=folders.filter(f=>!!f.parentId&&visible.folder(f)!==f.parentId).length+decks.filter(d=>!!d.folderId&&visible.deck(d)!==d.folderId).length;
  const children = (parent?: string): Entry[] => [
    ...folders.filter(f => visible.folder(f) === parent).map(f => ({ ...f, kind: 'folder' as const })),
    ...decks.filter(d => visible.deck(d) === parent).map(d => ({ ...d, kind: 'deck' as const })),
  ].sort(byPosition);
  function renderItems(parent?: string, ancestors = new Set<string>()): ReactNode {
    const items = children(parent);
    return items.map((item, i) => {
      const key = itemKey(item);
      const isFolder = item.kind === 'folder';
      if (isFolder && ancestors.has(item.id)) return null;
      const storedParent=isFolder?item.parentId:item.folderId;
      const orphan=!!storedParent&&storedParent!==parent;
      const closed = collapsed.includes(item.id);
      const appearance = normaliseAppearance(item.appearance);
      const blocked = isFolder ? descendants(item.id) : new Set<string>();
      const move = (delta: number) => { const target = items[i + delta]; if (target) props.onReorder(parent, item, target); };
      return <li key={key} className="library-entry">
        <div className={`library-row library-${item.kind} ${parent ? 'library-nested' : 'library-top'} ${hover === key ? 'drop-target' : ''}`} data-colour={appearance.colour} data-text-style={appearance.textStyle}
          onDragOver={e => { if (drag && drag.parent === parent && itemKey(drag.item) !== key) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setHover(key); } }}
          onDragLeave={() => setHover(v => v === key ? null : v)}
          onDrop={e => { e.preventDefault(); if (drag && drag.parent === parent && itemKey(drag.item) !== key) props.onReorder(parent, drag.item, item); setDrag(null); setHover(null); }}>
          <span className="drag-grip" draggable title="Drag to reorder" aria-hidden="true"
            onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', key); setDrag({ item, parent }); }}
            onDragEnd={() => { setDrag(null); setHover(null); }}>⠿</span>
          {isFolder ? <button type="button" className="library-name folder-toggle" aria-expanded={!closed}
            onClick={() => saveCollapsed(closed ? collapsed.filter(id => id !== item.id) : [...collapsed, item.id])}>
            <span className="folder-chevron" aria-hidden="true">{closed ? '▸' : '▾'}</span><span className="library-icon-wrap"><LibraryIcon folder closed={closed}/></span><span className="library-title-group"><b className="library-title">{item.name}</b><small>{parent ? 'Folder' : 'Subject folder'} · {children(item.id).length} items{orphan?' · Original parent unavailable':''}</small></span>
          </button> : <Link className="library-name" href={'/deck/' + item.id}><span className="library-icon-wrap"><LibraryIcon folder={false}/></span><span className="library-title-group"><b className="library-title">{item.name}</b><small>Deck · {cards.filter(c => c.deckId === item.id).length} cards{orphan?' · Original folder unavailable':''}</small></span></Link>}
          <div className="library-actions">
            <button type="button" className="btn sm icon-btn" aria-label={'Move ' + item.name + ' up'} disabled={i === 0} onClick={() => move(-1)}>↑</button>
            <button type="button" className="btn sm icon-btn" aria-label={'Move ' + item.name + ' down'} disabled={i === items.length - 1} onClick={() => move(1)}>↓</button>
            <Link className="btn sm" href={'/review?' + (isFolder ? 'folder=' : 'deck=') + item.id + '&mode=due'}>Revise</Link>
            <details className="library-menu"><summary className="btn sm icon-btn" aria-label={'Actions for ' + item.name}>•••</summary>
              <div className="library-menu-panel stack">
                <div className="library-appearance">
                  <div className="row between"><b>Appearance</b><button type="button" className="appearance-reset" onClick={() => props.onAppearance(item, { colour: 'auto', textStyle: 'auto' })}>Reset</button></div>
                  <span className="small muted">Colour</span>
                  <div className="library-swatches" role="group" aria-label={'Colour for ' + item.name}>
                    {LIBRARY_COLOURS.map(([value, label]) => <button key={value} type="button" className="library-swatch" data-colour={value} aria-label={label} title={label} aria-pressed={appearance.colour === value} onClick={() => props.onAppearance(item, { colour: value })}>{appearance.colour === value ? '✓' : value === 'auto' ? 'A' : ''}</button>)}
                  </div>
                  <label>Title style<select aria-label={'Title style for ' + item.name} value={appearance.textStyle} onChange={e => props.onAppearance(item, { textStyle: e.target.value as LibraryTextStyle })}>{LIBRARY_TEXT_STYLES.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
                </div>
                <button className="btn sm" onClick={() => { const name = window.prompt('Rename', item.name); if (name?.trim()) { if (isFolder) props.onRenameFolder(item.id, name); else props.onRenameDeck(item.id, name); } }}>Rename</button>
                <label>Move to folder<select aria-label={'Move ' + item.name + ' into folder'} value={storedParent ?? ''} onChange={e => { const dest = e.target.value || undefined; if (isFolder) props.onMoveFolder(item.id, dest); else props.onMoveDeck(item.id, dest); }}>
                  {orphan&&<option value={storedParent}>Original parent unavailable</option>}<option value="">Root</option>{folders.filter(f => !blocked.has(f.id)).map(f => <option key={f.id} value={f.id}>{pathOf(f.id)}</option>)}
                </select></label>
                {isFolder ? <button type="button" className="btn sm danger" onClick={() => props.onDeleteFolder(item.id, item.name)}>Delete folder</button> : <button type="button" className="btn sm danger" onClick={() => props.onDeleteDeck(item.id, item.name)}>Delete deck</button>}
              </div>
            </details>
          </div>
        </div>
        {isFolder && !closed && <ul className="library-children">{renderItems(item.id, new Set([...ancestors, item.id]))}</ul>}
      </li>;
    });
  }
  return <div className="library-tree">
    <div className="row between library-toolbar"><span className="small muted">{folders.length} folders · {decks.length} decks</span><div className="row">
      <button className="btn sm" onClick={() => saveCollapsed([])}>Expand all</button>
      <button className="btn sm" onClick={() => saveCollapsed(folders.map(f => f.id))}>Collapse all</button>
    </div></div>
    {displaced>0&&<p className="banner warn" role="status">{displaced} item{displaced===1?' has':'s have'} an unavailable original folder. Shown at the root so you can access your cards. Original folder links are preserved; use Move to folder to reorganise when ready.</p>}
    <ul className="library-children library-root">{renderItems()}</ul>
    {!folders.length && !decks.length && <p className="muted small">Your library is empty. Create a folder or deck to get started.</p>}
  </div>;
}
