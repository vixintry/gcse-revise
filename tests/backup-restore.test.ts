import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { FakeCloud, device, type Device } from './fakeCloud';
import { syncOnce } from '@/lib/sync/engine';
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
  it('refuses an unsynced destination and nonempty unsupported stores',async()=>{
    const c=dev(new FakeCloud(),'new');
    const raw={decks:[],cards:[],reviews:[]};
    await expect(restoreBackup(c.db,JSON.stringify(raw))).rejects.toThrow('first sync');
    await syncOnce(c.db,c.remote);
    await expect(restoreBackup(c.db,JSON.stringify({...raw,folders:[{id:'x'}]}))).rejects.toThrow('folders');
    expect(await c.db.cards.count()).toBe(0);
  });
});
