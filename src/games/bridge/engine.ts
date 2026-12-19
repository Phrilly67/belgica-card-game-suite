// Contract Bridge engine (rubber-less "Chicago style" boards). Seats clockwise: 0 South (you), 1 West, 2 North (your partner), 3 East.
// Pure, DOM-free. Computer bidding is a compact natural system (point count + fits), not full Standard American.
import { Card, Suit, mulberry32, shuffle, standardDeck } from '../../core/cards';

export const DEN_SUIT: (Suit | null)[] = ['C', 'D', 'H', 'S', null];
export const DEN_SYMBOL = ['♣', '♦', '♥', '♠', 'NT'];
export const SEAT_NAME = ['South', 'West', 'North', 'East'];
export type Call = { t: 'pass' } | { t: 'bid'; level: number; den: number } | { t: 'dbl' } | { t: 'rdbl' };
export interface Contract { level: number; den: number; declarer: number; dbl: 0 | 1 | 2 }
export interface Trick { seat: number; card: Card }
export interface BResult { passedOut: boolean; tricks: number; contract: Contract | null; nsPoints: number; vulnDeclarer: boolean }
export interface BState {
  board: number; seed: number; dealer: number; vul: 'none' | 'ns' | 'ew' | 'both'; hands: Card[][]; phase: 'bidding' | 'play' | 'ended';
  calls: { seat: number; call: Call }[]; turn: number; contract: Contract | null; trick: Trick[]; leader: number; tricks: [number, number]; tricksDone: number;
  played: string[]; dummyUp: boolean; result: BResult | null; totals: [number, number]; version: number;
}
export type BRes = { ok: true; state: BState } | { ok: false; error: string };

const VULS: BState['vul'][] = ['none', 'ns', 'ew', 'both', 'ns', 'ew', 'both', 'none', 'ew', 'both', 'none', 'ns', 'both', 'none', 'ns', 'ew'];
export const rk = (c: Card): number => (c.rank === 1 ? 14 : c.rank);
const SO: Record<Suit, number> = { S: 0, H: 1, D: 2, C: 3 };
const sortHand = (h: Card[]): Card[] => h.sort((a, b) => SO[a.suit] - SO[b.suit] || rk(b) - rk(a));
export const bidValue = (level: number, den: number): number => level * 5 + den;
export const bidText = (c: Call): string => (c.t === 'pass' ? 'Pass' : c.t === 'dbl' ? 'X' : c.t === 'rdbl' ? 'XX' : `${c.level}${DEN_SYMBOL[c.den]}`);
export const contractText = (c: Contract): string => `${c.level}${DEN_SYMBOL[c.den]}${c.dbl === 1 ? ' X' : c.dbl === 2 ? ' XX' : ''} by ${SEAT_NAME[c.declarer]}`;

export function newBoard(seed: number, board = 1, totals: [number, number] = [0, 0]): BState {
  const d = shuffle(standardDeck(), mulberry32(seed));
  const dealer = [2, 3, 0, 1][(board - 1) % 4];
  return { board, seed, dealer, vul: VULS[(board - 1) % 16], hands: [0, 1, 2, 3].map((p) => sortHand(d.slice(p * 13, p * 13 + 13))), phase: 'bidding', calls: [], turn: dealer,
    contract: null, trick: [], leader: 0, tricks: [0, 0], tricksDone: 0, played: [], dummyUp: false, result: null, totals, version: 0 };
}
export const nextBoard = (s: BState): BState => newBoard((s.seed * 1664525 + 1013904223) >>> 0, s.board + 1, s.totals);
export const isVul = (s: BState, seat: number): boolean => s.vul === 'both' || (s.vul === 'ns' && seat % 2 === 0) || (s.vul === 'ew' && seat % 2 === 1);

export function lastBid(s: BState): { seat: number; level: number; den: number } | null {
  for (let i = s.calls.length - 1; i >= 0; i--) { const c = s.calls[i]; if (c.call.t === 'bid') return { seat: c.seat, level: c.call.level, den: c.call.den }; }
  return null;
}
export function callError(s: BState, seat: number, call: Call): string | null {
  if (s.phase !== 'bidding') return 'The auction is over';
  if (s.turn !== seat) return 'Not your turn';
  if (call.t === 'pass') return null;
  const lb = lastBid(s);
  if (call.t === 'bid') {
    if (call.level < 1 || call.level > 7 || call.den < 0 || call.den > 4) return 'Not a bid';
    if (lb && bidValue(call.level, call.den) <= bidValue(lb.level, lb.den)) return 'Bid must be higher than the last bid';
    return null;
  }
  const lastNon = [...s.calls].reverse().find((c) => c.call.t !== 'pass');
  if (!lastNon) return 'Nothing to double';
  if (call.t === 'dbl') return lastNon.call.t === 'bid' && lastNon.seat % 2 !== seat % 2 ? null : 'You can only double an opposing bid';
  return lastNon.call.t === 'dbl' && lastNon.seat % 2 !== seat % 2 ? null : 'You can only redouble an opposing double';
}

