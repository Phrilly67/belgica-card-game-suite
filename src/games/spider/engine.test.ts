import { describe, expect, it } from 'vitest';
import { SState, deal, hint, isWon, move, newGame, runStart } from './engine';

describe('spider', () => {
  it('deals 54 cards, 50 in the stock, unique uids', () => {
    for (const suits of [1, 2, 4] as const) {
      const s = newGame(5, suits);
      expect(s.cols.flat().length).toBe(54);
      expect(s.stock.length).toBe(50);
      expect(new Set([...s.cols.flat(), ...s.stock].map((c) => c.uid)).size).toBe(104);
      expect(s.cols.every((c) => c[c.length - 1].up)).toBe(true);
    }
  });
  it('removes a finished K..A run of one suit', () => {
    const s = newGame(2, 1);
    const mk = (r: number, up = true) => ({ uid: `t${r}`, id: `${r}S`, suit: 'S' as const, rank: r, up });
    s.cols[0] = [mk(13), mk(12), mk(11), mk(10), mk(9), mk(8), mk(7), mk(6), mk(5), mk(4), mk(3), mk(2)];
    s.cols[1] = [mk(1)];
    const r = move(s, 1, 0, 0);
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.completed).toBe(1); expect(r.state.done).toBe(1); expect(r.state.cols[0].length).toBe(0); }
  });
  it('refuses to deal onto an empty column and refuses mixed runs', () => {
    const s = newGame(9, 2);
    const e: SState = { ...s, cols: s.cols.map((c, i) => (i === 3 ? [] : c)) };
    expect(deal(e).ok).toBe(false);
    expect(deal(s).ok).toBe(true);
    const col = s.cols[0];
    col.splice(0, col.length, { uid: 'a', id: '5S', suit: 'S', rank: 5, up: true }, { uid: 'b', id: '4H', suit: 'H', rank: 4, up: true });
    expect(runStart(col, 0)).toBe(false);
  });
  it('a hint-following bot never makes an illegal move', () => {
    let s = newGame(33, 1);
    for (let i = 0; i < 300; i++) {
      const h = hint(s);
      if (!h) break;
      const r = 'deal' in h ? deal(s) : move(s, h.from, h.idx, h.to);
      expect(r.ok).toBe(true);
      if (!r.ok) break;
      s = r.state;
      if (isWon(s)) break;
    }
    expect(s.cols.flat().length + s.stock.length + s.done * 13).toBe(104);
  });
});
