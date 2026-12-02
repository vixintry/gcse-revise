'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { CardRec, Deck, Folder } from '@/lib/db';

type Props = {
  folders: Folder[];
  decks: Deck[];
  cards: CardRec[];
  onMoveDeck: (deckId: string, folderId?: string) => void;
  onRenameDeck: (deckId: string, name: string) => void;
  onMoveFolder: (folderId: string, parentId?: string) => void;
  onRenameFolder: (folderId: string, name: string) => void;
  onDeleteFolder: (folderId: string, name: string) => void;
};

export function FolderTree(props: Props) {
  const { folders, decks, cards } = props;
  const pathOf = (id: string, seen = new Set<string>()): string => {
    if (seen.has(id)) return '[folder cycle]';
    seen.add(id);
    const f = folders.find((x) => x.id === id);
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
  const deckRow = (d: Deck) => {
    const own = cards.filter((c) => c.deckId === d.id);
    return <li key={d.id} className="row between folder-deck">
      <div><Link href={'/deck/' + d.id}><b>{d.name}</b></Link><div className="small muted">{d.subject || 'No subject'} · {own.length} cards</div></div>
      <div className="row">
        <Link className="btn sm" href={'/review?deck=' + d.id + '&mode=due'}>Revise</Link>
        <button className="btn sm" onClick={() => { const name = window.prompt('Rename deck', d.name); if (name?.trim()) props.onRenameDeck(d.id, name); }}>Rename</button>
        <select aria-label={'Move ' + d.name + ' to folder'} value={d.folderId ?? ''} onChange={(e) => props.onMoveDeck(d.id, e.target.value || undefined)}>
          <option value="">Unfiled</option>
          {folders.map((f) => <option key={f.id} value={f.id}>{pathOf(f.id)}</option>)}
        </select>
      </div>
    </li>;
  };
  const folderNode = (folder: Folder): ReactNode => {
    const blocked = descendants(folder.id);
    return <li key={folder.id} className="folder-node">
      <div className="row between folder-heading">
        <b>📁 {folder.name}</b>
        <div className="row">
          <Link className="btn sm" href={'/review?folder=' + folder.id + '&mode=due'}>Revise folder</Link>
          <button className="btn sm" onClick={() => { const name = window.prompt('Rename folder', folder.name); if (name?.trim()) props.onRenameFolder(folder.id, name); }}>Rename</button>
          <select aria-label={'Move folder ' + folder.name + ' into'} value={folder.parentId ?? ''} onChange={(e) => props.onMoveFolder(folder.id, e.target.value || undefined)}>
            <option value="">Root</option>
            {folders.filter((f) => !blocked.has(f.id)).map((f) => <option key={f.id} value={f.id}>{pathOf(f.id)}</option>)}
          </select>
          <button className="btn sm danger" onClick={() => props.onDeleteFolder(folder.id, folder.name)}>Delete</button>
        </div>
      </div>
      <ul className="list folder-children">
        {folders.filter((f) => f.parentId === folder.id).map(folderNode)}
        {decks.filter((d) => d.folderId === folder.id).map(deckRow)}
      </ul>
    </li>;
  };
  return <ul className="list folder-tree">
    {folders.filter((f) => !f.parentId).map(folderNode)}
    {decks.filter((d) => !d.folderId).map(deckRow)}
  </ul>;
}
