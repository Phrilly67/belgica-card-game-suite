// Hearts over the table: one device (the host) owns the HState, every seat only ever receives its own HView.
// Seats and channels are inherited from the family-table lobby (TableHost.handoff / TableClient.detach).
import { randomSeed } from '../core/cards';
import { HState, HView, applyPass, applyPlay, choosePass, choosePlay, newRound, nextRound, viewFor } from '../games/hearts/engine';
import type { Look, Seat } from './table';
import { Channel, Msg, newId } from './transport';

export type HAction = { t: 'pass'; ids: string[] } | { t: 'play'; id: string };
export const H_AI_NAMES = ['Tante Martine', 'Oom Gaston', 'Juf Annelies'];

export interface HostSetup { room: string; hostId: string; seats: Seat[]; channels: Channel[]; look: Look | null; target: number }
export interface HSnapshot { seats: Seat[]; state: HState | null; target: number }

export class HeartsHost {
  readonly hostId: string; readonly room: string;
  state: HState | null = null;
  seats: Seat[];
  look: Look | null;
  target: number;
  /** extra wait after a trick is swept away, so the animation can finish before the next computer card */
  sweepWait = 1900;
  aiDelay = 800;
  private channels: { ch: Channel; off: () => void }[] = [];
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(s: HostSetup, snapshot?: HSnapshot) {
    this.room = s.room; this.hostId = s.hostId; this.look = s.look; this.target = snapshot?.target ?? s.target;
    this.seats = snapshot ? snapshot.seats.map((x) => ({ ...x })) : s.seats.map((x) => ({ ...x }));
    this.state = snapshot?.state ?? null;
    for (const ch of s.channels) this.channels.push({ ch, off: ch.subscribe((m) => this.handle(m)) });
  }
  /** a single-device game: you in seat 0, three computer players */
  static solo(name: string, target: number, snapshot?: HSnapshot): HeartsHost {
    const hostId = newId();
    const seats: Seat[] = [{ kind: 'human', name, clientId: hostId, token: newId(24), connected: true },
      ...H_AI_NAMES.map((n) => ({ kind: 'ai' as const, name: n, connected: true }))];
    const h = new HeartsHost({ room: 'solo', hostId, seats, channels: [], look: null, target }, snapshot);
    if (snapshot) { h.seats[0] = { ...h.seats[0], clientId: hostId, kind: 'human', connected: true, name }; }
    return h;
  }
  get token(): string { return this.seats[0].token ?? ''; }
  names = (): string[] => this.seats.map((s) => s.name);
  snapshot = (): HSnapshot => ({ seats: this.seats, state: this.state, target: this.target });
  setLook(l: Look): void { this.look = l; this.changed(); }
  viewForSeat = (seat: number): HView | null => (this.state ? viewFor(this.state, seat) : null);
  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  close(): void { if (this.timer) clearTimeout(this.timer); this.channels.forEach((c) => { c.off(); c.ch.close(); }); this.channels = []; this.listeners.clear(); }

  /** fill empty seats with computer players, deal and (after a short pause so guests have arrived) tell everybody */
  begin(): void {
    let k = 0;
    this.seats.forEach((s, i) => { if (s.kind === 'open') this.seats[i] = { kind: 'ai', name: H_AI_NAMES[k++ % 3], connected: true }; });
    this.state = newRound(randomSeed(), 1, [0, 0, 0, 0], this.target);
    this.aiPass();
    this.changed();
    setTimeout(() => this.changed(), 700); // guests are still moving over from the lobby
  }
  nextRound(): void {
    const s = this.state;
    if (!s || s.phase !== 'ended') return;
    this.state = s.matchWinner !== null ? newRound(randomSeed(), 1, [0, 0, 0, 0], this.target) : nextRound(s);
    this.aiPass();
    this.changed();
  }
  private aiPass(): void {
    const s = this.state;
    if (!s || s.phase !== 'pass') return;
    for (let i = 0; i < 4; i++) {
      if (this.seats[i].kind !== 'ai' || this.state!.passed[i]) continue;
      const r = applyPass(this.state!, i, choosePass(viewFor(this.state!, i)));
      if (r.ok) this.state = r.state;
    }
  }

