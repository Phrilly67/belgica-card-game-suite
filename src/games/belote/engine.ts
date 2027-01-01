// Belote rules engine (classic Belote: 32 cards, 4 players in partnerships, turned-up card, two bidding rounds).
// Pure and DOM-free; see docs/rules/belote.md. Seats 0+2 play against 1+3.
import { Card, Suit, makeCard, mulberry32, shuffle } from '../../core/cards';

export const TARGET = 501;
export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const teamOf = (seat: number): number => seat % 2;
const RANKS = [1, 7, 8, 9, 10, 11, 12, 13];
/** strength order inside a suit, low to high */
const PLAIN = [7, 8, 9, 11, 12, 13, 10, 1]; // 7 8 9 J Q K 10 A
const TRUMP = [7, 8, 12, 13, 10, 1, 9, 11]; // 7 8 Q K 10 A 9 J
const PLAIN_PTS: Record<number, number> = { 1: 11, 10: 10, 13: 4, 12: 3, 11: 2, 9: 0, 8: 0, 7: 0 };
const TRUMP_PTS: Record<number, number> = { 11: 20, 9: 14, 1: 11, 10: 10, 13: 4, 12: 3, 8: 0, 7: 0 };

export const points = (c: Card, trump: Suit | null): number => (c.suit === trump ? TRUMP_PTS[c.rank] : PLAIN_PTS[c.rank]);
/** comparable strength: trumps beat everything; inside a suit use the right order */
export const strength = (c: Card, trump: Suit | null): number => (c.suit === trump ? 100 + TRUMP.indexOf(c.rank) : PLAIN.indexOf(c.rank));
const sortHand = (h: Card[], trump: Suit | null): Card[] => {
  const order = trump ? [trump, ...SUITS.filter((s) => s !== trump)] : SUITS;
  return h.sort((a, b) => order.indexOf(a.suit) - order.indexOf(b.suit) || strength(b, trump) - strength(a, trump));
};
export const belote32 = (): Card[] => SUITS.flatMap((s) => RANKS.map((r) => makeCard(r, s)));

export interface TeamResult { team: number; cardPts: number; lastTrick: number; tricks: number; belote: number; capot: number; total: number }
export interface BResult { taker: number; trump: Suit; made: boolean; capot: boolean; teams: TeamResult[] }
export interface BState {
  seed: number; round: number; dealer: number; hands: Card[][]; stock: Card[]; up: Card | null;
  phase: 'bid1' | 'bid2' | 'play' | 'ended'; turn: number; bidLog: ('pass' | 'take' | null)[];
  trump: Suit | null; taker: number | null;
  trick: { seat: number; card: Card }[]; lastTrick: { seat: number; card: Card }[] | null; lastWinner: number;
  played: Card[]; tricksWon: number[]; cardPts: number[]; beloteSeat: number | null;
  announce: { seat: number; word: 'Belote' | 'Rebelote'; n: number } | null; note: string;
  scores: number[]; result: BResult | null; matchWinner: number | null; version: number;
}
export interface BView {
  seat: number; team: number; round: number; dealer: number; hand: Card[]; handCounts: number[]; up: Card | null;
  phase: BState['phase']; turn: number; bidLog: BState['bidLog']; trump: Suit | null; taker: number | null;
  trick: BState['trick']; lastTrick: BState['lastTrick']; lastWinner: number; played: Card[]; tricksWon: number[];
  announce: BState['announce']; note: string; scores: number[]; result: BResult | null; matchWinner: number | null; version: number;
}
export type BAction = { type: 'take'; suit?: Suit } | { type: 'pass' } | { type: 'play'; id: string };
export type BResultOk = { ok: true; state: BState } | { ok: false; error: string };

export function newMatch(seed: number): BState { return deal(1, seed, seed % 4, [0, 0], ''); }
function deal(round: number, seed: number, dealer: number, scores: number[], note: string): BState {
  const d = shuffle(belote32(), mulberry32(seed));
  // 3 then 2 cards each, starting left of the dealer; the next card is turned up
  const hands: Card[][] = [[], [], [], []]; let k = 0;
  for (const n of [3, 2]) for (let i = 1; i <= 4; i++) { hands[(dealer + i) % 4].push(...d.slice(k, k + n)); k += n; }
  const up = d[k++];
  hands.forEach((h) => sortHand(h, null));
  return { seed, round, dealer, hands, stock: d.slice(k), up, phase: 'bid1', turn: (dealer + 1) % 4, bidLog: [null, null, null, null], trump: null, taker: null,
    trick: [], lastTrick: null, lastWinner: -1, played: [], tricksWon: [0, 0, 0, 0], cardPts: [0, 0], beloteSeat: null, announce: null, note,
    scores: scores.slice(), result: null, matchWinner: null, version: 0 };
}
export const nextDeal = (s: BState): BState => deal(s.round + 1, (s.seed * 1664525 + 1013904223) >>> 0, (s.dealer + 1) % 4, s.scores, '');

