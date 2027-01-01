// Canasta rules engine: 4 players in partnerships, or the separate 2-player variant. Pure and DOM-free; see docs/rules/canasta.md.
// 108 physical cards (two decks + four jokers), each with a unique uid; `id` is the artwork key.
import { mulberry32, shuffle, Suit, SUITS } from '../../core/cards';

export interface CCard { uid: string; id: string; rank: number; suit: Suit | null } // rank 0 = joker
export interface Meld { rank: number; cards: CCard[] }
export interface Plan { rank: number; uids: string[] }
export const TARGET = 5000;
export const isWild = (c: CCard): boolean => c.rank === 0 || c.rank === 2;
export const isRed3 = (c: CCard): boolean => c.rank === 3 && (c.suit === 'H' || c.suit === 'D');
export const isBlack3 = (c: CCard): boolean => c.rank === 3 && (c.suit === 'S' || c.suit === 'C');
export const cardPts = (c: CCard): number => (c.rank === 0 ? 50 : c.rank === 2 || c.rank === 1 ? 20 : c.rank >= 8 ? 10 : c.rank === 3 ? (isRed3(c) ? 100 : 5) : 5);
const order = (c: CCard): number => (c.rank === 1 ? 14 : c.rank === 0 ? 20 : c.rank === 2 ? 15 : c.rank);
const sortHand = (h: CCard[]): CCard[] => h.sort((a, b) => order(a) - order(b) || String(a.suit).localeCompare(String(b.suit)) || a.uid.localeCompare(b.uid));

export function deck108(): CCard[] {
  const d: CCard[] = [];
  for (let copy = 0; copy < 2; copy++) for (const suit of SUITS) for (let rank = 1; rank <= 13; rank++) d.push({ uid: `${rank}${suit}#${copy}`, id: `${rank}${suit}`, rank, suit });
  for (let j = 0; j < 4; j++) { const id = j % 2 === 0 ? 'JK1' : 'JK2'; d.push({ uid: `${id}#${j >> 1}`, id, rank: 0, suit: null }); }
  return d;
}

export interface HandResult { team: number; meldPts: number; canasta: number; red3: number; out: number; hand: number; total: number }
export interface CState {
  n: 2 | 4; round: number; seed: number; hands: CCard[][]; stock: CCard[]; pile: CCard[]; frozen: boolean;
  melds: Meld[][]; red3: CCard[][]; turn: number; phase: 'draw' | 'play' | 'ended';
  scores: number[]; startScores: number[]; outTeam: number | null; result: HandResult[] | null; matchWinner: number | null; endReason: string; version: number;
}
export interface CView {
  seat: number; team: number; n: 2 | 4; round: number; hand: CCard[]; handCounts: number[]; stockCount: number; pile: CCard[]; frozen: boolean; melds: Meld[][]; red3: CCard[][];
  turn: number; phase: CState['phase']; scores: number[]; startScores: number[]; outTeam: number | null; result: HandResult[] | null; matchWinner: number | null; endReason: string;
}
export type CAction = { type: 'draw' } | { type: 'pickup'; plans: Plan[] } | { type: 'meld'; plans: Plan[] } | { type: 'discard'; uid: string };
export type CResult = { ok: true; state: CState } | { ok: false; error: string };

export const teamOf = (n: number, seat: number): number => (n === 4 ? seat % 2 : seat);
export const handSize = (n: number): number => (n === 4 ? 11 : 15);
export const canastaCount = (melds: Meld[]): number => melds.filter((m) => m.cards.length >= 7).length;
export const canastasNeeded = (n: number): number => (n === 2 ? 2 : 1);
export const minMeld = (score: number): number => (score < 0 ? 15 : score < 1500 ? 50 : score < 3000 ? 90 : 120);

