// Host-authoritative Rummy table. One device (the host) owns the game state; everyone else — including
// the host's own seat — talks to it through a Channel. Every client only ever receives viewFor(seat).
import { randomSeed } from '../core/cards';
import { AiLevel, PERSONALITIES, chooseAction } from '../games/rummy/ai';
import {
  RummyAction, RummyState, RummyView, applyAction, newRound, nextRound, viewFor
} from '../games/rummy/engine';
import { Channel, Msg, newId } from './transport';

export type SeatKind = 'open' | 'human' | 'ai';
export interface Seat {
  kind: SeatKind;
  name: string;
  level?: AiLevel;
  personality?: string;
  clientId?: string;
  token?: string; // secret that proves a client owns the seat (enables reconnection)
  connected?: boolean;
}
export interface LobbySeat {
  kind: SeatKind;
  name: string;
  personality?: string;
  connected?: boolean;
}

export interface Look { deck: string; back: string; env: string }

export interface HostSnapshot {
  room: string;
  seats: Seat[];
  state: RummyState | null;
  target: number;
}

export interface GameChoice { id: string; name: string; detail: string }

export class TableHost {
  readonly hostId = newId();
  state: RummyState | null = null;
  seats: Seat[];
  private channels: { ch: Channel; off: () => void }[] = [];
  private listeners = new Set<() => void>();
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private lobbyBeat: ReturnType<typeof setInterval> | null = null;
  aiDelay = 900;
  /** the host's chosen deck, card back and scene: guests display the table the way the host sees it */
  look: Look | null = null;
  setLook(l: Look): void { this.look = l; this.changed(); }

  /** the game the host picked for this table (family tables): nothing is dealt until the host has chosen one and pressed Start */
  game: GameChoice | null = null;
  needsGame = false;
  setGame(g: GameChoice, target: number): void { this.game = g; this.target = target; this.changed(); }

  constructor(readonly room: string, players: number, public target = 100, snapshot?: HostSnapshot) {
    this.seats = snapshot
      ? snapshot.seats.map((s) => ({ ...s, connected: s.kind === 'ai' }))
      : Array.from({ length: players }, () => ({ kind: 'open' as SeatKind, name: 'Open seat' }));
    if (snapshot) this.state = snapshot.state;
  }

  addChannel(ch: Channel): void {
    this.channels.push({ ch, off: ch.subscribe((m) => this.handle(m)) });
    // the seat list is public chatter and can be lost: repeat it while the table waits
    this.lobbyBeat ??= setInterval(() => { if (!this.state) this.send('*', 'lobby', { seats: this.lobby(), started: false, look: this.look, game: this.game }); }, 4000);
  }
  private stopBeat(): void { if (this.lobbyBeat) clearInterval(this.lobbyBeat); this.lobbyBeat = null; }
  close(): void {
    this.stopBeat();
    if (this.aiTimer) clearTimeout(this.aiTimer);
    this.channels.forEach((c) => {
      c.off();
      c.ch.close();
    });
    this.channels = [];
  }
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  snapshot(): HostSnapshot {
    return { room: this.room, seats: this.seats, state: this.state, target: this.target };
  }

  // ----- lobby -----
  setSeatAi(i: number, personalityId: string): void {
    const p = PERSONALITIES.find((x) => x.id === personalityId) ?? PERSONALITIES[1];
    this.seats[i] = { kind: 'ai', name: p.name, level: p.level, personality: p.id, connected: true };
    this.changed();
  }
  lobby(): LobbySeat[] {
    return this.seats.map(({ kind, name, personality, connected }) => ({ kind, name, personality, connected }));
  }
  /** Family tables: whether empty seats are played by the computer (default) or dropped so only the people at the table play. */
  fillComputers = true;
  setFill(on: boolean): void { this.fillComputers = on; this.changed(); }
  humans(): number { return this.seats.filter((s) => s.kind === 'human').length; }
  /** Without computer players: drop the empty seats and tell each guest its new seat number. */
  private dropOpenSeats(): void {
    this.seats = this.seats.filter((s) => s.kind !== 'open');
    this.seats.forEach((s, i) => {
      if (s.kind === 'human' && s.clientId && s.clientId !== this.hostId) this.send(s.clientId, 'welcome', { seat: i, token: s.token });
    });
  }
  /** Fill still-open seats with AI opponents (unless switched off) and deal. */
  start(seed = randomSeed()): void {
    if (this.needsGame && !this.game) return;
    if (!this.fillComputers) {
      if (this.humans() < 2) return;
      this.dropOpenSeats();
    }
    let k = 0;
    this.seats.forEach((s, i) => {
      if (s.kind === 'open') this.setSeatAi(i, PERSONALITIES[k++ % PERSONALITIES.length].id);
    });
    this.state = newRound(this.seats.length, seed, 1, this.seats.length - 1, undefined, this.target);
    this.changed();
  }
  newRound(): void {
    if (this.state && this.state.phase === 'ended' && this.state.matchWinner === null) {
      this.state = nextRound(this.state);
      this.changed();
    } else if (this.state && this.state.matchWinner !== null) {
      this.state = newRound(this.seats.length, randomSeed(), 1, this.seats.length - 1, undefined, this.target);
      this.changed();
    }
  }

