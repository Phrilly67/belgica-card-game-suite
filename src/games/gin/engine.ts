// Gin Rummy rules engine (2 players). Pure, deterministic, JSON state, same host-authoritative shape as Rummy.
// Rules implemented (standard Gin Rummy): 10 cards each; draw one, then discard one; ace is LOW only;
// sets of 3–4 same rank, runs of 3+ in one suit; deadwood = unmatched cards (A=1, J/Q/K=10);
// knock with ≤10 deadwood; gin = 0 deadwood (+25); big gin = all 11 cards matched (+31, no discard);
// the defender lays off onto a knocker's melds (never against gin); undercut (defender ≤ knocker) = +25 to the defender;
// stock down to 2 cards ends the hand with no score. You may not discard the card you just took from the discard pile.
import { Card, cardPoints, mulberry32, shuffle, standardDeck } from '../../core/cards';

export const KNOCK_MAX = 10;
export const GIN_BONUS = 25;
export const BIG_GIN_BONUS = 31;
export const UNDERCUT_BONUS = 25;

export interface Analysis { melds: Card[][]; deadwood: Card[]; points: number }

/** Best way to split a hand into melds (minimum deadwood). Exhaustive, but tiny: ≤11 cards. */
export function analyze(hand: Card[]): Analysis {
  const n = hand.length;
  const cand: number[] = [];
  // sets
  for (let r = 1; r <= 13; r++) {
    const idx = hand.map((c, i) => (c.rank === r ? i : -1)).filter((i) => i >= 0);
    if (idx.length >= 3) {
      cand.push(idx.reduce((m, i) => m | (1 << i), 0));
      if (idx.length === 4) for (let skip = 0; skip < 4; skip++) cand.push(idx.filter((_, k) => k !== skip).reduce((m, i) => m | (1 << i), 0));
    }
  }
  // runs (ace low)
  for (const s of ['S', 'H', 'D', 'C']) {
    const byRank = new Map<number, number>();
    hand.forEach((c, i) => { if (c.suit === s) byRank.set(c.rank, i); });
    for (let a = 1; a <= 11; a++) {
      for (let b = a + 2; b <= 13; b++) {
        let ok = true, m = 0;
        for (let r = a; r <= b; r++) { const i = byRank.get(r); if (i === undefined) { ok = false; break; } m |= 1 << i; }
        if (ok) cand.push(m);
      }
    }
  }
  const value = (m: number): number => { let v = 0; for (let i = 0; i < n; i++) if (m & (1 << i)) v += cardPoints(hand[i]); return v; };
  let best = 0, bestSel: number[] = [];
  const dfs = (from: number, used: number, sel: number[], got: number): void => {
    if (got > best) { best = got; bestSel = sel.slice(); }
    for (let k = from; k < cand.length; k++) {
      if (cand[k] & used) continue;
      sel.push(cand[k]);
      dfs(k + 1, used | cand[k], sel, got + value(cand[k]));
      sel.pop();
    }
  };
  dfs(0, 0, [], 0);
  const melds = bestSel.map((m) => hand.filter((_, i) => m & (1 << i)).sort((a, b) => a.rank - b.rank));
  const inMeld = new Set(melds.flat().map((c) => c.id));
  const deadwood = hand.filter((c) => !inMeld.has(c.id)).sort((a, b) => a.rank - b.rank);
  return { melds, deadwood, points: deadwood.reduce((a, c) => a + cardPoints(c), 0) };
}

export const deadwoodOf = (hand: Card[]): number => analyze(hand).points;

export type GinKind = 'knock' | 'gin' | 'bigGin' | 'undercut' | 'draw';
export interface GinResult {
  kind: GinKind;
  knocker: number | null;
  winner: number | null; // who scores this hand
  points: number;
  /** each seat's melds / deadwood at the showdown; the defender's already reflect lay-offs */
  melds: Card[][][];
  deadwood: Card[][];
  laidOff: Card[]; // defender's cards added to the knocker's melds
}

export type GinPhase = 'draw' | 'play' | 'ended';
export interface GinState {
  version: number;
  seed: number;
  round: number;
  hands: Card[][];
  stock: Card[];
  discard: Card[];
  turn: number;
  dealer: number;
  phase: GinPhase;
  drawnFromDiscard: string | null;
  result: GinResult | null;
  scores: number[];
  target: number;
  matchWinner: number | null;
}

export type GinAction =
  | { t: 'drawStock' }
  | { t: 'drawDiscard' }
  | { t: 'discard'; id: string }
  | { t: 'knock'; id: string } // discard this card and end the hand (gin if deadwood is 0)
  | { t: 'bigGin' }; // all 11 cards matched: show without discarding