export function viewFor(s: BState, seat: number): BView {
  return { seat, team: teamOf(seat), round: s.round, dealer: s.dealer, hand: s.hands[seat].slice(), handCounts: s.hands.map((h) => h.length), up: s.phase === 'bid1' || s.phase === 'bid2' ? s.up : null,
    phase: s.phase, turn: s.turn, bidLog: s.bidLog.slice(), trump: s.trump, taker: s.taker, trick: s.trick.slice(), lastTrick: s.lastTrick, lastWinner: s.lastWinner, played: s.played.slice(),
    tricksWon: s.tricksWon.slice(), announce: s.announce, note: s.note, scores: s.scores.slice(), result: s.result, matchWinner: s.matchWinner, version: s.version };
}

/** who is winning the cards on the table right now */
export function trickWinner(trick: BState['trick'], trump: Suit): number {
  const led = trick[0].card.suit; let best = trick[0];
  for (const p of trick) {
    const b = best.card, c = p.card;
    const beats = c.suit === b.suit ? strength(c, trump) > strength(b, trump) : c.suit === trump && b.suit !== trump;
    if (beats && (c.suit === led || c.suit === trump)) best = p;
  }
  return best.seat;
}

/** the cards `seat` may play: follow suit; otherwise trump (unless your partner is winning); go higher in trumps when you can */
export function legalCards(hand: Card[], trick: BState['trick'], trump: Suit, seat: number): Card[] {
  if (!trick.length) return hand;
  const led = trick[0].card.suit; const tr = hand.filter((c) => c.suit === trump);
  const highestTrump = (): number => trick.filter((p) => p.card.suit === trump).reduce((m, p) => Math.max(m, strength(p.card, trump)), -1);
  const overTrumps = (): Card[] => { const hi = highestTrump(); const up = tr.filter((c) => strength(c, trump) > hi); return up.length ? up : tr; };
  if (led === trump) return tr.length ? overTrumps() : hand;
  const follow = hand.filter((c) => c.suit === led);
  if (follow.length) return follow;
  if (trickWinner(trick, trump) === (seat + 2) % 4) return hand; // partner is master: free choice
  if (!tr.length) return hand;
  return highestTrump() >= 0 ? overTrumps() : tr;
}