  /** the one entry point for every human action (the host's own seat included) */
  act(seat: number, token: string, a: HAction): string | null {
    const s = this.seats[seat];
    if (!this.state || !s || s.kind !== 'human' || s.token !== token) return 'Not your seat';
    const r = a.t === 'pass' ? applyPass(this.state, seat, a.ids) : applyPlay(this.state, seat, a.id);
    if (!r.ok) return r.error;
    this.state = r.state;
    this.aiPass();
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
    if (m.kind === 'hjoin') {
      const k = this.seats.findIndex((s) => s.kind === 'human' && s.token === d.token && s.clientId !== this.hostId);
      if (k >= 0 && this.seats[k].clientId !== m.from) this.seats[k] = { ...this.seats[k], clientId: m.from };
    }
    const i = this.seats.findIndex((s) => s.clientId === m.from && s.token === d.token);
    if (i < 0) return;
    if (m.kind === 'hjoin') this.sendView(i);
    else if (m.kind === 'hact') { const err = this.act(i, String(d.token), d.action as HAction); if (err && !d.retry) this.send(m.from, 'hrejected', { reason: err }); }
    else if (m.kind === 'hnext' && i === 0) this.nextRound();
  }
  private sendView(i: number): void {
    const s = this.seats[i];
    if (this.state && s.kind === 'human' && s.clientId && s.clientId !== this.hostId)
      this.send(s.clientId, 'hview', { view: viewFor(this.state, i), names: this.names(), look: this.look, seat: i });
  }
  private changed(): void {
    for (let i = 1; i < 4; i++) this.sendView(i);
    this.listeners.forEach((f) => f());
    this.schedule();
  }
  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const st = this.state;
    if (!st || st.phase !== 'play' || this.seats[st.turn]?.kind !== 'ai') return;
    const wait = this.aiDelay + (st.trick.length === 0 && st.tricksDone > 0 ? this.sweepWait : 0);
    this.timer = setTimeout(() => {
      const cur = this.state;
      if (!cur || cur.phase !== 'play' || this.seats[cur.turn]?.kind !== 'ai') return;
      const r = applyPlay(cur, cur.turn, choosePlay(viewFor(cur, cur.turn)));
      if (r.ok) { this.state = r.state; this.changed(); }
    }, wait);
  }
}

/** A guest's seat at a Hearts table. */
export class HeartsClient {
  view: HView | null = null;
  names: string[] = ['', '', '', ''];
  look: Look | null;
  seat: number;
  lastError = '';
  private off: () => void;
  private listeners = new Set<() => void>();
  constructor(private link: { ch: Channel; room: string; clientId: string; seat: number; token: string; hostId?: string; look: Look | null }) {
    this.seat = link.seat; this.look = link.look;
    this.off = link.ch.subscribe((m) => this.handle(m));
    this.post('hjoin', {});
    // phones lose messages and sleep: ask again until a view arrives, whenever things go quiet, and when the app wakes
    this.retry = window.setInterval(() => this.tick(), 1500);
    document.addEventListener('visibilitychange', this.onWake); window.addEventListener('online', this.onWake);
  }
  private retry = 0;
  private lastRx = Date.now();
  private pending: { action: HAction; at: number; tries: number; sig: string } | null = null;
  private onWake = (): void => { if (document.visibilityState !== 'hidden') this.post('hjoin', {}); };
  private sig(): string { const v = this.view; return v ? `${v.round}:${v.phase}:${v.tricksDone}:${v.trick.length}:${v.hand.length}:${v.turn}:${v.passed}` : ''; }
  private tick(): void {
    const p = this.pending;
    if (p && this.sig() === p.sig && Date.now() - p.at > 1800 && p.tries < 40) { p.tries++; p.at = Date.now(); this.post('hact', { action: p.action, retry: true }); }
    if (!this.view || Date.now() - this.lastRx > 3500) this.post('hjoin', {});
  }
  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private post(kind: string, data: Record<string, unknown>): void {
    this.link.ch.post({ room: this.link.room, from: this.link.clientId, to: this.link.hostId ?? '*', kind, data: { token: this.link.token, ...data } });
  }
  act(action: HAction): void { this.lastError = ''; this.pending = { action, at: Date.now(), tries: 0, sig: this.sig() }; this.post('hact', { action }); }
  next(): void { this.post('hnext', {}); }
  resync(): void { this.post('hjoin', {}); }
  close(): void { window.clearInterval(this.retry); document.removeEventListener('visibilitychange', this.onWake); window.removeEventListener('online', this.onWake); this.off(); this.link.ch.close(); this.listeners.clear(); }
  private handle(m: Msg): void {
    if (m.room !== this.link.room || (m.to !== this.link.clientId && m.to !== '*')) return;
    const d = m.data as Record<string, any>;
    this.lastRx = Date.now();
    if (m.kind === 'hview') {
      this.view = d.view as HView; this.names = d.names as string[]; this.seat = d.seat as number; this.lastError = ''; if (this.pending && this.sig() !== this.pending.sig) this.pending = null;
      if (d.look) this.look = d.look as Look;
    } else if (m.kind === 'hrejected') { this.lastError = String(d.reason); this.pending = null; }
    else return;
    this.listeners.forEach((f) => f());
  }
}