export function newMatch(n: 2 | 4, seed: number): CState { return newHand(n, 1, seed, [0, 0]); }
export function newHand(n: 2 | 4, round: number, seed: number, scores: number[]): CState {
  const stock = shuffle(deck108(), mulberry32(seed));
  const s: CState = { n, round, seed, hands: Array.from({ length: n }, () => []), stock, pile: [], frozen: false, melds: [[], []], red3: [[], []], turn: (round - 1) % n, phase: 'draw',
    scores: scores.slice(), startScores: scores.slice(), outTeam: null, result: null, matchWinner: null, endReason: '', version: 0 };
  for (let k = 0; k < handSize(n); k++) for (let p = 0; p < n; p++) s.hands[p].push(s.stock.pop()!);
  for (let p = 0; p < n; p++) layRed3(s, p);
  for (;;) { // the starting upcard
    const c = s.stock.pop()!; s.pile.push(c);
    if (isRed3(c)) { s.frozen = true; continue; }
    if (isWild(c) || isBlack3(c)) s.frozen = true;
    break;
  }
  s.hands.forEach(sortHand);
  return s;
}
export const nextHand = (s: CState): CState => newHand(s.n, s.round + 1, (s.seed * 1664525 + 1013904223) >>> 0, s.scores);

/** lay down red 3s and draw replacements until none are left in the hand */
function layRed3(s: CState, seat: number): void {
  const t = teamOf(s.n, seat);
  for (;;) {
    const i = s.hands[seat].findIndex(isRed3);
    if (i < 0) return;
    s.red3[t].push(s.hands[seat].splice(i, 1)[0]);
    const c = s.stock.pop(); if (c) s.hands[seat].push(c);
  }
}

export function viewFor(s: CState, seat: number): CView {
  return { seat, team: teamOf(s.n, seat), n: s.n, round: s.round, hand: s.hands[seat].slice(), handCounts: s.hands.map((h) => h.length), stockCount: s.stock.length, pile: s.pile.slice(), frozen: s.frozen,
    melds: s.melds.map((m) => m.map((x) => ({ rank: x.rank, cards: x.cards.slice() }))), red3: s.red3.map((r) => r.slice()), turn: s.turn, phase: s.phase, scores: s.scores.slice(), startScores: s.startScores.slice(),
    outTeam: s.outTeam, result: s.result, matchWinner: s.matchWinner, endReason: s.endReason };
}

/** everything the meld rules need: satisfied by both the full state (for the referee) and a seat's view (for the table UI and the computer player) */
export interface Ctx { n: 2 | 4; hand: CCard[]; myMelds: Meld[]; pile: CCard[]; frozen: boolean; minMeld: number }
export const ctxOf = (v: CView): Ctx => ({ n: v.n, hand: v.hand, myMelds: v.melds[v.team], pile: v.pile, frozen: v.frozen, minMeld: minMeld(v.startScores[v.team]) });
const ctxOfState = (s: CState, seat: number): Ctx => ({ n: s.n, hand: s.hands[seat], myMelds: s.melds[teamOf(s.n, seat)], pile: s.pile, frozen: s.frozen, minMeld: minMeld(s.startScores[teamOf(s.n, seat)]) });

type MeldOk = { ok: true; melds: Meld[]; hand: CCard[]; pts: number };
type Bad = { ok: false; error: string };
/** Try a list of meld plans. `top` is the discard-pile card that must go into the first plan (pickup). Does not look at the opening minimum. */
export function tryMelds(ctx: Ctx, plans: Plan[], top?: CCard): MeldOk | Bad {
  const hand = ctx.hand.slice();
  const melds: Meld[] = ctx.myMelds.map((m) => ({ rank: m.rank, cards: m.cards.slice() }));
  let pts = 0; let black3 = false;
  if (!plans.length) return { ok: false, error: 'Nothing to meld' };
  for (let i = 0; i < plans.length; i++) {
    const p = plans[i]; const cards: CCard[] = top && i === 0 ? [top] : [];
    for (const uid of p.uids) { const k = hand.findIndex((c) => c.uid === uid); if (k < 0) return { ok: false, error: 'That card is not in your hand' }; cards.push(hand.splice(k, 1)[0]); }
    if (p.rank === 3) {
      if (!cards.every(isBlack3) || cards.length < 3) return { ok: false, error: 'Black 3s can only go down as a set of three or more, when going out' };
      black3 = true; pts += cards.reduce((a, c) => a + cardPts(c), 0); continue;
    }
    if (!(p.rank === 1 || (p.rank >= 4 && p.rank <= 13))) return { ok: false, error: 'You cannot meld that rank' };
    if (!cards.every((c) => isWild(c) || c.rank === p.rank)) return { ok: false, error: 'A meld holds one rank (plus wild cards)' };
    let m = melds.find((x) => x.rank === p.rank);
    if (!m) { m = { rank: p.rank, cards: [] }; melds.push(m); }
    const before = m.cards.slice();
    m.cards.push(...cards);
    const wilds = m.cards.filter(isWild).length, nat = m.cards.length - wilds;
    if (m.cards.length < 3) return { ok: false, error: 'A meld needs at least three cards' };
    if (wilds > 3) return { ok: false, error: 'A meld can hold at most three wild cards' };
    if (nat <= wilds) return { ok: false, error: 'A meld needs more natural cards than wild cards' };
    if (before.length >= 7 && before.every((c) => !isWild(c)) && cards.some(isWild)) return { ok: false, error: 'A natural canasta stays natural: no wild cards' };
    pts += cards.reduce((a, c) => a + cardPts(c), 0);
  }
  if (black3 && hand.length > 1) return { ok: false, error: 'Black 3s only go down when you are going out' };
  const need = canastasNeeded(ctx.n);
  const left = hand.length + (top ? ctx.pile.length - 1 : 0); // a pickup also brings the rest of the pile into the hand
  if (left < 2 && canastaCount(melds) < need) return { ok: false, error: `You need ${need === 2 ? 'two canastas' : 'a canasta'} before you can go out` };
  return { ok: true, melds, hand, pts };
}
const openingCheck = (ctx: Ctx, pts: number): string | null => (ctx.myMelds.length === 0 && pts < ctx.minMeld ? `Your first meld must total at least ${ctx.minMeld} points (this one is ${pts})` : null);

