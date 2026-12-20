// UNO (Belgica): an original colour-matching shedding game for 2-4 players, played with a standard deck + 2 jokers.
// Match the colour (suit) or the rank of the top card. Specials:  A = wild (name a colour) · 7 = next player draws 2 and misses a turn
// J = skip · Q = reverse · Joker = Colour Storm (name a colour, everyone else draws 1).  Down to ONE card? You must call "Uno!" within 5 seconds or you draw 2.
import { Card, Suit, cardFromId, mulberry32, shuffle, standardDeck } from '../../core/cards';

export const SUIT_NAMES: Record<Suit, string> = { S: 'Black', H: 'Red', D: 'Orange', C: 'Green' };
export interface RState {
  n: number; hands: Card[][]; draw: Card[]; discard: Card[]; turn: number; dir: 1 | -1; colour: Suit; pending: number; drewThis: boolean;
  phase: 'play' | 'ended'; winner: number | null; roundPts: number; scores: number[]; target: number; round: number; seed: number; version: number; last: string;
  /** the seat that is down to one card and has not yet called Uno! (the screen gives them 5 seconds) */
  owes?: number | null;
}
export type RAction = { t: 'play'; id: string; colour?: Suit; bel?: boolean } | { t: 'draw' } | { t: 'pass' } | { t: 'uno' } | { t: 'penalty' };
export const UNO_SECONDS = 5;
export type RResult = { ok: true; state: RState } | { ok: false; error: string };
export interface RView { seat: number; hand: Card[]; counts: number[]; top: Card; colour: Suit; turn: number; dir: 1 | -1; pending: number; drewThis: boolean; phase: RState['phase']; drawCount: number; scores: number[]; last: string; owes: number | null;
  /** public table facts (the top of the discard pile is visible to everybody) */
  discard: Card[]; round: number; target: number; n: number; winner: number | null; roundPts: number; version: number }

export const isJoker = (c: Card): boolean => c.id.startsWith('JK');
const joker = (n: number): Card => ({ id: `JK${n}`, suit: 'S', rank: 0 });
export const cardValue = (c: Card): number => (isJoker(c) ? 25 : c.rank === 1 ? 15 : c.rank >= 10 ? 10 : c.rank);
export const describe = (c: Card): string => (isJoker(c) ? 'Joker' : `${['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'][c.rank]} of ${SUIT_NAMES[c.suit]}`);

export function newRound(seed: number, n: number, round = 1, scores: number[] = [], target = 100): RState {
  const hs: Card[][] = []; const deck = shuffle([...standardDeck(), joker(1), joker(2)], mulberry32(seed));
  for (let p = 0; p < n; p++) hs.push(deck.splice(0, 7));
  let i = deck.findIndex((c) => !isJoker(c) && c.rank !== 1 && c.rank !== 7 && c.rank < 11);
  if (i < 0) i = 0;
  const top = deck.splice(i, 1)[0];
  return { n, hands: hs, draw: deck, discard: [top], turn: round % n, dir: 1, colour: top.suit, pending: 0, drewThis: false, phase: 'play', winner: null, roundPts: 0,
    scores: scores.length === n ? scores.slice() : Array(n).fill(0), target, round, seed, version: 0, last: '', owes: null };
}
export const nextRound = (s: RState): RState => newRound((s.seed * 1103515245 + 12345) >>> 0, s.n, s.round + 1, s.scores, s.target);

export const viewFor = (s: RState, seat: number): RView => ({ seat, hand: s.hands[seat].slice(), counts: s.hands.map((h) => h.length), top: s.discard[s.discard.length - 1], colour: s.colour,
  turn: s.turn, dir: s.dir, pending: s.pending, drewThis: s.drewThis, phase: s.phase, drawCount: s.draw.length, scores: s.scores.slice(), last: s.last, owes: s.owes ?? null,
  discard: s.discard.slice(-4), round: s.round, target: s.target, n: s.n, winner: s.winner, roundPts: s.roundPts, version: s.version });

export function canPlay(v: { top: Card; colour: Suit; pending: number }, c: Card): boolean {
  if (isJoker(c) || c.rank === 1) return true;
  return c.suit === v.colour || c.rank === v.top.rank;
}
export const playable = (v: RView): Card[] => v.hand.filter((c) => canPlay(v, c));

const clone = (s: RState): RState => ({ ...s, hands: s.hands.map((h) => h.slice()), draw: s.draw.slice(), discard: s.discard.slice(), scores: s.scores.slice(), version: s.version + 1 });
const step = (s: RState, from: number, k = 1): number => (((from + s.dir * k) % s.n) + s.n) % s.n;
function take(s: RState, seat: number, k: number): number {
  let got = 0;
  for (let i = 0; i < k; i++) {
    if (!s.draw.length) { const top = s.discard.pop()!; s.draw = shuffle(s.discard, mulberry32(s.seed + s.version + i)); s.discard = [top]; }
    const c = s.draw.pop(); if (!c) break;
    s.hands[seat].push(c); got++;
  }
  return got;
}

