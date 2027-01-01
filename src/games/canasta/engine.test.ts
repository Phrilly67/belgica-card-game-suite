import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../core/cards';
import { aiAction, Level } from './ai';
import { apply, CCard, CState, cardPts, canastaCount, ctxOf, deck108, isWild, minMeld, newHand, newMatch, nextHand, tryMelds, tryPickup, viewFor } from './engine';

const C = (uid: string): CCard => {
  if (uid.startsWith('JK')) return { uid, id: uid.slice(0, 3), rank: 0, suit: null };
  const m = /^(\d+)([SHDC])#(\d)$/.exec(uid)!; return { uid, id: m[1] + m[2], rank: +m[1], suit: m[2] as CCard['suit'] };
};
const all = (s: CState): string[] => [...s.hands.flat(), ...s.stock, ...s.pile, ...s.red3.flat(), ...s.melds.flat().flatMap((m) => m.cards)].map((c) => c.uid);
function base(n: 2 | 4 = 4): CState { const s = newHand(n, 1, 11, [0, 0]); s.hands = s.hands.map(() => []); s.melds = [[], []]; s.red3 = [[], []]; s.pile = []; s.frozen = false; s.turn = 0; s.phase = 'play'; return s; }

describe('canasta', () => {
  it('has 108 unique physical cards (two of each face, four jokers) and values are right', () => {
    const d = deck108(); expect(d).toHaveLength(108); expect(new Set(d.map((c) => c.uid)).size).toBe(108);
    expect(d.filter((c) => c.id === '5H')).toHaveLength(2); expect(d.filter((c) => c.rank === 0)).toHaveLength(4);
    expect([C('JK1#0'), C('2S#0'), C('1S#0'), C('13S#0'), C('8S#0'), C('7S#0'), C('3C#0'), C('3H#0')].map(cardPts)).toEqual([50, 20, 20, 10, 10, 5, 5, 100]);
  });
  it('deals 11 (or 15) cards, lays red 3s down and conserves all 108 cards', () => {
    for (const n of [4, 2] as const) for (let seed = 1; seed <= 30; seed++) {
      const s = newMatch(n, seed); expect(all(s)).toHaveLength(108); expect(new Set(all(s)).size).toBe(108);
      s.hands.forEach((h) => { expect(h.length).toBe(n === 4 ? 11 : 15); expect(h.some((c) => c.rank === 3 && (c.suit === 'H' || c.suit === 'D'))).toBe(false); });
      expect(s.pile).toHaveLength(1);
    }
  });
  it('melds: 3+ cards, naturals outnumber wilds, max three wilds, no 2s or 3s as a rank', () => {
    const ctx = { n: 4 as const, hand: ['9S#0', '9H#0', '9D#0', '2S#0', '2H#0', 'JK1#0', '5C#0', '5D#0', '7C#0'].map(C), myMelds: [], pile: [], frozen: false, minMeld: 0 };
    expect(tryMelds(ctx, [{ rank: 9, uids: ['9S#0', '9H#0', '9D#0'] }]).ok).toBe(true);
    expect(tryMelds(ctx, [{ rank: 9, uids: ['9S#0', '9H#0'] }]).ok).toBe(false);
    expect(tryMelds(ctx, [{ rank: 9, uids: ['9S#0', '2S#0', '2H#0'] }]).ok).toBe(false); // 1 natural, 2 wild
    expect(tryMelds(ctx, [{ rank: 9, uids: ['9S#0', '9H#0', '2S#0'] }]).ok).toBe(true);
    expect(tryMelds(ctx, [{ rank: 2, uids: ['2S#0', '2H#0', 'JK1#0'] }]).ok).toBe(false);
    expect(tryMelds(ctx, [{ rank: 5, uids: ['5C#0', '5D#0', '7C#0'] }]).ok).toBe(false);
    const wild3 = { ...ctx, hand: ['9S#0', '9H#0', '9D#0', '9C#0', '2S#0', '2H#0', 'JK1#0', '2D#0'].map(C) };
    expect(tryMelds(wild3, [{ rank: 9, uids: ['9S#0', '9H#0', '9D#0', '9C#0', '2S#0', '2H#0', 'JK1#0', '2D#0'] }]).ok).toBe(false); // four wilds
  });
  it('black 3s only go down when going out; you cannot meld down to one or no cards without a canasta', () => {
    const ctx = { n: 4 as const, hand: ['3S#0', '3C#0', '3S#1', '9H#0'].map(C), myMelds: [], pile: [], frozen: false, minMeld: 0 };
    expect(tryMelds(ctx, [{ rank: 3, uids: ['3S#0', '3C#0', '3S#1'] }]).ok).toBe(false); // no canasta: leaves one card
    const withCan = { ...ctx, myMelds: [{ rank: 7, cards: ['7S#0', '7H#0', '7D#0', '7C#0', '7S#1', '7H#1', '7D#1'].map(C) }] };
    expect(tryMelds(withCan, [{ rank: 3, uids: ['3S#0', '3C#0', '3S#1'] }]).ok).toBe(true);
    expect(tryMelds({ ...withCan, hand: [...withCan.hand, C('4D#0'), C('4H#0')] }, [{ rank: 3, uids: ['3S#0', '3C#0', '3S#1'] }]).ok).toBe(false); // more than one card left
  });
  it('a natural canasta stays natural; a mixed canasta takes wilds up to three', () => {
    const nat7 = ['8S#0', '8H#0', '8D#0', '8C#0', '8S#1', '8H#1', '8D#1'].map(C);
    const ctx = { n: 4 as const, hand: ['2S#0', '8C#1', '4D#0'].map(C), myMelds: [{ rank: 8, cards: nat7 }], pile: [], frozen: false, minMeld: 0 };
    expect(tryMelds(ctx, [{ rank: 8, uids: ['2S#0'] }]).ok).toBe(false);
    expect(tryMelds(ctx, [{ rank: 8, uids: ['8C#1'] }]).ok).toBe(true);
    const mixed = { ...ctx, myMelds: [{ rank: 8, cards: ['8S#0', '8H#0', '8D#0', '8C#0', '8S#1', '2H#0', '2D#0'].map(C) }] };
    expect(tryMelds(mixed, [{ rank: 8, uids: ['2S#0'] }]).ok).toBe(true);
  });
  it('opening meld minimums follow the score at the start of the hand', () => {
    expect([-5, 0, 1499, 1500, 2999, 3000].map(minMeld)).toEqual([15, 50, 50, 90, 90, 120]);
    const s = base(); s.hands[0] = ['5S#0', '5H#0', '5D#0', '9C#0', '9D#0', '9H#0', '4C#0'].map(C); s.hands[1] = [C('4H#0')]; s.hands[2] = [C('4D#0')]; s.hands[3] = [C('6D#0')];
    const small = apply(s, 0, { type: 'meld', plans: [{ rank: 5, uids: ['5S#0', '5H#0', '5D#0'] }] });
    expect(small.ok).toBe(false); // 15 < 50
    const big = apply(s, 0, { type: 'meld', plans: [{ rank: 5, uids: ['5S#0', '5H#0', '5D#0'] }, { rank: 9, uids: ['9C#0', '9D#0', '9H#0'] }] });
    expect(big.ok).toBe(false); // 15 + 30 = 45 < 50
    s.startScores = [1500, 0]; expect(apply(s, 0, { type: 'meld', plans: [{ rank: 9, uids: ['9C#0', '9D#0', '9H#0'] }] }).ok).toBe(false);
    s.startScores = [-100, 0]; expect(apply(s, 0, { type: 'meld', plans: [{ rank: 5, uids: ['5S#0', '5H#0', '5D#0'] }] }).ok).toBe(true);
  });
  it('discard pile: blocked by wild/black 3; frozen needs a natural pair; unfrozen adds to a meld; opening minimum counts the top card', () => {
    const mk = (pileTop: string, hand: string[], melds: CCard[] = [], frozen = false, minM = 50) => ({ n: 4 as const, hand: hand.map(C), myMelds: melds.length ? [{ rank: melds[0].rank, cards: melds }] : [], pile: [C('4D#0'), C(pileTop)], frozen, minMeld: minM });
    expect(tryPickup(mk('2S#0', ['9S#0', '9H#0']), [{ rank: 2, uids: [] }]).ok).toBe(false);
    expect(tryPickup(mk('3C#0', ['9S#0', '9H#0']), [{ rank: 3, uids: [] }]).ok).toBe(false);
    // top K, team already open: natural pair from hand works
    const kMeld = ['9S#0', '9H#0', '9D#0'].map(C);
    expect(tryPickup(mk('13S#0', ['13H#0', '13D#0', '5C#0'], kMeld, false, 50), [{ rank: 13, uids: ['13H#0', '13D#0'] }]).ok).toBe(true);
    // frozen pile + natural + wild: refused; natural pair: accepted
    expect(tryPickup(mk('13S#0', ['13H#0', '2D#0'], kMeld, true, 50), [{ rank: 13, uids: ['13H#0', '2D#0'] }]).ok).toBe(false);
    // adding to an existing king meld with one card: only when unfrozen
    const kings = ['13C#0', '13D#0', '13H#0'].map(C);
    expect(tryPickup(mk('13S#0', ['5C#0'], kings, false, 50), [{ rank: 13, uids: [] }]).ok).toBe(true);
    expect(tryPickup(mk('13S#0', ['5C#0'], kings, true, 50), [{ rank: 13, uids: [] }]).ok).toBe(false);
    // not open yet: the pile counts as frozen and the opening minimum applies (K K K = 30 < 50)
    expect(tryPickup(mk('13S#0', ['13H#0', '13D#0', '9C#0'], [], false, 50), [{ rank: 13, uids: ['13H#0', '13D#0'] }]).ok).toBe(false);
    expect(tryPickup(mk('13S#0', ['13H#0', '13D#0', '9C#0'], [], false, 30), [{ rank: 13, uids: ['13H#0', '13D#0'] }]).ok).toBe(true);
  });
  it('going out needs a canasta; hand scoring matches a worked example', () => {
    const s = base(); const nat7 = ['13S#0', '13H#0', '13D#0', '13C#0', '13S#1', '13H#1', '13D#1'].map(C);
    s.melds = [[{ rank: 13, cards: nat7 }], [{ rank: 5, cards: ['5S#0', '5H#0', '5D#0'].map(C) }]];
    s.red3 = [[C('3H#0')], [C('3D#0'), C('3H#1')]];
    s.hands[0] = [C('8D#0')]; s.hands[1] = ['10H#0', '4C#0'].map(C); s.hands[2] = [C('9S#0')]; s.hands[3] = [C('JK1#0')];
    const r = apply(s, 0, { type: 'discard', uid: '8D#0' }); if (!r.ok) throw new Error(r.error);
    expect(r.state.phase).toBe('ended'); expect(r.state.outTeam).toBe(0);
    // team 0: melds 70 + natural canasta 500 + red 3 100 + out 100 − hand 10 = 760 ; team 1: 15 + 200 − (15+50) = 150
    expect(r.state.result!.map((x) => x.total)).toEqual([760, 150]); expect(r.state.scores).toEqual([760, 150]);
    const no = base(); no.melds = [[{ rank: 13, cards: ['13S#0', '13H#0', '13D#0'].map(C) }], []]; no.hands[0] = [C('8D#0')];
    expect(apply(no, 0, { type: 'discard', uid: '8D#0' }).ok).toBe(false);
  });
  it('red 3s count against a side with no melds; all four red 3s are worth 800; mixed canasta 300', () => {
    const s = base(); s.melds = [[{ rank: 7, cards: ['7S#0', '7H#0', '7D#0', '2C#0', '2S#0', '7C#0', '7S#1'].map(C) }], []];
    expect(canastaCount(s.melds[0])).toBe(1); expect(s.melds[0][0].cards.some(isWild)).toBe(true);
    s.red3 = [[C('3H#0'), C('3H#1'), C('3D#0'), C('3D#1')], [C('3H#0')].map((c) => ({ ...c, uid: 'x' }))];
    s.hands[0] = [C('8D#0')]; s.hands[2] = []; const r = apply(s, 0, { type: 'discard', uid: '8D#0' }); if (!r.ok) throw new Error(r.error);
    const [a, b] = r.state.result!; expect(a.canasta).toBe(300); expect(a.red3).toBe(800); expect(b.red3).toBe(-100);
  });
  it('two-player variant: draws two, needs two canastas to go out', () => {
    const s = newMatch(2, 5); expect(s.hands[0]).toHaveLength(15);
    const before = s.hands[0].length; const r = apply(s, s.turn, { type: 'draw' }); if (!r.ok) throw new Error(r.error);
    expect(r.state.hands[s.turn].length).toBeGreaterThanOrEqual(before + 2);
    const t = base(2); t.melds = [[{ rank: 13, cards: ['13S#0', '13H#0', '13D#0', '13C#0', '13S#1', '13H#1', '13D#1'].map(C) }], []]; t.hands[0] = [C('8D#0')];
    expect(apply(t, 0, { type: 'discard', uid: '8D#0' }).ok).toBe(false); // one canasta is not enough for two players
  });
  it('a view never carries another seat\'s hand or the stock contents', () => {
    const s = newMatch(4, 3); const v = viewFor(s, 1);
    expect(Object.keys(v)).not.toContain('hands'); expect(Object.keys(v)).not.toContain('stock'); expect(v.hand.map((c) => c.uid)).toEqual(s.hands[1].map((c) => c.uid));
    expect(v.handCounts).toEqual(s.hands.map((h) => h.length)); expect(ctxOf(v).myMelds).toEqual(s.melds[1]);
  });
  it('seeded simulations: hands and matches finish for 4 and 2 players on every level, cards conserved, no invalid AI move', () => {
    const play = (s0: CState, level: Level, seed: number): CState => {
      const rng = mulberry32(seed); let s = s0; let g = 0;
      while (s.phase !== 'ended') {
        if (++g > 4000) throw new Error('deadlock');
        const r = apply(s, s.turn, aiAction(viewFor(s, s.turn), level, rng)); if (!r.ok) throw new Error(`${r.error} (seat ${s.turn}, ${s.phase})`); s = r.state;
        if (g % 50 === 0) expect(new Set(all(s)).size).toBe(108);
      }
      return s;
    };
    for (const level of ['easy', 'medium', 'hard'] as Level[]) for (const n of [4, 2] as const) for (let seed = 1; seed <= 15; seed++) {
      const s = play(newMatch(n, seed * 13 + n), level, seed); expect(new Set(all(s)).size).toBe(108); expect(s.result).not.toBeNull();
    }
    // a whole match to 5000
    let m = newMatch(4, 77); let hands = 0;
    while (m.matchWinner === null && hands < 40) { m = play(m, 'medium', 900 + hands); hands++; if (m.matchWinner === null) m = nextHand(m); }
    expect(m.matchWinner).not.toBeNull(); expect(Math.max(...m.scores)).toBeGreaterThanOrEqual(5000);
  });
});
