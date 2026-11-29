import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { createClock } from '@/lib/clock';
import { syncOnce } from '@/lib/sync/engine';
import { SupabaseRemote } from '@/lib/sync/remote';
import { FakeCloud, device, type Device } from './fakeCloud';

const T = Date.parse('2026-11-22T12:00:00Z');
const MIN = 60_000;
const open: Device[] = [];
const dev = (cloud: FakeCloud, skewMs = 0) => { const d = device(cloud, 'user-1', skewMs); open.push(d); return d; };
afterEach(() => { while (open.length) open.pop()!.db.close(); });
const sync = (d: Device) => syncOnce(d.db, d.remote, undefined, d.clock);

describe('clock', () => {
  it('applies a correction to every timestamp', () => {
    const c = createClock(() => 1000);
    expect(c.now()).toBe(1000);
    c.setOffset(-250);
    expect(c.now()).toBe(750);
    c.setOffset(Number.NaN);
    expect(c.offset()).toBe(0);
  });
});

describe('clock skew and sync', () => {
  it('sync learns how wrong the device clock is, and remembers it', async () => {
    const cloud = new FakeCloud(); cloud.realNow = T;
    const A = dev(cloud, 10 * MIN);
    expect(A.clock.now()).toBe(T + 10 * MIN);
    await sync(A);
    expect(A.clock.offset()).toBe(-10 * MIN);
    expect(A.clock.now()).toBe(T);
    expect((await A.db.meta.get('clockOffset'))!.value).toBe(-10 * MIN);
  });

  async function conflict(aLearnsOffset: boolean) {
    const cloud = new FakeCloud(); cloud.realNow = T;
    const A = dev(cloud, 10 * MIN);   // clock 10 minutes fast
    const B = dev(cloud, 0);          // accurate clock
    const deck = await B.repo.createDeck({ name: 'Biology' });
    const [card] = await B.repo.addCards(deck.id, [{ front: 'Original question here?', back: 'x' }]);
    cloud.clockFnMissing = !aLearnsOffset;
    await sync(B); await sync(A);
    cloud.clockFnMissing = false;
    cloud.realNow = T + 1 * MIN;
    await A.repo.updateCard(card.id, { front: 'Edit from A, earlier in real time?', back: 'a' });
    cloud.realNow = T + 2 * MIN;
    await B.repo.updateCard(card.id, { front: 'Edit from B, later in real time?', back: 'b' });
    await sync(B); await sync(A); await sync(B);
    return (await A.db.cards.get(card.id))!.front;
  }

  it('WITHOUT correction a fast clock wins by mistake (why the correction exists)', async () => {
    expect(await conflict(false)).toBe('Edit from A, earlier in real time?');
  });

  it('WITH the offset learned, the edit that really happened last wins', async () => {
    expect(await conflict(true)).toBe('Edit from B, later in real time?');
  });

  it('sync still works when the server-time function is not installed', async () => {
    const cloud = new FakeCloud(); cloud.clockFnMissing = true;
    const A = dev(cloud, 10 * MIN);
    const deck = await A.repo.createDeck({ name: 'Biology' });
    await A.repo.addCards(deck.id, [{ front: 'A question about cells?', back: 'x' }]);
    await expect(sync(A)).resolves.toBeTruthy();
    expect(cloud.count('user-1', 'cards')).toBe(1);
    expect(A.clock.offset()).toBe(0);
  });

  it('being offline still stops the sync', async () => {
    const cloud = new FakeCloud(); cloud.online = false;
    await expect(sync(dev(cloud))).rejects.toMatchObject({ code: 'offline' });
  });
});

describe('measuring the offset against Supabase', () => {
  const session = { access_token: 'AT', refresh_token: 'RT', expires_at: 4_000_000_000, user: { id: 'u1' } };
  const make = (respond: () => Response, times: number[]) => {
    const store = new Map([['retain.session', JSON.stringify(session)]]);
    const calls: string[] = [];
    const remote = new SupabaseRemote({
      url: 'https://p.supabase.co', anonKey: 'k', now: () => times.shift() ?? 0,
      storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v), removeItem: (k) => void store.delete(k) },
      fetch: (async (u: string) => { calls.push(String(u)); return respond(); }) as unknown as typeof fetch,
    });
    return { remote, calls };
  };

  it('compares the server time with the middle of the request', async () => {
    // device time was 1_800_000_000_000 before and ..._200 after, so the midpoint is ..._100; server says +600_000s later
    const { remote, calls } = make(() => new Response('1800000600000'), [1_800_000_000_000, 1_800_000_000_000, 1_800_000_000_200]);
    expect(await remote.clockOffsetMs()).toBe(1_800_000_600_000 - 1_800_000_000_100);
    expect(calls[0]).toBe('https://p.supabase.co/rest/v1/rpc/server_time');
  });

  it('a missing function is reported, and garbage is rejected', async () => {
    const missing = make(() => new Response(JSON.stringify({ code: 'PGRST202' }), { status: 404 }), [0, 0, 0]);
    await expect(missing.remote.clockOffsetMs()).rejects.toMatchObject({ code: 'setup_needed' });
    const garbage = make(() => new Response('"not a number"'), [0, 0, 0, 0]);
    await expect(garbage.remote.clockOffsetMs()).rejects.toMatchObject({ code: 'server' });
  });
});
