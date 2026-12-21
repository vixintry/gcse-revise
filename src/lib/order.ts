/** Optional ranks preserve old records: unranked items retain creation order and new items append. */
export type Ordered = { id: string; createdAt: number; position?: number };
export function byPosition(a: Ordered, b: Ordered): number {
  return (a.position ?? a.createdAt) - (b.position ?? b.createdAt) ||
    a.createdAt - b.createdAt || a.id.localeCompare(b.id);
}
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || to < 0 || from >= next.length || to >= next.length || from === to) return next;
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
export type LibraryItem = { kind: 'folder' | 'deck'; id: string };
export const itemKey = (item: LibraryItem) => item.kind + ':' + item.id;

/** Display items whose original parent is unavailable at root, without rewriting their stored links. */
export function visibleParents(folders: readonly {id:string;parentId?:string}[]) {
  const lookup=new Map(folders.map(f=>[f.id,f]));
  const parents=new Map<string,string|undefined>();
  for(const f of folders){
    let parent=f.parentId && lookup.has(f.parentId)?f.parentId:undefined;
    const seen=new Set([f.id]);
    let cursor=parent;
    while(cursor){
      if(seen.has(cursor)){parent=undefined;break;}
      seen.add(cursor);
      cursor=lookup.get(cursor)?.parentId;
    }
    parents.set(f.id,parent);
  }
  return {
    folder:(f:{id:string;parentId?:string})=>parents.get(f.id),
    deck:(d:{folderId?:string})=>d.folderId && lookup.has(d.folderId)?d.folderId:undefined,
  };
}
