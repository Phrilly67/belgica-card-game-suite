// Spades rules engine (4 players, partnerships). Pure and DOM-free; see docs/rules/spades.md.
import { Card, Suit, mulberry32, shuffle, standardDeck } from '../../core/cards';

export const TARGET = 500, LOSE_AT = -200;
/** Ace high */
export const srank = (c: Card): number => (c.rank === 1 ? 14 : c.rank);
const sortHand = (h: Card[]): Card[] => h.sort((a, b) => 'CDHS'.indexOf(a.suit) - 'CDHS'.indexOf(b.suit) || srank(a) - srank(b));
export const teamOf = (seat: number): number => seat % 2;

export interface TeamResult { team: number; bid: number; tricks: number; made: boolean; contractPts: number; bagPts: number; nilPts: number; bagPenalty: number; total: number }
export interface SState {
  seed: number; round: number; dealer: number; hands: Card[][]; bids: (number | null)[];
  phase: 'bid' | 'play' | 'ended'; turn: number; trick: { seat: number; card: Card }[]; lastTrick: { seat: number; card: Card }[] | null; lastWinner: number; led: Suit | null; broken: boolean;
  tricksWon: number[]; scores: number[]; bags: number[]; result: TeamResult[] | null; matchWinner: number | null; version: number;
}
export interface SView {
  seat: number; team: number; round: number; dealer: number; hand: Card[]; handCounts: number[]; bids: (number | null)[]; phase: SState['phase']; turn: number; trick: SState['trick']; lastTrick: SState['lastTrick']; lastWinner: number;
  led: Suit | null; broken: boolean; tricksWon: number[]; scores: number[]; bags: number[]; result: TeamResult[] | null; matchWinner: number | null;
}
export type SAction = { type: 'bid'; n: number } | { type: 'play'; id: string };
export type SResult = { ok: true; state: SState } | { ok: false; error: string };

export function newMatch(seed: number): SState { return deal(1, seed, seed % 4, [0, 0], [0, 0]); }
function deal(round: number, seed: number, dealer: number, scores: number[], bags: number[]): SState {
  const d = shuffle(standardDeck(), mulberry32(seed));
  const hands = Array.from({ length: 4 }, (_, i) => sortHand(d.slice(i * 13, (i + 1) * 13)));
  return { seed, round, dealer, hands, bids: [null, null, null, null], phase: 'bid', turn: (dealer + 1) % 4, trick: [], lastTrick: null, lastWinner: -1, led: null, broken: false,
    tricksWon: [0, 0, 0, 0], scores: scores.slice(), bags: bags.slice(), result: null, matchWinner: null, version: 0 };
}
export const nextDeal = (s: SState): SState => deal(s.round + 1, (s.seed * 1664525 + 1013904223) >>> 0, (s.dealer + 1) % 4, s.scores, s.bags);

export function viewFor(s: SState, seat: number): SView {
  return { seat, team: teamOf(seat), round: s.round, dealer: s.dealer, hand: s.hands[seat].slice(), handCounts: s.hands.map((h) => h.length), bids: s.bids.slice(), phase: s.phase, turn: s.turn, trick: s.trick.slice(),
    lastTrick: s.lastTrick, lastWinner: s.lastWinner, led: s.led, broken: s.broken, tricksWon: s.tricksWon.slice(), scores: s.scores.slice(), bags: s.bags.slice(), result: s.result, matchWinner: s.matchWinner };
}

/** the cards `hand` may play now */
export function legalCards(hand: Card[], led: Suit | null, broken: boolean): Card[] {
  if (led) { const f = hand.filter((c) => c.suit === led); return f.length ? f : hand; }
  if (broken || hand.every((c) => c.suit === 'S')) return hand;
  return hand.filter((c) => c.suit !== 'S');
}
export function trickWinner(trick: SState['trick']): number {
  const led = trick[0].card.suit; let best = trick[0];
  for (const p of trick) {
    const b = best.card, c = p.card;
    if (c.suit === b.suit ? srank(c) > srank(b) : c.suit === 'S') best = p;
  }
  void led; return best.seat;
}

