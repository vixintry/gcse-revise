import { describe, expect, it } from 'vitest';
import { visibleParents } from '@/lib/order';
describe('library visibility after incomplete folder migration',()=>{
  it('shows decks with missing parents at root without changing their original IDs',()=>{
    const deck={folderId:'missing'};
    const p=visibleParents([]);
    expect(p.deck(deck)).toBeUndefined();
    expect(deck.folderId).toBe('missing');
    expect(visibleParents([{id:'missing'}]).deck(deck)).toBe('missing');
  });
  it('exposes missing-parent folders and their intact descendants',()=>{
    const a={id:'a',parentId:'missing'},b={id:'b',parentId:'a'};
    const p=visibleParents([a,b]);
    expect(p.folder(a)).toBeUndefined();
    expect(p.folder(b)).toBe('a');
    expect(p.deck({folderId:'b'})).toBe('b');
  });
  it('makes cyclic folders reachable rather than hiding them',()=>{
    const a={id:'a',parentId:'b'},b={id:'b',parentId:'a'};
    const p=visibleParents([a,b]);
    expect(p.folder(a)).toBeUndefined();
    expect(p.folder(b)).toBeUndefined();
  });
});
