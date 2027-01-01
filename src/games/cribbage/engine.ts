// Cribbage rules engine (2–4 players). Pure and DOM-free; see docs/rules/cribbage.md.
import { Card, mulberry32, shuffle, standardDeck } from '../../core/cards';
import { HandScore, cribValue, pegScore, scoreHand } from './score';

export const TARGET = 121;
const sortHand = (h: Card[]): Card[] => h.sort((a, b) => a.rank - b.rank || 'CDHS'.indexOf(a.suit) - 'CDHS'.indexOf(b.suit));
export const teamOf = (n: number, seat: number): number => (n === 4 ? seat % 2 : seat);
export const teamCount = (n: number): number => (n === 4 ? 2 : n);
export const discardCount = (n: number): number => (n === 2 ? 2 : 1);

export interface ShowEntry { seat: number; what: 'hand' | 'crib'; cards: Card[]; score: HandScore; team: number }
export interface PegEvent { seat: number; text: string; pts: number }
export interface CState {
  n: number; seed: number; target: number; deal: number; dealer: number;
  hands: Card[][]; kept: Card[][]; crib: Card[]; starter: Card | null;
  phase: 'discard' | 'peg' | 'show' | 'ended';
  turn: number; stack: { seat: number; card: Card }[]; count: number; lastPlayer: number;
  scores: number[]; winner: number | null; show: ShowEntry[] | null; events: PegEvent[]; version: number;
}
export interface CView {
  seat: number; n: number; deal: number; dealer: number; hand: Card[]; handCounts: number[]; cribCount: number; starter: Card | null;
  phase: CState['phase']; turn: number; stack: { seat: number; card: Card }[]; count: number; played: Card[][];
  discarded: boolean[]; scores: number[]; target: number; winner: number | null; show: ShowEntry[] | null; events: PegEvent[]; team: number;
}
export type CAction = { type: 'discard'; ids: string[] } | { type: 'play'; id: string };
export type CResult = { ok: true; state: CState } | { ok: false; error: string };

export function newMatch(n: number, target: number, seed: number): CState {
  if (n < 2 || n > 4) throw new Error('Cribbage needs 2 to 4 players');
  return newDeal(n, target, 1, seed, seed % n, Array(teamCount(n)).fill(0));
}
function newDeal(n: number, target: number, deal: number, seed: number, dealer: number, scores: number[]): CState {
  const d = shuffle(standardDeck(), mulberry32(seed));
  const per = n === 2 ? 6 : 5;
  const hands: Card[][] = Array.from({ length: n }, (_, i) => d.slice(i * per, (i + 1) * per));
  let used = n * per; const crib: Card[] = [];
  if (n === 3) crib.push(d[used++]);
  hands.forEach(sortHand);
  return { n, seed, target, deal, dealer, hands, kept: hands.map(() => []), crib, starter: d[used] ?? null, phase: 'discard', turn: -1, stack: [], count: 0, lastPlayer: -1,
    scores: scores.slice(), winner: null, show: null, events: [], version: 0 };
}
export const nextDeal = (s: CState): CState => newDeal(s.n, s.target, s.deal + 1, (s.seed * 1664525 + 1013904223) >>> 0, (s.dealer + 1) % s.n, s.scores);

const clone = (s: CState): CState => ({ ...s, hands: s.hands.map((h) => h.slice()), kept: s.kept.map((h) => h.slice()), crib: s.crib.slice(), stack: s.stack.slice(), scores: s.scores.slice(), events: s.events.slice(), version: s.version + 1 });
const playedBy = (s: CState, seat: number): Card[] => s.stack.filter((p) => p.seat === seat).map((p) => p.card);

export function viewFor(s: CState, seat: number): CView {
  const played: Card[][] = Array.from({ length: s.n }, (_, i) => allPlayed(s, i));
  return { seat, n: s.n, deal: s.deal, dealer: s.dealer, hand: s.hands[seat].slice(), handCounts: s.hands.map((h) => h.length), cribCount: s.crib.length,
    starter: s.phase === 'discard' ? null : s.starter, phase: s.phase, turn: s.turn, stack: s.stack.slice(), count: s.count, played,
    discarded: s.kept.map((k) => k.length > 0),
    scores: s.scores.slice(), target: s.target, winner: s.winner, show: s.show, events: s.events.slice(-6), team: teamOf(s.n, seat) };
}
/** every card a seat has played in this deal's play phase (pile in front of them, stays visible until the show) */
function allPlayed(s: CState, seat: number): Card[] {
  if (s.phase === 'discard') return [];
  const hand = new Set(s.hands[seat].map((c) => c.id));
  return s.kept[seat].filter((c) => !hand.has(c.id));
}

function addPoints(s: CState, seat: number, pts: number, text: string): void {
  if (pts <= 0 || s.winner !== null) return;
  const t = teamOf(s.n, seat);
  s.scores[t] += pts; s.events.push({ seat, text, pts });
  if (s.scores[t] >= s.target) { s.scores[t] = Math.min(s.scores[t], s.target); s.winner = t; s.phase = 'ended'; }
}

