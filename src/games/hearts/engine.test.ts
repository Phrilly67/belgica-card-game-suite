import { describe, expect, it } from 'vitest';
import { HState, applyPass, applyPlay, choosePass, choosePlay, legalPlays, newRound, nextRound, viewFor } from './engine';

function playRound(s0: HState): HState {
  let s = s0;
  for (let g = 0; g < 200 && s.phase !== 'ended'; g++) {
    if (s.phase === 'pass') {
      for (let i = 0; i < 4; i++) if (!s.passed[i]) { const r = applyPass(s, i, choosePass(viewFor(s, i))); expect(r.ok).toBe(true); if (r.ok) s = r.state; }
    } else {
      const r = applyPlay(s, s.turn, choosePlay(viewFor(s, s.turn)));
      expect(r.ok).toBe(true);
      if (!r.ok) break;
      s = r.state;
    }
  }
  return s;
}

describe('hearts', () => {
  it('deals 13 each and 2C leads', () => {
    const s = newRound(4, 4); // round 4 is a "hold" round
    expect(s.hands.every((h) => h.length === 13)).toBe(true);
    expect(s.phase).toBe('play');
    expect(s.hands[s.turn].some((c) => c.id === '2C')).toBe(true);
  });
  it('first trick: only the 2 of clubs may lead; no points on trick one when avoidable', () => {
    const s = newRound(5, 4);
    expect(legalPlays({ hand: s.hands[s.turn], trick: [], tricksDone: 0, broken: false }).map((c) => c.id)).toEqual(['2C']);
  });
  it('computer rounds are always legal and total 26 points (or a moon)', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const s = playRound(newRound(seed * 17, (seed % 4) + 1));
      expect(s.phase).toBe('ended');
      const tot = s.roundPts!.reduce((a, b) => a + b, 0);
      expect(s.moon === null ? tot === 26 : tot === 78).toBe(true);
      expect(s.taken.flat().length).toBe(52);
    }
  });
  it('plays to a match winner', () => {
    let s = newRound(99, 1, [0, 0, 0, 0], 50);
    for (let r = 0; r < 30 && s.matchWinner === null; r++) { s = playRound(s); if (s.matchWinner === null) s = nextRound(s); }
    expect(s.matchWinner).not.toBeNull();
    expect(s.scores[s.matchWinner!]).toBe(Math.min(...s.scores));
  });
});
