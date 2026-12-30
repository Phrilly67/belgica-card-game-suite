// Shithead (Philip's house rules). Pure and DOM-free.
//  * 2–4 players. Each gets 3 cards face down, 3 face up on top of those, and 3 in hand; the rest is the stock.
//  * Before play starts every player may swap cards between their hand and their face-up cards, then presses Ready.
//  * Opening: left of the dealer starts if they hold a 3 — otherwise the next player holding one — and so on; if nobody has a 3, the lowest card (4, 5…) opens.
//    The opener must play that lowest rank (any number of copies).
//  * Play the same rank or higher (Ace high); several cards of one rank can go together. Afterwards draw back up to three while the stock lasts.
//  * Four of one rank on top of the pile in a row burns it; the player who made it plays again, freely.
//  * 2: playable on anything; the pile counts as a 2 again (anything may follow).
//  * 5: playable on anything, but the same player must at once play a 5 or higher (a further 5 needs yet another card). Cannot follow? Pick up the pile.
//  * 7: a normal card, but the next player must play a 7 or lower. A 10 may not go on a 7, and a 7 only goes on a 7 or lower.
//  * 10: burns the pile; the player plays again. (Not on a 7.)
//  * Cannot (or will not) play: pick up the whole pile. Hand first, then the face-up cards, then the face-down cards, played blind one at a time.
//  * The last player left holding cards is the Shithead.
import { Card, mulberry32, shuffle, standardDeck } from '../../core/cards';

export const rv = (c: Card): number => (c.rank === 1 ? 14 : c.rank); // 2 stays 2 (wild/low), ace high
export const HAND_MIN = 3;

export interface SState {
  round: number; seed: number; n: number; dealer: number;
  hands: Card[][]; up: Card[][]; down: Card[][]; stock: Card[]; pile: Card[];
  turn: number; phase: 'swap' | 'play' | 'ended'; ready: boolean[]; opening: number | null; mustFollow: boolean;
  out: number[]; shithead: number | null; burned: number; version: number; lastNote: string;
}
export interface SView {
  seat: number; n: number; round: number; hand: Card[]; up: Card[][]; downCounts: number[]; handCounts: number[]; stockCount: number; pile: Card[];
  turn: number; phase: SState['phase']; ready: boolean[]; opening: number | null; mustFollow: boolean; out: number[]; shithead: number | null; burned: number; lastNote: string; version: number;
}
export type SAction = { t: 'play'; ids: string[] } | { t: 'pickup' } | { t: 'blind'; index: number } | { t: 'swap'; handId: string; upId: string } | { t: 'ready' } | { t: 'flip' };
export type SRes = { ok: true; state: SState } | { ok: false; error: string };

const sortHand = (h: Card[]): Card[] => h.sort((a, b) => rv(a) - rv(b) || a.suit.localeCompare(b.suit));

export function newGame(seed: number, n = 4, round = 1, dealer = 0, swap = true): SState {
  const d = shuffle(standardDeck(), mulberry32(seed));
  let k = 0;
  const take = (c: number): Card[] => { const x = d.slice(k, k + c); k += c; return x; };
  const down: Card[][] = [], up: Card[][] = [], hands: Card[][] = [];
  for (let p = 0; p < n; p++) down.push(take(3));
  for (let p = 0; p < n; p++) up.push(take(3));
  for (let p = 0; p < n; p++) hands.push(sortHand(take(3)));
  const stock = d.slice(k);
  const s: SState = { round, seed, n, dealer, hands, up, down, stock, pile: [], turn: (dealer + 1) % n, phase: 'swap', ready: Array(n).fill(false), opening: null, mustFollow: false, out: [], shithead: null, burned: 0, version: 0, lastNote: '' };
  if (!swap) startPlay(s);
  return s;
}
/** The swap is over: the lowest card (3 first, then 4 …; 2s are wild and don't count) opens; ties go to the player nearest the dealer's left. */
function startPlay(s: SState): void {
  let low = 99;
  for (const h of s.hands) for (const c of h) if (c.rank !== 2 && rv(c) < low) low = rv(c);
  if (low === 99) low = 2;
  let starter = (s.dealer + 1) % s.n;
  for (let i = 1; i <= s.n; i++) { const p = (s.dealer + i) % s.n; if (s.hands[p].some((c) => rv(c) === low)) { starter = p; break; } }
  s.phase = 'play'; s.opening = low; s.turn = starter; s.ready = Array(s.n).fill(true);
}
/** Computer players' swap: keep the wild cards (2, 5, 10) and low cards in hand, put the high cards face up. Marks them ready. */
export function aiSwapAll(state: SState, seats: number[]): SState {
  const s: SState = structuredClone(state);
  for (const p of seats) {
    if (s.ready[p]) continue;
    const all = [...s.hands[p], ...s.up[p]];
    const wild = (c: Card): boolean => c.rank === 2 || c.rank === 5 || c.rank === 10;
    const keep = [...all.filter(wild), ...all.filter((c) => !wild(c)).sort((a, b) => rv(a) - rv(b))].slice(0, 3);
    const ids = new Set(keep.map((c) => c.id));
    s.hands[p] = sortHand(all.filter((c) => ids.has(c.id)));
    s.up[p] = all.filter((c) => !ids.has(c.id)).sort((a, b) => rv(a) - rv(b));
    s.ready[p] = true;
  }
  if (s.ready.every(Boolean)) startPlay(s);
  s.version++;
  return s;
}
export const nextGame = (s: SState): SState => newGame((s.seed * 1664525 + 1013904223) >>> 0, s.n, s.round + 1, (s.dealer + 1) % s.n);