export type GResult = { ok: true; state: GinState } | { ok: false; error: string };

export function newHand(seed: number, round = 1, dealer = 1, scores = [0, 0], target = 100): GinState {
  const deck = shuffle(standardDeck(), mulberry32(seed));
  const hands: Card[][] = [[], []];
  for (let i = 0; i < 10; i++) for (let p = 0; p < 2; p++) hands[p].push(deck.pop()!);
  return {
    version: 0, seed, round, hands, discard: [deck.pop()!], stock: deck,
    turn: (dealer + 1) % 2, dealer, phase: 'draw', drawnFromDiscard: null,
    result: null, scores: scores.slice(), target, matchWinner: null
  };
}
export const nextHand = (s: GinState): GinState =>
  newHand((s.seed * 1664525 + 1013904223) >>> 0, s.round + 1, (s.dealer + 1) % 2, s.scores, s.target);

/** Can `c` be added to this meld (set or run)? */
export function extendsMeld(meld: Card[], c: Card): boolean {
  if (meld.some((m) => m.id === c.id)) return false;
  const isSet = meld.every((m) => m.rank === meld[0].rank);
  if (isSet) return meld.length < 4 && c.rank === meld[0].rank;
  if (c.suit !== meld[0].suit) return false;
  const ranks = meld.map((m) => m.rank);
  return c.rank === Math.min(...ranks) - 1 || c.rank === Math.max(...ranks) + 1;
}

function finish(s: GinState, res: GinResult): void {
  s.phase = 'ended';
  s.result = res;
  if (res.winner !== null) {
    s.scores[res.winner] += res.points;
    if (s.scores[res.winner] >= s.target) s.matchWinner = res.winner;
  }
}

function showdown(s: GinState, knocker: number, kind: 'knock' | 'gin' | 'bigGin'): void {
  const defender = 1 - knocker;
  const k = analyze(s.hands[knocker]);
  const d = analyze(s.hands[defender]);
  const melds: Card[][][] = [[], []];
  const dead: Card[][] = [[], []];
  melds[knocker] = k.melds.map((m) => m.slice());
  dead[knocker] = k.deadwood;
  melds[defender] = d.melds.map((m) => m.slice());
  let defDead = d.deadwood.slice();
  const laid: Card[] = [];
  if (kind === 'knock') {
    // the defender dumps deadwood onto the knocker's melds, highest first, as far as it fits
    let moved = true;
    while (moved) {
      moved = false;
      for (const c of defDead.slice().sort((a, b) => cardPoints(b) - cardPoints(a))) {
        const m = melds[knocker].find((mm) => extendsMeld(mm, c));
        if (m) {
          m.push(c); m.sort((a, b) => a.rank - b.rank);
          defDead = defDead.filter((x) => x.id !== c.id); laid.push(c); moved = true; break;
        }
      }
    }
  }
  dead[defender] = defDead;
  const kp = k.points, dp = defDead.reduce((a, c) => a + cardPoints(c), 0);
  let res: GinResult;
  if (kind === 'gin') res = { kind, knocker, winner: knocker, points: dp + GIN_BONUS, melds, deadwood: dead, laidOff: laid };
  else if (kind === 'bigGin') res = { kind, knocker, winner: knocker, points: dp + BIG_GIN_BONUS, melds, deadwood: dead, laidOff: laid };
  else if (kp < dp) res = { kind, knocker, winner: knocker, points: dp - kp, melds, deadwood: dead, laidOff: laid };
  else res = { kind: 'undercut', knocker, winner: defender, points: kp - dp + UNDERCUT_BONUS, melds, deadwood: dead, laidOff: laid };
  finish(s, res);
}