export function applyCall(s: BState, seat: number, call: Call): BRes {
  const err = callError(s, seat, call);
  if (err) return { ok: false, error: err };
  const n: BState = { ...s, calls: [...s.calls, { seat, call }], version: s.version + 1 };
  n.turn = (seat + 1) % 4;
  const cs = n.calls;
  const bids = cs.filter((c) => c.call.t === 'bid');
  if (!bids.length && cs.length >= 4) { n.phase = 'ended'; n.result = { passedOut: true, tricks: 0, contract: null, nsPoints: 0, vulnDeclarer: false }; return { ok: true, state: n }; }
  if (bids.length && cs.length >= 4 && cs.slice(-3).every((c) => c.call.t === 'pass')) {
    const lb = lastBid(n)!;
    const side = lb.seat % 2;
    const declarer = cs.find((c) => c.call.t === 'bid' && c.seat % 2 === side && (c.call as { den: number }).den === lb.den)!.seat;
    let dbl: 0 | 1 | 2 = 0;
    for (const c of cs.slice(cs.lastIndexOf(bids[bids.length - 1]) + 1)) { if (c.call.t === 'dbl') dbl = 1; if (c.call.t === 'rdbl') dbl = 2; }
    n.contract = { level: lb.level, den: lb.den, declarer, dbl };
    n.phase = 'play';
    n.leader = n.turn = (declarer + 1) % 4;
  }
  return { ok: true, state: n };
}

export const dummySeat = (c: Contract): number => (c.declarer + 2) % 4;
/** Which seats the human (South) moves for. When North-South declare, you play both hands, whoever is nominally declarer. */
export const humanSeats = (s: BState): number[] => (s.phase === 'play' && s.contract && s.contract.declarer % 2 === 0 ? [0, 2] : [0]);

export function legalCards(hand: Card[], trick: Trick[]): Card[] {
  if (!trick.length) return hand.slice();
  const f = hand.filter((c) => c.suit === trick[0].card.suit);
  return f.length ? f : hand.slice();
}
export function trickWinner(trick: Trick[], den: number): number {
  const trump = DEN_SUIT[den];
  const pool = trump && trick.some((t) => t.card.suit === trump) ? trick.filter((t) => t.card.suit === trump) : trick.filter((t) => t.card.suit === trick[0].card.suit);
  return pool.sort((a, b) => rk(b.card) - rk(a.card))[0].seat;
}

export function applyPlay(s: BState, seat: number, id: string): BRes {
  if (s.phase !== 'play' || !s.contract) return { ok: false, error: 'Not playing' };
  if (s.turn !== seat) return { ok: false, error: 'Not your turn' };
  const card = s.hands[seat].find((c) => c.id === id);
  if (!card) return { ok: false, error: 'Not in that hand' };
  if (!legalCards(s.hands[seat], s.trick).some((c) => c.id === id)) return { ok: false, error: 'You must follow suit' };
  const n: BState = { ...s, hands: s.hands.map((h) => h.slice()), trick: [...s.trick, { seat, card }], played: [...s.played, id], tricks: [...s.tricks] as [number, number], version: s.version + 1 };
  n.hands[seat] = n.hands[seat].filter((c) => c.id !== id);
  if (s.tricksDone === 0 && s.trick.length === 0) n.dummyUp = true;
  if (n.trick.length < 4) { n.turn = (seat + 1) % 4; return { ok: true, state: n }; }
  const w = trickWinner(n.trick, s.contract.den);
  n.tricks[w % 2]++; n.tricksDone++; n.trick = []; n.leader = n.turn = w;
  if (n.tricksDone === 13) finish(n);
  return { ok: true, state: n };
}

