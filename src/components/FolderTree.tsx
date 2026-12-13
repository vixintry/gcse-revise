'use client';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import type { CardRec, Deck, Folder } from '@/lib/db';
import { byPosition, itemKey, type LibraryItem } from '@/lib/order';

type Props = {
  folders: Folder[]; decks: Deck[]; cards: CardRec[];
  onReorder: (parentId: string | undefined, source: LibraryItem, target: LibraryItem) => void;
  onMoveDeck: (deckId: string, folderId?: string) => void;
  onRenameDeck: (deckId: string, name: string) => void;
  onMoveFolder: (folderId: string, parentId?: string) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string, name: string) => void;
};
const STORAGE = 'gcse-revise.collapsed-folders';
type Entry = (Folder & { kind: 'folder' }) | (Deck & { kind: 'deck' });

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
  const children = (parent?: string): Entry[] => [
    ...folders.filter(f => f.parentId === parent).map(f => ({ ...f, kind: 'folder' as const })),
    ...decks.filter(d => d.folderId === parent).map(d => ({ ...d, kind: 'deck' as const })),
  ].sort(byPosition);
  function renderItems(parent?: string, ancestors = new Set<string>()): ReactNode {
    const items = children(parent);
    return items.map((item, i) => {
      const key = itemKey(item);
      const isFolder = item.kind === 'folder';
      if (isFolder && ancestors.has(item.id)) return null;
      const closed = collapsed.includes(item.id);
      const blocked = isFolder ? descendants(item.id) : new Set<string>();
      const move = (delta: number) => { const target = items[i + delta]; if (target) props.onReorder(parent, item, target); };
      return <li key={key} className="library-entry">
        <div className={`library-row ${hover === key ? 'drop-target' : ''}`}
          onDragOver={e => { if (drag && drag.parent === parent && itemKey(drag.item) !== key) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setHover(key); } }}
          onDragLeave={() => setHover(v => v === key ? null : v)}
          onDrop={e => { e.preventDefault(); if (drag && drag.parent === parent && itemKey(drag.item) !== key) props.onReorder(parent, drag.item, item); setDrag(null); setHover(null); }}>
          <span className="drag-grip" draggable title="Drag to reorder" aria-hidden="true"
            onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', key); setDrag({ item, parent }); }}
            onDragEnd={() => { setDrag(null); setHover(null); }}>⠿</span>
          {isFolder ? <button type="button" className="library-name folder-toggle" aria-expanded={!closed}
            onClick={() => saveCollapsed(closed ? collapsed.filter(id => id !== item.id) : [...collapsed, item.id])}>
            <span className="folder-chevron" aria-hidden="true">{closed ? '▸' : '▾'}</span><span aria-hidden="true">▰</span><b>{item.name}</b>
            <small>{children(item.id).length} items</small>
          </button> : <Link className="library-name" href={'/deck/' + item.id}><span aria-hidden="true">▤</span><b>{item.name}</b><small>{cards.filter(c => c.deckId === item.id).length} cards</small></Link>}
          <div className="library-actions">
            <button type="button" className="btn sm icon-btn" aria-label={'Move ' + item.name + ' up'} disabled={i === 0} onClick={() => move(-1)}>↑</button>
            <button type="button" className="btn sm icon-btn" aria-label={'Move ' + item.name + ' down'} disabled={i === items.length - 1} onClick={() => move(1)}>↓</button>
            <Link className="btn sm" href={'/review?' + (isFolder ? 'folder=' : 'deck=') + item.id + '&mode=due'}>Revise</Link>
            <details className="library-menu"><summary className="btn sm icon-btn" aria-label={'Actions for ' + item.name}>•••</summary>
              <div className="library-menu-panel stack">
                <button className="btn sm" onClick={() => { const name = window.prompt('Rename', item.name); if (name?.trim()) { if (isFolder) props.onRenameFolder(item.id, name); else props.onRenameDeck(item.id, name); } }}>Rename</button>
                <label>Move to folder<select aria-label={'Move ' + item.name + ' into folder'} value={parent ?? ''} onChange={e => { const dest = e.target.value || undefined; if (isFolder) props.onMoveFolder(item.id, dest); else props.onMoveDeck(item.id, dest); }}>
                  <option value="">Root</option>{folders.filter(f => !blocked.has(f.id)).map(f => <option key={f.id} value={f.id}>{pathOf(f.id)}</option>)}
                </select></label>
                {isFolder && <button className="btn sm danger" onClick={() => props.onDeleteFolder(item.id, item.name)}>Delete folder</button>}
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
    <ul className="library-children library-root">{renderItems()}</ul>
    {!folders.length && !decks.length && <p className="muted small">Your library is empty. Create a folder or deck to get started.</p>}
  </div>;
}
