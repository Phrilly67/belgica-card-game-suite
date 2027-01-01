// Cribbage scoring helpers: pure functions shared by engine, AI and tests. See docs/rules/cribbage.md.
import { Card } from '../../core/cards';

export const cribValue = (c: Card): number => Math.min(c.rank, 10);

export interface HandScore { total: number; fifteens: number; pairs: number; runs: number; flush: number; nobs: number }

function subsets<T>(a: T[]): T[][] {
  const out: T[][] = [];
  for (let m = 1; m < 1 << a.length; m++) out.push(a.filter((_, i) => m & (1 << i)));
  return out;
}
const isRun = (cs: Card[]): boolean => {
  const r = cs.map((c) => c.rank).sort((x, y) => x - y);
  for (let i = 1; i < r.length; i++) if (r[i] !== r[i - 1] + 1) return false;
  return true;
};

/** Score four hand cards with the starter. `crib`: only a five-card flush counts. */
export function scoreHand(hand: Card[], starter: Card, crib = false): HandScore {
  const all = [...hand, starter];
  const subs = subsets(all);
  const fifteens = subs.filter((s) => s.reduce((t, c) => t + cribValue(c), 0) === 15).length * 2;
  let pairs = 0;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) if (all[i].rank === all[j].rank) pairs += 2;
  let runs = 0;
  for (let size = 5; size >= 3 && !runs; size--) {
    const n = subs.filter((s) => s.length === size && isRun(s)).length;
    if (n) runs = n * size;
  }
  let flush = 0;
  if (hand.every((c) => c.suit === hand[0].suit)) { if (starter.suit === hand[0].suit) flush = 5; else if (!crib) flush = 4; }
  const nobs = hand.some((c) => c.rank === 11 && c.suit === starter.suit) ? 1 : 0;
  return { total: fifteens + pairs + runs + flush + nobs, fifteens, pairs, runs, flush, nobs };
}

export interface PegScore { total: number; fifteen: number; thirtyOne: number; pairs: number; run: number }
/** Points for the card just played; `stack` = cards since the count last restarted, ending with that card. */
export function pegScore(stack: Card[]): PegScore {
  const count = stack.reduce((t, c) => t + cribValue(c), 0);
  const fifteen = count === 15 ? 2 : 0, thirtyOne = count === 31 ? 2 : 0;
  let same = 1;
  for (let i = stack.length - 2; i >= 0 && stack[i].rank === stack[stack.length - 1].rank; i--) same++;
  const pairs = same === 2 ? 2 : same === 3 ? 6 : same === 4 ? 12 : 0;
  let run = 0;
  for (let k = Math.min(stack.length, 7); k >= 3 && !run; k--) {
    const tail = stack.slice(-k);
    const r = tail.map((c) => c.rank).sort((a, b) => a - b);
    if (r.every((x, i) => i === 0 || x === r[i - 1] + 1)) run = k;
  }
  return { total: fifteen + thirtyOne + pairs + run, fifteen, thirtyOne, pairs, run };
}
