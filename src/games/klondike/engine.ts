// Klondike Solitaire rules engine. Pure functions, no DOM. State is plain JSON.
import { Card, SUITS, Suit, isRed, mulberry32, shuffle, standardDeck } from '../../core/cards';

export interface TCard {
  c: Card;
  up: boolean;
}

export interface KState {
  seed: number;
  drawCount: 1 | 3;
  stock: Card[]; // face-down; top = last element
  waste: Card[]; // face-up; top = last element
  foundations: Card[][]; // index = SUITS order (S,H,D,C)
  tableau: TCard[][]; // 7 columns, bottom → top
  moves: number;
  score: number;
  recycles: number;
}

export type Loc =
  | { k: 'waste' }
  | { k: 'found'; i: number }
  | { k: 'tab'; i: number };

export type KAction = { t: 'draw' } | { t: 'move'; from: Loc; to: Loc; count: number };

export type KResult = { ok: true; state: KState } | { ok: false; error: string };

export function newGame(seed: number, drawCount: 1 | 3 = 1): KState {
  const deck = shuffle(standardDeck(), mulberry32(seed));
  const tableau: TCard[][] = [];
  let p = 0;
  for (let col = 0; col < 7; col++) {
    const pile: TCard[] = [];
    for (let r = 0; r <= col; r++) pile.push({ c: deck[p++], up: r === col });
    tableau.push(pile);
  }
  return {
    seed,
    drawCount,
    stock: deck.slice(p),
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    moves: 0,
    score: 0,
    recycles: 0
  };
}

const clone = (s: KState): KState => structuredClone(s);
const suitIndex = (s: Suit): number => SUITS.indexOf(s);

export function canGoToFoundation(s: KState, card: Card): boolean {
  const f = s.foundations[suitIndex(card.suit)];
  return f.length === card.rank - 1;
}

export function canGoToTableau(s: KState, card: Card, col: number): boolean {
  const pile = s.tableau[col];
  if (pile.length === 0) return card.rank === 13;
  const top = pile[pile.length - 1];
  return top.up && isRed(top.c.suit) !== isRed(card.suit) && top.c.rank === card.rank + 1;
}

/** Cards that a move from `from` with `count` would pick up (bottom-most first), or null if not pickable. */
export function pickUp(s: KState, from: Loc, count: number): Card[] | null {
  if (from.k === 'waste') {
    return count === 1 && s.waste.length ? [s.waste[s.waste.length - 1]] : null;
  }
  if (from.k === 'found') {
    const f = s.foundations[from.i];
    return count === 1 && f.length ? [f[f.length - 1]] : null;
  }
  const pile = s.tableau[from.i];
  if (count < 1 || count > pile.length) return null;
  const run = pile.slice(pile.length - count);
  if (!run.every((t) => t.up)) return null;
  for (let i = 1; i < run.length; i++) {
    const a = run[i - 1].c;
    const b = run[i].c;
    if (isRed(a.suit) === isRed(b.suit) || a.rank !== b.rank + 1) return null;
  }
  return run.map((t) => t.c);
}

export function apply(s: KState, a: KAction): KResult {
  if (a.t === 'draw') {
    const n = clone(s);
    if (n.stock.length === 0) {
      if (n.waste.length === 0) return { ok: false, error: 'Nothing to draw' };
      n.stock = n.waste.reverse();
      n.waste = [];
      n.recycles++;
      if (n.drawCount === 1) n.score = Math.max(0, n.score - 100);
      else if (n.recycles > 3) n.score = Math.max(0, n.score - 20);
    } else {
      for (let i = 0; i < n.drawCount && n.stock.length; i++) n.waste.push(n.stock.pop()!);
    }
    n.moves++;
    return { ok: true, state: n };
  }

  const { from, to, count } = a;
  const cards = pickUp(s, from, count);
  if (!cards) return { ok: false, error: 'Cannot pick those cards up' };
  if (to.k === 'waste') return { ok: false, error: 'Cannot place on the waste' };
  const lead = cards[0];

  if (to.k === 'found') {
    if (count !== 1) return { ok: false, error: 'One card at a time to a foundation' };
    if (to.i !== suitIndex(lead.suit) || !canGoToFoundation(s, lead))
      return { ok: false, error: 'Not playable on that foundation' };
  } else {
    if (from.k === 'tab' && from.i === to.i) return { ok: false, error: 'Same column' };
    if (!canGoToTableau(s, lead, to.i)) return { ok: false, error: 'Not playable on that column' };
  }

  const n = clone(s);
  // remove from source
  if (from.k === 'waste') n.waste.pop();
  else if (from.k === 'found') n.foundations[from.i].pop();
  else n.tableau[from.i].splice(n.tableau[from.i].length - count, count);
  // add to destination
  if (to.k === 'found') n.foundations[to.i].push(lead);
  else n.tableau[to.i].push(...cards.map((c) => ({ c, up: true })));

  // scoring (Microsoft-style standard scoring)
  if (to.k === 'found') n.score += from.k === 'found' ? 0 : 10;
  else if (from.k === 'waste') n.score += 5;
  else if (from.k === 'found') n.score = Math.max(0, n.score - 15);
  // flip newly exposed tableau card
  if (from.k === 'tab') {
    const pile = n.tableau[from.i];
    if (pile.length && !pile[pile.length - 1].up) {
      pile[pile.length - 1].up = true;
      n.score += 5;
    }
  }
  n.moves++;
  return { ok: true, state: n };
}

