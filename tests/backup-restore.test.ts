import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeCloud, device, type Device } from './fakeCloud';
import { syncOnce, migrateLocalAccount } from '@/lib/sync/engine';
import { restoreBackup } from '@/lib/backup-restore';
import { SYNC_TABLES } from '@/lib/sync/serialize';

const open:Device[]=[];
const dev=(c:FakeCloud,user:string)=>{const d=device(c,user);open.push(d);return d;};
afterEach(()=>{while(open.length)open.pop()!.db.close();});
describe('backup migration',()=>{
  it('copies local study records and real schedule dates to a fresh cloud account without copying old ownership',async()=>{
    const old=new FakeCloud(),fresh=new FakeCloud(),a=dev(old,'old'),b=dev(fresh,'new'),c=dev(fresh,'new');
    const deck=await a.repo.createDeck({name:'Physics'});
    const [card]=await a.repo.addCards(deck.id,[{front:'Question?',back:'Answer'}]);
    await syncOnce(a.db,a.remote);
    const data:Record<string,unknown>={meta:await a.db.meta.toArray(),tombstones:[]};
    for(const t of SYNC_TABLES)data[t]=await a.db.table(t).toArray();
    await syncOnce(b.db,b.remote);
    await restoreBackup(b.db,JSON.stringify(data));
    expect((await b.db.cards.get(card.id))?.fsrs.due).toBeInstanceOf(Date);
    expect((await b.db.meta.get('userId'))?.value).toBe('new');
    await syncOnce(b.db,b.remote);await syncOnce(c.db,c.remote);
    expect((await c.db.cards.get(card.id))?.back).toBe('Answer');
    await expect(restoreBackup(b.db,JSON.stringify(data))).rejects.toThrow('Destination is not empty');
    expect(await a.db.cards.count()).toBe(1);
  });
  it('rejects a mismatched hosted destination and rolls back if the session changes while restoring',async()=>{
    const a=dev(new FakeCloud(),'old'),b=dev(new FakeCloud(),'new');
    await a.repo.createDeck({name:'Synthetic study'});
    const raw=JSON.stringify({decks:await a.db.decks.toArray(),cards:[],reviews:[]});
    await syncOnce(b.db,b.remote);
    await expect(restoreBackup(b.db,raw,{owner:'old',isCurrent:()=>true})).rejects.toThrow('Account changed');
    expect(await b.db.decks.count()).toBe(0);
    let checks=0;
    await expect(restoreBackup(b.db,raw,{owner:'new',isCurrent:()=>++checks===1})).rejects.toThrow('Account changed');
    expect(await b.db.decks.count()).toBe(0);
    await restoreBackup(b.db,raw,{owner:'new',isCurrent:()=>true});
    expect(await b.db.decks.count()).toBe(1);
  });
  it('refuses an unsynced destination and nonempty unsupported stores',async()=>{
    const c=dev(new FakeCloud(),'new');
    const raw={decks:[],cards:[],reviews:[]};
    await expect(restoreBackup(c.db,JSON.stringify(raw))).rejects.toThrow('first sync');
    await syncOnce(c.db,c.remote);
    await expect(restoreBackup(c.db,JSON.stringify({...raw,unsupported_store:[{id:'x'}]}))).rejects.toThrow('unsupported_store');
    expect(await c.db.cards.count()).toBe(0);
  });
});

describe('explicit same-browser migration',()=>{
  it('preserves local records, changes ownership and uploads to a new empty account',async()=>{
    const old=new FakeCloud(),fresh=new FakeCloud(),a=dev(old,'old'),b=dev(fresh,'new');
    const deck=await a.repo.createDeck({name:'Chemistry'});
    await syncOnce(a.db,a.remote);
    await expect(syncOnce(a.db,b.remote)).rejects.toThrow('different account');
    await migrateLocalAccount(a.db,b.remote,'new');
    expect((await a.db.meta.get('userId'))?.value).toBe('new');
    expect(await a.db.meta.get('lastSyncAt')).toBeUndefined();
    expect((await a.db.decks.get(deck.id))?.dirty).toBe(1);
    await syncOnce(a.db,b.remote);
    await syncOnce(b.db,b.remote);
    expect((await b.db.decks.get(deck.id))?.name).toBe('Chemistry');
    expect(old.count('old','decks')).toBe(1);
  });
  it('rejects a nonempty destination without changing ownership',async()=>{
    const a=dev(new FakeCloud(),'old'),b=dev(new FakeCloud(),'new');
    await a.repo.createDeck({name:'Original'});
    await b.repo.createDeck({name:'Existing'});
    await syncOnce(a.db,a.remote);await syncOnce(b.db,b.remote);
    await expect(migrateLocalAccount(a.db,b.remote,'new')).rejects.toThrow('already contains records');
    expect((await a.db.meta.get('userId'))?.value).toBe('old');
    expect(await a.db.decks.count()).toBe(1);
  });
});