export function apply(s: BState, seat: number, a: BAction): BResultOk {
  if (s.phase === 'ended') return { ok: false, error: 'The deal is over' };
  if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
  const n: BState = { ...s, hands: s.hands.map((h) => h.slice()), stock: s.stock.slice(), bidLog: s.bidLog.slice(), trick: s.trick.slice(), played: s.played.slice(), tricksWon: s.tricksWon.slice(),
    cardPts: s.cardPts.slice(), scores: s.scores.slice(), announce: s.announce, note: '', version: s.version + 1 };
  if (a.type === 'take' || a.type === 'pass') {
    if (s.phase !== 'bid1' && s.phase !== 'bid2') return { ok: false, error: 'Bidding is over' };
    if (a.type === 'pass') {
      n.bidLog[seat] = 'pass';
      if (n.bidLog.every((b) => b === 'pass')) {
        if (s.phase === 'bid1') { n.phase = 'bid2'; n.bidLog = [null, null, null, null]; n.turn = (s.dealer + 1) % 4; n.note = 'Nobody took it. Second round: name a different suit.'; return { ok: true, state: n }; }
        return { ok: true, state: deal(s.round, (s.seed * 22695477 + 1) >>> 0, (s.dealer + 1) % 4, s.scores, 'Everybody passed: new deal.') };
      }
      n.turn = (seat + 1) % 4; return { ok: true, state: n };
    }
    const suit = s.phase === 'bid1' ? s.up!.suit : a.suit;
    if (!suit || !SUITS.includes(suit)) return { ok: false, error: 'Name the trump suit' };
    if (s.phase === 'bid2' && suit === s.up!.suit) return { ok: false, error: `Not ${s.up!.suit}: that one was offered in the first round` };
    n.trump = suit; n.taker = seat; n.bidLog[seat] = 'take';
    // the taker gets the turned-up card and two more, the others three: everybody ends with 8
    n.hands[seat].push(s.up!, ...n.stock.splice(0, 2));
    for (let i = 1; i <= 3; i++) n.hands[(seat + i) % 4].push(...n.stock.splice(0, 3));
    n.stock = []; n.hands.forEach((h) => sortHand(h, suit));
    n.beloteSeat = n.hands.findIndex((h) => h.some((c) => c.suit === suit && c.rank === 12) && h.some((c) => c.suit === suit && c.rank === 13));
    if (n.beloteSeat < 0) n.beloteSeat = null;
    n.phase = 'play'; n.turn = (s.dealer + 1) % 4; n.note = `Trump: ${suit}`;
    return { ok: true, state: n };
  }
  if (s.phase !== 'play') return { ok: false, error: 'Bid first' };
  const trump = s.trump!;
  const card = n.hands[seat].find((c) => c.id === a.id);
  if (!card) return { ok: false, error: 'That card is not in your hand' };
  if (!legalCards(s.hands[seat], s.trick, trump, seat).some((c) => c.id === a.id)) {
    const led = s.trick[0].card.suit;
    return { ok: false, error: led === trump ? 'Trump was led: play a higher trump if you can' : s.hands[seat].some((c) => c.suit === led) ? 'Follow suit' : s.hands[seat].some((c) => c.suit === trump) ? 'You have to trump (and go higher if a trump is there)' : 'Not allowed' };
  }
  n.hands[seat] = n.hands[seat].filter((c) => c.id !== a.id);
  n.trick.push({ seat, card }); n.played.push(card);
  if (seat === s.beloteSeat && card.suit === trump && (card.rank === 12 || card.rank === 13)) {
    const other = card.rank === 12 ? 13 : 12;
    n.announce = { seat, word: n.hands[seat].some((c) => c.suit === trump && c.rank === other) ? 'Belote' : 'Rebelote', n: n.version };
  }
  if (n.trick.length < 4) { n.turn = (seat + 1) % 4; return { ok: true, state: n }; }
  const w = trickWinner(n.trick, trump); const last = n.hands.every((h) => h.length === 0);
  n.cardPts[teamOf(w)] += n.trick.reduce((t, p) => t + points(p.card, trump), 0) + (last ? 10 : 0);
  n.tricksWon[w]++; n.lastTrick = n.trick; n.lastWinner = w; n.trick = []; n.turn = w;
  if (last) finish(n, w);
  return { ok: true, state: n };
}

function finish(n: BState, lastWinner: number): void {
  const trump = n.trump!, taker = teamOf(n.taker!), def = 1 - taker;
  const tricks = [0, 1].map((t) => n.tricksWon[t] + n.tricksWon[t + 2]);
  const capotTeam = tricks[0] === 8 ? 0 : tricks[1] === 8 ? 1 : -1;
  const teams: TeamResult[] = [0, 1].map((t) => ({ team: t, cardPts: n.cardPts[t] - (teamOf(lastWinner) === t ? 10 : 0), lastTrick: teamOf(lastWinner) === t ? 10 : 0, tricks: tricks[t],
    belote: n.beloteSeat !== null && teamOf(n.beloteSeat) === t ? 20 : 0, capot: capotTeam === t ? 90 : 0, total: 0 }));
  teams.forEach((t) => { t.total = t.cardPts + t.lastTrick + t.belote + t.capot; });
  const made = teams[taker].total > teams[def].total;
  if (!made) { // "dedans": the defenders take all 162, each side keeps its own belote
    teams[taker].total = teams[taker].belote; teams[taker].capot = 0;
    teams[def].total = 162 + teams[def].belote; teams[def].capot = 0;
  }
  teams.forEach((t) => { n.scores[t.team] += t.total; });
  n.result = { taker, trump, made, capot: capotTeam >= 0 && made, teams };
  n.phase = 'ended';
  const [x, y] = n.scores;
  if ((x >= TARGET || y >= TARGET) && x !== y) n.matchWinner = x > y ? 0 : 1;
}
