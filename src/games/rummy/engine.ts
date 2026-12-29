// Rummy rules engine (M1: classic 52-card Rummy, 2–4 players). Pure, deterministic, JSON state.
// The engine is host-authoritative: hidden information never leaves it except through viewFor().
import { Card, cardPoints, mulberry32, shuffle, standardDeck } from '../../core/cards';

export type MeldKind = 'set' | 'run';
export interface Meld {
  id: number;
  kind: MeldKind;
  cards: Card[]; // runs are stored in order (ace may be high at the end)
  owner: number;
}
export type Phase = 'draw' | 'play' | 'ended';

export interface RummyState {
  version: number; // increments on every accepted action → duplicate/stale action protection
  seed: number;
  round: number;
  players: number;
  hands: Card[][];
  stock: Card[]; // top = last
  discard: Card[]; // top = last, fully visible to everyone
  melds: Meld[];
  nextMeldId: number;
  turn: number;
  dealer: number;
  phase: Phase;
  drawnFromDiscard: string | null;
  winner: number | null; // null while playing, or after a stalemate
  roundPoints: number[]; // points won this round (valid when phase === 'ended')
  scores: number[];
  target: number;
  matchWinner: number | null;
}

export type RummyAction =
  | { t: 'drawStock' }
  | { t: 'drawDiscard' }
  | { t: 'meld'; ids: string[] }
  | { t: 'layoff'; id: string; meldId: number }
  | { t: 'discard'; id: string };

export type RResult = { ok: true; state: RummyState } | { ok: false; error: string };

export const handSize = (players: number): number => (players === 2 ? 10 : 7);

export function newRound(
  players: number,
  seed: number,
  round = 1,
  dealer = players - 1,
  scores?: number[],
  target = 100
): RummyState {
  if (players < 2 || players > 4) throw new Error('Rummy supports 2–4 players');
  const deck = shuffle(standardDeck(), mulberry32(seed));
  const n = handSize(players);
  const hands: Card[][] = Array.from({ length: players }, () => []);
  for (let i = 0; i < n; i++) for (let p = 0; p < players; p++) hands[p].push(deck.pop()!);
  const discard = [deck.pop()!];
  return {
    version: 0,
    seed,
    round,
    players,
    hands,
    stock: deck,
    discard,
    melds: [],
    nextMeldId: 1,
    turn: (dealer + 1) % players,
    dealer,
    phase: 'draw',
    drawnFromDiscard: null,
    winner: null,
    roundPoints: Array(players).fill(0),
    scores: scores ? scores.slice() : Array(players).fill(0),
    target,
    matchWinner: null
  };
}

// ---------- meld validation ----------

const rankVal = (c: Card, aceHigh: boolean): number => (c.rank === 1 && aceHigh ? 14 : c.rank);

/** Returns the run in play order, or null. Ace may be low (A-2-3) or high (Q-K-A); no wrap-around. */
export function orderRun(cards: Card[]): Card[] | null {
  if (cards.length < 3 || cards.length > 13) return null;
  const suit = cards[0].suit;
  if (!cards.every((c) => c.suit === suit)) return null;
  for (const high of [false, true]) {
    const s = cards.slice().sort((a, b) => rankVal(a, high) - rankVal(b, high));
    let ok = true;
    for (let i = 1; i < s.length; i++) if (rankVal(s[i], high) - rankVal(s[i - 1], high) !== 1) ok = false;
    if (ok) return s;
  }
  return null;
}

export function isSet(cards: Card[]): boolean {
  if (cards.length < 3 || cards.length > 4) return false;
  const r = cards[0].rank;
  const suits = new Set(cards.map((c) => c.suit));
  return cards.every((c) => c.rank === r) && suits.size === cards.length;
}

export function classify(cards: Card[]): { kind: MeldKind; cards: Card[] } | null {
  if (isSet(cards)) return { kind: 'set', cards: cards.slice().sort((a, b) => a.suit.localeCompare(b.suit)) };
  const run = orderRun(cards);
  return run ? { kind: 'run', cards: run } : null;
}

export function canLayOff(meld: Meld, card: Card): boolean {
  const c = classify([...meld.cards, card]);
  return !!c && c.kind === meld.kind;
}

/** Order in which `cards` can all be added to `meld` one by one, or null if some can't. */
export function layOffOrder(meld: Meld, cards: Card[]): Card[] | null {
  let cur: Meld = { ...meld, cards: meld.cards.slice() };
  const left = cards.slice();
  const out: Card[] = [];
  while (left.length) {
    const i = left.findIndex((c) => canLayOff(cur, c));
    if (i < 0) return null;
    const c = left.splice(i, 1)[0];
    const r = classify([...cur.cards, c])!;
    cur = { ...cur, cards: r.cards };
    out.push(c);
  }
  return out;
}

// ---------- state transitions ----------

function endRound(s: RummyState, winner: number | null): void {
  s.phase = 'ended';
  s.winner = winner;
  s.roundPoints = Array(s.players).fill(0);
  if (winner !== null) {
    let pts = 0;
    s.hands.forEach((h, i) => {
      if (i !== winner) pts += h.reduce((a, c) => a + cardPoints(c), 0);
    });
    s.roundPoints[winner] = pts;
    s.scores[winner] += pts;
    if (s.scores[winner] >= s.target) s.matchWinner = winner;
  }
}