export function apply(s: SState, seat: number, a: SAction): SResult {
  if (s.phase === 'ended') return { ok: false, error: 'The deal is over' };
  if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
  const n: SState = { ...s, hands: s.hands.map((h) => h.slice()), bids: s.bids.slice(), trick: s.trick.slice(), tricksWon: s.tricksWon.slice(), scores: s.scores.slice(), bags: s.bags.slice(), version: s.version + 1 };
  if (a.type === 'bid') {
    if (s.phase !== 'bid') return { ok: false, error: 'Bidding is over' };
    if (!Number.isInteger(a.n) || a.n < 0 || a.n > 13) return { ok: false, error: 'Bid between 0 (nil) and 13' };
    n.bids[seat] = a.n; n.turn = (seat + 1) % 4;
    if (n.bids.every((b) => b !== null)) { n.phase = 'play'; n.turn = (s.dealer + 1) % 4; }
    return { ok: true, state: n };
  }
  if (s.phase !== 'play') return { ok: false, error: 'Bid first' };
  const card = n.hands[seat].find((c) => c.id === a.id);
  if (!card) return { ok: false, error: 'That card is not in your hand' };
  if (!legalCards(s.hands[seat], s.led, s.broken).some((c) => c.id === a.id)) return { ok: false, error: s.led && card.suit !== s.led ? `Follow suit: play a ${s.led === 'S' ? 'spade' : 'card of the suit led'}` : 'Spades are not broken yet' };
  n.hands[seat] = n.hands[seat].filter((c) => c.id !== a.id);
  if (!n.trick.length) n.led = card.suit;
  n.trick.push({ seat, card });
  if (card.suit === 'S') n.broken = true;
  if (n.trick.length < 4) { n.turn = (seat + 1) % 4; return { ok: true, state: n }; }
  const w = trickWinner(n.trick);
  n.tricksWon[w]++; n.lastTrick = n.trick; n.lastWinner = w; n.trick = []; n.led = null; n.turn = w;
  if (n.hands.every((h) => h.length === 0)) finish(n);
  return { ok: true, state: n };
}

function finish(n: SState): void {
  const res: TeamResult[] = [];
  for (const t of [0, 1]) {
    const seats = [t, t + 2]; let bid = 0, tricks = 0, nilPts = 0, nilTricks = 0;
    for (const q of seats) {
      if (n.bids[q] === 0) { nilPts += n.tricksWon[q] === 0 ? 100 : -100; nilTricks += n.tricksWon[q]; } else { bid += n.bids[q]!; tricks += n.tricksWon[q]; }
    }
    const made = bid > 0 ? tricks >= bid : true;
    const over = bid > 0 && made ? tricks - bid : 0;
    const contractPts = bid > 0 ? (made ? 10 * bid : -10 * bid) : 0;
    const bagsNow = over + nilTricks + (bid === 0 ? 0 : 0);
    let bags = n.bags[t] + bagsNow; let bagPenalty = 0;
    while (bags >= 10) { bags -= 10; bagPenalty -= 100; }
    n.bags[t] = bags;
    const total = contractPts + bagsNow + nilPts + bagPenalty;
    n.scores[t] += total;
    res.push({ team: t, bid, tricks, made, contractPts, bagPts: bagsNow, nilPts, bagPenalty, total });
  }
  n.result = res; n.phase = 'ended';
  const [a, b] = n.scores;
  if (a <= LOSE_AT || b <= LOSE_AT) n.matchWinner = a <= LOSE_AT && b <= LOSE_AT ? (a >= b ? 0 : 1) : a <= LOSE_AT ? 1 : 0;
  else if ((a >= TARGET || b >= TARGET) && a !== b) n.matchWinner = a > b ? 0 : 1;
}
