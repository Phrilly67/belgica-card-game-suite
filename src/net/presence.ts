// "Friends online": one shared Supabase Realtime *Presence* channel for everyone currently inside the app.
// No accounts and no database: you appear as the display name you chose, only while the app is open and
// "Show me online" is on. A host with an open table also advertises its 4-letter code so others can tap Join.
import { FAST_RECONNECT, relayConfig } from './realtime';
import { newId } from './transport';
import { Invite, InviteBook, InviteInbox, InviteState, ROOM_CODE } from './invites';

export interface Friend { id: string; name: string; room?: string; me: boolean }
interface PresenceMeta { name: string; room?: string }
export type { Invite, InviteState };
interface PCh {
  on(type: 'presence', f: { event: string }, cb: () => void): PCh;
  on(type: 'broadcast', f: { event: string }, cb: (p: { payload: unknown }) => void): PCh;
  send(m: { type: 'broadcast'; event: string; payload: unknown }): Promise<unknown>;
  subscribe(cb: (s: string) => void): PCh;
  presenceState(): Record<string, PresenceMeta[]>;
  track(p: PresenceMeta): Promise<unknown>;
  untrack(): Promise<unknown>;
}
interface PClient { channel(t: string, o: unknown): PCh; removeChannel(c: PCh): Promise<unknown>; disconnect(): void; connect?(): void }

class Presence {
  private id = newId(10);
  private client: PClient | null = null;
  private ch: PCh | null = null;
  private name = 'Guest';
  private code = '';
  private room: string | undefined;
  private visible = true;
  private ready = false;
  private subs = new Set<(f: Friend[]) => void>();
  private list: Friend[] = [];
  private starting = false;
  private inviteFns = new Set<(i: Invite) => void>();
  private cancelFns = new Set<(id: string) => void>();
  private inbox = new InviteInbox();
  private session = newId(6);
  private retryTimer: ReturnType<typeof setInterval> | null = null;
  /** sender side: every invitation, its retries and what we actually know about it */
  readonly book = new InviteBook((kind, inv) => this.broadcast(kind, inv));
  private broadcast(event: string, payload: unknown): void {
    if (!this.ch || !this.ready) return; // not sent: the invitation stays "sending" until an acknowledgement proves otherwise
    void this.ch.send({ type: 'broadcast', event, payload }).catch(() => undefined);
  }
  /** the opaque id that ties this host's invitations to the table it later starts (analytics; not a table code) */
  tableKey(): string { return this.session; }
  /** called when someone invites *you* to their table */
  onInvite(fn: (i: Invite) => void): () => void { this.inviteFns.add(fn); return () => this.inviteFns.delete(fn); }
  /** called when an invitation you were shown is withdrawn (the table closed or started) */
  onInviteCancelled(fn: (id: string) => void): () => void { this.cancelFns.add(fn); return () => this.cancelFns.delete(fn); }
  /** you answered an invitation: the sender learns whether you accepted or declined */
  reply(inv: Invite, accepted: boolean): void { this.broadcast('invite-reply', { id: inv.id, to: inv.fromId, accepted }); }
  /** invite one online friend (by presence id) to your open table; a second call is a deliberate resend with a new id */
  invite(toId: string, room: string, game = 'rummy'): Invite | null {
    if (!this.ch || !this.ready) return null;
    const inv = this.book.send(toId, this.name, this.id, room, game, this.session);
    if (!this.retryTimer) this.retryTimer = setInterval(() => { this.book.tick(); if (!this.book.hasPending() && this.retryTimer) { clearInterval(this.retryTimer); this.retryTimer = null; } }, 1000);
    return inv;
  }

  available = (): boolean => !!relayConfig();
  friends = (): Friend[] => this.list;

  subscribe(fn: (f: Friend[]) => void): () => void {
    this.subs.add(fn); fn(this.list);
    return () => this.subs.delete(fn);
  }

  /** Join the lobby (idempotent). Call again whenever the name or visibility changes. */
  async configure(name: string, visible: boolean, familyCode = ''): Promise<void> {
    this.name = name.trim().slice(0, 20) || 'Guest';
    this.visible = visible;
    const code = familyCode.trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24);
    if (code !== this.code) { this.stop(); this.code = code; } // a different family circle: leave the old one
    if (!this.available() || !this.code) return; // no family code: nobody is listed, nobody sees you
    if (!this.client && !this.starting) await this.start();
    this.hookWake();
    this.push();
  }

  /** iOS drops sockets in the background: when the app is visible again, announce ourselves again. */
  private wakeHooked = false;
  private hookWake(): void {
    if (this.wakeHooked || typeof document === 'undefined') return;
    this.wakeHooked = true;
    const wake = (): void => { if (document.visibilityState !== 'hidden') { try { this.client?.connect?.(); } catch { /* ignore */ } this.push(); } };
    document.addEventListener('visibilitychange', wake); window.addEventListener('online', wake);
    setInterval(wake, 30000); // and now and then, in case a reconnect lost the tracked state
  }

  /** Advertise (or stop advertising) an open table. */
  hosting(room: string | undefined): void {
    if (!room && this.room) this.book.cancelRoom(this.room); // the table closed or started: open invitations are void
    this.room = room; this.push();
  }

  private async start(): Promise<void> {
    const cfg = relayConfig();
    if (!cfg) return;
    this.starting = true;
    try {
      const { RealtimeClient } = await import('@supabase/realtime-js');
      const wss = cfg.url.replace(/^http/, 'ws') + '/realtime/v1';
      this.client = new RealtimeClient(wss, { params: { apikey: cfg.key, eventsPerSecond: 5 }, ...FAST_RECONNECT }) as unknown as PClient;
      this.ch = this.client.channel(`belgica-cards:lobby:${this.code}`, { config: { presence: { key: this.id }, broadcast: { self: false } } });
      this.ch.on('presence', { event: 'sync' }, () => this.sync()).on('broadcast', { event: 'invite' }, (p) => {
        const i = p.payload as Invite;
        if (!i || i.to !== this.id || typeof i.id !== 'string' || !ROOM_CODE.test(i.room)) return;
        const r = this.inbox.receive(i);
        if (r === 'new' || r === 'duplicate') this.broadcast('invite-ack', { id: i.id, to: i.fromId }); // acknowledge every copy: the sender may have missed the first ack
        if (r === 'new') this.inviteFns.forEach((f) => f(i));
      }).on('broadcast', { event: 'invite-ack' }, (p) => {
        const a = p.payload as { id?: string; to?: string };
        if (a && a.to === this.id && typeof a.id === 'string') this.book.ack(a.id);
      }).on('broadcast', { event: 'invite-reply' }, (p) => {
        const a = p.payload as { id?: string; to?: string; accepted?: boolean };
        if (a && a.to === this.id && typeof a.id === 'string') { this.book.ack(a.id); this.book.reply(a.id, !!a.accepted); }
      }).on('broadcast', { event: 'invite-cancel' }, (p) => {
        const i = p.payload as Invite;
        if (i && i.to === this.id && typeof i.id === 'string' && this.inbox.cancel(i.id)) this.cancelFns.forEach((f) => f(i.id));
      }).subscribe((s) => {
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
    this.list = Object.entries(st).filter(([id, metas]) => id === this.id || (metas[metas.length - 1]?.name ?? 'Guest') !== 'Guest').map(([id, metas]) => ({ id, name: metas[metas.length - 1]?.name ?? 'Guest', room: metas[metas.length - 1]?.room, me: id === this.id }))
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