  // ----- the host's own seat (no network hop, same validation path) -----
  /** Claim a seat for a local (same-device) human and get a handle to it. */
  seatLocalHuman(name: string, seat = 0): { seat: number; token: string } {
    const token = newId(24);
    this.seats[seat] = { kind: 'human', name, clientId: this.hostId, token, connected: true };
    this.changed();
    return { seat, token };
  }
  actLocal(seat: number, token: string, action: RummyAction, version: number): string | null {
    return this.act(seat, token, action, version);
  }
  viewForSeat(seat: number): RummyView | null {
    return this.state ? viewFor(this.state, seat) : null;
  }

  /** Family tables: the host chose another game. Tell everybody, then give the seats and the open channels to that game's table. */
  handoff(): { room: string; hostId: string; seats: Seat[]; channels: Channel[]; look: Look | null; target: number } {
    if (!this.fillComputers) this.dropOpenSeats(); // "Only us": the game has just the people who joined
    this.send('*', 'lobby', { seats: this.lobby(), started: true, look: this.look, game: this.game });
    const out = { room: this.room, hostId: this.hostId, seats: this.seats.map((s) => ({ ...s })), channels: this.channels.map((c) => c.ch), look: this.look, target: this.target };
    this.stopBeat();
    if (this.aiTimer) clearTimeout(this.aiTimer);
    this.channels.forEach((c) => c.off());
    this.channels = [];
    this.listeners.clear();
    return out;
  }

  // ----- message handling -----
  private send(to: string, kind: string, data: unknown): void {
    const m: Msg = { room: this.room, from: this.hostId, to, kind, data };
    for (const c of this.channels) c.ch.post(m);
  }

  private handle(m: Msg): void {
    if (m.room !== this.room || (m.to !== this.hostId && m.to !== '*')) return;
    const d = m.data as Record<string, unknown>;
    if (m.kind === 'join') {
      const token = typeof d.token === 'string' ? d.token : '';
      let i = token ? this.seats.findIndex((s) => s.token === token) : -1;
      if (i < 0) i = this.seats.findIndex((s) => s.kind === 'human' && s.clientId === m.from); // same phone asking again (its welcome got lost)
      if (i < 0 && !this.state) i = this.seats.findIndex((s) => s.kind === 'open');
      if (i < 0) return this.send(m.from, 'rejected', { reason: this.state ? 'Game already started' : 'Table is full' });
      const seat = this.seats[i];
      if (seat.kind === 'human' && seat.clientId === m.from) { // a known phone checking in: answer only that phone
        this.send(m.from, 'welcome', { seat: i, token: seat.token });
        if (this.state) this.send(m.from, 'view', { view: viewFor(this.state, i), look: this.look });
        else this.send(m.from, 'lobby', { seats: this.lobby(), started: false, look: this.look, game: this.game });
        return;
      }
      this.seats[i] = {
        ...seat,
        kind: 'human',
        name: seat.kind === 'human' ? seat.name : String(d.name ?? 'Guest').slice(0, 20),
        clientId: m.from,
        token: seat.token ?? newId(24),
        connected: true
      };
      this.send(m.from, 'welcome', { seat: i, token: this.seats[i].token });
      this.changed();
    } else if (m.kind === 'act') {
      const i = this.seats.findIndex((s) => s.clientId === m.from);
      if (i < 0) return this.send(m.from, 'rejected', { reason: 'Not seated' });
      const err = this.act(i, String(d.token), d.action as RummyAction, Number(d.version));
      if (err && !d.retry) this.send(m.from, 'rejected', { reason: err });
    } else if (m.kind === 'next') {
      if (this.seats.some((s) => s.clientId === m.from && s.token === d.token)) this.newRound();
    }
  }

  private act(seat: number, token: string, action: RummyAction, version: number): string | null {
    const s = this.seats[seat];
    if (!this.state || !s || s.kind === 'open') return 'No such seat';
    if (s.kind === 'human' && s.token !== token) return 'Bad seat token';
    const r = applyAction(this.state, seat, action, version);
    if (!r.ok) return r.error;
    this.state = r.state;
    this.changed();
    return null;
  }

  private changed(): void {
    if (!this.state || this.state.version === 0) this.send('*', 'lobby', { seats: this.lobby(), started: !!this.state, look: this.look, game: this.game });
    if (this.state) {
      this.seats.forEach((s, i) => {
        if (s.kind === 'human' && s.clientId && s.clientId !== this.hostId)
          this.send(s.clientId, 'view', { view: viewFor(this.state!, i), look: this.look });
      });
    }
    this.listeners.forEach((f) => f());
    this.scheduleAi();
  }