export function viewFor(s: SState, seat: number): SView {
  return { seat, n: s.n, round: s.round, hand: s.hands[seat].slice(), up: s.up.map((u) => u.slice()), downCounts: s.down.map((d) => d.length), handCounts: s.hands.map((h) => h.length),
    stockCount: s.stock.length, pile: s.pile.slice(), turn: s.turn, phase: s.phase, ready: s.ready.slice(), opening: s.opening, mustFollow: s.mustFollow, out: s.out.slice(), shithead: s.shithead,
    burned: s.burned, lastNote: s.lastNote, version: s.version };
}

/** Which zone the player plays from right now. */
export const zoneOf = (s: Pick<SState, 'hands' | 'up' | 'down'>, p: number): 'hand' | 'up' | 'down' | null =>
  s.hands[p].length ? 'hand' : s.up[p].length ? 'up' : s.down[p].length ? 'down' : null;

/** Can a card of this rank go on the pile as it stands? */
export function canPlayRank(rank: number, pile: Card[], mustFollow: boolean, opening: number | null): boolean {
  const v = rank === 2 ? 2 : rank === 1 ? 14 : rank;
  if (opening !== null) return v === opening;
  if (mustFollow) return v >= 5;
  if (!pile.length) return true;
  if (v === 2 || v === 5) return true;
  const top = rv(pile[pile.length - 1]);
  if (v === 10) return top !== 7;
  if (top === 7) return v <= 7;
  if (top === 2) return true;
  return v >= top;
}
export const canPlay = (c: Card, s: Pick<SState, 'pile' | 'mustFollow' | 'opening'>): boolean => canPlayRank(c.rank, s.pile, s.mustFollow, s.opening);

/** Cards the player may lay right now (from their current visible zone). */
export function playableCards(s: SState | SView, p: number): Card[] {
  const hand = 'hands' in s ? s.hands[p] : s.hand, up = 'hands' in s ? s.up[p] : s.up[p];
  const zone = hand.length ? hand : up;
  return zone.filter((c) => canPlay(c, s));
}

const nextActive = (s: SState, from: number): number => {
  for (let i = 1; i <= s.n; i++) { const p = (from + i) % s.n; if (!s.out.includes(p)) return p; }
  return from;
};
const holding = (s: SState, p: number): number => s.hands[p].length + s.up[p].length + s.down[p].length;
const replenish = (s: SState, p: number): void => { while (s.hands[p].length < HAND_MIN && s.stock.length) s.hands[p].push(s.stock.shift()!); sortHand(s.hands[p]); };

function finish(s: SState): void {
  const left = [...Array(s.n).keys()].filter((p) => !s.out.includes(p));
  if (left.length <= 1) { s.phase = 'ended'; s.shithead = left[0] ?? null; }
}
function pickUp(s: SState, p: number, note: string): void {
  s.hands[p].push(...s.pile); s.pile = []; sortHand(s.hands[p]);
  s.mustFollow = false; s.opening = null; s.lastNote = note;
  s.turn = nextActive(s, p);
}
/** After cards were laid by `p`: burns, follow-up duties, going out, passing the turn. */
function settle(s: SState, p: number, rank: number): void {
  s.opening = null;
  replenish(s, p);
  let run = 0;
  for (let i = s.pile.length - 1; i >= 0 && s.pile[i].rank === s.pile[s.pile.length - 1].rank; i--) run++;
  const burn = run >= 4 || (rank === 10);
  const goneOut = holding(s, p) === 0;
  if (goneOut && !s.out.includes(p)) s.out.push(p);
  if (burn) {
    s.burned += s.pile.length; s.pile = []; s.mustFollow = false;
    s.lastNote = run >= 4 ? 'Four of a kind: the pile is burned!' : 'Ten: the pile is burned!';
    finish(s);
    s.turn = goneOut ? nextActive(s, p) : p; // burned: play again freely
    return;
  }
  if (rank === 5) {
    s.mustFollow = true; s.lastNote = 'Five: must follow with a 5 or higher';
    const zone = zoneOf(s, p);
    const follow = zone === 'hand' ? s.hands[p] : zone === 'up' ? s.up[p] : zone === 'down' ? s.down[p] : [];
    finish(s);
    if (s.phase === 'ended') return;
    if (goneOut || !follow.some((c) => rv(c) >= 5)) {
      if (goneOut) { s.mustFollow = false; s.turn = nextActive(s, p); return; }
      pickUp(s, p, 'Five with nothing to follow: picks up the pile');
      return;
    }
    s.turn = p;
    return;
  }
  s.mustFollow = false;
  s.lastNote = rank === 2 ? 'Two: anything goes next' : rank === 7 ? 'Seven: next must play 7 or lower' : '';
  finish(s);
  s.turn = nextActive(s, p);
}

