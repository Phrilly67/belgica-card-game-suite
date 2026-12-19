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
interface RtClient { channel(topic: string, opts: unknown): RtChannel; removeChannel(c: RtChannel): Promise<unknown>; disconnect(): void }

export class RealtimeTransport implements Channel {
  status: RelayStatus = 'connecting';
  onStatus: (s: RelayStatus) => void = () => undefined;
  private client: RtClient | null = null;
  private ch: RtChannel | null = null;
  private fns = new Set<(m: Msg) => void>();
  private queue: Msg[] = [];
  private closed = false;

  constructor(room: string, cfg: RelayConfig, factory?: (cfg: RelayConfig) => Promise<RtClient>) {
    void this.connect(room, cfg, factory);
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

  post(m: Msg): void {
    if (this.closed) return;
    if (this.status !== 'online' || !this.ch) { this.queue.push(m); return; }
    void this.ch.send({ type: 'broadcast', event: 'm', payload: m }).catch(() => this.set('offline'));
  }
  subscribe(fn: (m: Msg) => void): () => void {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }
  close(): void {
    this.closed = true;
    this.fns.clear();
    if (this.ch) void this.client?.removeChannel(this.ch);
    this.client?.disconnect();
  }
}

async function defaultFactory(cfg: RelayConfig): Promise<RtClient> {
  const { RealtimeClient } = await import('@supabase/realtime-js');
  const wss = cfg.url.replace(/^http/, 'ws') + '/realtime/v1';
  return new RealtimeClient(wss, { params: { apikey: cfg.key, eventsPerSecond: 20 } }) as unknown as RtClient;
}
