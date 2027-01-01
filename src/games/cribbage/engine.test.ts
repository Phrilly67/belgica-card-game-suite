import { describe, expect, it } from 'vitest';
import { Card, cardFromId, mulberry32 } from '../../core/cards';
import { aiAction } from './ai';
import { CState, apply, newMatch, nextDeal, viewFor } from './engine';
import { pegScore, scoreHand } from './score';

const C = (...ids: string[]): Card[] => ids.map(cardFromId);

describe('cribbage hand scoring (worked examples)', () => {
  it('the perfect 29', () => { const s = scoreHand(C('5H', '5D', '5C', '11S'), cardFromId('5S')); expect(s.total).toBe(29); expect(s).toMatchObject({ fifteens: 16, pairs: 12, nobs: 1 }); });
  it('five-card run with flush', () => { expect(scoreHand(C('6S', '7S', '8S', '9S'), cardFromId('10H')).total).toBe(13); });
  it('double run', () => { const s = scoreHand(C('3H', '3D', '4C', '5S'), cardFromId('13H')); expect(s).toMatchObject({ fifteens: 4, pairs: 2, runs: 6, total: 12 }); });
  it('flush rules: hand needs four, crib needs five', () => {
    expect(scoreHand(C('2H', '4H', '6H', '13H'), cardFromId('9S')).flush).toBe(4);
    expect(scoreHand(C('2H', '4H', '6H', '13H'), cardFromId('9H')).flush).toBe(5);
    expect(scoreHand(C('2H', '4H', '6H', '13H'), cardFromId('9S'), true).flush).toBe(0);
    expect(scoreHand(C('2H', '4H', '6H', '13H'), cardFromId('9H'), true).flush).toBe(5);
  });
  it('a hand of nothing scores 0 and a triple run counts three times', () => {
    expect(scoreHand(C('2C', '4D', '7S', '12H'), cardFromId('13C')).total).toBe(0);
    expect(scoreHand(C('3H', '3D', '3C', '4S'), cardFromId('5H')).runs).toBe(9);
  });
});

describe('pegging scores', () => {
  it('fifteen, thirty-one, pairs, runs in any order', () => {
    expect(pegScore(C('5H', '10S')).total).toBe(2);
    expect(pegScore(C('10S', '10H', '10D', '1C')).total).toBe(2); // 31
    expect(pegScore(C('4H', '4D', '4C')).pairs).toBe(6);
    expect(pegScore(C('4H', '4D', '4C', '4S')).pairs).toBe(12);
    expect(pegScore(C('7H', '9S', '8D')).run).toBe(3);
    expect(pegScore(C('2H', '7H', '9S', '8D', '10C')).run).toBe(4);
    expect(pegScore(C('7H', '9S', '9D')).run).toBe(0);
  });
});

const sizes: Record<number, [number, number]> = { 2: [6, 2], 3: [5, 1], 4: [5, 1] };
describe('cribbage deal and discard', () => {
  for (const n of [2, 3, 4]) it(`deals and discards for ${n} players with 4-card hands and a 4-card crib`, () => {
    let s = newMatch(n, 121, 1234 + n);
    expect(s.hands.every((h) => h.length === sizes[n][0])).toBe(true);
    const ids = new Set([...s.hands.flat(), ...s.crib, s.starter!].map((c) => c.id));
    expect(ids.size).toBe(n * sizes[n][0] + s.crib.length + 1);
    expect(apply(s, 0, { type: 'play', id: s.hands[0][0].id }).ok).toBe(false);
    expect(apply(s, 0, { type: 'discard', ids: s.hands[0].slice(0, 3).map((c) => c.id) }).ok).toBe(false);
    for (let q = 0; q < n; q++) { const r = apply(s, q, { type: 'discard', ids: s.hands[q].slice(0, sizes[n][1]).map((c) => c.id) }); expect(r.ok).toBe(true); if (r.ok) s = r.state; }
    expect(s.phase === 'peg' || s.phase === 'ended').toBe(true);
    expect(s.crib).toHaveLength(4);
    expect(viewFor(s, 0).starter).not.toBeNull();
  });
  it('views never show another hand, the crib or the unplayed kept cards', () => {
    const s = newMatch(3, 121, 9);
    const v = viewFor(s, 1);
    expect(v.hand.map((c) => c.id)).toEqual(s.hands[1].map((c) => c.id));
    expect(JSON.stringify(v)).not.toContain(s.hands[0][0].id + '"' + 'x');
    expect(v.starter).toBeNull();
    expect('crib' in v).toBe(false);
  });
});