export function applyAction(state: RummyState, seat: number, a: RummyAction, expectedVersion?: number): RResult {
  if (expectedVersion !== undefined && expectedVersion !== state.version)
    return { ok: false, error: 'Stale or duplicate action' };
  if (state.phase === 'ended') return { ok: false, error: 'Round is over' };
  if (seat !== state.turn) return { ok: false, error: 'Not your turn' };
  const s = structuredClone(state);
  const hand = s.hands[seat];

  switch (a.t) {
    case 'drawStock': {
      if (s.phase !== 'draw') return { ok: false, error: 'You already drew' };
      if (s.stock.length === 0) {
        if (s.discard.length < 2) {
          endRound(s, null); // nothing left to draw: stalemate
          s.version++;
          return { ok: true, state: s };
        }
        const top = s.discard.pop()!;
        s.stock = shuffle(s.discard, mulberry32((s.seed ^ Math.imul(s.version + 1, 2654435761)) >>> 0));
        s.discard = [top];
      }
      hand.push(s.stock.pop()!);
      s.phase = 'play';
      s.drawnFromDiscard = null;
      break;
    }
    case 'drawDiscard': {
      if (s.phase !== 'draw') return { ok: false, error: 'You already drew' };
      const c = s.discard.pop();
      if (!c) return { ok: false, error: 'Discard pile is empty' };
      hand.push(c);
      s.phase = 'play';
      s.drawnFromDiscard = c.id;
      break;
    }
    case 'meld': {
      if (s.phase !== 'play') return { ok: false, error: 'Draw first' };
      if (new Set(a.ids).size !== a.ids.length) return { ok: false, error: 'Duplicate cards' };
      const cards = a.ids.map((id) => hand.find((c) => c.id === id));
      if (cards.some((c) => !c)) return { ok: false, error: 'Card not in your hand' };
      const m = classify(cards as Card[]);
      if (!m) return { ok: false, error: 'Not a valid set or run' };
      s.hands[seat] = hand.filter((c) => !a.ids.includes(c.id));
      s.melds.push({ id: s.nextMeldId++, kind: m.kind, cards: m.cards, owner: seat });
      break;
    }
    case 'layoff': {
      if (s.phase !== 'play') return { ok: false, error: 'Draw first' };
      const card = hand.find((c) => c.id === a.id);
      if (!card) return { ok: false, error: 'Card not in your hand' };
      const meld = s.melds.find((m) => m.id === a.meldId);
      if (!meld) return { ok: false, error: 'No such meld' };
      const c = classify([...meld.cards, card]);
      if (!c || c.kind !== meld.kind) return { ok: false, error: 'Card does not fit that meld' };
      meld.cards = c.cards;
      s.hands[seat] = hand.filter((x) => x.id !== a.id);
      break;
    }
    case 'discard': {
      if (s.phase !== 'play') return { ok: false, error: 'Draw first' };
      const idx = hand.findIndex((c) => c.id === a.id);
      if (idx < 0) return { ok: false, error: 'Card not in your hand' };
      if (a.id === s.drawnFromDiscard && hand.length > 1)
        return { ok: false, error: 'You cannot discard the card you just took' };
      s.discard.push(hand.splice(idx, 1)[0]);
      if (hand.length === 0) {
        endRound(s, seat);
      } else {
        s.turn = (s.turn + 1) % s.players;
        s.phase = 'draw';
        s.drawnFromDiscard = null;
      }
      s.version++;
      return { ok: true, state: s };
    }
  }
  if (s.hands[seat].length === 0) endRound(s, seat); // went out by melding everything
  s.version++;
  return { ok: true, state: s };
}

/** Start the next round of a match (rotates dealer, keeps scores). */
export function nextRound(s: RummyState): RummyState {
  return newRound(s.players, (s.seed * 1664525 + 1013904223) >>> 0, s.round + 1, (s.dealer + 1) % s.players, s.scores, s.target);
}

// ---------- information hiding ----------

export interface RummyView {
  version: number;
  round: number;
  players: number;
  me: number;
  hand: Card[];
  handCounts: number[];
  stockCount: number;
  discard: Card[];
  melds: Meld[];
  turn: number;
  phase: Phase;
  drawnFromDiscard: string | null;
  winner: number | null;
  roundPoints: number[];
  scores: number[];
  target: number;
  matchWinner: number | null;
  /** Only populated once the round has ended (everyone shows their hand). */
  revealed: Card[][] | null;
}

/** The ONLY thing a seat (human or AI) is allowed to see. Never leak other hands or stock order. */
export function viewFor(s: RummyState, seat: number): RummyView {
  return {
    version: s.version,
    round: s.round,
    players: s.players,
    me: seat,
    hand: s.hands[seat].slice(),
    handCounts: s.hands.map((h) => h.length),
    stockCount: s.stock.length,
    discard: s.discard.slice(),
    melds: structuredClone(s.melds),
    turn: s.turn,
    phase: s.phase,
    drawnFromDiscard: s.turn === seat ? s.drawnFromDiscard : null,
    winner: s.winner,
    roundPoints: s.roundPoints.slice(),
    scores: s.scores.slice(),
    target: s.target,
    matchWinner: s.matchWinner,
    revealed: s.phase === 'ended' ? s.hands.map((h) => h.slice()) : null
  };
}
