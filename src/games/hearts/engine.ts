// Hearts rules engine (4 players, seats clockwise: 0 you, 1 west, 2 north, 3 east). Pure, DOM-free.
import { Card, cardFromId, mulberry32, shuffle, standardDeck } from '../../core/cards';

export interface Trick { seat: number; card: Card }
export type PassDir = 0 | 1 | 2 | 3; // left, right, across, hold
export interface HState {
  round: number; seed: number; hands: Card[][]; phase: 'pass' | 'play' | 'ended'; passDir: PassDir; passed: (string[] | null)[];
  trick: Trick[]; leader: number; turn: number; broken: boolean; taken: Card[][]; played: string[]; tricksDone: number;
  scores: number[]; target: number; roundPts: number[] | null; moon: number | null; matchWinner: number | null; version: number;
}
export interface HView {
  seat: number; hand: Card[]; phase: HState['phase']; passDir: PassDir; trick: Trick[]; turn: number; leader: number; broken: boolean; tricksDone: number;
  played: string[]; taken: Card[][]; scores: number[]; round: number; target: number; handCounts: number[]; passed: boolean; roundPts: number[] | null; moon: number | null; matchWinner: number | null;
}
export type HResult = { ok: true; state: HState } | { ok: false; error: string };

export const hr = (c: Card): number => (c.rank === 1 ? 14 : c.rank); // ace high
export const isQS = (c: Card): boolean => c.id === '12S';
export const points = (c: Card): number => (c.suit === 'H' ? 1 : isQS(c) ? 13 : 0);
const sortHand = (h: Card[]): Card[] => h.sort((a, b) => 'CDSH'.indexOf(a.suit) - 'CDSH'.indexOf(b.suit) || hr(a) - hr(b));

export function newRound(seed: number, round: number, scores: number[] = [0, 0, 0, 0], target = 100): HState {
  const d = shuffle(standardDeck(), mulberry32(seed));
  const hands = [0, 1, 2, 3].map((p) => sortHand(d.slice(p * 13, p * 13 + 13)));
  const passDir = ((round - 1) % 4) as PassDir;
  const s: HState = { round, seed, hands, phase: passDir === 3 ? 'play' : 'pass', passDir, passed: [null, null, null, null], trick: [], leader: 0, turn: 0, broken: false,
    taken: [[], [], [], []], played: [], tricksDone: 0, scores: scores.slice(), target, roundPts: null, moon: null, matchWinner: null, version: 0 };
  if (s.phase === 'play') startPlay(s);
  return s;
}
function startPlay(s: HState): void {
  const who = s.hands.findIndex((h) => h.some((c) => c.id === '2C'));
  s.leader = s.turn = who;
}
export const nextRound = (s: HState): HState => newRound((s.seed * 1664525 + 1013904223) >>> 0, s.round + 1, s.scores, s.target);

export function viewFor(s: HState, seat: number): HView {
  return { seat, hand: s.hands[seat].slice(), phase: s.phase, passDir: s.passDir, trick: s.trick.slice(), turn: s.turn, leader: s.leader, broken: s.broken, tricksDone: s.tricksDone,
    played: s.played.slice(), taken: s.taken.map((t) => t.slice()), scores: s.scores.slice(), round: s.round, target: s.target, handCounts: s.hands.map((h) => h.length),
    passed: s.passed[seat] !== null, roundPts: s.roundPts, moon: s.moon, matchWinner: s.matchWinner };
}

export function legalPlays(v: { hand: Card[]; trick: Trick[]; tricksDone: number; broken: boolean }): Card[] {
  const { hand, trick } = v;
  if (!trick.length) {
    if (v.tricksDone === 0) return hand.filter((c) => c.id === '2C');
    const nonH = hand.filter((c) => c.suit !== 'H');
    return v.broken || !nonH.length ? hand.slice() : nonH;
  }
  const lead = trick[0].card.suit;
  const follow = hand.filter((c) => c.suit === lead);
  if (follow.length) return follow;
  if (v.tricksDone === 0) { const safe = hand.filter((c) => points(c) === 0); if (safe.length) return safe; }
  return hand.slice();
}

