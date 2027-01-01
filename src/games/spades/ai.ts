// Spades computer players. They see only their own hand, the bids, the current trick and which tricks were won.
import { Card } from '../../core/cards';
import { SAction, SView, legalCards, srank, trickWinner } from './engine';

export type Level = 'easy' | 'medium' | 'hard';

/** a rough count of the tricks this hand should take */
export function estimateTricks(hand: Card[]): number {
  let t = 0;
  const by = (s: string): Card[] => hand.filter((c) => c.suit === s);
  for (const s of ['C', 'D', 'H'] as const) {
    const cs = by(s); const has = (r: number): boolean => cs.some((c) => srank(c) === r);
    if (has(14)) t += 1;
    if (has(13)) t += cs.length >= 2 ? 0.8 : 0.3;
    if (has(12) && cs.length >= 3) t += 0.4;
    if (cs.length === 0) t += 0.9; else if (cs.length === 1 && !has(14)) t += 0.4; // a void or singleton can be ruffed
  }
  const sp = by('S'); const hasS = (r: number): boolean => sp.some((c) => srank(c) === r);
  if (hasS(14)) t += 1; if (hasS(13)) t += sp.length >= 2 ? 0.9 : 0.3; if (hasS(12) && sp.length >= 3) t += 0.6;
  t += Math.max(0, sp.length - 3) * 0.8; // long spades win late tricks
  return t;
}

export function bidChoice(v: SView, level: Level, rng: () => number): number {
  const est = estimateTricks(v.hand);
  if (level === 'easy') return Math.max(1, Math.min(7, Math.round(est + (rng() - 0.5) * 3)));
  const sp = v.hand.filter((c) => c.suit === 'S');
  const lowAll = v.hand.every((c) => srank(c) <= 10 || (c.suit !== 'S' && srank(c) <= 11)) && sp.length <= 3 && est < 2.6;
  const partner = v.bids[(v.seat + 2) % 4];
  if (lowAll && (level === 'hard' ? partner !== 0 : rng() < 0.7)) return 0;
  return Math.max(1, Math.min(13, Math.round(est + (level === 'hard' ? 0 : (rng() - 0.5)))));
}

export function playChoice(v: SView, level: Level, rng: () => number): Card {
  const legal = legalCards(v.hand, v.led, v.broken);
  if (level === 'easy') return legal[Math.floor(rng() * legal.length)];
  const low = (a: Card, b: Card): number => srank(a) - srank(b);
  const mine = v.bids[v.seat] ?? 1; const partner = (v.seat + 2) % 4;
  const nil = mine === 0, pnil = v.bids[partner] === 0;
  const teamBid = [v.seat, partner].reduce((t, q) => t + (v.bids[q] ?? 0), 0);
  const teamTricks = v.tricksWon[v.seat] + v.tricksWon[partner];
  const need = !nil && teamTricks < teamBid; // still need tricks
  const sorted = legal.slice().sort(low);
  const wouldWin = (c: Card): boolean => trickWinner([...v.trick, { seat: v.seat, card: c }]) === v.seat;
  if (nil) { // never take a trick: play the highest card that still loses
    const safe = sorted.filter((c) => !wouldWin(c) || v.trick.length === 0 && false);
    if (v.trick.length) { const ok = sorted.filter((c) => !wouldWin(c)); return ok.length ? ok[ok.length - 1] : sorted[0]; }
    return safe.length ? safe[0] : sorted[0];
  }
  if (v.trick.length === 0) {
    if (pnil && level === 'hard') return sorted[sorted.length - 1]; // lead high to strip the partner's opponents? keep simple: lead a winner
    const winners = sorted.filter((c) => c.suit !== 'S' && srank(c) === 14);
    if (need && winners.length) return winners[0];
    return need ? sorted[sorted.length - 1] : sorted[0];
  }
  // following
  const curWinner = trickWinner(v.trick);
  const partnerWinning = curWinner === partner;
  const winning = sorted.filter(wouldWin);
  const last = v.trick.length === 3;
  if (partnerWinning && !pnil && (level === 'hard' || last)) return sorted[0]; // let partner have it
  if (pnil && partnerWinning) { if (winning.length) return winning[0]; } // cover partner's nil: take the trick from them
  if (need && winning.length) return last || level === 'hard' ? winning[0] : winning[Math.floor(rng() * Math.min(2, winning.length))];
  if (!need && level === 'hard') return sorted[0]; // avoid bags
  return sorted[0];
}

export function aiAction(v: SView, level: Level, rng: () => number): SAction {
  if (v.phase === 'bid') return { type: 'bid', n: bidChoice(v, level, rng) };
  return { type: 'play', id: playChoice(v, level, rng).id };
}
