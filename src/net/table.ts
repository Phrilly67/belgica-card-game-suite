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
  /** when the host last heard from this seat's phone (heartbeat), and the join attempt it last confirmed */
  lastSeen?: number;
  attempt?: string;
}
export interface LobbySeat {
  kind: SeatKind;
  name: string;
  personality?: string;
  connected?: boolean;
  /** a person whose phone has gone quiet: the seat is kept for them for a while */
  reconnecting?: boolean;
}

export interface Look { deck: string; back: string; env: string }

export interface HostSnapshot {
  room: string;
  seats: Seat[];
  state: RummyState | null;
  target: number;
}

export interface GameChoice { id: string; name: string; detail: string }

/** how many people each family-table game really needs (not the lobby's seat count) */
export const GAME_LIMITS: Record<string, { min: number; max: number }> = {
  'rummy-100': { min: 2, max: 4 }, 'rummy-500': { min: 2, max: 4 }, hearts: { min: 4, max: 4 }, rush: { min: 2, max: 4 },
  president: { min: 3, max: 7 }, canasta: { min: 2, max: 4 }, cribbage: { min: 2, max: 4 }, spades: { min: 4, max: 4 }, belote: { min: 4, max: 4 }
};
/** games whose lobby has more (or fewer) than the usual four seats; the table grows or shrinks when the host picks the game */
export const GAME_SEATS: Record<string, number> = { president: 7 };
/** with computer players switched on, President plays with at least this many seats */
export const PRESIDENT_FILL = 5;
export interface StartCheck { ok: boolean; reason: string }
/** someone with no seat credentials asking to take over the seat of a player who has gone quiet; only the host can approve it */
export interface Claim { clientId: string; name: string; seat: number; attempt: string }

export class TableHost {
  /** a phone that has been silent this long is shown as "reconnecting" and no longer counts as present */
  static GRACE_MS = 12_000;
  /** in the lobby, a seat whose player stayed away this long is given back to the table */
  static RELEASE_MS = 45_000;
  readonly hostId = newId();
  claims: Claim[] = [];
  state: RummyState | null = null;
  seats: Seat[];
  private channels: { ch: Channel; off: () => void }[] = [];
  private listeners = new Set<() => void>();
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private lobbyBeat: ReturnType<typeof setInterval> | null = null;
  private sweeper: ReturnType<typeof setInterval> | null = null;
  aiDelay = 900;
  /** the host's chosen deck, card back and scene: guests display the table the way the host sees it */
  look: Look | null = null;
  setLook(l: Look): void { this.look = l; this.changed(); }

  /** the game the host picked for this table (family tables): nothing is dealt until the host has chosen one and pressed Start */
  game: GameChoice | null = null;
  needsGame = false;
  private baseSeats = 4;
  setGame(g: GameChoice, target: number): void {
    const want = GAME_SEATS[g.id] ?? this.baseSeats;
    if (!this.state && want !== this.seats.length) this.resizeTable(want);
    this.game = g; this.target = target; this.changed();
  }
  /** Lobby only: grow the table with open seats, or shrink it by dropping open ones (people are never removed). */
  private resizeTable(n: number): void {
    const keep = this.seats.filter((s) => s.kind !== 'open');
    if (keep.length > n) return;
    this.seats = [...keep, ...Array.from({ length: n - keep.length }, () => ({ kind: 'open' as SeatKind, name: 'Open seat' }))];
    this.seats.forEach((s, i) => { if (s.kind === 'human' && s.clientId && s.clientId !== this.hostId) this.send(s.clientId, 'welcome', { seat: i, token: s.token, attempt: s.attempt }); });
  }
  /** Just before the hand-off: a table with computer players gets its final size (President 5 to 7 seats, Canasta 4). */
  private sizeForGame(): void {
    const id = this.game?.id; const humans = this.seats.filter((s) => s.kind === 'human').length;
    if (id === 'president') this.resizeTable(Math.max(PRESIDENT_FILL, humans));
    else if (id === 'canasta') this.resizeTable(4);
  }