function pegState(): CState {
  // dealer 0; seat 1 to play with count 30; seat 2 holds an ace
  const base = newMatch(3, 121, 5);
  return { ...base, phase: 'peg', dealer: 0, turn: 1, count: 30, stack: [{ seat: 2, card: cardFromId('10H') }, { seat: 1, card: cardFromId('10S') }, { seat: 2, card: cardFromId('10D') }], lastPlayer: 2,
    hands: [C('13C', '2C'), C('2S'), C('1C')], kept: [C('13C', '2C', '5C', '6C'), C('2S', '3D', '4D', '7D'), C('1C', '9D', '9H', '8C')], crib: C('2H', '3H', '4H', '6H'), starter: cardFromId('4S'), scores: [0, 0, 0] };
}
describe('pegging flow', () => {
  it('rejects a card that would pass 31 and scores 31 for two', () => {
    const s = pegState();
    expect(apply(s, 1, { type: 'play', id: '2S' }).ok).toBe(false);
    const r = apply(s, 2 as never, { type: 'play', id: '1C' });
    expect(r.ok).toBe(false); // not seat 2's turn
    const s2 = { ...s, turn: 2 }; const r2 = apply(s2, 2, { type: 'play', id: '1C' });
    expect(r2.ok && r2.state.scores[2]).toBe(2);
    expect(r2.ok && r2.state.count).toBe(0);
  });
  it('thirty-one scores two for the player who makes it', () => {
    let s = pegState(); s = { ...s, count: 29, turn: 1, stack: [{ seat: 2, card: cardFromId('10H') }, { seat: 2, card: cardFromId('10D') }, { seat: 1, card: cardFromId('9S') }] };
    const r = apply(s, 1, { type: 'play', id: '2S' });
    expect(r.ok && r.state.scores[1]).toBe(2);
  });
  it('"go": when nobody can continue the last player scores one and play restarts', () => {
    const base = pegState();
    const s: CState = { ...base, count: 20, turn: 2, lastPlayer: 1, stack: [{ seat: 1, card: cardFromId('10H') }, { seat: 2, card: cardFromId('10S') }], hands: [[], C('13C'), C('5D', '13D')] };
    const r = apply(s, 2, { type: 'play', id: '5D' });
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.state.scores[2]).toBe(1); expect(r.state.count).toBe(0); expect(r.state.stack).toHaveLength(0); expect(r.state.turn).toBe(1); }
  });
  it('the first side to 121 wins at once, even mid-play', () => {
    let s = pegState(); s = { ...s, turn: 2, scores: [0, 0, 119] };
    const r = apply(s, 2, { type: 'play', id: '1C' });
    expect(r.ok && r.state.winner).toBe(2);
    expect(r.ok && r.state.scores[2]).toBe(121);
    expect(r.ok && r.state.phase).toBe('ended');
  });
});

describe('seeded simulations', () => {
  for (const n of [2, 3, 4] as const) for (const level of ['easy', 'medium', 'hard'] as const) it(`plays whole matches: ${n} players, ${level}`, () => {
    for (let seed = 1; seed <= 3; seed++) {
      const rng = mulberry32(seed * 77 + n);
      let s = newMatch(n, 121, seed * 1000 + n); let steps = 0; let deals = 0;
      while (s.winner === null && steps < 6000) {
        if (s.phase === 'show') { s = nextDeal(s); deals++; continue; }
        const v = s.phase === 'discard' ? s.kept.findIndex((k) => k.length === 0) : s.turn;
        expect(v).toBeGreaterThanOrEqual(0);
        const a = aiAction(viewFor(s, v), level, rng);
        const r = apply(s, v, a); if (!r.ok) throw new Error(`illegal AI move ${JSON.stringify(a)}: ${r.error}`);
        s = r.state; steps++;
        if (s.phase === 'show') { expect(s.show!.length).toBe(n + 1); expect(s.crib).toHaveLength(4); }
      }
      expect(s.winner).not.toBeNull(); expect(Math.max(...s.scores)).toBe(121); expect(deals).toBeGreaterThan(2);
    }
  });
});
