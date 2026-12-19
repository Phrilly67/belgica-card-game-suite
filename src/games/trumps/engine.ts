// Trumps: a four-player partnership trick-taking game (seats clockwise: 0 you, 1 west, 2 north = your partner, 3 east). Pure, DOM-free.
// DRAFT RULES (awaiting Philip's review):
//  * 13 cards each, 13 tricks. The CALLER (rotates every hand: you, west, north, east…) looks at their hand and names the trump suit, then leads.
//  * Follow the suit led if you can. If you cannot, you MAY play a trump (or discard anything). A trick goes to the highest trump, else the highest card of the suit led. Ace is high.
//  * Teams: seats 0+2 against 1+3. A team that takes 7+ tricks scores (tricks - 6). If the calling team fails, the other team also gets +1.
import { Card, Suit, mulberry32, shuffle, standardDeck } from '../../core/cards';

export interface Trick { seat: number; card: Card }
export interface TState {
  round: number; seed: number; hands: Card[][]; phase: 'call' | 'play' | 'ended'; caller: number; trump: Suit | null;
  trick: Trick[]; leader: number; turn: number; taken: Card[][]; played: string[]; tricksDone: number;
  scores: [number, number]; target: number; result: TResult | null; matchWinner: 0 | 1 | null; version: number;
}
export interface TResult { callerTeam: 0 | 1; tricks: [number, number]; made: boolean; pts: [number, number] }
export interface TView {
  seat: number; hand: Card[]; phase: TState['phase']; caller: number; trump: Suit | null; trick: Trick[]; turn: number; leader: number; tricksDone: number;
  played: string[]; taken: Card[][]; scores: [number, number]; round: number; target: number; handCounts: number[]; result: TResult | null; matchWinner: 0 | 1 | null;
}
export type TRes = { ok: true; state: TState } | { ok: false; error: string };

export const tr = (c: Card): number => (c.rank === 1 ? 14 : c.rank); // ace high
export const teamOf = (seat: number): 0 | 1 => (seat % 2) as 0 | 1;
const sortHand = (h: Card[]): Card[] => h.sort((a, b) => 'CDSH'.indexOf(a.suit) - 'CDSH'.indexOf(b.suit) || tr(a) - tr(b));

export function newRound(seed: number, round: number, scores: [number, number] = [0, 0], target = 10): TState {
  const d = shuffle(standardDeck(), mulberry32(seed));
  const hands = [0, 1, 2, 3].map((p) => sortHand(d.slice(p * 13, p * 13 + 13)));
  const caller = (round - 1) % 4;
  return { round, seed, hands, phase: 'call', caller, trump: null, trick: [], leader: caller, turn: caller, taken: [[], [], [], []], played: [], tricksDone: 0,
    scores: [scores[0], scores[1]], target, result: null, matchWinner: null, version: 0 };
}
export const nextRound = (s: TState): TState => newRound((s.seed * 1664525 + 1013904223) >>> 0, s.round + 1, s.scores, s.target);

export function viewFor(s: TState, seat: number): TView {
  return { seat, hand: s.hands[seat].slice(), phase: s.phase, caller: s.caller, trump: s.trump, trick: s.trick.slice(), turn: s.turn, leader: s.leader, tricksDone: s.tricksDone,
    played: s.played.slice(), taken: s.taken.map((t) => t.slice()), scores: [s.scores[0], s.scores[1]], round: s.round, target: s.target, handCounts: s.hands.map((h) => h.length),
    result: s.result, matchWinner: s.matchWinner };
}

/** Follow suit if you can; if you cannot, anything goes (including a trump). */
export function legalPlays(v: { hand: Card[]; trick: Trick[] }): Card[] {
  if (!v.trick.length) return v.hand.slice();
  const lead = v.trick[0].card.suit;
  const follow = v.hand.filter((c) => c.suit === lead);
  return follow.length ? follow : v.hand.slice();
}

export function trickWinner(trick: Trick[], trump: Suit | null): number {
  const lead = trick[0].card.suit;
  const trumps = trump ? trick.filter((t) => t.card.suit === trump) : [];
  const pool = trumps.length ? trumps : trick.filter((t) => t.card.suit === lead);
  return pool.slice().sort((a, b) => tr(b.card) - tr(a.card))[0].seat;
}

export function applyCall(s: TState, seat: number, suit: Suit): TRes {
  if (s.phase !== 'call') return { ok: false, error: 'Trumps are already chosen' };
  if (seat !== s.caller) return { ok: false, error: 'Not your call' };
  return { ok: true, state: { ...s, trump: suit, phase: 'play', turn: s.caller, leader: s.caller, version: s.version + 1 } };
}