export function applyAction(s: RState, seat: number, a: RAction, name = (p: number) => `Player ${p + 1}`): RResult {
  if (s.phase !== 'play') return { ok: false, error: 'The round is over' };
  if (a.t === 'uno' || a.t === 'penalty') {
    // calling Uno! is allowed at any moment; the penalty is applied when the 5 seconds run out
    if (s.owes !== seat) return { ok: false, error: 'Nothing to call' };
    const u = clone(s); u.owes = null;
    if (a.t === 'penalty') { take(u, seat, 2); u.last = `${name(seat)} forgot to call Uno! +2`; } else u.last = `${name(seat)}: UNO!`;
    return { ok: true, state: u };
  }
  if (s.turn !== seat) return { ok: false, error: 'Not your turn' };
  const n = clone(s);
  if (n.owes === seat) { take(n, seat, 2); n.owes = null; n.last = `${name(seat)} forgot to call Uno! +2`; } // acting again without calling counts as forgetting
  const v = viewFor(s, seat);
  if (a.t === 'draw') {
    if (s.drewThis) return { ok: false, error: 'You already drew: play it or pass' };
    if (s.pending > 0) {
      const k = take(n, seat, s.pending);
      n.last = `${name(seat)} drew ${k}`; n.pending = 0; n.turn = step(n, seat); n.drewThis = false;
      return { ok: true, state: n };
    }
    if (playable(v).length && false) return { ok: false, error: 'You have a card to play' };
    take(n, seat, 1);
    n.drewThis = true; n.last = `${name(seat)} drew a card`;
    const c = n.hands[seat][n.hands[seat].length - 1];
    if (!canPlay(v, c)) { n.turn = step(n, seat); n.drewThis = false; }
    return { ok: true, state: n };
  }
  if (a.t === 'pass') {
    if (!s.drewThis) return { ok: false, error: 'Draw a card first' };
    n.turn = step(n, seat); n.drewThis = false; n.last = `${name(seat)} passed`;
    return { ok: true, state: n };
  }
  const c = s.hands[seat].find((x) => x.id === a.id);
  if (!c) return { ok: false, error: 'You do not hold that card' };
  if (!canPlay(v, c)) return { ok: false, error: s.pending ? 'Stack a 7 or pick up the cards' : `Needs ${SUIT_NAMES[s.colour]} or a ${describe(s.discard[s.discard.length - 1]).split(' of')[0]}` };
  const wild = isJoker(c) || c.rank === 1;
  if (wild && !a.colour) return { ok: false, error: 'Name a colour' };
  n.hands[seat] = n.hands[seat].filter((x) => x.id !== c.id);
  n.discard.push(c);
  n.colour = wild ? a.colour! : c.suit;
  n.drewThis = false;
  let msg = `${name(seat)} played ${describe(c)}`;
  let next = step(n, seat);
  if (c.rank === 7 && !isJoker(c)) { take(n, next, 2); msg += ` · ${name(next)} draws 2 and misses a turn`; next = step(n, seat, 2); }
  else if (!isJoker(c) && c.rank === 11) { next = step(n, seat, 2); msg += ' · skip'; }
  else if (!isJoker(c) && c.rank === 12) { n.dir = (n.dir * -1) as 1 | -1; next = n.n === 2 ? seat : step(n, seat); msg += ' · reverse'; }
  else if (isJoker(c)) { for (let p = 0; p < n.n; p++) if (p !== seat) take(n, p, 1); msg += ` · COLOUR STORM: ${SUIT_NAMES[n.colour]}, everyone draws 1`; }
  else if (c.rank === 1) msg += ` · ${SUIT_NAMES[n.colour]}`;
  if (n.hands[seat].length === 1 && !a.bel) n.owes = seat; // five seconds to call Uno!
  if (!n.hands[seat].length) {
    n.phase = 'ended'; n.winner = seat; n.owes = null;
    n.roundPts = n.hands.reduce((t, h) => t + h.reduce((x, k) => x + cardValue(k), 0), 0);
    n.scores[seat] += n.roundPts;
    msg += ' · OUT!';
  }
  n.turn = next; n.last = msg;
  return { ok: true, state: n };
}
export const matchWinner = (s: RState): number | null => { const m = Math.max(...s.scores); return m >= s.target ? s.scores.indexOf(m) : null; };

// ---------- computer players ----------
export function chooseAction(v: RView, level: 'easy' | 'normal' | 'hard'): RAction {
  const ok = playable(v);
  const bestColour = (hand: Card[]): Suit => {
    const cnt: Record<string, number> = { S: 0, H: 0, D: 0, C: 0 };
    hand.forEach((c) => { if (!isJoker(c) && c.rank !== 1) cnt[c.suit]++; });
    return (Object.keys(cnt) as Suit[]).sort((a, b) => cnt[b] - cnt[a])[0];
  };
  if (v.drewThis && !ok.length) return { t: 'pass' };
  if (!ok.length) return { t: 'draw' };
  if (v.pending > 0 && level === 'easy' && Math.random() < 0.3) return { t: 'draw' };
  const nextSeat = (((v.seat + v.dir) % v.counts.length) + v.counts.length) % v.counts.length;
  const threat = v.counts[nextSeat] <= 2;
  const sc = (c: Card): number => {
    if (isJoker(c)) return threat ? 20 : -5;
    if (c.rank === 1) return threat ? 12 : -4;
    let r = cardValue(c) / 3;
    if (c.rank === 7) r += threat ? 14 : 4;
    if (c.rank === 11 || c.rank === 12) r += threat ? 12 : 3;
    const same = v.hand.filter((x) => !isJoker(x) && x.suit === c.suit).length;
    return r + same * 0.6;
  };
  const pick = level === 'easy' ? ok[Math.floor(Math.random() * ok.length)] : ok.slice().sort((a, b) => sc(b) - sc(a))[0];
  const rest = v.hand.filter((c) => c.id !== pick.id);
  const forget = level === 'easy' && Math.random() < 0.12;
  return { t: 'play', id: pick.id, colour: bestColour(rest.length ? rest : v.hand), bel: !forget };
}
export { cardFromId };
