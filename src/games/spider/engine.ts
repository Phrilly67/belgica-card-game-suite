// Spider rules engine: 104 cards, 10 columns, 1/2/4 suits. Pure, DOM-free.
import { Suit, SUITS, mulberry32, shuffle } from '../../core/cards';

export interface SCard { uid: string; id: string; suit: Suit; rank: number; up: boolean }
export interface SState { cols: SCard[][]; stock: SCard[]; done: number; moves: number; score: number; suits: 1 | 2 | 4; seed: number }
export type SResult = { ok: true; state: SState; completed: number } | { ok: false; error: string };

export const cloneState = (s: SState): SState => ({ ...s, cols: s.cols.map((c) => c.map((x) => ({ ...x }))), stock: s.stock.map((x) => ({ ...x })) });

export function newGame(seed: number, suits: 1 | 2 | 4 = 1): SState {
  const pool: SCard[] = [];
  const kinds: Suit[] = suits === 1 ? ['S'] : suits === 2 ? ['S', 'H'] : SUITS;
  const copies = 8 / kinds.length;
  let n = 0;
  for (const suit of kinds) for (let k = 0; k < copies; k++) for (let r = 1; r <= 13; r++) pool.push({ uid: `s${n++}`, id: `${r}${suit}`, suit, rank: r, up: false });
  const d = shuffle(pool, mulberry32(seed));
  const cols: SCard[][] = Array.from({ length: 10 }, () => []);
  for (let i = 0; i < 54; i++) cols[i % 10].push(d[i]);
  cols.forEach((c) => { c[c.length - 1].up = true; });
  return { cols, stock: d.slice(54), done: 0, moves: 0, score: 500, suits, seed };
}

/** Index in the column from which a run (same suit, descending, face up) can be lifted, or -1. */
export function runStart(col: SCard[], idx: number): boolean {
  if (idx < 0 || idx >= col.length || !col[idx].up) return false;
  for (let i = idx + 1; i < col.length; i++) if (col[i].suit !== col[i - 1].suit || col[i].rank !== col[i - 1].rank - 1) return false;
  return true;
}
export const canDrop = (col: SCard[], lead: SCard): boolean => !col.length || col[col.length - 1].rank === lead.rank + 1;

function sweep(s: SState, ci: number): number {
  const col = s.cols[ci];
  if (col.length < 13) return 0;
  const tail = col.slice(col.length - 13);
  if (!tail.every((c, i) => c.up && c.suit === tail[0].suit && c.rank === 13 - i)) return 0;
  col.splice(col.length - 13, 13);
  if (col.length) col[col.length - 1].up = true;
  s.done++; s.score += 100;
  return 1;
}

export function move(s: SState, from: number, idx: number, to: number): SResult {
  const col = s.cols[from];
  if (from === to) return { ok: false, error: 'Already there' };
  if (!runStart(col, idx)) return { ok: false, error: 'Only a run of one suit in order can move together' };
  if (!canDrop(s.cols[to], col[idx])) return { ok: false, error: 'Needs a card one rank higher (any suit)' };
  const n = cloneState(s);
  const run = n.cols[from].splice(idx, n.cols[from].length - idx);
  if (n.cols[from].length) n.cols[from][n.cols[from].length - 1].up = true;
  n.cols[to].push(...run);
  n.moves++; n.score = Math.max(0, n.score - 1);
  const completed = sweep(n, to);
  return { ok: true, state: n, completed };
}

export function deal(s: SState): SResult {
  if (!s.stock.length) return { ok: false, error: 'The stock is empty' };
  if (s.cols.some((c) => !c.length)) return { ok: false, error: 'Fill every empty column before dealing' };
  const n = cloneState(s);
  let completed = 0;
  for (let i = 0; i < 10; i++) { const c = n.stock.pop()!; c.up = true; n.cols[i].push(c); }
  for (let i = 0; i < 10; i++) completed += sweep(n, i);
  n.moves++;
  return { ok: true, state: n, completed };
}

export const isWon = (s: SState): boolean => s.done === 8;

export type SHint = { from: number; idx: number; to: number } | { deal: true } | null;
export function hint(s: SState): SHint {
  let best: { from: number; idx: number; to: number; sc: number } | null = null;
  s.cols.forEach((col, from) => {
    for (let idx = 0; idx < col.length; idx++) {
      if (!runStart(col, idx)) continue;
      s.cols.forEach((dst, to) => {
        if (to === from || !canDrop(dst, col[idx])) return;
        if (!dst.length && idx === 0) return; // moving a whole column to an empty one gains nothing
        let sc = 1;
        if (dst.length && dst[dst.length - 1].suit === col[idx].suit) sc += 10;
        if (idx > 0 && !col[idx - 1].up) sc += 6;
        if (idx === 0) sc += 5; // empties a column
        if (!dst.length) sc -= 4;
        if (idx > 0 && col[idx - 1].up && col[idx - 1].suit === col[idx].suit && col[idx - 1].rank === col[idx].rank + 1) sc -= 20; // would split a built run
        if (!best || sc > best.sc) best = { from, idx, to, sc };
      });
    }
  });
  if (best && (best as { sc: number }).sc > 0) { const b = best as { from: number; idx: number; to: number }; return { from: b.from, idx: b.idx, to: b.to }; }
  if (s.stock.length && s.cols.every((c) => c.length)) return { deal: true };
  return best ? { from: (best as { from: number }).from, idx: (best as { idx: number }).idx, to: (best as { to: number }).to } : null;
}
