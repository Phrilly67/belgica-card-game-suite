import { describe, expect, it } from 'vitest';
import { presidentAdapter } from '../games/president/adapter';
import { canastaAdapter } from '../games/canasta/adapter';
import { PAction, PView } from '../games/president/engine';
import { GameClient, GameHost } from './gtable';
import { TableHost, GAME_SEATS } from './table';
import { MemoryHub, newId } from './transport';
import type { Seat } from './table';

const g = globalThis as Record<string, unknown>;
g.window ??= { setInterval, clearInterval, addEventListener: () => undefined, removeEventListener: () => undefined };
g.document ??= { visibilityState: 'visible', addEventListener: () => undefined, removeEventListener: () => undefined };
const tick = (ms = 5): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('family lobby with bigger games', () => {
  it('grows to seven seats for President and back to four for another game, never dropping people', () => {
    const t = new TableHost('room1', 4, 100);
    t.needsGame = true;
    expect(t.seats).toHaveLength(4);
    t.setGame({ id: 'president', name: 'President', detail: '' }, 5);
    expect(t.seats).toHaveLength(GAME_SEATS.president);
    t.seats[0] = { kind: 'human', name: 'Host', clientId: t.hostId, token: 'x', connected: true };
    t.setGame({ id: 'hearts', name: 'Hearts', detail: '' }, 100);
    expect(t.seats).toHaveLength(4);
    expect(t.seats[0].kind).toBe('human');
  });
  it('Canasta refuses three people without computer players, President needs three', () => {
    const t = new TableHost('room2', 4, 100); t.needsGame = true;
    t.setGame({ id: 'canasta', name: 'Canasta', detail: '' }, 5000);
    t.fillComputers = false;
    for (let i = 0; i < 3; i++) t.seats[i] = { kind: 'human', name: 'P' + i, clientId: newId(), token: 't' + i, connected: true };
    expect(t.startCheck().ok).toBe(false);
    t.seats[3] = { kind: 'human', name: 'P3', clientId: newId(), token: 't3', connected: true };
    expect(t.startCheck().ok).toBe(true);
    const p = new TableHost('room3', 4, 100); p.needsGame = true; p.fillComputers = false;
    p.setGame({ id: 'president', name: 'President', detail: '' }, 5);
    p.seats[0] = { kind: 'human', name: 'A', clientId: newId(), token: 'a', connected: true };
    p.seats[1] = { kind: 'human', name: 'B', clientId: newId(), token: 'b', connected: true };
    expect(p.startCheck().ok).toBe(false);
  });
  it('with computer players, President gets at least five seats and keeps the humans', () => {
    const t = new TableHost('room4', 4, 100); t.needsGame = true; t.fillComputers = true;
    t.setGame({ id: 'president', name: 'President', detail: '' }, 5);
    t.seats[0] = { kind: 'human', name: 'Host', clientId: t.hostId, token: 'h', connected: true };
    t.seats[1] = { kind: 'human', name: 'G', clientId: newId(), token: 'g', connected: true };
    const h = t.handoff();
    expect(h!.seats).toHaveLength(5);
    expect(h!.seats.filter((s) => s.kind === 'human')).toHaveLength(2);
  });
});

describe('President online: host + two guests + computers over a shared channel', () => {
  it('guests get only their own hand and can play', async () => {
    const hub = new MemoryHub();
    const hostId = newId(); const g1 = newId(); const g2 = newId();
    const seats: Seat[] = [
      { kind: 'human', name: 'Host', clientId: hostId, token: 'th', connected: true },
      { kind: 'human', name: 'Gast1', clientId: g1, token: 't1', connected: true },
      { kind: 'human', name: 'Gast2', clientId: g2, token: 't2', connected: true },
      { kind: 'open', name: 'Open seat' }, { kind: 'open', name: 'Open seat' }, { kind: 'open', name: 'Open seat' }, { kind: 'open', name: 'Open seat' }
    ];
    const host = new GameHost(presidentAdapter(7, 'easy'), { room: 'r', hostId, seats, channels: [hub.create()], look: null, target: 3 }, ['A', 'B', 'C', 'D']);
    host.aiDelay = 0; host.begin();
    const c1 = new GameClient<PView, PAction>({ ch: hub.create(), room: 'r', clientId: g1, seat: 1, token: 't1', hostId, look: null });
    const c2 = new GameClient<PView, PAction>({ ch: hub.create(), room: 'r', clientId: g2, seat: 2, token: 't2', hostId, look: null });
    await tick(40);
    expect(c1.view?.hand.length).toBeGreaterThan(5);
    expect(c1.view?.seat).toBe(1); expect(c2.view?.seat).toBe(2);
    expect(c1.view!.hand.map((c) => c.id)).not.toEqual(c2.view!.hand.map((c) => c.id));
    const allIds = new Set([...host.viewForSeat(0)!.hand, ...c1.view!.hand, ...c2.view!.hand].map((c) => c.id));
    expect(allIds.size).toBe(host.viewForSeat(0)!.hand.length + c1.view!.hand.length + c2.view!.hand.length);
    // play automatically for all three humans until the round ends
    for (let i = 0; i < 400 && host.state && host.state.phase !== 'ended'; i++) {
      const s = host.state;
      const who = s.phase === 'exchange' ? s.gives.map((g) => g.from) : [s.turn];
      for (const seat of who) {
        if (seat > 2) continue;
        const { aiAction } = await import('../games/president/ai');
        const { mulberry32 } = await import('../core/cards');
        const view = seat === 0 ? host.viewForSeat(0)! : (seat === 1 ? c1 : c2).view!;
        const a = aiAction(view, 'easy', mulberry32(i + 1));
        if (seat === 0) host.act(0, host.token, a); else (seat === 1 ? c1 : c2).act(a);
      }
      await tick(3);
    }
    expect(host.state!.phase).toBe('ended');
    c1.close(); c2.close(); host.close();
  });
});

