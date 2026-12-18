import { describe, expect, it } from 'vitest';
import {
  KlondikeGame, KState, apply, canAutoComplete, hint, isWon, legalMoves, newGame, nextAutoMove
} from './engine';
import { cardFromId } from '../../core/cards';

describe('klondike deal', () => {
  it('deals 28 tableau cards, 24 stock, one face-up top per column, 52 unique', () => {
    const s = newGame(123);
    expect(s.tableau.map((p) => p.length)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(s.tableau.every((p) => p[p.length - 1].up && p.slice(0, -1).every((t) => !t.up))).toBe(true);
    expect(s.stock).toHaveLength(24);
    const ids = [...s.tableau.flat().map((t) => t.c.id), ...s.stock.map((c) => c.id)];
    expect(new Set(ids).size).toBe(52);
  });
  it('is reproducible from its seed', () => {
    expect(JSON.stringify(newGame(5))).toBe(JSON.stringify(newGame(5)));
    expect(JSON.stringify(newGame(5))).not.toBe(JSON.stringify(newGame(6)));
  });
});

describe('klondike moves', () => {
  const empty = (): KState => ({
    seed: 0, drawCount: 1, stock: [], waste: [], foundations: [[], [], [], []],
    tableau: Array.from({ length: 7 }, () => []), moves: 0, score: 0, recycles: 0
  });
  it('draws 1 or 3 and recycles the waste', () => {
    const g = new KlondikeGame(1, 3);
    g.do({ t: 'draw' });
    expect(g.state.waste).toHaveLength(3);
    expect(g.state.stock).toHaveLength(21);
    let guard = 0;
    while (g.state.stock.length && guard++ < 50) g.do({ t: 'draw' });
    expect(g.state.stock).toHaveLength(0);
    g.do({ t: 'draw' });
    expect(g.state.stock).toHaveLength(24);
    expect(g.state.waste).toHaveLength(0);
  });
  it('only allows alternating-colour descending builds and kings on empty columns', () => {
    const s = empty();
    s.tableau[0] = [{ c: cardFromId('7S'), up: true }];
    s.tableau[1] = [{ c: cardFromId('6H'), up: true }];
    s.tableau[2] = [{ c: cardFromId('6C'), up: true }];
    s.tableau[3] = [{ c: cardFromId('13D'), up: true }];
    expect(apply(s, { t: 'move', from: { k: 'tab', i: 1 }, to: { k: 'tab', i: 0 }, count: 1 }).ok).toBe(true);
    expect(apply(s, { t: 'move', from: { k: 'tab', i: 2 }, to: { k: 'tab', i: 0 }, count: 1 }).ok).toBe(false);
    expect(apply(s, { t: 'move', from: { k: 'tab', i: 3 }, to: { k: 'tab', i: 4 }, count: 1 }).ok).toBe(true);
    expect(apply(s, { t: 'move', from: { k: 'tab', i: 1 }, to: { k: 'tab', i: 4 }, count: 1 }).ok).toBe(false);
  });
  it('flips the exposed card and scores foundation moves', () => {
    const s = empty();
    s.tableau[0] = [{ c: cardFromId('9C'), up: false }, { c: cardFromId('1S'), up: true }];
    const r = apply(s, { t: 'move', from: { k: 'tab', i: 0 }, to: { k: 'found', i: 0 }, count: 1 });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.tableau[0][0].up).toBe(true);
    expect(r.state.score).toBe(15);
    expect(r.state.foundations[0]).toHaveLength(1);
  });
  it('moves multi-card runs and rejects broken runs', () => {
    const s = empty();
    s.tableau[0] = [{ c: cardFromId('9S'), up: true }, { c: cardFromId('8H'), up: true }, { c: cardFromId('7C'), up: true }];
    s.tableau[1] = [{ c: cardFromId('10H'), up: true }];
    expect(apply(s, { t: 'move', from: { k: 'tab', i: 0 }, to: { k: 'tab', i: 1 }, count: 3 }).ok).toBe(true);
    s.tableau[0][1] = { c: cardFromId('8S'), up: true };
    expect(apply(s, { t: 'move', from: { k: 'tab', i: 0 }, to: { k: 'tab', i: 1 }, count: 3 }).ok).toBe(false);
  });
  it('undo restores the previous position', () => {
    const g = new KlondikeGame(9);
    const before = JSON.stringify(g.state.tableau);
    g.do({ t: 'draw' });
    expect(g.undo()).toBe(true);
    expect(JSON.stringify(g.state.tableau)).toBe(before);
    expect(g.state.waste).toHaveLength(0);
  });
  it('detects auto-complete and a win', () => {
    const s = empty();
    s.foundations = [0, 1, 2, 3].map((i) => Array.from({ length: i === 0 ? 12 : 13 }, (_, r) => cardFromId(`${r + 1}${'SHDC'[i]}`)));
    s.tableau[0] = [{ c: cardFromId('13S'), up: true }];
    expect(canAutoComplete(s)).toBe(true);
    const m = nextAutoMove(s)!;
    const r = apply(s, { t: 'move', ...m });
    if (!r.ok) throw new Error(r.error);
    expect(isWon(r.state)).toBe(true);
  });
  it('hint and legalMoves never propose an illegal move (500 random deals, 60 steps each)', () => {
    for (let seed = 1; seed <= 500; seed++) {
      let s = newGame(seed, seed % 2 ? 1 : 3);
      for (let i = 0; i < 60; i++) {
        const h = hint(s);
        if (!h) break;
        const r = 'draw' in h ? apply(s, { t: 'draw' }) : apply(s, { t: 'move', ...h });
        if (!r.ok) throw new Error(`seed ${seed}: hint produced illegal move: ${r.error}`);
        s = r.state;
        for (const m of legalMoves(s)) expect(apply(s, { t: 'move', ...m }).ok).toBe(true);
      }
    }
  });
});
