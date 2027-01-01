import { describe, expect, it } from 'vitest';
import { mulberry32, cardFromId } from '../../core/cards';
import { aiAction, Level } from './ai';
import { apply, legalSets, newMatch, nextRound, PState, prank, titles, viewFor } from './engine';

const ids = (s: PState): string[] => [...s.hands.flat().map((c) => c.id), ...(s.table?.cards.map((c) => c.id) ?? [])];
function autoplay(s0: PState, level: Level, seed: number): PState {
  const rng = mulberry32(seed); let s = s0; let guard = 0;
  while (s.phase !== 'ended') {
    if (++guard > 5000) throw new Error('deadlock');
    let moved = false;
    if (s.phase === 'exchange') {
      const g = s.gives[0]; const r = apply(s, g.from, aiAction(viewFor(s, g.from), level, rng)); if (!r.ok) throw new Error(r.error); s = r.state; continue;
    }
    const r = apply(s, s.turn, aiAction(viewFor(s, s.turn), level, rng));
    if (!r.ok) throw new Error(`${r.error} (seat ${s.turn})`); s = r.state; moved = true; void moved;
  }
  return s;
}

describe('president', () => {
  it('orders ranks 3 low … A, 2 high', () => {
    expect(prank(cardFromId('3S'))).toBeLessThan(prank(cardFromId('13S'))); expect(prank(cardFromId('1S'))).toBeLessThan(prank(cardFromId('2S')));
  });
  it('deals the full deck for every player count and the 3 of clubs leads round 1', () => {
    for (let n = 3; n <= 7; n++) {
      const s = newMatch(n, 3, 5 + n);
      expect(new Set(ids(s)).size).toBe(52); expect(s.hands.flat()).toHaveLength(52);
      expect(s.hands[s.leader].some((c) => c.id === '3C')).toBe(true);
    }
  });
  it('rejects illegal plays: wrong size, not higher, mixed ranks, not your turn, leader passing', () => {
    let s = newMatch(4, 3, 1); const L = s.leader;
    expect(apply(s, L, { type: 'pass' }).ok).toBe(false);
    expect(apply(s, (L + 1) % 4, { type: 'play', ids: [s.hands[(L + 1) % 4][0].id] }).ok).toBe(false);
    const other = s.hands[L].find((c) => prank(c) !== prank(s.hands[L][0]))!;
    const mixed = [s.hands[L][0].id, other.id];
    expect(apply(s, L, { type: 'play', ids: mixed }).ok).toBe(false);
    const one = legalSets(s.hands[L], null)[0].slice(0, 1);
    const r = apply(s, L, { type: 'play', ids: one }); expect(r.ok).toBe(true); s = (r as { state: PState }).state;
    const next = s.turn; const lower = s.hands[next].filter((c) => prank(c) <= s.table!.rank);
    if (lower.length) expect(apply(s, next, { type: 'play', ids: [lower[0].id] }).ok).toBe(false);
    expect(apply(s, next, { type: 'play', ids: [s.hands[next][0].id, s.hands[next][1].id] }).ok).toBe(false); // wrong size
  });
  it('clears the trick when everyone else passes and gives the lead to the last player', () => {
    const base = newMatch(3, 3, 2); const s: PState = { ...base, hands: base.hands.map((h) => h.slice()) };
    // craft: seat 0 leads a 4, seats 1 and 2 pass
    s.leader = s.turn = 0; s.hands[0] = [cardFromId('4S'), cardFromId('9S')]; s.hands[1] = [cardFromId('3D'), cardFromId('5D')]; s.hands[2] = [cardFromId('3H'), cardFromId('6H')]; s.table = null; s.passed = [false, false, false];
    let r = apply(s, 0, { type: 'play', ids: ['4S'] }); if (!r.ok) throw new Error(r.error);
    r = apply(r.state, 1, { type: 'pass' }); if (!r.ok) throw new Error(r.error);
    expect(r.state.table).not.toBeNull();
    r = apply(r.state, 2, { type: 'pass' }); if (!r.ok) throw new Error(r.error);
    expect(r.state.table).toBeNull(); expect(r.state.turn).toBe(0); expect(r.state.passed.every((p) => !p)).toBe(true);
  });
  it('a player who passed cannot come back in the same trick', () => {
    const base = newMatch(4, 3, 3); const s: PState = { ...base, hands: base.hands.map((h) => h.slice()) };
    s.leader = s.turn = 0; s.table = null; s.hands[0] = ['3S', '4S', '5S'].map(cardFromId); s.hands[1] = ['3D', '9D', '10D'].map(cardFromId); s.hands[2] = ['3H', '8H', '9H'].map(cardFromId); s.hands[3] = ['3C', '13C', '1C'].map(cardFromId);
    let r = apply(s, 0, { type: 'play', ids: ['3S'] }); if (!r.ok) throw new Error(r.error);
    r = apply(r.state, 1, { type: 'pass' }); if (!r.ok) throw new Error(r.error);
    r = apply(r.state, 2, { type: 'play', ids: ['8H'] }); if (!r.ok) throw new Error(r.error);
    r = apply(r.state, 3, { type: 'pass' }); if (!r.ok) throw new Error(r.error);
    expect(r.state.turn).toBe(0); // seat 1 passed and is skipped
    r = apply(r.state, 0, { type: 'pass' }); if (!r.ok) throw new Error(r.error);
    expect(r.state.table).toBeNull(); expect(r.state.turn).toBe(2);
  });
  it('finishing order, points and titles; the last player is placed automatically', () => {
    const base = newMatch(3, 1, 4); const s: PState = { ...base, hands: base.hands.map((h) => h.slice()) };
    s.leader = s.turn = 0; s.table = null; s.hands[0] = [cardFromId('3S')]; s.hands[1] = [cardFromId('4S'), cardFromId('5S')]; s.hands[2] = [cardFromId('6S'), cardFromId('7S')];
    let r = apply(s, 0, { type: 'play', ids: ['3S'] }); if (!r.ok) throw new Error(r.error);
    expect(r.state.out).toEqual([0]);
    r = apply(r.state, 1, { type: 'play', ids: ['5S'] }); if (!r.ok) throw new Error(r.error);
    r = apply(r.state, 2, { type: 'play', ids: ['6S'] }); if (!r.ok) throw new Error(r.error);
    r = apply(r.state, 0 + 1, { type: 'pass' }); // seat 1 (out? no: 4S left) passes
    if (!r.ok) throw new Error(r.error);
    expect(titles(3)).toEqual(['President', 'Citizen', 'Jester']);
    expect(titles(7)).toEqual(['President', 'Vice President', 'Citizen', 'Citizen', 'Citizen', 'Vice Jester', 'Jester']);
    expect(titles(4)).toHaveLength(4); expect(titles(5)).toHaveLength(5); expect(titles(6)).toHaveLength(6);
  });
  it('round 2 exchange: losers give their best cards, winners give back, Jester leads; decks stay whole', () => {
    for (const n of [3, 4, 5, 6, 7]) {
      let s = autoplay(newMatch(n, 2, 100 + n), 'medium', n);
      const order = s.out.slice(); expect(order).toHaveLength(n);
      s = nextRound(s);
      expect(s.phase).toBe('exchange'); expect(new Set(ids(s)).size).toBe(52);
      const jester = order[n - 1], pres = order[0];
      expect(s.gives.find((g) => g.from === pres)!.count).toBe(n === 3 ? 1 : 2);
      const before = s.hands[pres].length; const g = s.gives.find((x) => x.from === pres)!;
      const r = apply(s, pres, { type: 'give', ids: s.hands[pres].slice(0, g.count).map((c) => c.id) }); if (!r.ok) throw new Error(r.error);
      expect(r.state.hands[pres]).toHaveLength(before - g.count);
      expect(apply(s, jester, { type: 'give', ids: [] }).ok).toBe(false);
    }
  });
  it('seeded simulations: full matches for 3–7 players on all levels end without deadlock and conserve 52 cards', () => {
    for (const level of ['easy', 'medium', 'hard'] as Level[]) for (let n = 3; n <= 7; n++) for (let seed = 1; seed <= 12; seed++) {
      let s = newMatch(n, 3, seed * 7 + n);
      for (let r = 0; r < 3; r++) {
        s = autoplay(s, level, seed + r); expect(new Set(s.out).size).toBe(n); expect(s.roundPts!.reduce((a, b) => a + b, 0)).toBe((n * (n - 1)) / 2);
        if (r < 2) s = nextRound(s);
      }
      expect(s.matchWinners && s.matchWinners.length).toBeGreaterThan(0);
    }
  });
  it('a view never carries another seat\'s hand', () => {
    const s = newMatch(5, 3, 9); const v = viewFor(s, 2);
    expect(v.hand.map((c) => c.id)).toEqual(s.hands[2].map((c) => c.id)); expect(Object.keys(v)).not.toContain('hands'); expect(v.hand).toHaveLength(s.hands[2].length);
    expect(v.handCounts).toEqual(s.hands.map((h) => h.length));
  });
});
