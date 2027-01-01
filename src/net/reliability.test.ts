// Regression tests for Issue #1 (multiplayer reliability): host-confirmed joins, seat lifecycle,
// start eligibility, delayed / duplicate / out-of-order messages.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Channel, MemoryHub, Msg } from './transport';
import { TableClient, TableHost } from './table';

const flush = async (ms = 50): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
const suspend = (c: TableClient): void => (c as unknown as { stopKeep(): void }).stopKeep();

function table(players = 4) {
  const hub = new MemoryHub();
  const host = new TableHost('ABCD', players);
  host.seatLocalHuman('Host', 0);
  host.addChannel(hub.create());
  return { hub, host };
}
function guest(hub: MemoryHub, name: string, token?: string) {
  const c = new TableClient('ABCD', hub.create());
  c.join(name, token);
  return c;
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('1. the host confirms every join', () => {
  it('a roster broadcast alone never makes a guest "seated"', async () => {
    const hub = new MemoryHub();
    const imposter = hub.create();
    const c = guest(hub, 'TestPlayer');
    imposter.post({ room: 'ABCD', from: 'someone', to: '*', kind: 'lobby', data: { seats: [{ kind: 'human', name: 'Host', connected: true }], started: false } } as Msg);
    await flush();
    expect(c.status).toBe('joining');
    expect(c.seated).toBe(false);
  });

  it('an unavailable room times out and offers a retry instead of "You are in!"', async () => {
    const hub = new MemoryHub();
    const c = guest(hub, 'TestPlayer');
    await flush(TableClient.joinTimeoutMs + 100);
    expect(c.status).toBe('timeout');
    expect(c.seated).toBe(false);
    c.retry();
    expect(c.status).toBe('joining');
  });

  it('a seat is shown only after the host answered this attempt', async () => {
    const { hub } = table();
    const c = guest(hub, 'TestGuest');
    expect(c.status).toBe('joining');
    await flush();
    expect(c.status).toBe('seated');
    expect(c.seat).toBe(1);
  });

  it('ignores a welcome that belongs to an older attempt', async () => {
    const hub = new MemoryHub();
    const fake = hub.create();
    const c = guest(hub, 'TestGuest');
    c.join('TestGuest'); // second attempt
    fake.post({ room: 'ABCD', from: 'ghost', to: '*', kind: 'welcome', data: { seat: 2, token: 'old', attempt: 'stale' } });
    await flush();
    expect(c.seated).toBe(false);
  });

  it('a full table rejects with the reason, and the guest stops retrying', async () => {
    const { hub, host } = table(2);
    const a = guest(hub, 'A'); await flush();
    expect(a.seated).toBe(true);
    const b = guest(hub, 'B');
    const posts: string[] = [];
    const ch = (b as unknown as { ch: Channel }).ch;
    const orig = ch.post.bind(ch);
    ch.post = (m) => { posts.push(m.kind); orig(m); };
    await flush();
    expect(b.status).toBe('rejected');
    expect(b.rejectReason).toMatch(/full/i);
    const n = posts.filter((k) => k === 'join').length;
    await flush(10_000);
    expect(posts.filter((k) => k === 'join').length).toBe(n); // terminal: no more retries
    expect(host.humans()).toBe(2);
  });

  it('a started game rejects newcomers as "already started"', async () => {
    const { hub, host } = table(3);
    const a = guest(hub, 'A'); await flush();
    host.start(1); await flush();
    const late = guest(hub, 'Late'); await flush();
    expect(late.status).toBe('rejected');
    expect(late.rejectReason).toMatch(/started/i);
    expect(a.seated).toBe(true);
  });
});

describe('2. seat lifecycle', () => {
  it('an explicit Leave releases the seat at once and rebroadcasts', async () => {
    const { hub, host } = table();
    const a = guest(hub, 'TestGuest'); await flush();
    const watcher = guest(hub, 'Watcher'); await flush();
    expect(host.humans()).toBe(3);
    a.leave(); await flush();
    expect(host.humans()).toBe(2);
    expect(host.seats[1].kind).toBe('open');
    expect(watcher.lobby[1].kind).toBe('open');
  });

  it('leave is idempotent and a replayed leave cannot free someone else', async () => {
    const { hub, host } = table();
    const a = guest(hub, 'A'); await flush();
    const token = a.token;
    a.leave(); a.leave(); await flush();
    const b = guest(hub, 'B'); await flush();
    expect(b.seat).toBe(1);
    const x = hub.create();
    x.post({ room: 'ABCD', from: a.clientId, to: '*', kind: 'leave', data: { token } });
    await flush();
    expect(host.seats[1].name).toBe('B');
  });

  it('a phone that vanishes without a leave is marked reconnecting, then released from the lobby', async () => {
    const { hub, host } = table();
    const a = guest(hub, 'Ghost'); await flush();
    suspend(a);
    await flush(TableHost.GRACE_MS + 3_000);
    expect(host.seats[1].connected).toBe(false);
    expect(host.connectedHumans()).toBe(1);
    await flush(TableHost.RELEASE_MS + 3_000);
    expect(host.seats[1].kind).toBe('open');
  });

  it('a returning guest reclaims the same seat with the latest token; the old session is ignored', async () => {
    const { hub, host } = table();
    const a = guest(hub, 'Ann'); await flush();
    const oldToken = a.token;
    suspend(a);
    const again = guest(hub, 'Ann', oldToken); await flush();
    expect(again.seat).toBe(1);
    expect(host.humans()).toBe(2);
    expect(again.token).not.toBe(oldToken);
    a.leave(); await flush(); // the old tab can neither act nor leave
    expect(host.seats[1].kind).toBe('human');
  });

  it('a fresh session without credentials never takes the old seat by name alone', async () => {
    const { hub, host } = table(2);
    const a = guest(hub, 'Ann'); await flush();
    suspend(a);
    await flush(TableHost.GRACE_MS + 3_000);
    const fresh = guest(hub, 'Ann'); await flush();
    expect(fresh.seated).toBe(false);
    expect(host.seats[1].clientId).toBe(a.clientId);
    expect(fresh.status).toBe('pending'); // waits for the host to approve a takeover
    expect(host.claims.length).toBe(1);
    host.approveClaim(host.claims[0].clientId);
    await flush();
    expect(fresh.seated).toBe(true);
    expect(fresh.seat).toBe(1);
    expect(host.humans()).toBe(2);
  });

  it('the host can remove a stale seat so the next player fits', async () => {
    const { hub, host } = table(2);
    const a = guest(hub, 'Ann'); await flush();
    suspend(a);
    host.removeSeat(1); await flush();
    const b = guest(hub, 'Bob'); await flush();
    expect(b.seated).toBe(true);
    expect(b.seat).toBe(1);
  });

  it('during play a reconnect keeps the hand and turn order', async () => {
    const { hub, host } = table(3);
    const a = guest(hub, 'Ann'); await flush();
    const b = guest(hub, 'Bob'); await flush();
    host.start(5); await flush();
    const before = JSON.stringify(host.state!.hands[1]);
    const t = a.token;
    suspend(a);
    const back = guest(hub, 'Ann', t); await flush();
    expect(back.seat).toBe(1);
    expect(JSON.stringify(host.state!.hands[1])).toBe(before);
    expect(back.view?.hand.length).toBe(host.state!.hands[1].length);
    expect(b.seated).toBe(true);
  });

  it('closing the host tells the guests', async () => {
    const { hub, host } = table();
    const a = guest(hub, 'Ann'); await flush();
    host.close(); await flush();
    expect(a.status).toBe('closed');
    expect(a.rejectReason).toMatch(/host/i);
  });

  it('silence from the host shows reconnecting, not a frozen "joined"', async () => {
    const { hub, host } = table();
    const a = guest(hub, 'Ann'); await flush();
    expect(a.status).toBe('seated');
    // the host goes quiet: no beats, no answers
    (host as unknown as { stopBeat(): void }).stopBeat();
    (host as unknown as { channels: unknown[] }).channels = [];
    await flush(TableClient.SILENCE_MS + 3_000);
    expect(a.status).toBe('reconnecting');
  });
});

describe('3. start eligibility is enforced by the host', () => {
  it('"Only us" needs two connected people', async () => {
    const { hub, host } = table();
    host.needsGame = true; host.setGame({ id: 'rummy-100', name: 'Rummy', detail: '' }, 100);
    host.setFill(false);
    expect(host.startCheck().ok).toBe(false);
    host.start(1);
    expect(host.state).toBeNull();
    const a = guest(hub, 'Ann'); await flush();
    expect(host.startCheck().ok).toBe(true);
    a.leave(); await flush();
    expect(host.startCheck().ok).toBe(false);
    host.start(1);
    expect(host.state).toBeNull();
  });

  it('a reconnecting player is not counted, and blocks "Only us" until removed', async () => {
    const { hub, host } = table();
    host.needsGame = true; host.setGame({ id: 'rummy-100', name: 'Rummy', detail: '' }, 100);
    host.setFill(false);
    const a = guest(hub, 'Ann'); await flush();
    suspend(a);
    await flush(TableHost.GRACE_MS + 3_000);
    const chk = host.startCheck();
    expect(chk.ok).toBe(false);
    expect(chk.reason).toMatch(/reconnect/i);
  });

  it('Hearts needs four connected people, UNO two to four', async () => {
    const { hub, host } = table();
    host.needsGame = true; host.setFill(false);
    host.setGame({ id: 'hearts', name: 'Hearts', detail: '' }, 100);
    const a = guest(hub, 'A'); await flush();
    const b = guest(hub, 'B'); await flush();
    expect(host.startCheck().ok).toBe(false);
    host.setGame({ id: 'rush', name: 'UNO', detail: '' }, 100);
    expect(host.startCheck().ok).toBe(true);
    expect(a.seated && b.seated).toBe(true);
  });

  it('handoff refuses an ineligible table', () => {
    const { host } = table();
    host.needsGame = true; host.setGame({ id: 'hearts', name: 'Hearts', detail: '' }, 100);
    host.setFill(false);
    expect(host.handoff()).toBeNull();
  });
});

describe('delayed, duplicate and dropped messages', () => {
  it('a dropped welcome is repaired by the keepalive and the guest ends up seated once', async () => {
    const hub = new MemoryHub();
    const host = new TableHost('ABCD', 4);
    host.seatLocalHuman('Host', 0);
    const hch = hub.create();
    let dropped = 0;
    const lossy: Channel = { post: (m) => { if (m.kind === 'welcome' && dropped < 1) { dropped++; return; } hch.post(m); }, subscribe: (f) => hch.subscribe(f), close: () => hch.close() };
    host.addChannel(lossy);
    const c = guest(hub, 'Ann');
    await flush(4_000);
    expect(c.seated).toBe(true);
    expect(host.humans()).toBe(2);
  });

  it('duplicate join messages occupy one seat', async () => {
    const { hub, host } = table();
    const a = guest(hub, 'Ann');
    for (let i = 0; i < 5; i++) a.join('Ann');
    await flush();
    expect(host.humans()).toBe(2);
  });

  it('simultaneous joins beyond capacity seat exactly the capacity', async () => {
    const { hub, host } = table(3);
    const cs = ['A', 'B', 'C', 'D', 'E'].map((n) => guest(hub, n));
    await flush(200);
    expect(host.humans()).toBe(3);
    expect(cs.filter((c) => c.seated).length).toBe(2);
    expect(cs.filter((c) => c.status === 'rejected').length).toBe(3);
  });
});