  private scheduleAi(): void {
    if (this.aiTimer) clearTimeout(this.aiTimer);
    this.aiTimer = null;
    const st = this.state;
    if (!st || st.phase === 'ended') return;
    const seat = this.seats[st.turn];
    if (seat?.kind !== 'ai') return;
    const wait = st.phase === 'draw' ? this.aiDelay : Math.max(250, this.aiDelay * 0.6);
    this.aiTimer = setTimeout(() => {
      const cur = this.state;
      if (!cur || cur.phase === 'ended' || this.seats[cur.turn]?.kind !== 'ai') return;
      const act = chooseAction(viewFor(cur, cur.turn), this.seats[cur.turn].level ?? 'normal');
      const r = applyAction(cur, cur.turn, act, cur.version);
      if (r.ok) {
        this.state = r.state;
        this.changed();
      }
    }, wait);
  }
}

/** Remote (or loopback) client for one seat. Holds only what the host chose to send it. */
export class TableClient {
  readonly clientId = newId();
  seat = -1;
  token = '';
  view: RummyView | null = null;
  lobby: LobbySeat[] = [];
  look: Look | null = null;
  game: GameChoice | null = null;
  started = false;
  lastError = '';
  private off: () => void;
  private lastRx = Date.now();
  private myName = 'Guest';
  private pending: { action: RummyAction; version: number; at: number; tries: number } | null = null;
  private keep: ReturnType<typeof setInterval> | null = null;
  private onWake = (): void => { this.checkIn(); };
  private listeners = new Set<() => void>();
  constructor(private room: string, private ch: Channel, private hostId?: string) {
    this.off = ch.subscribe((m) => this.handle(m));
    // phones lose messages and sleep: keep asking until the host has answered, resend a move that got no reply,
    // and check in again when the app wakes up or the network returns
    this.keep = setInterval(() => this.tick(), 1500);
    if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', this.onWake); window.addEventListener('online', this.onWake); }
  }
  private checkIn(): void {
    if (this.detached || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
    this.join(this.myName, this.token || undefined);
  }
  private tick(): void {
    if (this.detached) return;
    const p = this.pending;
    if (p && this.view && this.view.version === p.version && Date.now() - p.at > 1800 && p.tries < 40) {
      p.tries++; p.at = Date.now();
      this.ch.post({ room: this.room, from: this.clientId, to: '*', kind: 'act', data: { token: this.token, version: p.version, action: p.action, retry: true } });
    }
    if (Date.now() - this.lastRx > 3500 || this.seat < 0) this.checkIn(); // nothing heard for a while, or not seated yet
  }
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  join(name: string, token?: string): void {
    this.myName = name;
    this.ch.post({ room: this.room, from: this.clientId, to: '*', kind: 'join', data: { name, token } });
  }
  act(action: RummyAction): void {
    if (!this.view) return;
    this.pending = { action, version: this.view.version, at: Date.now(), tries: 0 };
    this.ch.post({
      room: this.room, from: this.clientId, to: '*', kind: 'act',
      data: { token: this.token, version: this.view.version, action }
    });
  }
  nextRound(): void {
    this.ch.post({ room: this.room, from: this.clientId, to: '*', kind: 'next', data: { token: this.token } });
  }
  /** Hand this seat (channel, ids, token) to another game's client; this object then stops listening and will not close the channel. */
  detach(): { ch: Channel; room: string; clientId: string; seat: number; token: string; hostId: string | undefined; look: Look | null } {
    this.off();
    this.stopKeep();
    this.detached = true;
    return { ch: this.ch, room: this.room, clientId: this.clientId, seat: this.seat, token: this.token, hostId: this.hostId, look: this.look };
  }
  private detached = false;
  private stopKeep(): void {
    if (this.keep) clearInterval(this.keep);
    this.keep = null;
    if (typeof document !== 'undefined') { document.removeEventListener('visibilitychange', this.onWake); window.removeEventListener('online', this.onWake); }
  }
  close(): void {
    this.off();
    this.stopKeep();
    if (!this.detached) this.ch.close();
  }
  private handle(m: Msg): void {
    if (m.room !== this.room || (m.to !== this.clientId && m.to !== '*')) return;
    this.hostId = this.hostId ?? m.from;
    this.lastRx = Date.now();
    const d = m.data as Record<string, any>;
    if (m.kind === 'welcome') {
      this.seat = d.seat;
      this.token = d.token;
    } else if (m.kind === 'view') {
      this.view = d.view as RummyView;
      if (this.pending && this.view.version !== this.pending.version) this.pending = null;
      if (d.look) this.look = d.look as Look;
    } else if (m.kind === 'lobby') {
      this.lobby = d.seats;
      this.started = d.started;
      this.game = (d.game as GameChoice | null) ?? null;
      if (d.look) this.look = d.look as Look;
    } else if (m.kind === 'rejected') {
      this.lastError = String(d.reason);
      this.pending = null; // the host said no: do not send it again
    }
    this.listeners.forEach((f) => f());
  }
}
