// Any seated game over the family table: one device (the host) owns the state, every seat only ever receives its own view.
// Seats and channels are inherited from the family-table lobby (TableHost.handoff / TableClient.detach).
// A game plugs in through a GameAdapter, so Trumps, Gin, UNO and Bridge share all of the networking.
import { randomSeed } from '../core/cards';
import type { HostSetup } from './htable';
import type { Look, Seat } from './table';
import { Channel, Msg, newId } from './transport';

export interface GameAdapter<S, V, A> {
  id: string;
  /** how many seats this game has */
  seats: number;
  fresh(target: number, seed: number): S;
  next(s: S): S;
  view(s: S, seat: number): V;
  apply(s: S, seat: number, a: A, names: string[]): { ok: true; state: S } | { ok: false; error: string };
  isEnded(s: S): boolean;
  isMatchOver(s: S): boolean;
  /** the computer's next move, if it is a computer seat's turn */
  ai(s: S, isAi: (seat: number) => boolean): { seat: number; action: A } | null;
  /** computer moves to play right after dealing (e.g. Hearts passing) */
  after?(s: S, isAi: (seat: number) => boolean): S;
  /** extra pause before the next computer move (a trick has just been swept away) */
  sweep?(s: S): boolean;
  /** a rule with a clock: e.g. UNO's five seconds. When it runs out the host applies `action` for `seat`. */
  deadline?(s: S): { seat: number; ms: number; action: A; key: string } | null;
}

export interface GSnapshot<S> { seats: Seat[]; state: S | null; target: number }

export class GameHost<S, V, A> {
  readonly hostId: string; readonly room: string;
  state: S | null = null;
  seats: Seat[];
  look: Look | null;
  target: number;
  sweepWait = 1900;
  aiDelay = 800;
  private channels: { ch: Channel; off: () => void }[] = [];
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private dl: ReturnType<typeof setTimeout> | null = null;
  private dlKey = '';

  constructor(readonly ad: GameAdapter<S, V, A>, s: HostSetup, private aiNames: string[], snapshot?: GSnapshot<S>) {
    this.room = s.room; this.hostId = s.hostId; this.look = s.look; this.target = snapshot?.target ?? s.target;
    this.seats = this.fit(snapshot ? snapshot.seats : s.seats);
    this.state = snapshot?.state ?? null;
    for (const ch of s.channels) this.channels.push({ ch, off: ch.subscribe((m) => this.handle(m)) });
  }
  /** the lobby has four seats; this game may have fewer. People first, then computer players (the lobby already checked it fits). */
  private fit(src: Seat[]): Seat[] {
    const n = this.ad.seats;
    if (src.length === n) return src.map((x) => ({ ...x }));
    const humans = src.filter((x) => x.kind === 'human');
    const rest = src.filter((x) => x.kind !== 'human');
    return [...humans, ...rest].slice(0, n).map((x) => ({ ...x }));
  }
  /** a single-device game: you in seat 0, computer players in the rest */
  static solo<S, V, A>(ad: GameAdapter<S, V, A>, aiNames: string[], name: string, target: number, resume?: S | null): GameHost<S, V, A> {
    const hostId = newId();
    const seats: Seat[] = [{ kind: 'human', name, clientId: hostId, token: newId(24), connected: true },
      ...Array.from({ length: ad.seats - 1 }, (_, i) => ({ kind: 'ai' as const, name: aiNames[i % aiNames.length], connected: true }))];
    const h = new GameHost(ad, { room: 'solo', hostId, seats, channels: [], look: null, target }, aiNames);
    if (resume) h.state = resume;
    return h;
  }
  get token(): string { return this.seats[0].token ?? ''; }
  names = (): string[] => this.seats.map((s) => s.name);
  isAi = (seat: number): boolean => this.seats[seat]?.kind === 'ai';
  snapshot = (): GSnapshot<S> => ({ seats: this.seats, state: this.state, target: this.target });
  setLook(l: Look): void { this.look = l; this.changed(); }
  viewForSeat = (seat: number): V | null => (this.state ? this.ad.view(this.state, seat) : null);
  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  close(): void { if (this.timer) clearTimeout(this.timer); if (this.dl) clearTimeout(this.dl); this.channels.forEach((c) => { c.off(); c.ch.close(); }); this.channels = []; this.listeners.clear(); }

  /** fill empty seats with computer players, deal and (after a short pause so guests have arrived) tell everybody */
  begin(): void {
    let k = 0;
    this.seats.forEach((s, i) => { if (s.kind === 'open') this.seats[i] = { kind: 'ai', name: this.aiNames[k++ % this.aiNames.length], connected: true }; });
    this.state = this.after(this.ad.fresh(this.target, randomSeed()));
    this.changed();
    setTimeout(() => this.changed(), 700);
  }
  private after(s: S): S { return this.ad.after ? this.ad.after(s, this.isAi) : s; }
  nextRound(): void {
    const s = this.state;
    if (!s || !this.ad.isEnded(s)) return;
    this.state = this.after(this.ad.isMatchOver(s) ? this.ad.fresh(this.target, randomSeed()) : this.ad.next(s));
    this.changed();
  }

  private watchDeadline(st: S | null): void {
    const d = st && !this.ad.isEnded(st) ? this.ad.deadline?.(st) ?? null : null;
    const key = d?.key ?? '';
    if (key === this.dlKey) return;
    this.dlKey = key;
    if (this.dl) clearTimeout(this.dl);
    this.dl = null;
    if (!d) return;
    this.dl = setTimeout(() => {
      const cur = this.state;
      if (!cur || this.ad.isEnded(cur) || this.ad.deadline?.(cur)?.key !== key) return;
      const r = this.ad.apply(cur, d.seat, d.action, this.names());
      if (r.ok) { this.state = this.after(r.state); this.changed(); }
    }, d.ms);
  }

