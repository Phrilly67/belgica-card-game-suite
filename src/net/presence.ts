// "Friends online": one shared Supabase Realtime *Presence* channel for everyone currently inside the app.
// No accounts and no database: you appear as the display name you chose, only while the app is open and
// "Show me online" is on. A host with an open table also advertises its 4-letter code so others can tap Join.
import { relayConfig } from './realtime';
import { newId } from './transport';

export interface Friend { id: string; name: string; room?: string; me: boolean }
interface PresenceMeta { name: string; room?: string }
interface PCh {
  on(type: 'presence', f: { event: string }, cb: () => void): PCh;
  subscribe(cb: (s: string) => void): PCh;
  presenceState(): Record<string, PresenceMeta[]>;
  track(p: PresenceMeta): Promise<unknown>;
  untrack(): Promise<unknown>;
}
interface PClient { channel(t: string, o: unknown): PCh; removeChannel(c: PCh): Promise<unknown>; disconnect(): void }

class Presence {
  private id = newId(10);
  private client: PClient | null = null;
  private ch: PCh | null = null;
  private name = 'Guest';
  private room: string | undefined;
  private visible = true;
  private ready = false;
  private subs = new Set<(f: Friend[]) => void>();
  private list: Friend[] = [];
  private starting = false;

  available = (): boolean => !!relayConfig();
  friends = (): Friend[] => this.list;

  subscribe(fn: (f: Friend[]) => void): () => void {
    this.subs.add(fn); fn(this.list);
    return () => this.subs.delete(fn);
  }

  /** Join the lobby (idempotent). Call again whenever the name or visibility changes. */
  async configure(name: string, visible: boolean): Promise<void> {
    this.name = name.trim().slice(0, 20) || 'Guest';
    this.visible = visible;
    if (!this.available()) return;
    if (!this.client && !this.starting) await this.start();
    this.push();
  }

  /** Advertise (or stop advertising) an open table. */
  hosting(room: string | undefined): void { this.room = room; this.push(); }

  private async start(): Promise<void> {
    const cfg = relayConfig();
    if (!cfg) return;
    this.starting = true;
    try {
      const { RealtimeClient } = await import('@supabase/realtime-js');
      const wss = cfg.url.replace(/^http/, 'ws') + '/realtime/v1';
      this.client = new RealtimeClient(wss, { params: { apikey: cfg.key, eventsPerSecond: 5 } }) as unknown as PClient;
      this.ch = this.client.channel('belgica-cards:lobby', { config: { presence: { key: this.id } } });
      this.ch.on('presence', { event: 'sync' }, () => this.sync()).subscribe((s) => {
        this.ready = s === 'SUBSCRIBED';
        if (this.ready) this.push();
      });
    } catch { this.client = null; this.ch = null; }
    this.starting = false;
  }

  private push(): void {
    if (!this.ch || !this.ready) return;
    if (this.visible) void this.ch.track({ name: this.name, room: this.room }).catch(() => undefined);
    else void this.ch.untrack().catch(() => undefined);
  }

  private sync(): void {
    const st = this.ch?.presenceState() ?? {};
    this.list = Object.entries(st).map(([id, metas]) => ({ id, name: metas[metas.length - 1]?.name ?? 'Guest', room: metas[metas.length - 1]?.room, me: id === this.id }))
      .sort((a, b) => Number(b.me) - Number(a.me) || a.name.localeCompare(b.name));
    this.subs.forEach((f) => f(this.list));
  }

  stop(): void {
    if (this.ch) void this.client?.removeChannel(this.ch);
    this.client?.disconnect();
    this.client = null; this.ch = null; this.ready = false; this.list = [];
    this.subs.forEach((f) => f(this.list));
  }
}

export const presence = new Presence();
