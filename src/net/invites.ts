// In-app invitations that can be observed. Every invitation has its own id, a recipient, the table it is for and an expiry.
// The sender retries with the SAME id until the recipient acknowledges receipt (or it expires / is cancelled); the recipient
// de-duplicates by id and acknowledges every copy. A deliberate resend is a new invitation with a new id.
// Status is only claimed when there is evidence: "delivered" means the recipient's app acknowledged it.
import { newId } from './transport';

export type InviteState = 'sending' | 'delivered' | 'accepted' | 'declined' | 'failed' | 'expired' | 'cancelled';
export interface Invite {
  id: string;
  /** recipient presence id */
  to: string;
  /** sender's display name and presence id */
  from: string;
  fromId: string;
  room: string;
  game: string;
  /** the table session the invitation belongs to: a closed or restarted table makes it void */
  session: string;
  expires: number;
}

export const INVITE_TTL_MS = 5 * 60_000;
export const INVITE_RETRY_MS = 2_500;
export const INVITE_MAX_TRIES = 4;

const FINAL: InviteState[] = ['accepted', 'declined', 'failed', 'expired', 'cancelled'];
export const isFinal = (s: InviteState): boolean => FINAL.includes(s);

interface Item { inv: Invite; state: InviteState; tries: number; nextAt: number }

export class InviteBook {
  private items = new Map<string, Item>();
  private subs = new Set<() => void>();
  /** observer for analytics: called once per state change, never with names or codes */
  onEvent?: (s: 'sent' | InviteState, inv: Invite) => void;
  constructor(private transmit: (kind: 'invite' | 'invite-cancel', inv: Invite) => void, private now: () => number = Date.now) {}

  onChange(fn: () => void): () => void { this.subs.add(fn); return () => this.subs.delete(fn); }
  private emit(): void { this.subs.forEach((f) => f()); }

  /** A new invitation (new id). Any earlier open invitation to the same person for the same table is replaced. */
  send(to: string, from: string, fromId: string, room: string, game: string, session: string): Invite {
    for (const it of this.items.values()) if (it.inv.to === to && it.inv.room === room && !isFinal(it.state)) this.finish(it, 'cancelled', true);
    const inv: Invite = { id: newId(12), to, from, fromId, room, game, session, expires: this.now() + INVITE_TTL_MS };
    this.items.set(inv.id, { inv, state: 'sending', tries: 1, nextAt: this.now() + INVITE_RETRY_MS });
    this.transmit('invite', inv);
    this.onEvent?.('sent', inv);
    this.emit();
    return inv;
  }
  /** retry timer: same id each time; gives up when the tries are used up or the invitation expires */
  tick(): void {
    const t = this.now();
    let dirty = false;
    for (const it of this.items.values()) {
      if (isFinal(it.state)) continue;
      if (t >= it.inv.expires) { it.state = 'expired'; dirty = true; this.onEvent?.('expired', it.inv); continue; }
      if (it.state !== 'sending' || t < it.nextAt) continue;
      if (it.tries >= INVITE_MAX_TRIES) { it.state = 'failed'; dirty = true; this.onEvent?.('failed', it.inv); continue; }
      it.tries++; it.nextAt = t + INVITE_RETRY_MS;
      this.transmit('invite', it.inv);
    }
    if (dirty) this.emit();
  }
  hasPending(): boolean { return [...this.items.values()].some((i) => i.state === 'sending'); }
  ack(id: string): void { const it = this.items.get(id); if (it && it.state === 'sending') { it.state = 'delivered'; this.onEvent?.('delivered', it.inv); this.emit(); } }
  reply(id: string, accepted: boolean): void {
    const it = this.items.get(id);
    if (!it || isFinal(it.state) && it.state !== 'failed') return; // a late reply still proves delivery of a "failed" one
    it.state = accepted ? 'accepted' : 'declined';
    this.onEvent?.(it.state, it.inv);
    this.emit();
  }
  /** the table closed or started: nobody can use these invitations any more */
  cancelRoom(room: string): void {
    for (const it of this.items.values()) if (it.inv.room === room && !isFinal(it.state)) this.finish(it, 'cancelled', true);
    this.emit();
  }
  private finish(it: Item, s: InviteState, notify: boolean): void {
    it.state = s;
    if (notify && s === 'cancelled') this.transmit('invite-cancel', it.inv);
  }
  /** latest invitation to this person for this table */
  latest(to: string, room: string): { inv: Invite; state: InviteState } | undefined {
    let best: Item | undefined;
    for (const it of this.items.values()) if (it.inv.to === to && it.inv.room === room) best = it;
    return best && { inv: best.inv, state: best.state };
  }
  /** invitations that are still in play (not yet answered, failed or expired) */
  outstanding(room: string): Invite[] {
    return [...this.items.values()].filter((i) => i.inv.room === room && (i.state === 'sending' || i.state === 'delivered' || i.state === 'accepted')).map((i) => i.inv);
  }
}

/** Receiver side: de-duplicates by id, drops expired or cancelled invitations. */
export class InviteInbox {
  private seen = new Map<string, number>();
  private cancelled = new Set<string>();
  constructor(private now: () => number = Date.now) {}
  receive(inv: Invite): 'new' | 'duplicate' | 'expired' | 'cancelled' {
    if (this.cancelled.has(inv.id)) return 'cancelled';
    if (this.now() >= inv.expires) return 'expired';
    if (this.seen.has(inv.id)) return 'duplicate';
    this.seen.set(inv.id, this.now());
    if (this.seen.size > 200) this.seen.delete(this.seen.keys().next().value as string);
    return 'new';
  }
  cancel(id: string): boolean { const known = this.seen.has(id); this.cancelled.add(id); return known; }
}

/** a table code is exactly four characters from the generator's alphabet */
export const ROOM_CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
/** Normalise what a person typed or a link carried: trim, collapse spaces/dashes, upper-case. Never truncates. */
export function normalizeRoomCode(raw: string): string { return raw.normalize('NFKC').replace(/[\s\-_.]/g, '').toUpperCase(); }
export function validateRoomCode(raw: string): { ok: true; code: string } | { ok: false; reason: string } {
  const code = normalizeRoomCode(raw);
  if (!code) return { ok: false, reason: 'Type the four-character table code.' };
  if (code.length < 4) return { ok: false, reason: 'A table code has four characters.' };
  if (code.length > 4) return { ok: false, reason: 'That is too long: a table code has exactly four characters.' };
  if (!ROOM_CODE.test(code)) return { ok: false, reason: 'That code has a character that is never used (the codes have no 0, 1, O or I).' };
  return { ok: true, code };
}
