// Belote computer players. They see only their own hand, the turned-up card, the bidding, the table and every card played so far.
import { Card, Suit } from '../../core/cards';
import { BAction, BView, SUITS, legalCards, points, strength, trickWinner } from './engine';

export type Level = 'easy' | 'medium' | 'hard';
const BY_RANK = (c: Card, t: Suit): number => strength(c, t);

/** how promising a hand is with `trump` as trump (roughly: expected card points / 10) */
export function handValue(hand: Card[], trump: Suit): number {
  let v = 0; const tr = hand.filter((c) => c.suit === trump);
  for (const c of tr) v += ({ 11: 4, 9: 3, 1: 2, 10: 1.5, 13: 1, 12: 0.7, 8: 0.4, 7: 0.4 } as Record<number, number>)[c.rank];
  if (tr.length >= 3) v += (tr.length - 2) * 1.2;
  if (tr.some((c) => c.rank === 11) && tr.some((c) => c.rank === 9)) v += 1.5;
  if (tr.some((c) => c.rank === 12) && tr.some((c) => c.rank === 13)) v += 1; // belote
  for (const s of SUITS) if (s !== trump) { const cs = hand.filter((c) => c.suit === s); if (cs.some((c) => c.rank === 1)) v += 1; if (cs.length === 0 && tr.length) v += 0.7; }
  return v;
}

export function bidChoice(v: BView, level: Level, rng: () => number): BAction {
  const noise = level === 'easy' ? (rng() - 0.5) * 5 : level === 'medium' ? (rng() - 0.5) * 1.5 : 0;
  const partnerTook = false; void partnerTook;
  if (v.phase === 'bid1') {
    const up = v.up!; const ev = handValue([...v.hand, up], up.suit) + noise; // the taker also gets the turned-up card
    return ev >= 7.2 ? { type: 'take' } : { type: 'pass' };
  }
  let best: Suit | null = null, bv = 0;
  for (const s of SUITS) { if (s === v.up?.suit) continue; const ev = handValue(v.hand, s) + noise; if (ev > bv) { bv = ev; best = s; } }
  const dealerForced = v.turn === v.dealer && level !== 'easy'; // the dealer is last: he may as well go for it
  return best && (bv >= 6.6 || (dealerForced && bv >= 5.4)) ? { type: 'take', suit: best } : { type: 'pass' };
}

/** the highest card of this kind still out there (not in my hand, not yet played, not on the table)? */
function isMaster(c: Card, v: BView, trump: Suit): boolean {
  const seen = new Set([...v.hand, ...v.played, ...v.trick.map((p) => p.card)].map((x) => x.id));
  const all = [1, 7, 8, 9, 10, 11, 12, 13];
  return !all.some((r) => { const o = { id: `${r}${c.suit}`, suit: c.suit, rank: r } as Card; return !seen.has(o.id) && strength(o, trump) > strength(c, trump); });
}

export function playChoice(v: BView, level: Level, rng: () => number): Card {
  const trump = v.trump!; const legal = legalCards(v.hand, v.trick, trump, v.seat);
  if (legal.length === 1) return legal[0];
  if (level === 'easy') return legal[Math.floor(rng() * legal.length)];
  const low = legal.slice().sort((a, b) => BY_RANK(a, trump) - BY_RANK(b, trump));
  const cheap = legal.slice().sort((a, b) => points(a, trump) - points(b, trump) || BY_RANK(a, trump) - BY_RANK(b, trump));
  const partner = (v.seat + 2) % 4; const mineTeam = v.taker !== null && (v.taker % 2 === v.seat % 2);
  const hard = level === 'hard';
  if (!v.trick.length) {
    const tr = legal.filter((c) => c.suit === trump);
    if (mineTeam && tr.length) { const top = tr.slice().sort((a, b) => BY_RANK(b, trump) - BY_RANK(a, trump))[0]; if (top.rank === 11 || top.rank === 9 || (hard && isMaster(top, v, trump))) return top; }
    const masters = legal.filter((c) => c.suit !== trump && (c.rank === 1 || (hard && isMaster(c, v, trump))));
    if (masters.length) return masters[0];
    const plain = cheap.filter((c) => c.suit !== trump);
    return plain.length ? plain[0] : cheap[0];
  }
  const w = trickWinner(v.trick, trump); const partnerWinning = w === partner; const last = v.trick.length === 3;
  const wins = low.filter((c) => trickWinner([...v.trick, { seat: v.seat, card: c }], trump) === v.seat);
  if (partnerWinning) {
    const partnerCard = v.trick.find((p) => p.seat === partner)!.card;
    if (last || (hard && isMaster(partnerCard, v, trump)) || partnerCard.rank === 1) { const give = legal.slice().sort((a, b) => points(b, trump) - points(a, trump)); return give[0]; } // feed the partner's trick
    return cheap[0];
  }
  if (wins.length) { const tricksPts = v.trick.reduce((t, p) => t + points(p.card, trump), 0); return tricksPts >= 10 || last || wins.length === 1 ? wins[0] : (hard ? wins[0] : wins[Math.min(1, wins.length - 1)]); }
  return cheap[0]; // can't win: throw away the cheapest card
}

export function aiAction(v: BView, level: Level, rng: () => number): BAction {
  if (v.phase === 'bid1' || v.phase === 'bid2') return bidChoice(v, level, rng);
  return { type: 'play', id: playChoice(v, level, rng).id };
}
