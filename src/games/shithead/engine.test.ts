import { describe, expect, it } from 'vitest';
import { cardFromId, mulberry32 } from '../../core/cards';
import { SState, aiSwapAll, applyAction, canPlayRank, newGame } from './engine';
import { chooseAction } from './ai';
import { viewFor } from './engine';

const norm = (id: string): string => id.replace(/^A/, '1').replace(/^J/, '11').replace(/^Q/, '12').replace(/^K/, '13');
const C = (ids: string): ReturnType<typeof cardFromId>[] => (ids ? ids.split(' ').map((x) => cardFromId(norm(x))) : []);
function base(over: Partial<SState> = {}): SState {
  return { round: 1, seed: 1, n: 3, dealer: 0, hands: [C('9H KS'), C('4C 5D'), C('QH')], up: [[], [], []], down: [[], [], []], stock: C('3S 3H 3D 3C'), pile: [], turn: 0, phase: 'play', ready: [true, true, true, true], opening: null,
    mustFollow: false, out: [], shithead: null, burned: 0, version: 0, lastNote: '', ...over };
}
describe('Shithead rules', () => {
  it('deals 3+3+3 and the lowest card opens', () => {
    const s = newGame(7, 4, 1, 0, false);
    expect(s.hands.every((h) => h.length === 3) && s.up.every((u) => u.length === 3) && s.down.every((d) => d.length === 3)).toBe(true);
    expect(s.stock.length).toBe(52 - 36);
    expect(s.hands[s.turn].some((c) => (c.rank === 1 ? 14 : c.rank) === s.opening)).toBe(true);
  });
  it('same or higher only; 2 and 5 go anywhere; 10 not on a 7; 7 only on 7 or lower', () => {
    const p = C('8H');
    expect(canPlayRank(8, p, false, null)).toBe(true);
    expect(canPlayRank(6, p, false, null)).toBe(false);
    expect(canPlayRank(2, p, false, null)).toBe(true);
    expect(canPlayRank(5, p, false, null)).toBe(true);
    const seven = C('7H');
    expect(canPlayRank(10, seven, false, null)).toBe(false);
    expect(canPlayRank(8, seven, false, null)).toBe(false);
    expect(canPlayRank(7, seven, false, null)).toBe(true);
    expect(canPlayRank(4, seven, false, null)).toBe(true);
    expect(canPlayRank(2, seven, false, null)).toBe(true);
  });
  it('plays several of a rank and replenishes to three', () => {
    const s = base({ hands: [C('9H 9S KS'), C('4C'), C('QH')] });
    const r = applyAction(s, 0, { t: 'play', ids: ['9H', '9S'] });
    expect(r.ok && r.state.hands[0].length).toBe(3);
    expect(r.ok && r.state.pile.length).toBe(2);
    expect(r.ok && r.state.turn).toBe(1);
  });
  it('rejects too-low cards and mixed ranks', () => {
    const s = base({ pile: C('JH'), hands: [C('9H 9S'), C('4C'), C('QH')] });
    expect(applyAction(s, 0, { t: 'play', ids: ['9H'] }).ok).toBe(false);
    expect(applyAction(base({ hands: [C('9H KS'), C('4C'), C('QH')] }), 0, { t: 'play', ids: ['9H', '13S'] }).ok).toBe(false);
  });
  it('four in a row burns and the same player plays again', () => {
    const s = base({ pile: C('8H 8S 8D'), hands: [C('8C KS'), C('4C'), C('QH')], stock: [] });
    const r = applyAction(s, 0, { t: 'play', ids: ['8C'] });
    expect(r.ok && r.state.pile.length).toBe(0);
    expect(r.ok && r.state.turn).toBe(0);
  });
  it('a ten burns the pile and plays again; not on a seven', () => {
    const s = base({ pile: C('9D'), hands: [C('10H KS'), C('4C'), C('QH')], stock: [] });
    const r = applyAction(s, 0, { t: 'play', ids: ['10H'] });
    expect(r.ok && r.state.pile.length === 0 && r.state.turn === 0).toBe(true);
    expect(applyAction(base({ pile: C('7D'), hands: [C('10H KS'), C('4C'), C('QH')] }), 0, { t: 'play', ids: ['10H'] }).ok).toBe(false);
  });
  it('after a five the same player must play a 5 or higher', () => {
    const s = base({ pile: C('JH'), hands: [C('5H KS 3C'), C('4C'), C('QH')], stock: [] });
    const r = applyAction(s, 0, { t: 'play', ids: ['5H'] });
    expect(r.ok && r.state.turn === 0 && r.state.mustFollow).toBe(true);
    if (!r.ok) return;
    expect(applyAction(r.state, 0, { t: 'play', ids: ['3C'] }).ok).toBe(false);
    const r2 = applyAction(r.state, 0, { t: 'play', ids: ['13S'] });
    expect(r2.ok && r2.state.turn === 1 && !r2.state.mustFollow).toBe(true);
  });
  it('a five with nothing to follow means picking up the pile', () => {
    const s = base({ pile: C('JH QD'), hands: [C('5H 3C'), C('4C'), C('QH')], stock: [] });
    const r = applyAction(s, 0, { t: 'play', ids: ['5H'] });
    expect(r.ok && r.state.pile.length === 0 && r.state.hands[0].length === 4 && r.state.turn === 1).toBe(true);
  });
  it('plays blind face-down cards and picks up if it does not fit', () => {
    const s = base({ hands: [[], C('4C'), C('QH')], up: [[], [], []], down: [C('3H 9C'), C('2D'), C('2S')], stock: [], pile: C('KH') });
    const r = applyAction(s, 0, { t: 'blind', index: 0 });
    expect(r.ok && r.state.hands[0].map((c) => c.id).sort().join()).toBe('13H,3H');
    expect(r.ok && r.state.turn).toBe(1);
  });
  it('the last player holding cards is the shithead', () => {
    const s = base({ hands: [C('KS'), C('4C 6C'), []], up: [[], [], []], stock: [], pile: C('9H'), out: [2] });
    const r = applyAction(s, 0, { t: 'play', ids: ['13S'] });
    expect(r.ok && r.state.phase === 'ended' && r.state.shithead === 1).toBe(true);
  });
  it('computer players always make a legal move and nearly every game finishes', () => {
    const rnd = mulberry32(12345);
    const real = Math.random;
    Math.random = rnd;
    try {
      let finished = 0;
      for (let seed = 1; seed <= 40; seed++) {
        let s = newGame(seed * 97, 2 + (seed % 3), 1, 0, false);
        for (let i = 0; i < 6000 && s.phase !== 'ended'; i++) {
          const a = chooseAction(viewFor(s, s.turn));
          const r = applyAction(s, s.turn, a);
          if (!r.ok) throw new Error(`seed ${seed} step ${i}: ${r.error} ${JSON.stringify(a)}`);
          s = r.state;
        }
        if (s.phase === 'ended') finished++;
      }
      expect(finished).toBeGreaterThanOrEqual(38);
    } finally { Math.random = real; }
  });
  it('players swap hand and face-up cards before play; the opener is found afterwards', () => {
    let s = newGame(5, 3);
    expect(s.phase).toBe('swap');
    expect(applyAction(s, 0, { t: 'play', ids: [s.hands[0][0].id] }).ok).toBe(false);
    const h0 = s.hands[0][0], u0 = s.up[0][0];
    const r = applyAction(s, 0, { t: 'swap', handId: h0.id, upId: u0.id });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.up[0].some((c) => c.id === h0.id) && r.state.hands[0].some((c) => c.id === u0.id)).toBe(true);
    expect(applyAction(r.state, 0, { t: 'swap', handId: 'nope', upId: u0.id }).ok).toBe(false);
    s = aiSwapAll(r.state, [1, 2]);
    expect(s.phase).toBe('swap');
    const done = applyAction(s, 0, { t: 'ready' });
    expect(done.ok && done.state.phase === 'play' && done.state.opening !== null).toBe(true);
    if (done.ok) expect(applyAction(done.state, done.state.turn, { t: 'swap', handId: 'x', upId: 'y' }).ok).toBe(false);
  });
  it('flip: top stock card is played; if it is too low you pick up the whole pile', () => {
    const s = newGame(9, 3, 1, 0, false);
    s.opening = null; s.pile = [];
    const r = applyAction(s, s.turn, { t: 'flip' });
    expect(r.ok).toBe(true);
    const t = structuredClone(s); t.pile = [{ id: '13S', rank: 13, suit: 'S' } as never]; t.stock.unshift({ id: '3D', rank: 3, suit: 'D' } as never);
    const hand = t.hands[t.turn].length;
    const r2 = applyAction(t, t.turn, { t: 'flip' });
    expect(r2.ok).toBe(true);
    if (r2.ok) { expect(r2.state.pile.length).toBe(0); expect(r2.state.hands[t.turn].length).toBe(hand + 2); }
  });
});