export function applyPlay(s: TState, seat: number, id: string): TRes {
  if (s.phase !== 'play') return { ok: false, error: 'Not playing now' };
  if (s.turn !== seat) return { ok: false, error: 'Not your turn' };
  const card = s.hands[seat].find((c) => c.id === id);
  if (!card) return { ok: false, error: 'You do not hold that card' };
  if (!legalPlays({ hand: s.hands[seat], trick: s.trick }).some((c) => c.id === id)) return { ok: false, error: 'You must follow suit' };
  const n: TState = { ...s, hands: s.hands.map((h) => h.slice()), trick: s.trick.slice(), taken: s.taken.map((t) => t.slice()), played: [...s.played, id], version: s.version + 1 };
  n.hands[seat] = n.hands[seat].filter((c) => c.id !== id);
  n.trick.push({ seat, card });
  if (n.trick.length < 4) { n.turn = (seat + 1) % 4; return { ok: true, state: n }; }
  const w = trickWinner(n.trick, n.trump);
  n.taken[w].push(...n.trick.map((t) => t.card));
  n.trick = []; n.tricksDone++; n.leader = n.turn = w;
  if (n.tricksDone === 13) finishRound(n);
  return { ok: true, state: n };
}

function finishRound(n: TState): void {
  const won = (t: number): number => (n.taken[t].length + n.taken[t + 2].length) / 4;
  const tricks: [number, number] = [won(0), won(1)];
  const callerTeam = teamOf(n.caller);
  const made = tricks[callerTeam] >= 7;
  const pts: [number, number] = [Math.max(0, tricks[0] - 6), Math.max(0, tricks[1] - 6)];
  if (!made) pts[1 - callerTeam] += 1;
  n.result = { callerTeam, tricks, made, pts };
  n.scores = [n.scores[0] + pts[0], n.scores[1] + pts[1]];
  n.phase = 'ended';
  if (n.scores.some((x) => x >= n.target)) n.matchWinner = n.scores[0] === n.scores[1] ? (pts[0] >= pts[1] ? 0 : 1) : n.scores[0] > n.scores[1] ? 0 : 1;
}

// ---------- computer players: work ONLY from a TView ----------
const honour = (c: Card): number => (c.rank === 1 ? 5 : c.rank === 13 ? 4 : c.rank === 12 ? 3 : c.rank === 11 ? 2 : 0);
export function chooseTrump(v: { hand: Card[] }): Suit {
  let best: Suit = 'S', top = -1;
  for (const su of ['S', 'H', 'D', 'C'] as Suit[]) {
    const cs = v.hand.filter((c) => c.suit === su);
    const sc = cs.length * 3 + cs.reduce((a, c) => a + honour(c), 0) + (cs.length >= 5 ? 4 : 0);
    if (sc > top) { top = sc; best = su; }
  }
  return best;
}

export function choosePlay(v: TView): string {
  const legal = legalPlays(v);
  if (legal.length === 1) return legal[0].id;
  const trump = v.trump!;
  const asc = (a: Card, b: Card): number => tr(a) - tr(b);
  const low = (cs: Card[]): Card => cs.slice().sort(asc)[0];
  const high = (cs: Card[]): Card => cs.slice().sort(asc)[cs.length - 1];
  const partner = (v.seat + 2) % 4;
  if (!v.trick.length) {
    const mine = v.hand.filter((c) => c.suit === trump);
    const callerTeam = (v.caller % 2) === (v.seat % 2);
    const outTrumps = 13 - mine.length - v.played.filter((id) => id.endsWith(trump)).length;
    // draw the opposing trumps out when our side called and holds the top of them
    if (callerTeam && mine.length >= 3 && outTrumps > 0 && mine.some((c) => tr(c) >= 13)) return high(mine).id;
    const aces = v.hand.filter((c) => c.suit !== trump && c.rank === 1);
    if (aces.length) return aces[0].id;
    const off = v.hand.filter((c) => c.suit !== trump);
    if (off.length) {
      const kings = off.filter((c) => c.rank === 13 && v.played.includes(`1${c.suit}`));
      if (kings.length) return kings[0].id;
      return low(off).id;
    }
    return high(mine).id;
  }
  const lead = v.trick[0].card.suit;
  const winning = v.trick.reduce((b, t) => {
    const bt = b.card.suit === trump, tt = t.card.suit === trump;
    if (tt && !bt) return t;
    if (bt && !tt) return b;
    return t.card.suit === b.card.suit && tr(t.card) > tr(b.card) ? t : b;
  }, v.trick[0]);
  const last = v.trick.length === 3;
  const partnerWins = winning.seat === partner;
  const beats = (c: Card): boolean => (c.suit === winning.card.suit ? tr(c) > tr(winning.card) : c.suit === trump);
  const follow = legal.filter((c) => c.suit === lead);
  if (follow.length) {
    if (partnerWins && (last || tr(winning.card) >= 13 || winning.card.suit === trump)) return low(follow).id;
    const win = follow.filter(beats);
    if (win.length) return (last ? low(win) : win.length > 1 && !partnerWins ? low(win) : high(win)).id;
    return low(follow).id;
  }
  // cannot follow suit: trump in if it helps, otherwise throw the least useful card
  const mineTrump = legal.filter((c) => c.suit === trump);
  if (!partnerWins && mineTrump.length) {
    const win = mineTrump.filter(beats);
    if (win.length) return low(win).id;
  }
  const junk = legal.filter((c) => c.suit !== trump);
  if (junk.length) {
    const counts = new Map<Suit, number>();
    junk.forEach((c) => counts.set(c.suit, (counts.get(c.suit) ?? 0) + 1));
    const shortest = junk.slice().sort((a, b) => (counts.get(a.suit)! - counts.get(b.suit)!) || asc(a, b))[0];
    return shortest.id;
  }
  return low(mineTrump).id;
}
