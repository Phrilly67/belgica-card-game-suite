// President rules engine (3–7 players). Pure and DOM-free; see docs/rules/president.md.
import { Card, cardFromId, mulberry32, shuffle, standardDeck } from '../../core/cards';

export const MIN_PLAYERS = 3, MAX_PLAYERS = 7;
/** 3 is lowest, 2 is highest */
export const prank = (c: Card): number => (c.rank === 1 ? 14 : c.rank === 2 ? 15 : c.rank);
const sortHand = (h: Card[]): Card[] => h.sort((a, b) => prank(a) - prank(b) || 'CDHS'.indexOf(a.suit) - 'CDHS'.indexOf(b.suit));

export interface Table { count: number; rank: number; cards: Card[]; by: number }
export interface Give { from: number; to: number; count: number }
export interface PState {
  n: number; round: number; rounds: number; seed: number;
  hands: Card[][]; phase: 'exchange' | 'play' | 'ended';
  table: Table | null; passed: boolean[]; leader: number; turn: number; lastPlayer: number;
  out: number[]; /** seats in finishing order */
  gives: Give[]; /** what winners still have to hand back */
  /** who is in which place last round (for titles and exchange); null in round 1 */
  prevOrder: number[] | null;
  scores: number[]; roundPts: number[] | null; matchWinners: number[] | null; history: number[][]; version: number;
}
export interface PView {
  seat: number; n: number; round: number; rounds: number; hand: Card[]; phase: PState['phase']; table: Table | null; passed: boolean[]; leader: number; turn: number;
  out: number[]; gives: Give[]; handCounts: number[]; scores: number[]; roundPts: number[] | null; matchWinners: number[] | null; history: number[][]; prevOrder: number[] | null;
}
export type PAction = { type: 'play'; ids: string[] } | { type: 'pass' } | { type: 'give'; ids: string[] };
export type PResult = { ok: true; state: PState } | { ok: false; error: string };

export function titles(n: number): string[] {
  if (n === 3) return ['President', 'Citizen', 'Jester'];
  return ['President', 'Vice President', ...Array(n - 4).fill('Citizen') as string[], 'Vice Jester', 'Jester'];
}

export function newMatch(n: number, rounds: number, seed: number): PState {
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) throw new Error('President needs 3 to 7 players');
  return deal(n, 1, rounds, seed, null, Array(n).fill(0), []);
}
function deal(n: number, round: number, rounds: number, seed: number, prevOrder: number[] | null, scores: number[], history: number[][]): PState {
  const d = shuffle(standardDeck(), mulberry32(seed));
  const hands: Card[][] = Array.from({ length: n }, () => []);
  d.forEach((c, i) => hands[i % n].push(c));
  hands.forEach(sortHand);
  const s: PState = { n, round, rounds, seed, hands, phase: 'play', table: null, passed: Array(n).fill(false), leader: 0, turn: 0, lastPlayer: -1, out: [], gives: [],
    prevOrder, scores: scores.slice(), roundPts: null, matchWinners: null, history: history.map((h) => h.slice()), version: 0 };
  if (!prevOrder) { const who = hands.findIndex((h) => h.some((c) => c.id === '3C')); s.leader = s.turn = who; return s; }
  // exchange: the losers' best cards move up at once; the winners then choose what to give back
  const order = prevOrder, last = order[n - 1], pres = order[0];
  const big = n === 3 ? 1 : 2;
  const move = (from: number, to: number, k: number): void => {
    const best = s.hands[from].slice().sort((a, b) => prank(b) - prank(a)).slice(0, k);
    s.hands[from] = s.hands[from].filter((c) => !best.includes(c)); s.hands[to].push(...best);
  };
  move(last, pres, big); s.gives.push({ from: pres, to: last, count: big });
  if (n >= 4) { const vp = order[1], vj = order[n - 2]; move(vj, vp, 1); s.gives.push({ from: vp, to: vj, count: 1 }); }
  s.hands.forEach(sortHand);
  s.phase = 'exchange'; s.leader = s.turn = last;
  return s;
}
export function nextRound(s: PState): PState {
  return deal(s.n, s.round + 1, s.rounds, (s.seed * 1664525 + 1013904223) >>> 0, s.out.slice(), s.scores, s.history);
}

export function viewFor(s: PState, seat: number): PView {
  return { seat, n: s.n, round: s.round, rounds: s.rounds, hand: s.hands[seat].slice(), phase: s.phase, table: s.table, passed: s.passed.slice(), leader: s.leader, turn: s.turn, out: s.out.slice(),
    gives: s.gives.slice(), handCounts: s.hands.map((h) => h.length), scores: s.scores.slice(), roundPts: s.roundPts, matchWinners: s.matchWinners, history: s.history.map((h) => h.slice()), prevOrder: s.prevOrder };
}

const active = (s: PState, i: number): boolean => s.hands[i].length > 0 && !s.out.includes(i);
function nextActive(s: PState, from: number, skipPassed: boolean): number {
  for (let k = 1; k <= s.n; k++) { const i = (from + k) % s.n; if (active(s, i) && !(skipPassed && s.passed[i])) return i; }
  return -1;
}