export function scoreContract(c: Contract, vul: boolean, tricks: number): number {
  const need = 6 + c.level, mult = c.dbl === 0 ? 1 : c.dbl === 1 ? 2 : 4;
  const per = c.den < 2 ? 20 : 30;
  if (tricks >= need) {
    let tp = (c.den === 4 ? 40 + 30 * (c.level - 1) : per * c.level) * mult;
    const game = tp >= 100 ? (vul ? 500 : 300) : 50;
    const slam = c.level === 6 ? (vul ? 750 : 500) : c.level === 7 ? (vul ? 1500 : 1000) : 0;
    const insult = c.dbl === 1 ? 50 : c.dbl === 2 ? 100 : 0;
    const over = tricks - need;
    const overPts = c.dbl === 0 ? over * per : over * (vul ? 200 : 100) * (c.dbl === 2 ? 2 : 1);
    tp += game + slam + insult + overPts;
    return tp;
  }
  const under = need - tricks;
  if (c.dbl === 0) return -under * (vul ? 100 : 50);
  const base = vul ? 200 + 300 * (under - 1) : under === 1 ? 100 : under === 2 ? 300 : under === 3 ? 500 : 500 + 300 * (under - 3);
  return -base * (c.dbl === 2 ? 2 : 1);
}

function finish(n: BState): void {
  const c = n.contract!;
  const side = c.declarer % 2;
  const tricks = n.tricks[side];
  const vd = isVul(n, c.declarer);
  const pts = scoreContract(c, vd, tricks);
  const ns = side === 0 ? pts : -pts;
  n.totals = [n.totals[0] + ns, n.totals[1] - ns];
  n.result = { passedOut: false, tricks, contract: c, nsPoints: ns, vulnDeclarer: vd };
  n.phase = 'ended';
}

// ---------- computer bidding ----------
const HCPV: Record<number, number> = { 14: 4, 13: 3, 12: 2, 11: 1 };
export const hcp = (h: Card[]): number => h.reduce((a, c) => a + (HCPV[rk(c)] ?? 0), 0);
const lens = (h: Card[]): Record<Suit, number> => ({ S: h.filter((c) => c.suit === 'S').length, H: h.filter((c) => c.suit === 'H').length, D: h.filter((c) => c.suit === 'D').length, C: h.filter((c) => c.suit === 'C').length });
const denOf = (s: Suit): number => DEN_SUIT.indexOf(s);

