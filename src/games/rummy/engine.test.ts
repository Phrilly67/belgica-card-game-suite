import { describe, expect, it } from 'vitest';
import { cardFromId } from '../../core/cards';
import { RummyState, applyAction, canLayOff, layOffOrder, classify, handSize, newRound, orderRun, viewFor } from './engine';
import { chooseAction } from './ai';

const C = (...ids: string[]) => ids.map(cardFromId);

describe('rummy meld rules', () => {
  it('accepts sets of 3 or 4 distinct suits', () => {
    expect(classify(C('5S', '5H', '5D'))?.kind).toBe('set');
    expect(classify(C('5S', '5H', '5D', '5C'))?.kind).toBe('set');
    expect(classify(C('5S', '5H'))).toBeNull();
  });
  it('accepts runs, ace low and ace high, rejects wrap-around', () => {
    expect(orderRun(C('3H', '1H', '2H'))?.map((c) => c.id)).toEqual(['1H', '2H', '3H']);
    expect(orderRun(C('1S', '13S', '12S'))?.map((c) => c.id)).toEqual(['12S', '13S', '1S']);
    expect(orderRun(C('12S', '13S', '1S', '2S'))).toBeNull();
    expect(orderRun(C('4S', '5H', '6S'))).toBeNull();
    expect(orderRun(C('4S', '6S', '7S'))).toBeNull();
  });
  it('lay-off extends sets (max 4) and runs at either end', () => {
    const set = { id: 1, kind: 'set' as const, cards: C('5S', '5H', '5D'), owner: 0 };
    expect(canLayOff(set, cardFromId('5C'))).toBe(true);
    expect(canLayOff(set, cardFromId('6C'))).toBe(false);
    const run = { id: 2, kind: 'run' as const, cards: C('4H', '5H', '6H'), owner: 0 };
    expect(canLayOff(run, cardFromId('3H'))).toBe(true);
    expect(canLayOff(run, cardFromId('7H'))).toBe(true);
    expect(canLayOff(run, cardFromId('8H'))).toBe(false);
    expect(canLayOff(run, cardFromId('7S'))).toBe(false);
  });
});

describe('rummy turn flow', () => {
  it('deals correct hand sizes and a one-card discard pile', () => {
    for (const p of [2, 3, 4]) {
      const s = newRound(p, 42);
      expect(s.hands.every((h) => h.length === handSize(p))).toBe(true);
      expect(s.discard).toHaveLength(1);
      const all = [...s.hands.flat(), ...s.stock, ...s.discard].map((c) => c.id);
      expect(new Set(all).size).toBe(52);
    }
  });
  it('enforces turn order, draw-before-play and duplicate protection', () => {
    const s = newRound(3, 7);
    const other = (s.turn + 1) % 3;
    expect(applyAction(s, other, { t: 'drawStock' }).ok).toBe(false);
    expect(applyAction(s, s.turn, { t: 'discard', id: s.hands[s.turn][0].id }).ok).toBe(false);
    const r = applyAction(s, s.turn, { t: 'drawStock' }, 0);
    expect(r.ok).toBe(true);
    // replaying the same versioned action is rejected
    expect(applyAction(r.ok ? r.state : s, s.turn, { t: 'drawStock' }, 0).ok).toBe(false);
  });
  it('cannot discard the card just taken from the discard pile', () => {
    const s = newRound(2, 11);
    const r = applyAction(s, s.turn, { t: 'drawDiscard' });
    if (!r.ok) throw new Error(r.error);
    const taken = s.discard[0].id;
    expect(applyAction(r.state, s.turn, { t: 'discard', id: taken }).ok).toBe(false);
  });
  it('going out by melding scores opponents deadwood', () => {
    const s: RummyState = newRound(2, 1);
    s.hands[0] = C('5S', '5H', '5D');
    s.hands[1] = C('13S', '1H');
    s.turn = 0;
    s.phase = 'play';
    const r = applyAction(s, 0, { t: 'meld', ids: ['5S', '5H', '5D'] });
    if (!r.ok) throw new Error(r.error);
    expect(r.state.phase).toBe('ended');
    expect(r.state.winner).toBe(0);
    expect(r.state.roundPoints[0]).toBe(11);
    expect(r.state.scores[0]).toBe(11);
  });
});

describe('information hiding', () => {
  it('a seat view never contains other hands or the stock order', () => {
    const s = newRound(4, 99);
    const v = viewFor(s, 1);
    const mine = new Set(v.hand.map((c) => c.id));
    const json = JSON.stringify(v);
    for (let p = 0; p < 4; p++) {
      if (p === 1) continue;
      for (const c of s.hands[p]) if (!mine.has(c.id)) expect(json.includes(`"${c.id}"`)).toBe(false);
    }
    for (const c of s.stock) expect(json.includes(`"id":"${c.id}"`)).toBe(false);
    expect(v.revealed).toBeNull();
  });
});

describe('AI self-play', () => {
  it('plays 300 complete rounds across 2–4 players without illegal moves', () => {
    let finished = 0;
    for (let g = 0; g < 300; g++) {
      const players = 2 + (g % 3);
      let s = newRound(players, 1000 + g);
      for (let step = 0; step < 4000 && s.phase !== 'ended'; step++) {
        const level = (['easy', 'normal', 'hard'] as const)[(s.turn + g) % 3];
        const act = chooseAction(viewFor(s, s.turn), level);
        const r = applyAction(s, s.turn, act, s.version);
        if (!r.ok) throw new Error(`illegal AI move ${JSON.stringify(act)}: ${r.error} (game ${g})`);
        s = r.state;
      }
      if (s.phase === 'ended') finished++;
    }
    expect(finished).toBeGreaterThan(290);
  });
});

describe('lay-off ordering', () => {
  it('adds several cards to a run in the right order, and rejects misfits', () => {
    const meld = { id: 1, kind: 'run' as const, owner: 0, cards: ['5H', '6H', '7H'].map(cardFromId) };
    const order = layOffOrder(meld, ['9H', '8H'].map(cardFromId));
    expect(order?.map((c) => c.id)).toEqual(['8H', '9H']);
    expect(layOffOrder(meld, ['9H', '2S'].map(cardFromId))).toBeNull();
    expect(layOffOrder(meld, ['10H'].map(cardFromId))).toBeNull();
  });
});