/** Every set of cards this hand could play right now (same size and higher than the table, or any set when leading). */
export function legalSets(hand: Card[], table: Table | null): string[][] {
  const byRank = new Map<number, Card[]>();
  for (const c of hand) { const k = prank(c); byRank.set(k, [...(byRank.get(k) ?? []), c]); }
  const out: string[][] = [];
  for (const [rank, cs] of [...byRank.entries()].sort((a, b) => a[0] - b[0])) {
    if (table && rank <= table.rank) continue;
    const sizes = table ? [table.count] : [1, 2, 3, 4].filter((k) => k <= cs.length);
    for (const k of sizes) if (cs.length >= k) out.push(cs.slice(0, k).map((c) => c.id));
  }
  return out;
}
export function canPass(v: { table: Table | null }): boolean { return v.table !== null; }

export function apply(s: PState, seat: number, a: PAction): PResult {
  if (s.phase === 'ended') return { ok: false, error: 'The round is over' };
  if (s.phase === 'exchange') {
    if (a.type !== 'give') return { ok: false, error: 'Give your cards first' };
    const g = s.gives.find((x) => x.from === seat);
    if (!g) return { ok: false, error: 'You have nothing to give' };
    if (new Set(a.ids).size !== g.count || a.ids.length !== g.count || !a.ids.every((id) => s.hands[seat].some((c) => c.id === id))) return { ok: false, error: `Pick ${g.count} of your own card${g.count > 1 ? 's' : ''}` };
    const n: PState = { ...s, hands: s.hands.map((h) => h.slice()), gives: s.gives.filter((x) => x !== g), version: s.version + 1 };
    const cards = a.ids.map(cardFromId);
    n.hands[seat] = n.hands[seat].filter((c) => !a.ids.includes(c.id)); n.hands[g.to].push(...cards); n.hands.forEach(sortHand);
    if (!n.gives.length) { n.phase = 'play'; n.leader = n.turn = s.prevOrder![s.n - 1]; }
    return { ok: true, state: n };
  }
  if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
  const n: PState = { ...s, hands: s.hands.map((h) => h.slice()), passed: s.passed.slice(), out: s.out.slice(), version: s.version + 1 };
  if (a.type === 'pass') {
    if (!s.table) return { ok: false, error: 'The leader must play' };
    n.passed[seat] = true;
  } else if (a.type === 'play') {
    const cards = a.ids.map((id) => s.hands[seat].find((c) => c.id === id));
    if (!a.ids.length || new Set(a.ids).size !== a.ids.length || cards.some((c) => !c)) return { ok: false, error: 'Those cards are not in your hand' };
    const cs = cards as Card[];
    if (cs.length > 4 || !cs.every((c) => prank(c) === prank(cs[0]))) return { ok: false, error: 'Play cards of one rank' };
    if (s.table) {
      if (cs.length !== s.table.count) return { ok: false, error: `Play exactly ${s.table.count} card${s.table.count > 1 ? 's' : ''}, or pass` };
      if (prank(cs[0]) <= s.table.rank) return { ok: false, error: 'Play a higher rank, or pass' };
    }
    n.hands[seat] = n.hands[seat].filter((c) => !a.ids.includes(c.id));
    n.table = { count: cs.length, rank: prank(cs[0]), cards: cs, by: seat }; n.lastPlayer = seat;
    if (!n.hands[seat].length) n.out.push(seat);
  } else return { ok: false, error: 'Unknown action' };

  // who is still in
  const still = [...Array(n.n).keys()].filter((i) => n.hands[i].length > 0 && !n.out.includes(i));
  if (still.length <= 1) {
    if (still.length === 1) n.out.push(still[0]);
    n.phase = 'ended'; n.table = s.table && a.type === 'pass' ? s.table : n.table;
    n.roundPts = Array(n.n).fill(0); n.out.forEach((p, place) => { n.roundPts![p] = n.n - 1 - place; });
    n.scores = n.scores.map((x, i) => x + n.roundPts![i]); n.history = [...n.history, n.roundPts!.slice()];
    if (n.round >= n.rounds) { const top = Math.max(...n.scores); n.matchWinners = n.scores.flatMap((x, i) => (x === top ? [i] : [])); }
    return { ok: true, state: n };
  }
  // trick cleared? every other player still in has passed since the last play
  const others = still.filter((i) => i !== n.lastPlayer);
  if (n.table && others.every((i) => n.passed[i])) {
    n.leader = active(n, n.lastPlayer) ? n.lastPlayer : nextActiveOf(n, n.lastPlayer);
    n.table = null; n.passed = Array(n.n).fill(false); n.turn = n.leader;
  } else {
    n.turn = nextActive(n, seat, true);
  }
  return { ok: true, state: n };
}
function nextActiveOf(s: PState, from: number): number { return nextActive(s, from, false); }
