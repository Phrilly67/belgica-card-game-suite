import { describe, expect, it } from 'vitest';
import { makeCard } from '../../core/cards';
import { TState, applyCall, applyPlay, chooseTrump, choosePlay, legalPlays, newRound, nextRound, trickWinner, viewFor } from './engine';

function playRound(s0: TState): TState {
  let s = s0;
  for (let g = 0; g < 80 && s.phase !== 'ended'; g++) {
    if (s.phase === 'call') { const r = applyCall(s, s.caller, chooseTrump(viewFor(s, s.caller))); expect(r.ok).toBe(true); if (r.ok) s = r.state; continue; }
    const r = applyPlay(s, s.turn, choosePlay(viewFor(s, s.turn)));
    expect(r.ok).toBe(true);
    if (!r.ok) break;
    s = r.state;
  }
  return s;
}

describe('trumps', () => {
  it('deals 13 each; the caller rotates and must name trumps before play', () => {
    const s = newRound(7, 1);
    expect(s.hands.every((h) => h.length === 13)).toBe(true);
    expect(s.phase).toBe('call');
    expect(s.caller).toBe(0);
    expect(newRound(7, 2).caller).toBe(1);
    expect(applyCall(s, 1, 'S').ok).toBe(false);
    const r = applyCall(s, 0, 'H');
    expect(r.ok && r.state.trump).toBe('H');
    expect(r.ok && r.state.phase).toBe('play');
  });
  it('must follow suit, but may trump when unable to', () => {
    const hand = [makeCard(5, 'S'), makeCard(9, 'H'), makeCard(2, 'C')];
    const trick = [{ seat: 0, card: makeCard(10, 'D') }];
    expect(legalPlays({ hand, trick }).length).toBe(3); // void in diamonds: anything, trump included
    expect(legalPlays({ hand: [...hand, makeCard(3, 'D')], trick }).map((c) => c.id)).toEqual(['3D']);
  });
  it('trump beats the suit led; otherwise the highest card of the suit led wins', () => {
    const t = [{ seat: 0, card: makeCard(1, 'D') }, { seat: 1, card: makeCard(2, 'H') }, { seat: 2, card: makeCard(13, 'D') }, { seat: 3, card: makeCard(3, 'H') }];
    expect(trickWinner(t, 'H')).toBe(3);
    expect(trickWinner(t, 'S')).toBe(0);
  });
  it('computer rounds are always legal, use all 52 cards and score consistently', () => {
    for (let seed = 1; seed <= 80; seed++) {
      const s = playRound(newRound(seed * 31, (seed % 4) + 1));
      expect(s.phase).toBe('ended');
      expect(s.taken.flat().length).toBe(52);
      expect(s.result!.tricks[0] + s.result!.tricks[1]).toBe(13);
    }
  });
  it('plays to a match winner', () => {
    let s = newRound(99, 1, [0, 0], 10);
    for (let r = 0; r < 60 && s.matchWinner === null; r++) { s = playRound(s); if (s.matchWinner === null) s = nextRound(s); }
    expect(s.matchWinner).not.toBeNull();
    expect(s.scores[s.matchWinner!]).toBeGreaterThanOrEqual(10);
  });
});
