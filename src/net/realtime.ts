// Cross-device transport on Supabase Realtime *Broadcast* (no database tables involved).
// One Realtime channel per room code. realtime-js is loaded lazily so Klondike/solo play never pays for it.
import { Channel, Msg } from './transport';

export interface RelayConfig { url: string; key: string }
export type RelayStatus = 'connecting' | 'online' | 'offline';

export function relayConfig(): RelayConfig | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
  return url && key ? { url, key } : null;
}

interface RtChannel {
  on(type: 'broadcast', filter: { event: string }, cb: (p: { payload: unknown }) => void): RtChannel;
  subscribe(cb: (status: string) => void): RtChannel;
  send(msg: { type: 'broadcast'; event: string; payload: unknown }): Promise<unknown>;
}
interface RtClient { channel(topic: string, opts: unknown): RtChannel; removeChannel(c: RtChannel): Promise<unknown>; disconnect(): void; connect?(): void }

export class RealtimeTransport implements Channel {
  status: RelayStatus = 'connecting';
  onStatus: (s: RelayStatus) => void = () => undefined;
  private client: RtClient | null = null;
  private ch: RtChannel | null = null;
  private fns = new Set<(m: Msg) => void>();
  private queue: Msg[] = [];
  private closed = false;

  private onWake = (): void => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') this.wake(); };
  constructor(room: string, cfg: RelayConfig, factory?: (cfg: RelayConfig) => Promise<RtClient>) {
    void this.connect(room, cfg, factory);
    if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', this.onWake); window.addEventListener('online', this.onWake); }
  }

  private set(s: RelayStatus): void {
    if (this.status !== s) { this.status = s; this.onStatus(s); }
  }

  private async connect(room: string, cfg: RelayConfig, factory?: (c: RelayConfig) => Promise<RtClient>): Promise<void> {
    try {
      this.client = await (factory ?? defaultFactory)(cfg);
      if (this.closed) return this.client.disconnect();
      this.ch = this.client.channel(`belgica-cards:${room}`, { config: { broadcast: { self: false, ack: false } } });
      this.ch.on('broadcast', { event: 'm' }, (p) => {
        const m = p.payload as Msg;
        this.fns.forEach((f) => f(m));
      }).subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.set('online');
          const q = this.queue; this.queue = [];
          q.forEach((m) => this.post(m));
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') this.set('offline');
      });
    } catch {
      this.set('offline');
    }
  }

  /** The app woke up or the network is back: make sure the socket is connecting again. */
  wake(): void { try { this.client?.connect?.(); } catch { /* ignore */ } }

  post(m: Msg): void {
    if (this.closed) return;
    if (this.status !== 'online' || !this.ch) { this.hold(m); return; }
    // a send that did not go through (socket just dropped) is kept and sent again once the channel is back
    void this.ch.send({ type: 'broadcast', event: 'm', payload: m }).then((r) => { if (r !== undefined && r !== 'ok') { this.hold(m); this.set('offline'); } }).catch(() => { this.hold(m); this.set('offline'); });
  }
  private hold(m: Msg): void {
    this.queue.push(m);
    if (this.queue.length > 60) this.queue.shift(); // never grow without bound while offline
  }
  subscribe(fn: (m: Msg) => void): () => void {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }
  close(): void {
    this.closed = true;
    if (typeof document !== 'undefined') { document.removeEventListener('visibilitychange', this.onWake); window.removeEventListener('online', this.onWake); }
    this.fns.clear();
    if (this.ch) void this.client?.removeChannel(this.ch);
    this.client?.disconnect();
  }
}

/** Phones lose their connection all the time: come back quickly (not the 10 s default) and notice dead sockets sooner. */
export const FAST_RECONNECT = {
  reconnectAfterMs: (tries: number): number => [400, 800, 1500, 2500][tries - 1] ?? 3000,
  heartbeatIntervalMs: 10000
};

async function defaultFactory(cfg: RelayConfig): Promise<RtClient> {
  const { RealtimeClient } = await import('@supabase/realtime-js');
  const wss = cfg.url.replace(/^http/, 'ws') + '/realtime/v1';
  return new RealtimeClient(wss, { params: { apikey: cfg.key, eventsPerSecond: 20 }, ...FAST_RECONNECT }) as unknown as RtClient;
}