  /** the one entry point for every human action (the host's own seat included) */
  act(seat: number, token: string, a: A): string | null {
    const s = this.seats[seat];
    if (!this.state || !s || s.kind !== 'human' || s.token !== token) return 'Not your seat';
    const r = this.ad.apply(this.state, seat, a, this.names());
    if (!r.ok) return r.error;
    this.state = this.after(r.state);
    this.changed();
    return null;
  }

  private send(to: string, kind: string, data: unknown): void {
    const m: Msg = { room: this.room, from: this.hostId, to, kind, data };
    for (const c of this.channels) c.ch.post(m);
  }
  private handle(m: Msg): void {
    if (m.room !== this.room || (m.to !== this.hostId && m.to !== '*')) return;
    const d = m.data as Record<string, unknown>;
    // a returning phone (a new session holding the seat's token) takes over the seat; only the seat's current session may act
    if (m.kind === 'gjoin') {
      const k = this.seats.findIndex((s) => s.kind === 'human' && s.token === d.token && s.clientId !== this.hostId);
      if (k >= 0 && this.seats[k].clientId !== m.from) this.seats[k] = { ...this.seats[k], clientId: m.from };
    }
    const i = this.seats.findIndex((s) => s.clientId === m.from && s.token === d.token);
    if (i < 0) return;
    if (m.kind === 'gjoin') this.sendView(i);
    else if (m.kind === 'gact') { const err = this.act(i, String(d.token), d.action as A); if (err && !d.retry) this.send(m.from, 'grejected', { reason: err }); }
    else if (m.kind === 'gnext' && i === 0) this.nextRound();
  }
  private sendView(i: number): void {
    const s = this.seats[i];
    if (this.state && s.kind === 'human' && s.clientId && s.clientId !== this.hostId)
      this.send(s.clientId, 'gview', { view: this.ad.view(this.state, i), names: this.names(), look: this.look, seat: i });
  }
  private changed(): void {
    for (let i = 1; i < this.seats.length; i++) this.sendView(i);
    this.listeners.forEach((f) => f());
    this.schedule();
  }
  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const st = this.state;
    this.watchDeadline(st);
    if (!st || this.ad.isEnded(st)) return;
    const mv = this.ad.ai(st, this.isAi);
    if (!mv) return;
    const wait = this.aiDelay + (this.ad.sweep?.(st) ? this.sweepWait : 0);
    this.timer = setTimeout(() => {
      const cur = this.state;
      if (!cur || this.ad.isEnded(cur)) return;
      const m2 = this.ad.ai(cur, this.isAi);
      if (!m2) return;
      const r = this.ad.apply(cur, m2.seat, m2.action, this.names());
      if (r.ok) { this.state = this.after(r.state); this.changed(); }
    }, wait);
  }
}

/** A guest's seat at any seated game. */
export class GameClient<V, A> {
  view: V | null = null;
  names: string[] = [];
  look: Look | null;
  seat: number;
  lastError = '';
  private off: () => void;
  private listeners = new Set<() => void>();
  private retry = 0;
  private lastRx = Date.now();
  private pending: { action: A; at: number; tries: number; sig: string } | null = null;
  constructor(private link: { ch: Channel; room: string; clientId: string; seat: number; token: string; hostId?: string; look: Look | null }) {
    this.seat = link.seat; this.look = link.look;
    this.off = link.ch.subscribe((m) => this.handle(m));
    this.post('gjoin', {});
    // phones lose messages and sleep: ask again until a view arrives, whenever things go quiet, and when the app wakes
    this.retry = window.setInterval(() => this.tick(), 1500);
    document.addEventListener('visibilitychange', this.onWake); window.addEventListener('online', this.onWake);
  }
  private onWake = (): void => { if (document.visibilityState !== 'hidden') this.post('gjoin', {}); };
  private sig(): string { return JSON.stringify(this.view ?? '').length + ':' + (this.view ? hash(JSON.stringify(this.view)) : ''); }
  private tick(): void {
    const p = this.pending;
    if (p && this.sig() === p.sig && Date.now() - p.at > 1800 && p.tries < 40) { p.tries++; p.at = Date.now(); this.post('gact', { action: p.action, retry: true }); }
    if (!this.view || Date.now() - this.lastRx > 3500) this.post('gjoin', {});
  }
  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private post(kind: string, data: Record<string, unknown>): void {
    this.link.ch.post({ room: this.link.room, from: this.link.clientId, to: this.link.hostId ?? '*', kind, data: { token: this.link.token, ...data } });
  }
  act(action: A): void { this.lastError = ''; this.pending = { action, at: Date.now(), tries: 0, sig: this.sig() }; this.post('gact', { action }); }
  next(): void { this.post('gnext', {}); }
  resync(): void { this.post('gjoin', {}); }
  close(): void { window.clearInterval(this.retry); document.removeEventListener('visibilitychange', this.onWake); window.removeEventListener('online', this.onWake); this.off(); this.link.ch.close(); this.listeners.clear(); }
  private handle(m: Msg): void {
    if (m.room !== this.link.room || (m.to !== this.link.clientId && m.to !== '*')) return;
    const d = m.data as Record<string, any>;
    this.lastRx = Date.now();
    if (m.kind === 'gview') {
      this.view = d.view as V; this.names = d.names as string[]; this.seat = d.seat as number; this.lastError = '';
      if (this.pending && this.sig() !== this.pending.sig) this.pending = null;
      if (d.look) this.look = d.look as Look;
    } else if (m.kind === 'grejected') { this.lastError = String(d.reason); this.pending = null; }
    else return;
    this.listeners.forEach((f) => f());
  }
}

function hash(s: string): string { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return String(h); }