export function aiCall(s: BState, seat: number): Call {
  const hand = s.hands[seat];
  const L = lens(hand), hp = hcp(hand);
  const pts = hp + (Object.values(L) as number[]).reduce((a, n) => a + Math.max(0, n - 4), 0);
  const sorted = (Object.keys(L) as Suit[]).sort((a, b) => L[b] - L[a] || denOf(b) - denOf(a));
  const longest = sorted[0];
  const bal = Math.min(...Object.values(L)) >= 2 && (Object.values(L) as number[]).filter((n) => n === 2).length <= 1 && L[longest] <= 5;
  const lb = lastBid(s);
  const lbv = lb ? bidValue(lb.level, lb.den) : -1;
  const cheapest = (den: number): number => { for (let l = 1; l <= 7; l++) if (bidValue(l, den) > lbv) return l; return 8; };
  const bid = (level: number, den: number): Call => (level >= 1 && level <= 7 && bidValue(level, den) > lbv ? { t: 'bid', level, den } : { t: 'pass' });
  const pass: Call = { t: 'pass' };
  const mine = s.calls.filter((c) => c.seat === seat && c.call.t === 'bid').map((c) => c.call as { level: number; den: number });
  const partner = s.calls.filter((c) => c.seat === (seat + 2) % 4 && c.call.t === 'bid');
  const ours = s.calls.filter((c) => c.seat % 2 === seat % 2 && c.call.t === 'bid');
  const theirs = s.calls.filter((c) => c.seat % 2 !== seat % 2 && c.call.t === 'bid');

  if (!lb) { // opening
    if (pts < 13 && !(hp >= 8 && L[longest] >= 7)) return pass;
    if (hp <= 10 && L[longest] >= 7) return bid(3, denOf(longest));
    if (pts < 13) return pass;
    if (bal && hp >= 22) return bid(3, 4);
    if (bal && hp >= 20) return bid(2, 4);
    if (bal && hp >= 15 && hp <= 17) return bid(1, 4);
    if (L[longest] >= 5) return bid(1, denOf(longest));
    if (L.D > L.C || (L.D === L.C && L.D >= 4)) return bid(1, 1);
    return bid(1, 0);
  }
  if (!partner.length && !mine.length && ours.length === 0) { // overcall
    const lvl = (d: number): number => cheapest(d);
    for (const su of sorted) {
      if (L[su] < 5 || su === undefined) continue;
      const d = denOf(su);
      if (lvl(d) === 1 && hp >= 9) return bid(1, d);
      if (lvl(d) === 2 && hp >= 12) return bid(2, d);
      if (lvl(d) === 3 && hp >= 15 && L[su] >= 6) return bid(3, d);
    }
    if (hp >= 16 && hp <= 18 && bal && lb.level === 1 && lb.den < 4) return bid(1, 4);
    return pass;
  }
  // partnership auction: estimate partner's strength and find a fit
  let est = 10;
  if (partner.length) {
    const p = partner[partner.length - 1].call as { level: number; den: number };
    const first = partner[0];
    const opened = s.calls.findIndex((c) => c.call.t === 'bid') === s.calls.findIndex((c) => c === first);
    if (opened) {
      const pf = first.call as { level: number; den: number };
      est = pf.den === 4 ? (pf.level === 1 ? 16 : pf.level === 2 ? 21 : 24) : pf.level >= 3 ? 7 : 14;
      if (p.level >= 3 && pf.level === 1) est += 4; else if (p.level === 2 && pf.level === 1 && mine.length) est += 2;
    } else est = p.level === 1 ? 8 : p.level === 2 ? 10 : p.level === 3 ? 12 : 14;
    if (!mine.length && !opened) est = 11; // an overcall
  }
  const total = pts + est;
  const partnerSuits = new Set(partner.map((c) => (c.call as { den: number }).den).filter((d) => d < 4));
  const mySuits = new Set(mine.map((c) => c.den).filter((d) => d < 4));
  const assumed = (d: number): number => (partnerSuits.has(d) ? (partner.length && mySuits.has(d) ? 3 : partner[0] && (partner[0].call as { den: number }).den === d ? 5 : 4) : mySuits.has(d) ? 2 : 2);
  const fits = (['S', 'H', 'D', 'C'] as Suit[]).map((su) => ({ su, d: denOf(su), tl: L[su] + assumed(denOf(su)) })).filter((f) => f.tl >= 8)
    .sort((a, b) => (b.d >= 2 ? 1 : 0) - (a.d >= 2 ? 1 : 0) || b.tl - a.tl || b.d - a.d);
  let den = 4;
  if (fits.length) den = fits[0].d;
  else if (L[longest] >= 6 && mySuits.has(denOf(longest))) den = denOf(longest);
  const major = den === 2 || den === 3;
  if (den < 2 && total >= 26 && total < 29) den = 4; // minor-suit game needs 29+ points: otherwise try 3NT
  const target = total >= 33 ? 6 : den === 4 ? (total >= 26 ? 3 : total >= 23 ? 2 : 1) : major ? (total >= 26 ? 4 : total >= 23 ? 3 : total >= 20 ? 2 : 1) : total >= 29 ? 5 : total >= 23 ? 3 : total >= 20 ? 2 : 1;
  if (total >= 26 && target >= cheapest(den) - 0) { const c = bid(target, den); if (c.t === 'bid') return c; }
  if (cheapest(den) <= target) return bid(cheapest(den), den);
  // forced response to a partner opening
  const popen = partner.length === 1 && !mine.length && s.calls.findIndex((c) => c.call.t === 'bid') === s.calls.indexOf(partner[0]);
  if (popen && pts >= 6) {
    for (const su of sorted) { if (L[su] >= 4 && !partnerSuits.has(denOf(su)) && cheapest(denOf(su)) <= (pts >= 10 ? 2 : 1)) return bid(cheapest(denOf(su)), denOf(su)); }
    if (cheapest(4) === 1) return bid(1, 4);
    if (cheapest(4) === 2 && pts >= 10) return bid(2, 4);
  }
  void theirs;
  return pass;
}

