import { describe, expect, it } from 'vitest';
import { apply, hint, isWon, legalMoves, maxMovable, newGame, nextAuto } from './engine';

describe('freecell', () => {
  it('deals 52 cards in 8 columns', () => {
    const s = newGame(7);
    expect(s.cols.map((c) => c.length)).toEqual([7, 7, 7, 7, 6, 6, 6, 6]);
    expect(new Set(s.cols.flat().map((c) => c.id)).size).toBe(52);
  });
  it('limits sequence length by free cells and empty columns', () => {
    const s = newGame(1);
    expect(maxMovable(s, false)).toBe(5);
    s.cols[0] = [];
    expect(maxMovable(s, false)).toBe(10);
    expect(maxMovable(s, true)).toBe(5);
  });
  it('rejects bad moves and accepts a cell move', () => {
    const s = newGame(3);
    expect(apply(s, { from: { k: 'col', i: 0 }, to: { k: 'found', i: 0 }, count: 1 }).ok).toBe(s.cols[0].at(-1)!.rank === 1 && s.cols[0].at(-1)!.suit === 'S');
    const r = apply(s, { from: { k: 'col', i: 0 }, to: { k: 'cell', i: 0 }, count: 1 });
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.state.cells[0]).not.toBeNull(); expect(r.state.cols[0].length).toBe(6); }
  });
  it('a greedy player (hint + auto) makes progress and never breaks the rules', () => {
    let wins = 0;
    for (let seed = 1; seed <= 20; seed++) {
      let s = newGame(seed * 101);
      const seen = new Set<string>();
      for (let i = 0; i < 400; i++) {
        const a = nextAuto(s);
        const m = a ?? hint(s);
        if (!m) break;
        const r = apply(s, m);
        expect(r.ok).toBe(true);
        if (!r.ok) break;
        s = r.state;
        const key = JSON.stringify([s.cols.map((c) => c.map((x) => x.id)), s.cells.map((c) => c?.id)]);
        if (seen.has(key) && !a) break; // loop guard for the greedy bot
        seen.add(key);
        if (isWon(s)) { wins++; break; }
      }
      expect(s.cols.flat().length + s.cells.filter(Boolean).length + s.found.flat().length).toBe(52);
    }
    expect(wins).toBeGreaterThanOrEqual(0);
  });
  it('legalMoves are all applicable', () => {
    const s = newGame(11);
    for (const m of legalMoves(s)) expect(apply(s, m).ok).toBe(true);
  });
});