export const isWon = (s: KState): boolean => s.foundations.every((f) => f.length === 13);

/** All tableau cards face-up and stock/waste empty ⇒ the game can be finished automatically. */
export function canAutoComplete(s: KState): boolean {
  return (
    !isWon(s) && s.stock.length === 0 && s.waste.length === 0 && s.tableau.every((p) => p.every((t) => t.up))
  );
}

export interface LegalMove {
  from: Loc;
  to: Loc;
  count: number;
}

export function legalMoves(s: KState): LegalMove[] {
  const out: LegalMove[] = [];
  const sources: { from: Loc; maxCount: number }[] = [];
  if (s.waste.length) sources.push({ from: { k: 'waste' }, maxCount: 1 });
  s.tableau.forEach((p, i) => {
    let run = 0;
    for (let j = p.length - 1; j >= 0 && p[j].up; j--) {
      if (j < p.length - 1) {
        const a = p[j].c;
        const b = p[j + 1].c;
        if (isRed(a.suit) === isRed(b.suit) || a.rank !== b.rank + 1) break;
      }
      run++;
    }
    if (run) sources.push({ from: { k: 'tab', i }, maxCount: run });
  });
  s.foundations.forEach((f, i) => {
    if (f.length) sources.push({ from: { k: 'found', i }, maxCount: 1 });
  });
  for (const src of sources) {
    for (let count = 1; count <= src.maxCount; count++) {
      const cards = pickUp(s, src.from, count);
      if (!cards) continue;
      const lead = cards[0];
      if (count === 1 && canGoToFoundation(s, lead) && src.from.k !== 'found')
        out.push({ from: src.from, to: { k: 'found', i: suitIndex(lead.suit) }, count });
      for (let col = 0; col < 7; col++) {
        if (src.from.k === 'tab' && src.from.i === col) continue;
        if (!canGoToTableau(s, lead, col)) continue;
        // pointless: moving a whole run that already starts a column onto another empty column
        if (src.from.k === 'tab' && count === s.tableau[src.from.i].length && lead.rank === 13) continue;
        out.push({ from: src.from, to: { k: 'tab', i: col }, count });
      }
    }
  }
  return out;
}

/** Best single move for the Hint button, or null if only drawing remains. */
export function hint(s: KState): LegalMove | { draw: true } | null {
  const moves = legalMoves(s);
  const score = (m: LegalMove): number => {
    if (m.to.k === 'found') return 100;
    if (m.from.k === 'tab') {
      const pile = s.tableau[m.from.i];
      const below = pile[pile.length - m.count - 1];
      if (below && !below.up) return 80 + m.count;
      if (!below) return 10; // empties a column
    }
    if (m.from.k === 'waste') return 50;
    if (m.from.k === 'found') return -10;
    return 5;
  };
  moves.sort((a, b) => score(b) - score(a));
  if (moves.length && score(moves[0]) > 0) return moves[0];
  if (s.stock.length || s.waste.length) return { draw: true };
  return moves[0] ?? null;
}

/** Fastest-to-click default for a tap: foundation first, else first legal tableau move. */
export function bestTapMove(s: KState, from: Loc, count = 1): LegalMove | null {
  const moves = legalMoves(s).filter(
    (m) => m.from.k === from.k && (m.from as { i?: number }).i === (from as { i?: number }).i && m.count === count
  );
  return moves.find((m) => m.to.k === 'found') ?? moves.find((m) => m.to.k === 'tab') ?? null;
}

/** Next foundation move for auto-complete (any card that is next in its suit). */
export function nextAutoMove(s: KState): LegalMove | null {
  for (let i = 0; i < 7; i++) {
    const p = s.tableau[i];
    if (!p.length) continue;
    const c = p[p.length - 1].c;
    if (p[p.length - 1].up && canGoToFoundation(s, c))
      return { from: { k: 'tab', i }, to: { k: 'found', i: suitIndex(c.suit) }, count: 1 };
  }
  if (s.waste.length) {
    const c = s.waste[s.waste.length - 1];
    if (canGoToFoundation(s, c)) return { from: { k: 'waste' }, to: { k: 'found', i: suitIndex(c.suit) }, count: 1 };
  }
  return null;
}

/** Undo/redo history wrapper (kept outside the pure engine state). */
export class KlondikeGame {
  state: KState;
  private past: KState[] = [];
  constructor(seed: number, drawCount: 1 | 3 = 1) {
    this.state = newGame(seed, drawCount);
  }
  do(a: KAction): KResult {
    const r = apply(this.state, a);
    if (r.ok) {
      this.past.push(this.state);
      if (this.past.length > 500) this.past.shift();
      this.state = r.state;
    }
    return r;
  }
  undo(): boolean {
    const p = this.past.pop();
    if (!p) return false;
    // undo costs 15 points in classic scoring, never below zero
    this.state = { ...p, score: Math.max(0, p.score - 15), moves: this.state.moves };
    return true;
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  static restore(state: KState): KlondikeGame {
    const g = new KlondikeGame(state.seed, state.drawCount);
    g.state = state;
    return g;
  }
}