export function applyAction(state: GinState, seat: number, a: GinAction, expectedVersion?: number): GResult {
  if (expectedVersion !== undefined && expectedVersion !== state.version) return { ok: false, error: 'Stale or duplicate action' };
  if (state.phase === 'ended') return { ok: false, error: 'Hand is over' };
  if (seat !== state.turn) return { ok: false, error: 'Not your turn' };
  const s = structuredClone(state);
  const hand = s.hands[seat];
  switch (a.t) {
    case 'drawStock':
      if (s.phase !== 'draw') return { ok: false, error: 'You already drew' };
      if (s.stock.length <= 2) {
        finish(s, { kind: 'draw', knocker: null, winner: null, points: 0, melds: [[], []], deadwood: [[], []], laidOff: [] });
        break;
      }
      hand.push(s.stock.pop()!); s.phase = 'play'; s.drawnFromDiscard = null;
      break;
    case 'drawDiscard': {
      if (s.phase !== 'draw') return { ok: false, error: 'You already drew' };
      const c = s.discard.pop();
      if (!c) return { ok: false, error: 'Discard pile is empty' };
      hand.push(c); s.phase = 'play'; s.drawnFromDiscard = c.id;
      break;
    }
    case 'discard': {
      if (s.phase !== 'play') return { ok: false, error: 'Draw first' };
      const i = hand.findIndex((c) => c.id === a.id);
      if (i < 0) return { ok: false, error: 'Card not in your hand' };
      if (a.id === s.drawnFromDiscard) return { ok: false, error: 'You cannot discard the card you just took' };
      s.discard.push(hand.splice(i, 1)[0]);
      s.turn = 1 - s.turn; s.phase = 'draw'; s.drawnFromDiscard = null;
      break;
    }
    case 'knock': {
      if (s.phase !== 'play') return { ok: false, error: 'Draw first' };
      const i = hand.findIndex((c) => c.id === a.id);
      if (i < 0) return { ok: false, error: 'Card not in your hand' };
      if (a.id === s.drawnFromDiscard) return { ok: false, error: 'You cannot discard the card you just took' };
      const rest = hand.filter((c) => c.id !== a.id);
      const dw = deadwoodOf(rest);
      if (dw > KNOCK_MAX) return { ok: false, error: `You can knock with ${KNOCK_MAX} or less deadwood (you would have ${dw})` };
      s.discard.push(hand.splice(i, 1)[0]);
      showdown(s, seat, dw === 0 ? 'gin' : 'knock');
      break;
    }
    case 'bigGin': {
      if (s.phase !== 'play' || hand.length !== 11) return { ok: false, error: 'Big gin needs all 11 cards matched' };
      if (deadwoodOf(hand) !== 0) return { ok: false, error: 'Not every card is in a meld' };
      showdown(s, seat, 'bigGin');
      break;
    }
  }
  s.version++;
  return { ok: true, state: s };
}

// ---------- information hiding ----------
export interface GinView {
  version: number; round: number; me: number; hand: Card[]; oppCount: number; stockCount: number; discard: Card[];
  turn: number; phase: GinPhase; drawnFromDiscard: string | null; scores: number[]; target: number; matchWinner: number | null;
  result: GinResult | null; revealed: Card[][] | null;
}
export function viewFor(s: GinState, seat: number): GinView {
  return {
    version: s.version, round: s.round, me: seat, hand: s.hands[seat].slice(), oppCount: s.hands[1 - seat].length,
    stockCount: s.stock.length, discard: s.discard.slice(), turn: s.turn, phase: s.phase,
    drawnFromDiscard: s.turn === seat ? s.drawnFromDiscard : null, scores: s.scores.slice(), target: s.target,
    matchWinner: s.matchWinner, result: s.result ? structuredClone(s.result) : null,
    revealed: s.phase === 'ended' && s.result?.kind !== 'draw' ? s.hands.map((h) => h.slice()) : null
  };
}

// ---------- computer player (sees only its own GinView) ----------
export type GinLevel = 'easy' | 'normal' | 'hard';
export function chooseAction(v: GinView, level: GinLevel = 'normal'): GinAction {
  if (v.phase === 'draw') {
    const top = v.discard[v.discard.length - 1];
    if (!top) return { t: 'drawStock' };
    const base = deadwoodOf(v.hand);
    // taking the upcard is right when it lowers deadwood by enough after the best discard
    let bestWith = Infinity;
    const withTop = [...v.hand, top];
    for (const c of withTop) if (c.id !== top.id) bestWith = Math.min(bestWith, deadwoodOf(withTop.filter((x) => x.id !== c.id)));
    const gain = base - bestWith;
    const need = level === 'easy' ? 4 : level === 'normal' ? 2 : 1;
    return gain >= need ? { t: 'drawDiscard' } : { t: 'drawStock' };
  }
  if (v.hand.length === 11 && deadwoodOf(v.hand) === 0) return { t: 'bigGin' };
  let bestId = '', bestDw = Infinity, bestPts = -1;
  for (const c of v.hand) {
    if (c.id === v.drawnFromDiscard) continue;
    const dw = deadwoodOf(v.hand.filter((x) => x.id !== c.id));
    const pts = cardPoints(c);
    if (dw < bestDw || (dw === bestDw && pts > bestPts)) { bestDw = dw; bestId = c.id; bestPts = pts; }
  }
  const knockAt = level === 'easy' ? 4 : level === 'normal' ? 7 : 10;
  const early = v.stockCount > 30 && level !== 'easy';
  if (bestDw === 0 || (bestDw <= KNOCK_MAX && bestDw <= knockAt && !(early && bestDw > 3))) return { t: 'knock', id: bestId };
  return { t: 'discard', id: bestId };
}