/** Why a card may not be played right now (null if it may): used by remote seats, which cannot run the engine on hidden hands. */
export function illegalReason(v: { hand: Card[]; trick: Trick[]; tricksDone: number; broken: boolean }, card: Card): string | null {
  if (legalPlays(v).some((c) => c.id === card.id)) return null;
  if (!v.trick.length) return v.tricksDone === 0 ? 'The 2 of clubs leads the first trick' : 'Hearts have not been broken yet';
  return v.trick[0].card.suit !== card.suit && v.hand.some((c) => c.suit === v.trick[0].card.suit) ? 'You must follow suit' : 'No hearts or the Queen of spades on the first trick';
}

export function applyPass(s: HState, seat: number, ids: string[]): HResult {
  if (s.phase !== 'pass') return { ok: false, error: 'Not passing now' };
  if (s.passed[seat]) return { ok: false, error: 'Already passed' };
  if (new Set(ids).size !== 3 || !ids.every((id) => s.hands[seat].some((c) => c.id === id))) return { ok: false, error: 'Pick three of your own cards' };
  const n: HState = { ...s, passed: s.passed.slice(), hands: s.hands.map((h) => h.slice()), version: s.version + 1 };
  n.passed[seat] = ids.slice();
  if (n.passed.every(Boolean)) {
    const off = [1, 3, 2][s.passDir];
    const out = n.passed.map((p, i) => ({ to: (i + off) % 4, ids: p! }));
    for (const { ids: pids, to } of out) { void to; void pids; }
    for (let i = 0; i < 4; i++) n.hands[i] = n.hands[i].filter((c) => !n.passed[i]!.includes(c.id));
    for (const { to, ids: pids } of out) n.hands[to].push(...pids.map(cardFromId));
    n.hands.forEach(sortHand);
    n.phase = 'play';
    startPlay(n);
  }
  return { ok: true, state: n };
}

export function trickWinner(trick: Trick[]): number {
  const lead = trick[0].card.suit;
  return trick.filter((t) => t.card.suit === lead).sort((a, b) => hr(b.card) - hr(a.card))[0].seat;
}

export function applyPlay(s: HState, seat: number, id: string): HResult {
  if (s.phase !== 'play') return { ok: false, error: 'Not playing now' };
  if (s.turn !== seat) return { ok: false, error: 'Not your turn' };
  const card = s.hands[seat].find((c) => c.id === id);
  if (!card) return { ok: false, error: 'You do not hold that card' };
  const legal = legalPlays({ hand: s.hands[seat], trick: s.trick, tricksDone: s.tricksDone, broken: s.broken });
  if (!legal.some((c) => c.id === id)) {
    const why = !s.trick.length ? (s.tricksDone === 0 ? 'The 2 of clubs leads the first trick' : 'Hearts have not been broken yet')
      : s.trick[0].card.suit !== card.suit && s.hands[seat].some((c) => c.suit === s.trick[0].card.suit) ? 'You must follow suit' : 'No hearts or the Queen of spades on the first trick';
    return { ok: false, error: why };
  }
  const n: HState = { ...s, hands: s.hands.map((h) => h.slice()), trick: s.trick.slice(), taken: s.taken.map((t) => t.slice()), played: [...s.played, id], scores: s.scores.slice(), version: s.version + 1 };
  n.hands[seat] = n.hands[seat].filter((c) => c.id !== id);
  n.trick.push({ seat, card });
  if (card.suit === 'H') n.broken = true;
  if (n.trick.length < 4) { n.turn = (seat + 1) % 4; return { ok: true, state: n }; }
  const w = trickWinner(n.trick);
  n.taken[w].push(...n.trick.map((t) => t.card));
  n.trick = []; n.tricksDone++; n.leader = n.turn = w;
  if (n.tricksDone === 13) finishRound(n);
  return { ok: true, state: n };
}