  constructor(readonly room: string, players: number, public target = 100, snapshot?: HostSnapshot) {
    this.baseSeats = players;
    this.seats = snapshot
      ? snapshot.seats.map((s) => ({ ...s, connected: s.kind === 'ai' }))
      : Array.from({ length: players }, () => ({ kind: 'open' as SeatKind, name: 'Open seat' }));
    if (snapshot) this.state = snapshot.state;
  }

  addChannel(ch: Channel): void {
    this.channels.push({ ch, off: ch.subscribe((m) => this.handle(m)) });
    // the seat list is public chatter and can be lost: repeat it while the table waits
    this.lobbyBeat ??= setInterval(() => { if (!this.state) this.send('*', 'lobby', { seats: this.lobby(), started: false, look: this.look, game: this.game }); }, 4000);
    this.sweeper ??= setInterval(() => this.sweep(), 2000);
  }
  private stopBeat(): void {
    if (this.lobbyBeat) clearInterval(this.lobbyBeat);
    if (this.sweeper) clearInterval(this.sweeper);
    this.lobbyBeat = null; this.sweeper = null;
  }
  /** Phones that went quiet are marked reconnecting; in the lobby their seat is eventually released. */
  sweep(): void {
    const now = Date.now();
    let dirty = false;
    this.seats.forEach((s, i) => {
      if (s.kind !== 'human' || s.clientId === this.hostId) return;
      const quiet = now - (s.lastSeen ?? now);
      if (s.connected !== false && quiet > TableHost.GRACE_MS) { s.connected = false; dirty = true; }
      else if (!this.state && s.connected === false && quiet > TableHost.RELEASE_MS) { this.seats[i] = { kind: 'open', name: 'Open seat' }; dirty = true; }
    });
    if (dirty) this.changed();
  }
  close(): void {
    const open = this.channels;
    if (open.length) {
      // tell the guests (twice: a message can be lost) and keep the channels open a moment so the notice really leaves
      const bye = (): void => { for (const c of open) c.ch.post({ room: this.room, from: this.hostId, to: '*', kind: 'closed', data: { reason: 'The host closed the table.' } }); };
      bye();
      setTimeout(bye, 250);
    }
    this.stopBeat();
    if (this.aiTimer) clearTimeout(this.aiTimer);
    open.forEach((c) => c.off());
    this.channels = [];
    if (open.length) setTimeout(() => open.forEach((c) => c.ch.close()), 700);
    else open.forEach((c) => c.ch.close());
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
    return this.seats.map(({ kind, name, personality, connected }) => ({ kind, name, personality, connected, reconnecting: kind === 'human' && connected === false }));
  }
  /** people really present: connected human seats */
  connectedHumans(): number { return this.seats.filter((s) => s.kind === 'human' && s.connected !== false).length; }
  /** Can the table start right now? The host enforces this for every way of starting (and of handing off to another game). */
  startCheck(): StartCheck {
    if (this.needsGame && !this.game) return { ok: false, reason: 'Choose a game first' };
    const lim = (this.game && GAME_LIMITS[this.game.id]) ?? { min: 2, max: this.seats.length };
    const here = this.connectedHumans();
    const away = this.humans() - here;
    if (here > lim.max) return { ok: false, reason: `${this.game?.name ?? 'This game'} takes at most ${lim.max} players` };
    if (this.game?.id === 'canasta' && !this.fillComputers && here === 3) return { ok: false, reason: 'Canasta needs 2 or 4 players: add a computer player or wait for one more person' };
    if (!this.fillComputers) {
      if (away > 0) return { ok: false, reason: `${away === 1 ? 'A player is' : `${away} players are`} reconnecting: wait, or remove ${away === 1 ? 'them' : 'them'}` };
      if (here < lim.min) return { ok: false, reason: lim.min === lim.max ? `${this.game?.name ?? 'This game'} needs all ${lim.min} seats filled (${here} here)` : `Needs at least ${lim.min} people here (${here} now)` };
    }
    return { ok: true, reason: '' };
  }
  /** Host: give a (stale) seat back to the table. */
  removeSeat(i: number): void {
    const s = this.seats[i];
    if (!s || s.kind !== 'human' || s.clientId === this.hostId) return;
    if (s.clientId) this.send(s.clientId, 'rejected', { reason: 'The host removed you from the table.', code: 'removed', terminal: true, attempt: s.attempt });
    this.seats[i] = this.state ? { kind: 'ai', name: s.name, level: 'normal', personality: PERSONALITIES[1].id, connected: true } : { kind: 'open', name: 'Open seat' };
    this.claims = this.claims.filter((c) => c.seat !== i);
    this.changed();
  }
  /** Host: let a new phone without credentials take over a quiet player's seat. */
  approveClaim(clientId: string): void {
    const c = this.claims.find((x) => x.clientId === clientId);
    if (!c) return;
    const s = this.seats[c.seat];
    if (!s || s.kind !== 'human') return;
    if (s.clientId && s.clientId !== clientId) this.send(s.clientId, 'rejected', { reason: 'Another phone took your seat.', code: 'removed', terminal: true, attempt: s.attempt });
    this.seats[c.seat] = { ...s, name: c.name, clientId, token: newId(24), connected: true, lastSeen: Date.now(), attempt: c.attempt };
    this.claims = this.claims.filter((x) => x.clientId !== clientId);
    this.send(clientId, 'welcome', { seat: c.seat, token: this.seats[c.seat].token, attempt: c.attempt });
    this.changed();
  }
  denyClaim(clientId: string): void {
    const c = this.claims.find((x) => x.clientId === clientId);
    if (!c) return;
    this.claims = this.claims.filter((x) => x.clientId !== clientId);
    this.send(clientId, 'rejected', { reason: 'The host did not accept the request.', code: 'denied', terminal: true, attempt: c.attempt });
    this.changed();
  }
  /** Family tables: whether empty seats are played by the computer (default) or dropped so only the people at the table play. */
  fillComputers = true;
  setFill(on: boolean): void { this.fillComputers = on; this.changed(); }
  humans(): number { return this.seats.filter((s) => s.kind === 'human').length; }
  /** Without computer players: drop the empty seats and tell each guest its new seat number. */
  private dropOpenSeats(): void {
    this.seats = this.seats.filter((s) => s.kind !== 'open');
    this.seats.forEach((s, i) => {
      if (s.kind === 'human' && s.clientId && s.clientId !== this.hostId) this.send(s.clientId, 'welcome', { seat: i, token: s.token, attempt: s.attempt });
    });
  }
  /** Fill still-open seats with AI opponents (unless switched off) and deal. */
  start(seed = randomSeed()): void {
    if (!this.startCheck().ok) return;
    if (!this.fillComputers) this.dropOpenSeats();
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
  handoff(): { room: string; hostId: string; seats: Seat[]; channels: Channel[]; look: Look | null; target: number } | null {
    if (!this.startCheck().ok) return null;
    if (!this.fillComputers) this.dropOpenSeats(); // "Only us": the game has just the people who joined
    else this.sizeForGame();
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
    const d = (m.data ?? {}) as Record<string, unknown>;
    const attempt = typeof d.attempt === 'string' ? d.attempt : '';
    const now = Date.now();
    if (m.kind === 'join') {
      const token = typeof d.token === 'string' ? d.token : '';
      const welcome = (i: number): void => {
        this.send(m.from, 'welcome', { seat: i, token: this.seats[i].token, attempt });
        if (this.state) this.send(m.from, 'view', { view: viewFor(this.state, i), look: this.look });
        else this.send(m.from, 'lobby', { seats: this.lobby(), started: false, look: this.look, game: this.game });
      };
      // 1. a phone we already know checks in again (its welcome got lost, or it just woke up)
      let i = this.seats.findIndex((s) => s.kind === 'human' && s.clientId === m.from);
      if (i >= 0) {
        const s = this.seats[i];
        const wasAway = s.connected === false;
        s.lastSeen = now; s.connected = true; s.attempt = attempt;
        welcome(i);
        if (wasAway) this.changed();
        return;
      }
      // 2. a new session of a returning player proves the seat with its token; the token is replaced so older sessions stop working
      i = token ? this.seats.findIndex((s) => s.kind === 'human' && s.token === token && s.clientId !== this.hostId) : -1;
      if (i >= 0) {
        const old = this.seats[i];
        if (old.clientId && old.clientId !== m.from) this.send(old.clientId, 'rejected', { reason: 'You joined from another screen.', code: 'replaced', terminal: true, attempt: old.attempt });
        this.seats[i] = { ...old, clientId: m.from, token: newId(24), connected: true, lastSeen: now, attempt };
        this.claims = this.claims.filter((c) => c.clientId !== m.from);
        welcome(i);
        this.changed();
        return;
      }
      // 3. a free seat (only before the game starts)
      i = this.state ? -1 : this.seats.findIndex((s) => s.kind === 'open');
      if (i >= 0) {
        this.seats[i] = { kind: 'human', name: String(d.name ?? 'Guest').trim().slice(0, 20) || 'Guest', clientId: m.from, token: newId(24), connected: true, lastSeen: now, attempt };
        this.claims = this.claims.filter((c) => c.clientId !== m.from);
        welcome(i);
        this.changed();
        return;
      }
      // 4. no seat. If a player has gone quiet, the newcomer may ask the host to take over that seat; nobody is replaced by name alone.
      const stale = this.seats.findIndex((s) => s.kind === 'human' && s.connected === false && s.clientId !== this.hostId);
      if (stale >= 0) {
        const name = String(d.name ?? 'Guest').trim().slice(0, 20) || 'Guest';
        const existing = this.claims.find((c) => c.clientId === m.from);
        if (existing) { existing.attempt = attempt; existing.name = name; }
        else { this.claims.push({ clientId: m.from, name, seat: stale, attempt }); this.changed(); }
        this.send(m.from, 'pending', { attempt, reason: `The table is full. ${this.seats[stale].name} seems to be away: waiting for the host to let you take that seat.` });
        return;
      }
      this.send(m.from, 'rejected', { attempt, terminal: true, code: this.state ? 'started' : 'full', reason: this.state ? 'Game already started' : 'Table is full' });
    } else if (m.kind === 'ping') {
      const s = this.seats.find((x) => x.kind === 'human' && x.clientId === m.from && x.token === d.token);
      if (s) {
        const wasAway = s.connected === false;
        s.lastSeen = now; s.connected = true;
        if (wasAway) this.changed();
      }
      this.send(m.from, 'pong', { seated: !!s });
    } else if (m.kind === 'leave') {
      // authenticated and idempotent: only the seat's current session and token can release it
      const i = this.seats.findIndex((s) => s.kind === 'human' && s.clientId === m.from && s.token === d.token && s.clientId !== this.hostId);
      const wasClaim = this.claims.some((c) => c.clientId === m.from);
      this.claims = this.claims.filter((c) => c.clientId !== m.from);
      if (i >= 0) {
        this.seats[i] = this.state ? { ...this.seats[i], connected: false, lastSeen: 0 } : { kind: 'open', name: 'Open seat' };
        this.changed();
      } else if (wasClaim) this.changed();
      this.send(m.from, 'left', {});
    } else if (m.kind === 'act') {
      const i = this.seats.findIndex((s) => s.clientId === m.from);
      if (i < 0) return this.send(m.from, 'rejected', { reason: 'Not seated' });
      this.seats[i].lastSeen = now;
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

export type JoinStatus = 'joining' | 'pending' | 'seated' | 'reconnecting' | 'rejected' | 'timeout' | 'closed' | 'left';

/** Remote (or loopback) client for one seat. Holds only what the host chose to send it.
 *  A guest counts as "seated" only after the current host confirmed a seat for the current join attempt. */
export class TableClient {
  /** how long a join may stay unanswered before the guest is offered Retry / Edit code / Leave */
  static joinTimeoutMs = 12_000;
  /** how long a seated guest may hear nothing from the host before the screen says "reconnecting" */
  static SILENCE_MS = 8_000;
  readonly clientId = newId();
  seat = -1;
  token = '';
  status: JoinStatus = 'joining';
  /** why a join was refused, the host closed the table, or a takeover is pending */
  rejectReason = '';
  attempt = '';
  view: RummyView | null = null;
  lobby: LobbySeat[] = [];
  look: Look | null = null;
  game: GameChoice | null = null;
  started = false;
  lastError = '';
  /** true only while the host has confirmed our seat */
  get seated(): boolean { return this.status === 'seated'; }
  /** we hold a seat (possibly while reconnecting) */
  get hasSeat(): boolean { return this.seat >= 0 && (this.status === 'seated' || this.status === 'reconnecting'); }
  private off: () => void;
  private lastRx = Date.now();
  private myName = 'Guest';
  private pending: { action: RummyAction; version: number; at: number; tries: number } | null = null;
  private keep: ReturnType<typeof setInterval> | null = null;
  private joinTimer: ReturnType<typeof setTimeout> | null = null;
  private leaveTimer: ReturnType<typeof setTimeout> | null = null;
  private onWake = (): void => { this.checkIn(); };
  private listeners = new Set<() => void>();
  constructor(private room: string, private ch: Channel, private hostId?: string) {
    this.off = ch.subscribe((m) => this.handle(m));
    // phones lose messages and sleep: keep asking until the host has answered, resend a move that got no reply,
    // and check in again when the app wakes up or the network returns
    this.keep = setInterval(() => this.tick(), 1500);
    if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', this.onWake); window.addEventListener('online', this.onWake); }
  }
  private get terminal(): boolean { return this.status === 'rejected' || this.status === 'timeout' || this.status === 'closed' || this.status === 'left'; }
  private checkIn(): void {
    if (this.detached || this.terminal || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return;
    this.post('join', { name: this.myName, token: this.token || undefined, attempt: this.attempt });
  }
  /** ask the host again (wake, reconnect) without starting a new attempt */
  resync(): void { this.checkIn(); }
  private post(kind: string, data: Record<string, unknown>): void {
    this.ch.post({ room: this.room, from: this.clientId, to: '*', kind, data });
  }
  private tick(): void {
    if (this.detached || this.terminal) return;
    const p = this.pending;
    if (p && this.view && this.view.version === p.version && Date.now() - p.at > 1800 && p.tries < 40) {
      p.tries++; p.at = Date.now();
      this.post('act', { token: this.token, version: p.version, action: p.action, retry: true });
    }
    if (this.status === 'joining' || this.status === 'pending') { this.checkIn(); return; }
    // seated: heartbeat (also tells the host we are alive), and notice when the host has gone quiet
    this.post('ping', { token: this.token });
    const quiet = Date.now() - this.lastRx;
    if (quiet > TableClient.SILENCE_MS && this.status === 'seated') { this.status = 'reconnecting'; this.notify(); }
    if (quiet > 3500) this.checkIn();
  }
  private notify(): void { this.listeners.forEach((f) => f()); }
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  /** Start a new join attempt. Nothing is shown as joined until the host answers *this* attempt. */
  join(name: string, token?: string): void {
    this.myName = name;
    if (token) this.token = token;
    this.attempt = newId(8);
    this.status = 'joining';
    this.rejectReason = '';
    this.seat = -1;
    if (this.joinTimer) clearTimeout(this.joinTimer);
    this.joinTimer = setTimeout(() => {
      if (this.status === 'joining') { this.status = 'timeout'; this.notify(); }
    }, TableClient.joinTimeoutMs);
    this.post('join', { name, token: token || this.token || undefined, attempt: this.attempt });
    this.notify();
  }
  /** after a timeout (or a rejection that may have cleared): try again with the same name and credentials */
  retry(): void { this.join(this.myName, this.token || undefined); }
  /** Leave the table: an authenticated, idempotent message; sent twice in case one is lost. */
  leave(): void {
    if (this.status === 'left' || this.detached) return;
    const data = { token: this.token, attempt: this.attempt };
    this.post('leave', data);
    this.leaveTimer = setTimeout(() => { try { this.post('leave', data); } catch { /* channel closed */ } }, 300);
    this.status = 'left';
    this.stopKeep();
    this.notify();
  }
  act(action: RummyAction): void {
    if (!this.view) return;
    this.pending = { action, version: this.view.version, at: Date.now(), tries: 0 };
    this.post('act', { token: this.token, version: this.view.version, action });
  }
  nextRound(): void {
    this.post('next', { token: this.token });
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
    if (this.joinTimer) clearTimeout(this.joinTimer);
    this.keep = null; this.joinTimer = null;
    if (typeof document !== 'undefined') { document.removeEventListener('visibilitychange', this.onWake); window.removeEventListener('online', this.onWake); }
  }
  close(): void {
    this.off();
    this.stopKeep();
    this.listeners.clear();
    if (this.detached) return;
    // a Leave that is still being repeated gets a moment to go out before the channel closes
    if (this.leaveTimer) setTimeout(() => this.ch.close(), 700);
    else this.ch.close();
  }
  private handle(m: Msg): void {
    if (m.room !== this.room || (m.to !== this.clientId && m.to !== '*')) return;
    const d = (m.data ?? {}) as Record<string, any>;
    const fromHost = !this.hostId || m.from === this.hostId; // before the first confirmation any sender could be the host
    const confirmed = !!this.hostId && m.from === this.hostId;
    if (m.kind === 'welcome') {
      if (!fromHost || d.attempt !== this.attempt || this.terminal) return; // an answer to some older attempt, or a stranger
      this.hostId = m.from;
      this.seat = d.seat;
      this.token = d.token;
      this.status = 'seated';
      this.rejectReason = '';
      if (this.joinTimer) clearTimeout(this.joinTimer);
    } else if (m.kind === 'pending') {
      if (d.attempt !== this.attempt || this.terminal) return;
      this.status = 'pending';
      this.rejectReason = String(d.reason ?? '');
    } else if (m.kind === 'rejected') {
      if (d.terminal) {
        if (d.attempt !== this.attempt || (this.hostId && m.from !== this.hostId)) return;
        this.status = 'rejected';
        this.rejectReason = String(d.reason ?? 'Could not join');
        this.seat = -1;
        this.pending = null;
        if (this.joinTimer) clearTimeout(this.joinTimer);
      } else {
        if (!confirmed) return;
        this.lastError = String(d.reason); // the host refused a move: do not send it again
        this.pending = null;
      }
    } else if (m.kind === 'closed') {
      if (!confirmed) return;
      this.status = 'closed';
      this.rejectReason = String(d.reason ?? 'The host closed the table.');
      if (this.joinTimer) clearTimeout(this.joinTimer);
    } else if (m.kind === 'lobby') {
      if (this.terminal || !fromHost) return;
      this.lobby = d.seats;
      this.started = d.started;
      this.game = (d.game as GameChoice | null) ?? null;
      if (d.look) this.look = d.look as Look;
      if (confirmed) { this.lastRx = Date.now(); if (this.status === 'reconnecting') this.status = 'seated'; }
    } else if (m.kind === 'view') {
      if (!confirmed || this.terminal) return;
      this.view = d.view as RummyView;
      if (this.pending && this.view.version !== this.pending.version) this.pending = null;
      if (d.look) this.look = d.look as Look;
    } else if (m.kind === 'pong') {
      if (!confirmed) return;
      if (this.status === 'reconnecting') this.status = 'seated';
      if (d.seated === false && this.status === 'seated') this.checkIn(); // the host no longer knows us: ask again
    } else return;
    if (confirmed || m.kind === 'welcome') this.lastRx = Date.now();
    this.notify();
  }
}
