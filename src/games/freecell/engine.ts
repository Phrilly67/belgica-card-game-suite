// FreeCell rules engine: pure, DOM-free. 8 columns, 4 free cells, 4 foundations (SUITS order).
import { Card, SUITS, isRed, mulberry32, shuffle, standardDeck } from '../../core/cards';

export type Loc = { k: 'col' | 'cell' | 'found'; i: number };
export interface FState { cols: Card[][]; cells: (Card | null)[]; found: Card[][]; moves: number; seed: number }
export interface FMove { from: Loc; to: Loc; count: number }
export type FResult = { ok: true; state: FState } | { ok: false; error: string };

export const cloneState = (s: FState): FState => ({ cols: s.cols.map((c) => c.slice()), cells: s.cells.slice(), found: s.found.map((f) => f.slice()), moves: s.moves, seed: s.seed });

export function newGame(seed: number): FState {
  const d = shuffle(standardDeck(), mulberry32(seed));
  const cols: Card[][] = Array.from({ length: 8 }, () => []);
  d.forEach((c, i) => cols[i % 8].push(c));
  return { cols, cells: [null, null, null, null], found: [[], [], [], []], moves: 0, seed };
}

export const fits = (c: Card, onto: Card): boolean => c.rank === onto.rank - 1 && isRed(c.suit) !== isRed(onto.suit);
export const isSeq = (cs: Card[]): boolean => cs.every((c, i) => i === 0 || fits(c, cs[i - 1]));

export function maxMovable(s: FState, toEmptyCol: boolean): number {
  const free = s.cells.filter((c) => !c).length;
  const empty = s.cols.filter((c) => !c.length).length - (toEmptyCol ? 1 : 0);
  return (free + 1) * 2 ** Math.max(0, empty);
}

export function cardsAt(s: FState, from: Loc, count: number): Card[] | null {
  if (from.k === 'cell') { const c = s.cells[from.i]; return c && count === 1 ? [c] : null; }
  if (from.k === 'found') return null;
  const col = s.cols[from.i];
  if (!col || count < 1 || count > col.length) return null;
  const cs = col.slice(col.length - count);
  return isSeq(cs) ? cs : null;
}

export const foundIndex = (s: FState, c: Card): number => { const i = SUITS.indexOf(c.suit); return c.rank === s.found[i].length + 1 ? i : -1; };

export function apply(s: FState, m: FMove): FResult {
  const cs = cardsAt(s, m.from, m.count);
  if (!cs) return { ok: false, error: 'Those cards are not a descending run of alternating colours' };
  const { to } = m;
  if (to.k === 'found') {
    if (m.count !== 1) return { ok: false, error: 'One card at a time to the foundations' };
    if (foundIndex(s, cs[0]) !== to.i) return { ok: false, error: 'That card does not go there yet' };
  } else if (to.k === 'cell') {
    if (m.count !== 1) return { ok: false, error: 'A free cell holds one card' };
    if (s.cells[to.i]) return { ok: false, error: 'That free cell is taken' };
  } else {
    if (m.from.k === 'col' && m.from.i === to.i) return { ok: false, error: 'Already there' };
    const dest = s.cols[to.i];
    if (dest.length && !fits(cs[0], dest[dest.length - 1])) return { ok: false, error: 'Needs the next rank down, in the other colour' };
    if (m.count > maxMovable(s, dest.length === 0)) return { ok: false, error: `You can only move ${maxMovable(s, dest.length === 0)} cards with your free cells` };
  }
  const n = cloneState(s);
  if (m.from.k === 'cell') n.cells[m.from.i] = null; else n.cols[m.from.i].splice(n.cols[m.from.i].length - m.count, m.count);
  if (to.k === 'found') n.found[to.i].push(cs[0]); else if (to.k === 'cell') n.cells[to.i] = cs[0]; else n.cols[to.i].push(...cs);
  n.moves++;
  return { ok: true, state: n };
}

/** A card that can go up without ever hurting the player (the usual "safe" auto-play rule). */
export function nextAuto(s: FState): FMove | null {
  const tops: { c: Card; from: Loc }[] = [];
  s.cells.forEach((c, i) => c && tops.push({ c, from: { k: 'cell', i } }));
  s.cols.forEach((col, i) => col.length && tops.push({ c: col[col.length - 1], from: { k: 'col', i } }));
  for (const { c, from } of tops) {
    const fi = foundIndex(s, c);
    if (fi < 0) continue;
    const opp = SUITS.filter((x) => isRed(x) !== isRed(c.suit)).map((x) => s.found[SUITS.indexOf(x)].length);
    if (c.rank <= 2 || Math.min(...opp) >= c.rank - 1) return { from, to: { k: 'found', i: fi }, count: 1 };
  }
  return null;
}

export const isWon = (s: FState): boolean => s.found.every((f) => f.length === 13);

export function legalMoves(s: FState): FMove[] {
  const out: FMove[] = [];
  const srcs: { from: Loc; max: number }[] = [];
  s.cells.forEach((c, i) => c && srcs.push({ from: { k: 'cell', i }, max: 1 }));
  s.cols.forEach((col, i) => {
    let n = 0;
    for (let k = col.length - 1; k >= 0 && (k === col.length - 1 || fits(col[k + 1], col[k])); k--) n++;
    if (n) srcs.push({ from: { k: 'col', i }, max: n });
  });
  const freeCell = s.cells.findIndex((c) => !c);
  const emptyCol = s.cols.findIndex((c) => !c.length);
  for (const { from, max } of srcs) {
    for (let cnt = 1; cnt <= max; cnt++) {
      const tries: Loc[] = [];
      if (cnt === 1) { for (let i = 0; i < 4; i++) tries.push({ k: 'found', i }); if (freeCell >= 0 && from.k === 'col') tries.push({ k: 'cell', i: freeCell }); }
      s.cols.forEach((col, i) => { if (col.length) tries.push({ k: 'col', i }); });
      if (emptyCol >= 0) tries.push({ k: 'col', i: emptyCol });
      for (const to of tries) {
        if (from.k === 'col' && to.k === 'col' && s.cols[from.i].length === cnt && !s.cols[to.i].length) continue; // pointless shuffle
        if (apply(s, { from, to, count: cnt }).ok) out.push({ from, to, count: cnt });
      }
    }
  }
  return out;
}

const rank = (m: FMove): number => (m.to.k === 'found' ? 0 : m.to.k === 'col' && m.from.k === 'col' ? 1 : m.to.k === 'col' ? 2 : m.to.k === 'cell' ? 4 : 3);
export function hint(s: FState): FMove | null {
  const ms = legalMoves(s);
  if (!ms.length) return null;
  const score = (m: FMove): number => {
    let r = rank(m) * 10 - m.count;
    if (m.to.k === 'col' && !s.cols[m.to.i].length) r += 8; // use empty columns sparingly
    if (m.from.k === 'col' && m.to.k === 'col') { const col = s.cols[m.from.i]; if (col.length > m.count && !fits(col[col.length - m.count], col[col.length - m.count - 1])) r -= 6; } // uncovers a new card
    return r;
  };
  return ms.sort((a, b) => score(a) - score(b))[0];
}

/** Every column is already in descending order, so the rest is just moving cards up. */
export const canAutoFinish = (s: FState): boolean => s.cols.every((col) => col.every((c, i) => i === 0 || c.rank < col[i - 1].rank));
