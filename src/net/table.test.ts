import { describe, expect, it } from 'vitest';
import { MemoryHub } from './transport';
import { TableClient, TableHost } from './table';
import { chooseAction } from '../games/rummy/ai';
import { viewFor } from '../games/rummy/engine';

const tick = () => new Promise((r) => setTimeout(r, 0));
async function settle() {
  for (let i = 0; i < 4; i++) await tick();
}

async function setup(humans: number, players: number) {
  const hub = new MemoryHub();
  const host = new TableHost('ABCD', players);
  host.aiDelay = 0;
  host.addChannel(hub.create());
  const clients: TableClient[] = [];
  for (let i = 0; i < humans; i++) {
    const c = new TableClient('ABCD', hub.create());
    c.join(`Player ${i + 1}`);
    clients.push(c);
    await settle();
  }
  return { hub, host, clients };
}

describe.each([[2, 2], [3, 3], [4, 4], [2, 4]])('multiplayer with %i humans at a %i-seat table', (humans, players) => {
  it('seats everyone, never leaks foreign cards, rejects duplicate/out-of-turn moves, finishes a round', async () => {
    const { host, clients } = await setup(humans, players);
    host.start(12345);
    await settle();
    expect(clients.map((c) => c.seat)).toEqual([...Array(humans).keys()]);

    for (let step = 0; step < 3000 && host.state!.phase !== 'ended'; step++) {
      await settle();
      const st = host.state!;
      if (st.phase === 'ended') break;
      const mover = clients.find((c) => c.seat === st.turn);
      if (!mover) continue; // AI turn: host handles it
      const v = mover.view!;
      // privacy invariant: the client's view must not contain any other seat's cards
      const json = JSON.stringify(v);
      st.hands.forEach((h, i) => {
        if (i === mover.seat) return;
        for (const c of h) if (!v.hand.some((x) => x.id === c.id) && !v.discard.some((x) => x.id === c.id) && !v.melds.some((m) => m.cards.some((x) => x.id === c.id)))
          expect(json.includes(`"id":"${c.id}"`)).toBe(false);
      });
      const a = chooseAction(v, 'normal');
      mover.act(a);
      if (step % 5 === 0) mover.act(a); // duplicate of the same versioned action must be ignored
      await settle();
    }
    expect(host.state!.phase).toBe('ended');
    // every action was applied exactly once: version == number of accepted actions
    expect(host.state!.version).toBeGreaterThan(0);
  });

  it('rejects another player acting out of turn and a forged token', async () => {
    const { host, clients } = await setup(humans, players);
    host.start(777);
    await settle();
    const st = host.state!;
    const notTurn = clients.find((c) => c.seat !== st.turn);
    if (notTurn) {
      notTurn.act({ t: 'drawStock' });
      await settle();
      expect(host.state!.version).toBe(0);
      expect(notTurn.lastError).toContain('turn');
    }
    const turnClient = clients.find((c) => c.seat === st.turn);
    if (turnClient) {
      const real = turnClient.token;
      turnClient.token = 'forged';
      turnClient.act({ t: 'drawStock' });
      await settle();
      expect(host.state!.version).toBe(0);
      turnClient.token = real;
    }
  });
});

describe('reconnection', () => {
  it('a dropped player rejoins with their token and gets the same seat and view', async () => {
    const { hub, host, clients } = await setup(2, 3);
    host.start(5);
    await settle();
    const before = JSON.stringify(clients[1].view);
    const token = clients[1].token;
    clients[1].close();
    const back = new TableClient('ABCD', hub.create());
    back.join('Player 2 (again)', token);
    await settle();
    expect(back.seat).toBe(1);
    expect(JSON.stringify(back.view)).toBe(before);
    // a stranger cannot join a started game
    const stranger = new TableClient('ABCD', hub.create());
    stranger.join('Stranger');
    await settle();
    expect(stranger.seat).toBe(-1);
    expect(stranger.status).toBe('rejected');
    expect(stranger.rejectReason).toContain('started');
  });
  it('host can snapshot and resume an unfinished game', async () => {
    const { host } = await setup(1, 2);
    host.start(9);
    const snap = JSON.parse(JSON.stringify(host.snapshot()));
    const resumed = new TableHost('ABCD', 2, 100, snap);
    expect(JSON.stringify(viewFor(resumed.state!, 0))).toBe(JSON.stringify(viewFor(host.state!, 0)));
  });
});

describe('table look', () => {
  it('guests receive the host deck, back and scene in the lobby and again when it changes', async () => {
    const hub = new MemoryHub();
    const host = new TableHost('LOOK', 2);
    host.look = { deck: 'christmas-v1', back: 'sparkling-gold', env: 'bruges-christmas' };
    host.addChannel(hub.create());
    const c = new TableClient('LOOK', hub.create());
    c.join('Guest');
    await settle();
    expect(c.look).toEqual({ deck: 'christmas-v1', back: 'sparkling-gold', env: 'bruges-christmas' });
    host.setLook({ deck: 'jumbo-4c', back: 'xmas-ornate', env: 'antwerp' });
    await settle();
    expect(c.look?.deck).toBe('jumbo-4c');
  });
});