/** may this pile be taken with these plans? (first plan must contain the top card's rank) */
export function tryPickup(ctx: Ctx, plans: Plan[]): MeldOk | Bad {
  const top = ctx.pile[ctx.pile.length - 1];
  if (!top) return { ok: false, error: 'The discard pile is empty' };
  if (isWild(top) || isBlack3(top)) return { ok: false, error: 'A wild card or black 3 on top blocks the pile' };
  if (!plans.length || plans[0].rank !== top.rank) return { ok: false, error: 'Use the top card in a meld of its rank' };
  const frozen = ctx.frozen || ctx.myMelds.length === 0;
  const first = plans[0].uids.map((u) => ctx.hand.find((c) => c.uid === u));
  if (first.some((c) => !c)) return { ok: false, error: 'That card is not in your hand' };
  const natPair = first.filter((c) => c && !isWild(c) && c.rank === top.rank).length >= 2;
  const canAdd = ctx.myMelds.some((m) => m.rank === top.rank);
  if (frozen && !natPair) return { ok: false, error: 'A frozen pile needs two natural cards of the top rank in your hand' };
  if (!frozen && !canAdd && first.length < 2) return { ok: false, error: 'You need at least two cards from your hand to start a meld with the top card' };
  const r = tryMelds(ctx, plans, top);
  if (!r.ok) return r;
  const open = openingCheck(ctx, r.pts); if (open) return { ok: false, error: open };
  return r;
}
/** could this hand take the pile at all? (used for the end-of-stock rule and by the computer player) */
export function canTakePile(ctx: Ctx): boolean { return minimalPickup(ctx) !== null; }
/** the smallest legal way to take the pile, if there is one */
export function minimalPickup(ctx: Ctx): Plan[] | null {
  const top = ctx.pile[ctx.pile.length - 1];
  if (!top || isWild(top) || isBlack3(top)) return null;
  const nat = ctx.hand.filter((c) => !isWild(c) && c.rank === top.rank), wild = ctx.hand.filter(isWild);
  const frozen = ctx.frozen || ctx.myMelds.length === 0;
  const tries: Plan[][] = [];
  if (nat.length >= 2) tries.push([{ rank: top.rank, uids: nat.slice(0, 2).map((c) => c.uid) }]);
  if (!frozen && ctx.myMelds.some((m) => m.rank === top.rank)) tries.push([{ rank: top.rank, uids: [] }]);
  if (!frozen && nat.length >= 1 && wild.length >= 1) tries.push([{ rank: top.rank, uids: [nat[0].uid, wild[0].uid] }]);
  return tries.find((pl) => tryPickup(ctx, pl).ok) ?? null;
}

function drawOne(s: CState, seat: number): boolean {
  const c = s.stock.pop(); if (!c) return false;
  s.hands[seat].push(c); layRed3(s, seat); return true;
}

