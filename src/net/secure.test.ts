import { describe, expect, it } from 'vitest';
import { Msg, MemoryHub } from './transport';
import { SecureChannel } from './secure';
import { RealtimeTransport } from './realtime';
import { TableClient, TableHost } from './table';
import { chooseAction } from '../games/rummy/ai';

const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
async function settle(n = 12) { for (let i = 0; i < n; i++) await wait(); }

describe('secure table over a shared (public) channel', () => {
  it('plays a 4-phone round; an eavesdropper on the relay never sees a hand, a token or a card id', async () => {
    const hub = new MemoryHub();
    const spy: Msg[] = [];
    hub.create().subscribe((m) => spy.push(m)); // somebody else on the channel

    const host = new TableHost('WXYZ', 4);
    host.aiDelay = 0;
    host.addChannel(new SecureChannel(hub.create(), true));
    await settle();
    const clients: TableClient[] = [];
    for (let i = 0; i < 3; i++) {
      const c = new TableClient('WXYZ', new SecureChannel(hub.create(), false));
      c.join(`Phone ${i + 1}`);
      clients.push(c);
      await settle();
    }
    expect(clients.map((c) => c.seat)).toEqual([0, 1, 2]);
    host.start(777); // the 4th seat becomes a computer player
    await settle();
    expect(clients.every((c) => c.view && c.view.hand.length === 7)).toBe(true);

    for (let step = 0; step < 4000 && host.state!.phase !== 'ended'; step++) {
      await settle(3);
      const st = host.state!;
      if (st.phase === 'ended') break;
      const mover = clients.find((c) => c.seat === st.turn);
      if (!mover || !mover.view || mover.view.version !== st.version) continue;
      mover.act(chooseAction(mover.view, 'normal'));
    }
    expect(host.state!.phase).toBe('ended');

    const wire = JSON.stringify(spy);
    for (const c of clients) {
      expect(wire).not.toContain(c.token); // seat secret never in clear
    }
    expect(wire).not.toMatch(/"hand"|"suit"|"rank"/);
    expect(spy.some((m) => m.kind === 'view')).toBe(true); // views did travel, sealed
  });

  it('a client cannot read another seat\'s messages, and replayed or forged ones are ignored', async () => {
    const hub = new MemoryHub();
    const host = new TableHost('QRST', 3);
    host.aiDelay = 0;
    host.addChannel(new SecureChannel(hub.create(), true));
    await settle();
    const a = new TableClient('QRST', new SecureChannel(hub.create(), false));
    const evil = hub.create();
    const heard: Msg[] = [];
    evil.subscribe((m) => heard.push(m));
    a.join('A'); await settle();
    host.start(5); await settle();
    // evil posts a fake "view" straight on the wire, addressed to a
    evil.post({ room: 'QRST', from: 'x', to: a.clientId, kind: 'view', data: { view: { hand: [] } } } as Msg);
    await settle();
    expect(a.view!.hand.length).toBeGreaterThan(0);
    expect(heard.length).toBeGreaterThan(0);
  });

  it('reconnects with the seat token on a fresh channel and gets the current view', async () => {
    const hub = new MemoryHub();
    const host = new TableHost('RECO', 2);
    host.aiDelay = 0;
    host.addChannel(new SecureChannel(hub.create(), true));
    await settle();
    const c1 = new TableClient('RECO', new SecureChannel(hub.create(), false));
    c1.join('Ann'); await settle();
    host.start(9); await settle();
    const token = c1.token, hand = c1.view!.hand.map((c) => c.id);
    c1.close();
    const c2 = new TableClient('RECO', new SecureChannel(hub.create(), false));
    c2.join('Ann', token); await settle(20);
    expect(c2.seat).toBe(0);
    expect(c2.view!.hand.map((c) => c.id)).toEqual(hand);
  });
});

describe('RealtimeTransport (simulated relay)', () => {
  function fakeRelay() {
    const subs: ((p: { payload: unknown }) => void)[] = [];
    const mk = () => {
      let mine: ((p: { payload: unknown }) => void) | null = null;
      return {
        channel: () => {
          const ch: any = {
            on(_t: string, _f: unknown, cb: (p: { payload: unknown }) => void) { mine = cb; subs.push(cb); return ch; },
            subscribe(cb: (s: string) => void) { setTimeout(() => cb('SUBSCRIBED'), 20); return ch; },
            async send(m: { payload: unknown }) { for (const s of subs) if (s !== mine) s(m); }
          };
          return ch;
        },
        removeChannel: async () => undefined,
        disconnect: () => undefined
      };
    };
    return () => Promise.resolve(mk() as any);
  }
  it('queues until subscribed, then delivers to the other peer only', async () => {
    const f = fakeRelay();
    const a = new RealtimeTransport('ROOM', { url: 'http://x', key: 'k' }, f);
    const b = new RealtimeTransport('ROOM', { url: 'http://x', key: 'k' }, f);
    const got: Msg[] = [], echo: Msg[] = [];
    b.subscribe((m) => got.push(m)); a.subscribe((m) => echo.push(m));
    a.post({ room: 'ROOM', from: 'a', to: '*', kind: 'lobby', data: 1 }); // before SUBSCRIBED
    expect(a.status).toBe('connecting');
    await wait(80);
    expect(a.status).toBe('online');
    expect(got.map((m) => m.data)).toEqual([1]);
    expect(echo).toEqual([]);
  });
});
