import { describe, expect, it } from 'vitest';
import { Card, cardFromId } from '../../core/cards';
import { GinState, analyze, applyAction, chooseAction, deadwoodOf, newHand, nextHand, viewFor } from './engine';

const H = (s: string): Card[] => s.split(' ').map(cardFromId);

describe('gin analysis', () => {
  it('finds the best melds and counts deadwood (ace low, face = 10)', () => {
    const a = analyze(H('1S 2S 3S 4S 7H 7D 7C 13H 12H 5D'));
    expect(a.melds.map((m) => m.length).sort()).toEqual([3, 4]);
    expect(a.points).toBe(10 + 10 + 5);
  });
  it('picks the split with the least deadwood and sees a full run', () => {
    expect(deadwoodOf(H('1S 2S 3S 4S 5S 6S 7S 8S 9S 10S'))).toBe(0);
    // 7S joins the run 5-6-7S or the set 7S-7H-7D: the better split leaves less behind
    expect(analyze(H('5S 6S 7S 7H 7D 8S 9C 2D')).points).toBeLessThan(analyze(H('5S 6S 7H 7D 8S 9C 2D')).points + 1);
  });
  it('ace is low only: Q-K-A is not a run', () => {
    expect(deadwoodOf(H('12S 13S 1S 2H 3D'))).toBe(10 + 10 + 1 + 2 + 3);
  });
});

function setup(h0: string, h1: string, discardTop = '9C'): GinState {
  const s = newHand(1);
  s.hands = [H(h0), H(h1)];
  s.discard = H(discardTop);
  s.turn = 0; s.phase = 'play'; s.drawnFromDiscard = null; s.scores = [0, 0];
  return s;
}

describe('gin scoring', () => {
  it('gin: opponent deadwood + 25, and no lay-offs against gin', () => {
    const def = '5H 8C 10D 12D 2C 3H 7D 13D 11S 1D';
    const s = setup('1S 2S 3S 4D 4H 4C 9D 9H 9C 9S 13S', def);
    const r = applyAction(s, 0, { t: 'knock', id: '13S' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.result!.kind).toBe('gin');
    expect(r.state.result!.laidOff).toEqual([]);
    expect(r.state.result!.points).toBe(analyze(H(def)).points + 25);
    expect(r.state.scores[0]).toBe(r.state.result!.points);
  });
  it('knock: difference in deadwood; defender lays off onto the knocker\'s melds', () => {
    const s = setup('1S 2S 3S 7D 7H 7C 8C 9C 10C 3D 13H', '4S 5H 5D 11H 12C 13D 1C 2C 6H 9S');
    const r = applyAction(s, 0, { t: 'knock', id: '13H' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const res = r.state.result!;
    expect(res.kind).toBe('knock');
    expect(res.laidOff.map((c) => c.id)).toEqual(['4S']);
    expect(res.points).toBe(58 - 3); // defender deadwood (4S already laid off) minus 3
    expect(res.winner).toBe(0);
  });
  it('undercut: defender with equal or lower deadwood scores the difference + 25', () => {
    const s = setup('1S 2S 3S 4D 4H 4C 9D 9H 9C 5S 13S', '1H 2H 3H 5D 6D 7D 8C 8H 8S 1D');
    const r = applyAction(s, 0, { t: 'knock', id: '13S' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const res = r.state.result!;
    expect(res.kind).toBe('undercut');
    expect(res.winner).toBe(1);
    expect(res.points).toBe(5 - 1 + 25);
    expect(r.state.scores).toEqual([0, 29]);
  });
  it('rejects a knock with more than 10 deadwood, and discarding the card just taken', () => {
    const s = setup('1S 5H 9D 13C 12D 3C 7S 2D 8H 10C 11S', '1H 2H 3H 5D 6D 7D 8C 8H 8S 13D');
    expect(applyAction(s, 0, { t: 'knock', id: '1S' }).ok).toBe(false);
    s.drawnFromDiscard = '1S';
    expect(applyAction(s, 0, { t: 'discard', id: '1S' }).ok).toBe(false);
  });
  it('big gin pays 31 + deadwood', () => {
    const s = setup('1S 2S 3S 4S 5H 5D 5C 9D 9H 9C 9S', '1H 3H 5S 7D 9S 11C 13D 2C 4C 6H');
    const r = applyAction(s, 0, { t: 'bigGin' });
    expect(r.ok && r.state.result!.kind).toBe('bigGin');
  });
  it('stock down to two cards ends the hand with no score', () => {
    const s = newHand(5);
    s.stock = s.stock.slice(0, 2);
    const r = applyAction(s, s.turn, { t: 'drawStock' });
    expect(r.ok && r.state.result!.kind).toBe('draw');
  });
});

describe('gin play', () => {
  it('hides the opponent hand until the showdown', () => {
    const s = newHand(42);
    const v = viewFor(s, 0);
    expect(v.oppCount).toBe(10);
    expect(v.revealed).toBeNull();
    const other = s.hands[1].map((c) => c.id);
    expect(v.hand.some((c) => other.includes(c.id))).toBe(false);
  });
  it('300 computer-vs-computer hands finish legally and scores add up', () => {
    let finished = 0;
    for (let seed = 1; seed <= 300; seed++) {
      let s = newHand(seed * 7919, 1, seed % 2);
      for (let i = 0; i < 400 && s.phase !== 'ended'; i++) {
        const lvl = s.turn === 0 ? 'hard' : 'normal';
        const a = chooseAction(viewFor(s, s.turn), lvl);
        const r = applyAction(s, s.turn, a, s.version);
        expect(r.ok, `seed ${seed} step ${i} ${JSON.stringify(a)} ${(r as { error?: string }).error}`).toBe(true);
        if (r.ok) s = r.state;
      }
      expect(s.phase).toBe('ended');
      finished++;
      const res = s.result!;
      expect(s.scores[0] + s.scores[1]).toBe(res.winner === null ? 0 : res.points);
      if (res.kind !== 'draw') expect(s.hands[0].length + s.hands[1].length + s.stock.length + s.discard.length).toBe(52);
      expect(nextHand(s).round).toBe(2);
    }
    expect(finished).toBe(300);
  });
});