export function apply(s: CState, seat: number, a: CAction): CResult {
  if (s.phase === 'ended') return { ok: false, error: 'The hand is over' };
  if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
  const t = teamOf(s.n, seat);
  const n: CState = { ...s, hands: s.hands.map((h) => h.slice()), stock: s.stock.slice(), pile: s.pile.slice(), melds: s.melds.map((m) => m.map((x) => ({ rank: x.rank, cards: x.cards.slice() }))), red3: s.red3.map((r) => r.slice()), version: s.version + 1 };
  if (a.type === 'draw') {
    if (s.phase !== 'draw') return { ok: false, error: 'You have already drawn' };
    if (!n.stock.length) {
      if (canTakePile(ctxOfState(s, seat))) return { ok: false, error: 'The stock is empty: take the discard pile' };
      return finishHand(n, null, 'The stock is empty');
    }
    const k = n.n === 2 ? 2 : 1;
    for (let i = 0; i < k; i++) if (!drawOne(n, seat)) break;
    n.hands[seat] = sortHand(n.hands[seat]); n.phase = 'play';
    return { ok: true, state: n };
  }
  if (a.type === 'pickup') {
    if (s.phase !== 'draw') return { ok: false, error: 'You have already drawn' };
    const r = tryPickup(ctxOfState(s, seat), a.plans);
    if (!r.ok) return r;
    const top = n.pile.pop()!; void top;
    n.melds[t] = r.melds; n.hands[seat] = r.hand.concat(n.pile); n.pile = []; n.frozen = false;
    layRed3(n, seat); n.hands[seat] = sortHand(n.hands[seat]); n.phase = 'play';
    if (!n.hands[seat].length) return finishHand(n, t, '');
    return { ok: true, state: n };
  }
  if (s.phase !== 'play') return { ok: false, error: 'Draw first' };
  if (a.type === 'meld') {
    const ctx = ctxOfState(s, seat);
    const r = tryMelds(ctx, a.plans);
    if (!r.ok) return r;
    const open = openingCheck(ctx, r.pts); if (open) return { ok: false, error: open };
    n.melds[t] = r.melds; n.hands[seat] = r.hand;
    if (!r.hand.length) return finishHand(n, t, '');
    return { ok: true, state: n };
  }
  // discard
  const i = n.hands[seat].findIndex((c) => c.uid === a.uid);
  if (i < 0) return { ok: false, error: 'That card is not in your hand' };
  if (n.hands[seat].length === 1 && canastaCount(n.melds[t]) < canastasNeeded(n.n)) return { ok: false, error: `You need ${n.n === 2 ? 'two canastas' : 'a canasta'} before you can go out` };
  const c = n.hands[seat].splice(i, 1)[0];
  n.pile.push(c); if (isWild(c)) n.frozen = true;
  if (!n.hands[seat].length) return finishHand(n, t, '');
  n.turn = (seat + 1) % n.n; n.phase = 'draw';
  // the stock has run out and the next player cannot take the pile: the hand is over
  if (!n.stock.length && !canTakePile(ctxOfState(n, n.turn))) return finishHand(n, null, 'The stock ran out');
  return { ok: true, state: n };
}

function finishHand(n: CState, outTeam: number | null, why: string): CResult {
  const res: HandResult[] = [0, 1].map((team) => {
    const melds = n.melds[team];
    const meldPts = melds.reduce((a, m) => a + m.cards.reduce((b, c) => b + cardPts(c), 0), 0);
    const canasta = melds.reduce((a, m) => a + (m.cards.length >= 7 ? (m.cards.some(isWild) ? 300 : 500) : 0), 0);
    const r3 = n.red3[team].length; const red3 = r3 === 4 ? 800 : r3 * 100;
    const hand = n.hands.reduce((a, h, seat) => a + (teamOf(n.n, seat) === team ? h.reduce((b, c) => b + cardPts(c), 0) : 0), 0);
    const out = outTeam === team ? 100 : 0;
    const signedRed = melds.length ? red3 : -red3;
    return { team, meldPts, canasta, red3: signedRed, out, hand, total: meldPts + canasta + signedRed + out - hand };
  });
  n.result = res; n.phase = 'ended'; n.outTeam = outTeam; n.endReason = why;
  n.scores = n.scores.map((x, i) => x + res[i].total);
  const top = Math.max(...n.scores);
  if (top >= TARGET && n.scores.filter((x) => x === top).length === 1) n.matchWinner = n.scores.indexOf(top);
  return { ok: true, state: n };
}
