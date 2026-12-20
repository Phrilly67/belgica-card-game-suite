import { describe, expect, it } from 'vitest';
import { INVITE_MAX_TRIES, INVITE_RETRY_MS, INVITE_TTL_MS, Invite, InviteBook, InviteInbox, normalizeRoomCode, validateRoomCode } from './invites';

function setup() {
  let t = 1_000_000;
  const sent: { kind: string; inv: Invite }[] = [];
  const book = new InviteBook((kind, inv) => sent.push({ kind, inv }), () => t);
  const advance = (ms: number): void => { t += ms; book.tick(); };
  return { book, sent, advance, now: () => t };
}

describe('invitations', () => {
  it('each invitation has its own id, recipient, session and expiry', () => {
    const { book } = setup();
    const a = book.send('p1', 'Phil', 'me', 'ABCD', 'rummy', 's1');
    const b = book.send('p2', 'Phil', 'me', 'ABCD', 'rummy', 's1');
    expect(a.id).not.toBe(b.id);
    expect(a.to).toBe('p1'); expect(a.session).toBe('s1');
    expect(a.expires).toBeGreaterThan(0);
  });

  it('retries with the SAME id and stops once acknowledged; "delivered" needs the ack', () => {
    const { book, sent, advance } = setup();
    const inv = book.send('p1', 'Phil', 'me', 'ABCD', 'rummy', 's1');
    expect(book.latest('p1', 'ABCD')!.state).toBe('sending'); // broadcasting is not delivery
    advance(INVITE_RETRY_MS);
    expect(sent.filter((s) => s.kind === 'invite').every((s) => s.inv.id === inv.id)).toBe(true);
    expect(sent.length).toBe(2);
    book.ack(inv.id);
    expect(book.latest('p1', 'ABCD')!.state).toBe('delivered');
    advance(INVITE_RETRY_MS * 3);
    expect(sent.length).toBe(2);
  });

  it('an unreachable (offline) recipient ends as failed, not delivered', () => {
    const { book, advance } = setup();
    book.send('p1', 'Phil', 'me', 'ABCD', 'rummy', 's1');
    for (let i = 0; i < INVITE_MAX_TRIES + 1; i++) advance(INVITE_RETRY_MS);
    expect(book.latest('p1', 'ABCD')!.state).toBe('failed');
  });

  it('accept and decline are recorded; a delivered invitation expires', () => {
    const { book, advance } = setup();
    const a = book.send('p1', 'Phil', 'me', 'ABCD', 'rummy', 's1');
    book.ack(a.id); book.reply(a.id, true);
    expect(book.latest('p1', 'ABCD')!.state).toBe('accepted');
    const b = book.send('p2', 'Phil', 'me', 'ABCD', 'rummy', 's1');
    book.ack(b.id); book.reply(b.id, false);
    expect(book.latest('p2', 'ABCD')!.state).toBe('declined');
    const c = book.send('p3', 'Phil', 'me', 'ABCD', 'rummy', 's1');
    book.ack(c.id);
    advance(INVITE_TTL_MS + 1);
    expect(book.latest('p3', 'ABCD')!.state).toBe('expired');
  });

  it('closing the table cancels open invitations, stops retries and tells the recipients', () => {
    const { book, sent, advance } = setup();
    const a = book.send('p1', 'Phil', 'me', 'ABCD', 'rummy', 's1');
    book.cancelRoom('ABCD');
    expect(book.latest('p1', 'ABCD')!.state).toBe('cancelled');
    expect(sent.some((s) => s.kind === 'invite-cancel' && s.inv.id === a.id)).toBe(true);
    const n = sent.length;
    advance(INVITE_RETRY_MS * 5);
    expect(sent.length).toBe(n);
  });

  it('a deliberate resend gets a new id and voids the old invitation', () => {
    const { book } = setup();
    const a = book.send('p1', 'Phil', 'me', 'ABCD', 'rummy', 's1');
    const b = book.send('p1', 'Phil', 'me', 'ABCD', 'rummy', 's1');
    expect(b.id).not.toBe(a.id);
    expect(book.outstanding('ABCD').map((i) => i.id)).toEqual([b.id]);
  });

  it('the recipient de-duplicates copies, ignores expired and cancelled ones', () => {
    const { now } = setup();
    const inbox = new InviteInbox(now);
    const inv: Invite = { id: 'x1', to: 'p1', from: 'Phil', fromId: 'me', room: 'ABCD', game: 'rummy', session: 's', expires: now() + 1000 };
    expect(inbox.receive(inv)).toBe('new');
    expect(inbox.receive(inv)).toBe('duplicate');
    expect(inbox.receive({ ...inv, id: 'x2', expires: now() - 1 })).toBe('expired');
    inbox.cancel('x3');
    expect(inbox.receive({ ...inv, id: 'x3' })).toBe('cancelled');
  });
});

describe('room codes', () => {
  it('normalises case and whitespace without truncating', () => {
    expect(normalizeRoomCode(' ab cd\n')).toBe('ABCD');
    expect(validateRoomCode(' k7m2 ')).toEqual({ ok: true, code: 'K7M2' });
  });
  it('rejects short, overlong and out-of-alphabet codes', () => {
    expect(validateRoomCode('ABC').ok).toBe(false);
    const long = validateRoomCode('ABCDE');
    expect(long.ok).toBe(false);
    expect(validateRoomCode('AB0D').ok).toBe(false); // 0 is never generated
    expect(validateRoomCode('').ok).toBe(false);
    expect(validateRoomCode('AB1I').ok).toBe(false);
  });
});
