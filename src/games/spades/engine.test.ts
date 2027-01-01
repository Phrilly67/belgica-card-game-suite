import { describe, expect, it } from 'vitest';
import { cardFromId, mulberry32 } from '../../core/cards';
import { aiAction } from './ai';
import { SState, apply, legalCards, newMatch, nextDeal, trickWinner, viewFor } from './engine';

const H = (...ids: string[]) => ids.map(cardFromId);
/** last trick of a deal: seat 0 leads 2C; the winner is decided by the other cards */
function lastTrick(bids: number[], before: number[], last: string[], scores = [0, 0], bags = [0, 0]): SState {
  const base = newMatch(1);
  const s: SState = { ...base, phase: 'play', bids, turn: 0, hands: last.map((id) => H(id)), tricksWon: before, scores, bags, broken: true, trick: [], led: null };
  let cur = s;
  for (let q = 0; q < 4; q++) { const r = apply(cur, q, { type: 'play', id: last[q] }); if (!r.ok) throw new Error(r.error); cur = r.state; }
  return cur;
}

describe('spades dealing, bidding and play rules', () => {
  it('deals 13 each from one deck and lets the left of the dealer bid first', () => {
    const s = newMatch(42);
    expect(new Set(s.hands.flat().map((c) => c.id)).size).toBe(52);
    expect(s.hands.every((h) => h.length === 13)).toBe(true);
    expect(s.turn).toBe((s.dealer + 1) % 4);
  });
  it('validates bids and turn order, then starts play with the same player', () => {
    let s = newMatch(7);
    expect(apply(s, (s.turn + 1) % 4, { type: 'bid', n: 3 }).ok).toBe(false);
    expect(apply(s, s.turn, { type: 'bid', n: 14 }).ok).toBe(false);
    expect(apply(s, s.turn, { type: 'bid', n: -1 }).ok).toBe(false);
    expect(apply(s, s.turn, { type: 'play', id: s.hands[s.turn][0].id }).ok).toBe(false);
    const first = s.turn;
    for (let i = 0; i < 4; i++) { const r = apply(s, s.turn, { type: 'bid', n: i }); if (r.ok) s = r.state; }
    expect(s.phase).toBe('play'); expect(s.turn).toBe(first);
  });
  it('must follow suit; cannot lead spades until broken unless only spades', () => {
    const hand = H('2S', '5H', '9H', '13C');
    expect(legalCards(hand, 'H', false).map((c) => c.id)).toEqual(['5H', '9H']);
    expect(legalCards(hand, 'D', false)).toHaveLength(4); // void in diamonds: anything goes
    expect(legalCards(hand, null, false).map((c) => c.id)).not.toContain('2S');
    expect(legalCards(hand, null, true)).toHaveLength(4);
    expect(legalCards(H('2S', '9S'), null, false)).toHaveLength(2);
  });
  it('trump beats the led suit; the highest of the led suit wins otherwise; ace is high', () => {
    const t = (...p: [number, string][]) => p.map(([seat, id]) => ({ seat, card: cardFromId(id) }));
    expect(trickWinner(t([0, '13H'], [1, '1H'], [2, '2S'], [3, '12H']))).toBe(2);
    expect(trickWinner(t([0, '13H'], [1, '1H'], [2, '2D'], [3, '12H']))).toBe(1);
    expect(trickWinner(t([0, '3S'], [1, '1S'], [2, '2S'], [3, '1H']))).toBe(1);
  });
  it('views hide other hands', () => {
    const s = newMatch(3); const v = viewFor(s, 2);
    expect(v.hand).toEqual(s.hands[2]); expect(JSON.stringify(v)).not.toContain('"hands"');
  });
});

describe('spades scoring (exact examples)', () => {
  const T = ['2C', '3C', '4C', '1C']; // seat 3 wins with the ace
  it('contract made exactly: 10 x bid', () => {
    const s = lastTrick([4, 3, 3, 3], [3, 2, 3, 4], ['1C', '2C', '3C', '4C']); // seat 0 wins
    expect(s.scores).toEqual([70, 60]); expect(s.bags).toEqual([0, 0]); expect(s.phase).toBe('ended');
  });
  it('overtricks are bags worth 1 point each', () => {
    const s = lastTrick([3, 3, 3, 3], [3, 2, 3, 4], ['1C', '2C', '3C', '4C']);
    expect(s.scores).toEqual([61, 60]); expect(s.bags).toEqual([1, 0]);
  });
  it('failed contract: minus 10 x bid', () => {
    const s = lastTrick([5, 3, 5, 3], [3, 2, 3, 4], ['1C', '2C', '3C', '4C']);
    expect(s.scores).toEqual([-100, 60]);
  });
  it('nil made: +100; partner still plays the contract', () => {
    const s = lastTrick([0, 3, 3, 3], [0, 4, 5, 3], T);
    expect(s.scores).toEqual([132, 62]); expect(s.bags).toEqual([2, 2]);
  });
  it('nil broken: -100 and the trick counts as a bag', () => {
    const s = lastTrick([0, 3, 3, 3], [0, 4, 5, 3], ['1C', '2C', '3C', '4C']);
    expect(s.scores[0]).toBe(-67); expect(s.bags[0]).toBe(3);
  });
  it('ten bags cost 100 points', () => {
    const s = lastTrick([3, 3, 3, 3], [3, 2, 3, 4], ['1C', '2C', '3C', '4C'], [0, 0], [9, 0]);
    expect(s.scores[0]).toBe(61 - 100); expect(s.bags[0]).toBe(0);
  });
  it('reaching 500 ends the match; -200 loses it', () => {
    expect(lastTrick([4, 3, 3, 3], [3, 2, 3, 4], ['1C', '2C', '3C', '4C'], [495, 100]).matchWinner).toBe(0);
    expect(lastTrick([5, 3, 5, 3], [3, 2, 3, 4], ['1C', '2C', '3C', '4C'], [-190, 0]).matchWinner).toBe(1);
    expect(lastTrick([4, 3, 3, 3], [3, 2, 3, 4], ['1C', '2C', '3C', '4C'], [420, 0]).matchWinner).toBeNull();
  });
  it('a tie at 500 plays on', () => {
    expect(lastTrick([4, 3, 3, 3], [3, 2, 3, 4], ['1C', '2C', '3C', '4C'], [430, 440]).matchWinner).toBeNull();
  });
});

describe('seeded simulations', () => {
  for (const level of ['easy', 'medium', 'hard'] as const) it(`plays full matches at ${level}`, () => {
    for (let seed = 1; seed <= 4; seed++) {
      const rng = mulberry32(seed * 91); let s = newMatch(seed * 5000); let steps = 0, deals = 0;
      while (s.matchWinner === null && steps < 20000) {
        if (s.phase === 'ended') { s = nextDeal(s); deals++; continue; }
        const a = aiAction(viewFor(s, s.turn), level, rng);
        const r = apply(s, s.turn, a); if (!r.ok) throw new Error(`illegal AI move ${JSON.stringify(a)}: ${r.error}`);
        s = r.state; steps++;
        if (s.phase === 'ended') expect(s.tricksWon.reduce((a, b) => a + b, 0)).toBe(13);
      }
      expect(s.matchWinner).not.toBeNull(); expect(deals).toBeGreaterThan(1);
    }
  });
});