export function apply(s: CState, seat: number, a: CAction): CResult {
  if (s.phase === 'ended' || s.phase === 'show') return { ok: false, error: 'This deal is over' };
  if (a.type === 'discard') {
    if (s.phase !== 'discard') return { ok: false, error: 'The discarding is over' };
    const need = discardCount(s.n);
    if (s.kept[seat].length) return { ok: false, error: 'You have already discarded' };
    if (a.ids.length !== need || new Set(a.ids).size !== need) return { ok: false, error: `Put exactly ${need} card${need > 1 ? 's' : ''} in the crib` };
    const n = clone(s);
    for (const id of a.ids) { const i = n.hands[seat].findIndex((c) => c.id === id); if (i < 0) return { ok: false, error: 'That card is not in your hand' }; n.crib.push(n.hands[seat].splice(i, 1)[0]); }
    n.kept[seat] = n.hands[seat].map((c) => ({ ...c }));
    if (n.kept.every((k) => k.length === 4)) startPlay(n);
    return { ok: true, state: n };
  }
  if (s.phase !== 'peg') return { ok: false, error: 'Discard to the crib first' };
  if (seat !== s.turn) return { ok: false, error: 'Not your turn' };
  const i = s.hands[seat].findIndex((c) => c.id === a.id);
  if (i < 0) return { ok: false, error: 'That card is not in your hand' };
  if (s.count + cribValue(s.hands[seat][i]) > 31) return { ok: false, error: 'That would take the count over 31' };
  const n = clone(s);
  const card = n.hands[seat].splice(i, 1)[0];
  n.stack.push({ seat, card }); n.count += cribValue(card); n.lastPlayer = seat;
  const ps = pegScore(n.stack.map((p) => p.card));
  const parts = [ps.fifteen && 'fifteen', ps.thirtyOne && 'thirty-one', ps.pairs && (ps.pairs === 2 ? 'pair' : ps.pairs === 6 ? 'three of a kind' : 'four of a kind'), ps.run && `run of ${ps.run}`].filter(Boolean).join(' + ');
  addPoints(n, seat, ps.total, parts);
  if (n.winner !== null) return { ok: true, state: n };
  advance(n, seat);
  return { ok: true, state: n };
}

function startPlay(n: CState): void {
  n.phase = 'peg'; n.events = [];
  if (n.starter && n.starter.rank === 11) addPoints(n, n.dealer, 2, 'his heels');
  if (n.winner !== null) return;
  n.turn = (n.dealer + 1) % n.n; n.stack = []; n.count = 0; n.lastPlayer = -1;
  n.turn = firstAble(n, n.turn) ?? n.turn;
}
const canPlay = (n: CState, seat: number): boolean => n.hands[seat].some((c) => n.count + cribValue(c) <= 31);
/** first seat from `from` (inclusive), clockwise, that can play on the current count */
function firstAble(n: CState, from: number): number | null {
  for (let k = 0; k < n.n; k++) { const q = (from + k) % n.n; if (canPlay(n, q)) return q; }
  return null;
}
function advance(n: CState, after: number): void {
  if (n.count === 31) { n.stack = []; n.count = 0; }
  else {
    const nxt = firstAble(n, (after + 1) % n.n);
    if (nxt !== null) { n.turn = nxt; return; }
    addPoints(n, n.lastPlayer, 1, 'go'); if (n.winner !== null) return;
    n.stack = []; n.count = 0;
  }
  // a fresh count: the next player with any card leads; nobody left → the show
  if (n.hands.every((h) => h.length === 0)) { startShow(n); return; }
  for (let k = 1; k <= n.n; k++) { const q = (n.lastPlayer + k) % n.n; if (n.hands[q].length) { n.turn = q; return; } }
  startShow(n);
}
function startShow(n: CState): void {
  const starter = n.starter!; const log: ShowEntry[] = [];
  for (let k = 1; k <= n.n; k++) {
    const q = (n.dealer + k) % n.n; const sc = scoreHand(n.kept[q], starter);
    log.push({ seat: q, what: 'hand', cards: n.kept[q].map((c) => ({ ...c })), score: sc, team: teamOf(n.n, q) });
  }
  log.push({ seat: n.dealer, what: 'crib', cards: n.crib.map((c) => ({ ...c })), score: scoreHand(n.crib, starter, true), team: teamOf(n.n, n.dealer) });
  n.phase = 'show'; n.turn = -1;
  const shown: ShowEntry[] = [];
  for (const e of log) {
    shown.push(e);
    addPoints(n, e.seat, e.score.total, e.what === 'crib' ? 'crib' : 'hand');
    if (n.winner !== null) break;
  }
  n.show = shown; // after a win the rest of the show is not needed
}
export const isEnded = (s: CState): boolean => s.phase === 'show' || s.phase === 'ended';
export { playedBy };