export function applyAction(state: SState, seat: number, a: SAction, expectedVersion?: number): SRes {
  if (state.phase === 'ended') return { ok: false, error: 'The game is over' };
  if (state.phase === 'swap') {
    if (a.t !== 'swap' && a.t !== 'ready') return { ok: false, error: 'Swap your cards first, then press Ready' };
    if (state.ready[seat]) return { ok: false, error: 'You are already ready' };
    const s: SState = structuredClone(state);
    s.version++;
    if (a.t === 'ready') { s.ready[seat] = true; if (s.ready.every(Boolean)) startPlay(s); return { ok: true, state: s }; }
    const hi = s.hands[seat].findIndex((c) => c.id === a.handId), ui = s.up[seat].findIndex((c) => c.id === a.upId);
    if (hi < 0 || ui < 0) return { ok: false, error: 'Pick one card from your hand and one face-up card' };
    [s.hands[seat][hi], s.up[seat][ui]] = [s.up[seat][ui], s.hands[seat][hi]];
    sortHand(s.hands[seat]);
    return { ok: true, state: s };
  }
  if (a.t === 'swap' || a.t === 'ready') return { ok: false, error: 'The game has started' };
  if (state.turn !== seat) return { ok: false, error: 'Not your turn' };
  if (expectedVersion !== undefined && expectedVersion !== state.version) return { ok: false, error: 'Out of date' };
  const s: SState = structuredClone(state);
  s.version++;
  const zone = zoneOf(s, seat);
  if (!zone) return { ok: false, error: 'You are out' };
  if (a.t === 'pickup') {
    if (s.opening !== null) return { ok: false, error: 'Open with the lowest card' };
    if (!s.pile.length) return { ok: false, error: 'There is nothing to pick up' };
    pickUp(s, seat, 'Picks up the pile');
    return { ok: true, state: s };
  }
  if (a.t === 'flip') {
    // Swedish move: turn over the top card of the stock and play it. If it does not fit you pick up the whole pile, card included.
    if (s.opening !== null) return { ok: false, error: 'Open with the lowest card first' };
    if (!s.stock.length) return { ok: false, error: 'The deck is empty' };
    const c = s.stock.shift()!;
    const fits = canPlayRank(c.rank, s.pile, s.mustFollow, null);
    s.pile.push(c);
    if (!fits) { pickUp(s, seat, 'Turned a card that did not fit: picks up the pile'); return { ok: true, state: s }; }
    settle(s, seat, c.rank);
    return { ok: true, state: s };
  }
  if (a.t === 'blind') {
    if (zone !== 'down') return { ok: false, error: 'Play your other cards first' };
    const c = s.down[seat][a.index];
    if (!c) return { ok: false, error: 'No such card' };
    s.down[seat].splice(a.index, 1);
    if (s.opening !== null) { s.down[seat].splice(a.index, 0, c); return { ok: false, error: 'Open with the lowest card in your hand' }; }
    s.pile.push(c);
    if (!canPlayRank(c.rank, s.pile.slice(0, -1), s.mustFollow, null)) { pickUp(s, seat, 'Blind card did not fit: picks up the pile'); return { ok: true, state: s }; }
    settle(s, seat, c.rank);
    return { ok: true, state: s };
  }
  if (zone === 'down') return { ok: false, error: 'Turn a face-down card' };
  if (!a.ids.length) return { ok: false, error: 'Pick a card' };
  const src = zone === 'hand' ? s.hands[seat] : s.up[seat];
  const cards = a.ids.map((id) => src.find((c) => c.id === id));
  if (cards.some((c) => !c) || new Set(a.ids).size !== a.ids.length) return { ok: false, error: 'Those cards are not yours to play' };
  const cs = cards as Card[];
  if (cs.some((c) => c.rank !== cs[0].rank)) return { ok: false, error: 'Play cards of one rank together' };
  if (!canPlayRank(cs[0].rank, s.pile, s.mustFollow, s.opening)) {
    return { ok: false, error: s.opening !== null ? 'Open with the lowest card' : s.mustFollow ? 'After a five you need a 5 or higher' : rv(s.pile[s.pile.length - 1]) === 7 ? 'On a seven: 7 or lower (no ten)' : 'Too low: play higher, or pick up' };
  }
  for (const c of cs) { src.splice(src.findIndex((x) => x.id === c.id), 1); s.pile.push(c); }
  settle(s, seat, cs[0].rank);
  return { ok: true, state: s };
}
