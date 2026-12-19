import { describe, expect, it } from 'vitest';
import { RState, applyAction, canPlay, chooseAction, matchWinner, newRound, nextRound, viewFor } from './engine';

function playOut(s0: RState, level: 'easy' | 'normal' | 'hard'): RState {
  let s = s0;
  for (let g = 0; g < 2000 && s.phase === 'play'; g++) {
    const a = chooseAction(viewFor(s, s.turn), level);
    const r = applyAction(s, s.turn, a);
    expect(r.ok).toBe(true);
    if (!r.ok) break;
    s = r.state;
  }
  return s;
}
describe('colour rush', () => {
  it('deals 7 each, conserves 54 cards', () => {
    const s = newRound(3, 4);
    expect(s.hands.map((h) => h.length)).toEqual([7, 7, 7, 7]);
    expect(s.hands.flat().length + s.draw.length + s.discard.length).toBe(54);
  });
  it('bots finish rounds legally with 2, 3 and 4 players', () => {
    for (const n of [2, 3, 4]) for (let seed = 1; seed <= 25; seed++) {
      const s = playOut(newRound(seed * 13, n), seed % 2 ? 'hard' : 'easy');
      expect(s.phase).toBe('ended');
      expect(s.winner).not.toBeNull();
      expect(s.hands.flat().length + s.draw.length + s.discard.length).toBe(54);
    }
  });
  it('plays a match to the target', () => {
    let s = newRound(5, 3, 1, [], 60);
    for (let r = 0; r < 40 && matchWinner(s) === null; r++) { s = playOut(s, 'normal'); if (matchWinner(s) === null) s = nextRound(s); }
    expect(matchWinner(s)).not.toBeNull();
  });
  it('down to one card: Uno! within the time, or the penalty draws two', () => {
    const s = newRound(8, 2);
    s.turn = 0; s.hands[0] = [s.hands[0].find((c) => c.suit === s.colour && c.rank !== 7 && c.rank !== 1 && c.rank < 11) ?? { id: '5' + s.colour, suit: s.colour, rank: 5 }, { id: '9H', suit: 'H', rank: 9 }];
    const id = s.hands[0][0].id;
    const a = applyAction(s, 0, { t: 'play', id });
    expect(a.ok && a.state.owes).toBe(0);
    expect(a.ok && a.state.hands[0].length).toBe(1);
    if (!a.ok) return;
    const called = applyAction(a.state, 0, { t: 'uno' });
    expect(called.ok && called.state.owes).toBeNull();
    expect(called.ok && called.state.hands[0].length).toBe(1);
    const late = applyAction(a.state, 0, { t: 'penalty' });
    expect(late.ok && late.state.hands[0].length).toBe(3);
    expect(late.ok && late.state.owes).toBeNull();
    expect(applyAction(a.state, 1, { t: 'uno' }).ok).toBe(false); // only the player with one card can call
  });
});

describe('seven', () => {
  it('next player draws 2 and misses a turn; nobody is ever forced to answer with a 7', () => {
    const s = newRound(3, 3);
    s.turn = 0; s.colour = 'S'; s.dir = 1;
    s.hands[0] = [{ id: '7S', suit: 'S', rank: 7 }, { id: '4D', suit: 'D', rank: 4 }];
    s.hands[1] = [{ id: '2C', suit: 'C', rank: 2 }];
    const before = s.hands[1].length;
    const r = applyAction(s, 0, { t: 'play', id: '7S', bel: true });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.hands[1].length).toBe(before + 2);
    expect(r.state.turn).toBe(2);
    expect(r.state.pending).toBe(0);
    // a Queen of spades can now follow the 7 of spades
    expect(canPlay({ top: { id: '7S', suit: 'S', rank: 7 }, colour: 'S', pending: 0 }, { id: '12S', suit: 'S', rank: 12 })).toBe(true);
  });
});
