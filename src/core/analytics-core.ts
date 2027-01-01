// Usage analytics, pure logic (no DOM): event building, sessions, bounded offline queue, retry with backoff.
// The transport and storage are injected so the rules can be tested with a fake clock and a fake network.
export type Kind = 'session_start' | 'app_open' | 'heartbeat' | 'game_start' | 'game_end' | 'share_attempt' | 'share_result' | 'referral_open'
  | 'invite_sent' | 'invite_delivered' | 'invite_accepted' | 'invite_declined' | 'invite_failed' | 'invite_expired'
  | 'join_confirmed' | 'table_created' | 'table_started' | 'table_ended' | 'reconnect' | 'deck_select';
export interface Ev {
  id: string; sid: string; ts: number; kind: Kind;
  game?: string; mode?: string; deck?: string; channel?: string; ref?: string; invite?: string; table?: string;
  secs?: number; result?: string; outcome?: string; category?: string; latency?: number; n?: number;
}
export type Fields = Partial<Omit<Ev, 'id' | 'sid' | 'ts' | 'kind'>>;
export interface Store { get(k: string): string | null; set(k: string, v: string): void }
/** resolves with the number of accepted events, or null if the batch could not be delivered (it will be retried) */
export type Send = (installation: string, events: Ev[]) => Promise<number | null>;
export interface Deps { now: () => number; uuid: () => string; store: Store; send: Send }

export const SESSION_IDLE_MS = 30 * 60_000;
export const MAX_QUEUE = 200;
export const BATCH = 25;
const QUEUE_KEY = 'bc.an.queue.v1', INST_KEY = 'bc.an.inst.v1', SESS_KEY = 'bc.an.sess.v1';

export class Analytics {
  private queue: Ev[] = [];
  private sid = '';
  private lastSeen = 0;
  private failures = 0;
  private retryAt = 0;
  private sending = false;
  readonly installation: string;
  dropped = 0;

  constructor(private d: Deps) {
    let id = d.store.get(INST_KEY);
    if (!id) { id = d.uuid(); d.store.set(INST_KEY, id); }
    this.installation = id;
    try { this.queue = (JSON.parse(d.store.get(QUEUE_KEY) ?? '[]') as Ev[]).slice(-MAX_QUEUE); } catch { this.queue = []; }
    try { const s = JSON.parse(d.store.get(SESS_KEY) ?? 'null') as { sid: string; t: number } | null; if (s && d.now() - s.t < SESSION_IDLE_MS) { this.sid = s.sid; this.lastSeen = s.t; } } catch { /* new session */ }
  }

  /** A session is a run of activity without a 30 minute gap. Returns true when a new one began. */
  touch(): boolean {
    const t = this.d.now();
    const fresh = !this.sid || t - this.lastSeen >= SESSION_IDLE_MS;
    if (fresh) this.sid = this.d.uuid();
    this.lastSeen = t;
    this.d.store.set(SESS_KEY, JSON.stringify({ sid: this.sid, t }));
    if (fresh) this.push('session_start', {});
    return fresh;
  }
  get session(): string { return this.sid; }

  /** never throws, never blocks play */
  track(kind: Kind, f: Fields = {}): void {
    try { this.touch(); this.push(kind, f); this.flush(); } catch { /* analytics must never break the game */ }
  }
  private push(kind: Kind, f: Fields): void {
    const e: Ev = { id: this.d.uuid(), sid: this.sid, ts: this.d.now(), kind, ...f };
    this.queue.push(e);
    while (this.queue.length > MAX_QUEUE) { this.queue.shift(); this.dropped++; }
    this.persist();
  }
  private persist(): void { try { this.d.store.set(QUEUE_KEY, JSON.stringify(this.queue)); } catch { /* storage full */ } }
  pending(): number { return this.queue.length; }

  /** send in batches; on failure keep the events and wait 2 s, 4 s, 8 s … (max 5 min) before trying again */
  async flush(force = false): Promise<void> {
    if (this.sending || !this.queue.length || (!force && this.d.now() < this.retryAt)) return;
    this.sending = true;
    try {
      while (this.queue.length) {
        const batch = this.queue.slice(0, BATCH);
        const ok = await this.d.send(this.installation, batch).catch(() => null);
        if (ok === null || ok < 0) { // network error, or the server's rate limit
          this.failures++; this.retryAt = this.d.now() + Math.min(300_000, 2000 * 2 ** (this.failures - 1));
          if (ok !== null && ok < 0) this.queue.splice(0, batch.length); // rate-limited: drop rather than hammer the server
          break;
        }
        this.failures = 0; this.retryAt = 0;
        this.queue.splice(0, batch.length);
      }
    } finally { this.sending = false; this.persist(); }
  }
  nextRetryIn(): number { return Math.max(0, this.retryAt - this.d.now()); }
}

/** an opaque reference for a shared link: random, carries no room code, name or recipient */
export const newRef = (uuid: () => string): string => uuid().replace(/-/g, '').slice(0, 12);
export const REF_RE = /^[a-z0-9]{6,24}$/i;