describe('Canasta adapter', () => {
  it('builds a 4-seat and a 2-seat game with private views', () => {
    for (const n of [2, 4] as const) {
      const ad = canastaAdapter(n, 'easy');
      const s = ad.fresh(5000, 7);
      const v0 = ad.view(s, 0), v1 = ad.view(s, 1);
      expect(v0.hand.length).toBe(n === 4 ? 11 : 15);
      expect(v0.hand.map((c) => c.uid)).not.toEqual(v1.hand.map((c) => c.uid));
    }
  });
});

describe('Spades and Cribbage online', () => {
  it('Spades: host + 1 guest + 2 computers, each seat sees only its own cards', async () => {
    const { spadesAdapter } = await import('../games/spades/adapter');
    const hub = new MemoryHub();
    const hostId = newId(); const g1 = newId();
    const seats: Seat[] = [
      { kind: 'human', name: 'Host', clientId: hostId, token: 'th', connected: true },
      { kind: 'human', name: 'Gast', clientId: g1, token: 't1', connected: true },
      { kind: 'ai', name: 'A' }, { kind: 'ai', name: 'B' }
    ];
    const host = new GameHost(spadesAdapter('easy'), { room: 'sp', hostId, seats, channels: [hub.create()], look: null, target: 500 }, ['A', 'B']);
    host.aiDelay = 0; host.begin();
    const c1 = new GameClient<never, never>({ ch: hub.create(), room: 'sp', clientId: g1, seat: 1, token: 't1', hostId, look: null });
    await tick(40);
    const mine = host.viewForSeat(0)!, theirs = (c1 as unknown as { view: { hand: { id: string }[]; seat: number } }).view;
    expect(theirs.seat).toBe(1);
    expect(mine.hand).toHaveLength(13); expect(theirs.hand).toHaveLength(13);
    expect(new Set([...mine.hand, ...theirs.hand].map((c) => c.id)).size).toBe(26);
    c1.close(); host.close();
  });
  it('Belote: host + 1 guest + 2 computers, each seat sees only its own five cards', async () => {
    const { beloteAdapter } = await import('../games/belote/adapter');
    const hub = new MemoryHub();
    const hostId = newId(); const g1 = newId();
    const seats: Seat[] = [
      { kind: 'human', name: 'Host', clientId: hostId, token: 'th', connected: true },
      { kind: 'human', name: 'Gast', clientId: g1, token: 't1', connected: true },
      { kind: 'ai', name: 'A' }, { kind: 'ai', name: 'B' }
    ];
    const host = new GameHost(beloteAdapter('easy'), { room: 'bl', hostId, seats, channels: [hub.create()], look: null, target: 501 }, ['A', 'B']);
    host.aiDelay = 0; host.begin();
    const c1 = new GameClient<never, never>({ ch: hub.create(), room: 'bl', clientId: g1, seat: 1, token: 't1', hostId, look: null });
    await tick(40);
    const mine = host.viewForSeat(0)!, theirs = (c1 as unknown as { view: { hand: { id: string }[]; seat: number } }).view;
    expect(theirs.seat).toBe(1);
    expect(new Set([...mine.hand, ...theirs.hand].map((c) => c.id)).size).toBe(mine.hand.length + theirs.hand.length);
    expect(JSON.stringify(theirs)).not.toContain('stock');
    c1.close(); host.close();
  });
  it('Cribbage: views hide the opponents cards for 2, 3 and 4 players', async () => {
    const { cribbageAdapter } = await import('../games/cribbage/adapter');
    for (const n of [2, 3, 4] as const) {
      const ad = cribbageAdapter(n, 'easy'); const s = ad.fresh(121, 11);
      const v0 = ad.view(s, 0), v1 = ad.view(s, 1);
      expect(v0.hand.length).toBe(n === 2 ? 6 : 5);
      expect(v0.hand.map((c) => c.id)).not.toEqual(v1.hand.map((c) => c.id));
      expect(JSON.stringify(v0)).not.toContain(v1.hand[0].id);
    }
  });
});