// ---------- computer card play ----------
export function aiPlayCard(s: BState, seat: number): string {
  const c = s.contract!;
  const hand = s.hands[seat];
  const legal = legalCards(hand, s.trick);
  if (legal.length === 1) return legal[0].id;
  const trump = DEN_SUIT[c.den];
  const declSide = seat % 2 === c.declarer % 2;
  const known: Card[] = hand.slice();
  const dum = dummySeat(c);
  if (declSide) known.push(...s.hands[seat === c.declarer ? dum : c.declarer]);
  else if (s.dummyUp && seat !== dum) known.push(...s.hands[dum]);
  const unseen = (su: Suit): Card[] => standardDeck().filter((x) => x.suit === su && !s.played.includes(x.id) && !known.some((k) => k.id === x.id));
  const lowest = (cs: Card[]): Card => cs.slice().sort((a, b) => rk(a) - rk(b))[0];
  const highest = (cs: Card[]): Card => cs.slice().sort((a, b) => rk(b) - rk(a))[0];
  const isMaster = (x: Card): boolean => unseen(x.suit).every((u) => rk(u) < rk(x));
  const partnerSeat = (seat + 2) % 4;

  if (!s.trick.length) {
    const opening = s.tricksDone === 0;
    const bySuit = (su: Suit): Card[] => legal.filter((x) => x.suit === su);
    const suits = (['S', 'H', 'D', 'C'] as Suit[]).filter((su) => bySuit(su).length);
    if (declSide && trump && !opening) {
      const out = unseen(trump);
      const mineT = known.filter((x) => x.suit === trump).length;
      if (out.length && bySuit(trump).length && mineT >= 5) return highest(bySuit(trump)).id;
    }
    const masters = legal.filter((x) => isMaster(x) && x.suit !== trump).sort((a, b) => bySuit(b.suit).length - bySuit(a.suit).length || rk(b) - rk(a));
    if (masters.length && !opening) return masters[0].id;
    const pick = suits.filter((su) => su !== trump).sort((a, b) => hand.filter((x) => x.suit === b).length - hand.filter((x) => x.suit === a).length)[0] ?? suits[0];
    const cs = bySuit(pick).sort((a, b) => rk(b) - rk(a));
    if (cs.length >= 3 && rk(cs[0]) >= 12 && rk(cs[1]) >= rk(cs[0]) - 1) return cs[0].id; // top of a sequence
    if (declSide) return lowest(cs).id;
    return (cs[Math.min(3, cs.length - 1)] ?? cs[cs.length - 1]).id; // fourth best
  }
  const lead = s.trick[0].card.suit;
  const follow = legal.filter((x) => x.suit === lead);
  const cur = s.trick.slice().sort((a, b) => {
    const ta = trump && a.card.suit === trump ? 1 : 0, tb = trump && b.card.suit === trump ? 1 : 0;
    return tb - ta || (a.card.suit === lead ? 1 : 0) - (b.card.suit === lead ? 1 : 0) ? 0 : 0;
  });
  void cur;
  const winner = s.trick.filter((t) => t.card.suit === (trump && s.trick.some((x) => x.card.suit === trump) ? trump : lead)).sort((a, b) => rk(b.card) - rk(a.card))[0];
  const partnerWin = winner.seat === partnerSeat;
  const last = s.trick.length === 3;
  if (follow.length) {
    const beats = follow.filter((x) => winner.card.suit === lead && rk(x) > rk(winner.card));
    if (winner.card.suit !== lead) return lowest(follow).id; // already ruffed
    if (last) return partnerWin || !beats.length ? lowest(follow).id : lowest(beats).id;
    if (s.trick.length === 1) { // second hand low, but cover an honour
      if (rk(winner.card) >= 11 && beats.length && !partnerWin) return lowest(beats).id;
      return lowest(follow).id;
    }
    if (partnerWin && rk(winner.card) >= 12) return lowest(follow).id;
    if (beats.length) return lowest(beats).id;
    return lowest(follow).id;
  }
  if (trump && lead !== trump && !partnerWin) {
    const ts = legal.filter((x) => x.suit === trump);
    const curT = s.trick.filter((t) => t.card.suit === trump).map((t) => rk(t.card));
    const over = ts.filter((x) => !curT.length || rk(x) > Math.max(...curT));
    if (over.length) return lowest(over).id;
  }
  const side = legal.filter((x) => x.suit !== trump);
  const pool = side.length ? side : legal;
  const cnt = (su: Suit): number => hand.filter((x) => x.suit === su).length;
  const guard = (su: Suit): boolean => hand.some((x) => x.suit === su && rk(x) >= 13);
  const cand = pool.slice().sort((a, b) => Number(guard(a.suit)) - Number(guard(b.suit)) || cnt(b.suit) - cnt(a.suit) || rk(a) - rk(b));
  return cand[0].id;
}