function finishRound(n: HState): void {
  const pts = n.taken.map((t) => t.reduce((a, c) => a + points(c), 0));
  const moon = pts.findIndex((p) => p === 26);
  n.moon = moon >= 0 ? moon : null;
  n.roundPts = moon >= 0 ? pts.map((_, i) => (i === moon ? 0 : 26)) : pts;
  n.scores = n.scores.map((x, i) => x + n.roundPts![i]);
  n.phase = 'ended';
  if (n.scores.some((x) => x >= n.target)) { const low = Math.min(...n.scores); n.matchWinner = n.scores.indexOf(low); }
}

// ---------- computer players: work ONLY from a HView ----------
export function choosePass(v: HView): string[] {
  const spades = v.hand.filter((c) => c.suit === 'S').length;
  const hearts = v.hand.filter((c) => c.suit === 'H');
  const score = (c: Card): number => {
    let r = hr(c);
    if (isQS(c)) return spades < 5 ? 120 : 20; // keep it only when well protected
    if (c.suit === 'S' && hr(c) >= 13 && spades < 5) r += 60;
    if (c.suit === 'H') r += hr(c) >= 11 ? 40 : hearts.length >= 5 ? -6 : 8;
    const len = v.hand.filter((x) => x.suit === c.suit).length;
    if (len <= 2 && c.suit !== 'H') r += 14; // make a void
    return r;
  };
  return v.hand.slice().sort((a, b) => score(b) - score(a)).slice(0, 3).map((c) => c.id);
}

export function choosePlay(v: HView): string {
  const legal = legalPlays(v);
  if (legal.length === 1) return legal[0].id;
  const hasQS = v.hand.some(isQS), qsOut = v.played.includes('12S');
  const spades = v.hand.filter((c) => c.suit === 'S');
  if (!v.trick.length) {
    const sc = (c: Card): number => {
      let r = hr(c) + (c.suit === 'H' ? 9 : 0);
      if (c.suit === 'S' && !qsOut) r += hasQS || spades.some((x) => hr(x) >= 13) ? 40 : -8; // low spades flush the queen out
      return r;
    };
    return legal.slice().sort((a, b) => sc(a) - sc(b))[0].id;
  }
  const lead = v.trick[0].card.suit;
  const follow = legal.filter((c) => c.suit === lead);
  const inTrick = v.trick.reduce((a, t) => a + points(t.card), 0);
  if (follow.length) {
    const wRank = Math.max(...v.trick.filter((t) => t.card.suit === lead).map((t) => hr(t.card)));
    const last = v.trick.length === 3;
    if (lead === 'S' && hasQS && wRank > 12 && follow.some(isQS)) return '12S';
    const pool = follow.filter((c) => !isQS(c));
    const use = pool.length ? pool : follow;
    if (last && inTrick === 0) return use.slice().sort((a, b) => hr(b) - hr(a))[0].id;
    const under = use.filter((c) => hr(c) < wRank).sort((a, b) => hr(b) - hr(a));
    if (under.length) return under[0].id;
    return use.slice().sort((a, b) => hr(a) - hr(b))[0].id;
  }
  const dump = legal.slice();
  const q = dump.find(isQS); if (q) return q.id;
  const bigSp = dump.filter((c) => c.suit === 'S' && hr(c) >= 13 && !qsOut).sort((a, b) => hr(b) - hr(a))[0]; if (bigSp) return bigSp.id;
  const hearts = dump.filter((c) => c.suit === 'H').sort((a, b) => hr(b) - hr(a)); if (hearts.length) return hearts[0].id;
  return dump.sort((a, b) => hr(b) - hr(a))[0].id;
}
