import { describe, expect, it } from 'vitest';
import { cardFromId, mulberry32 } from '../../core/cards';
import { aiAction } from './ai';
import { BState, apply, belote32, legalCards, newMatch, nextDeal, points, strength, trickWinner, viewFor } from './engine';

const H = (...ids: string[]) => ids.map(cardFromId);
const T = (...p: [number, string][]) => p.map(([seat, id]) => ({ seat, card: cardFromId(id) }));

describe('belote cards and strength', () => {
  it('has 32 cards worth 152 points (162 with the last trick) for any trump', () => {
    const d = belote32(); expect(d).toHaveLength(32);
    for (const t of ['S', 'H', 'D', 'C'] as const) expect(d.reduce((a, c) => a + points(c, t), 0)).toBe(152);
  });
  it('ranks trumps J, 9, A, 10, K, Q, 8, 7 and plain suits A, 10, K, Q, J, 9, 8, 7', () => {
    const order = (ids: string[], t: 'H' | 'S') => ids.map(cardFromId).sort((a, b) => strength(b, t) - strength(a, t)).map((c) => c.rank);
    expect(order(['11H', '9H', '1H', '10H', '13H', '12H', '8H', '7H'].reverse(), 'H')).toEqual([11, 9, 1, 10, 13, 12, 8, 7]);
    expect(order(['7S', '8S', '9S', '11S', '12S', '13S', '10S', '1S'], 'H')).toEqual([1, 10, 13, 12, 11, 9, 8, 7]);
  });
});

describe('belote dealing and bidding', () => {
  it('deals 5 each and turns one card up, left of the dealer bids first', () => {
    const s = newMatch(5);
    expect(s.hands.every((h) => h.length === 5)).toBe(true); expect(s.up).toBeTruthy(); expect(s.stock).toHaveLength(11);
    expect(new Set([...s.hands.flat(), s.up!, ...s.stock].map((c) => c.id)).size).toBe(32);
    expect(s.turn).toBe((s.dealer + 1) % 4); expect(s.phase).toBe('bid1');
  });
  it('taking in round one: taker gets the turned card plus two, the others three; all have 8; trump is the turned suit', () => {
    let s = newMatch(9); const up = s.up!; const first = s.turn;
    expect(apply(s, (first + 1) % 4, { type: 'take' }).ok).toBe(false); // not your turn
    const r = apply(s, first, { type: 'take' }); if (!r.ok) throw new Error(r.error); s = r.state;
    expect(s.phase).toBe('play'); expect(s.trump).toBe(up.suit); expect(s.taker).toBe(first);
    expect(s.hands.every((h) => h.length === 8)).toBe(true); expect(s.hands[first].some((c) => c.id === up.id)).toBe(true);
    expect(new Set(s.hands.flat().map((c) => c.id)).size).toBe(32);
    expect(s.turn).toBe((s.dealer + 1) % 4);
  });
  it('round two needs another suit; four passes twice means a new deal by the next dealer', () => {
    let s = newMatch(11); const up = s.up!; const d0 = s.dealer;
    for (let i = 0; i < 4; i++) { const r = apply(s, s.turn, { type: 'pass' }); if (!r.ok) throw new Error(r.error); s = r.state; }
    expect(s.phase).toBe('bid2');
    expect(apply(s, s.turn, { type: 'take', suit: up.suit }).ok).toBe(false);
    expect(apply(s, s.turn, { type: 'take' }).ok).toBe(false);
    const other = (['S', 'H', 'D', 'C'] as const).find((x) => x !== up.suit)!;
    const ok = apply(s, s.turn, { type: 'take', suit: other }); expect(ok.ok).toBe(true);
    for (let i = 0; i < 4; i++) { const r = apply(s, s.turn, { type: 'pass' }); if (!r.ok) throw new Error(r.error); s = r.state; }
    expect(s.phase).toBe('bid1'); expect(s.dealer).toBe((d0 + 1) % 4); expect(s.round).toBe(1); expect(s.note).toMatch(/new deal/i);
  });
});

describe('belote play rules', () => {
  const trump = 'H' as const;
  it('must follow suit, must trump when void (unless partner is winning), must go over a trump', () => {
    // led spades by seat 0; seat 1 has no spades but has trumps: must trump
    expect(legalCards(H('1H', '7D', '9C'), T([0, '10S']), trump, 1).map((c) => c.id)).toEqual(['1H']);
    // partner (seat 3 for seat 1) winning: free
    expect(legalCards(H('1H', '7D', '9C'), T([3, '10S'], [0, '7S']), trump, 1)).toHaveLength(3);
    // has spades: must follow
    expect(legalCards(H('1H', '7S', '9C'), T([0, '10S']), trump, 1).map((c) => c.id)).toEqual(['7S']);
    // an opponent trumped already: must overtrump if possible
    expect(legalCards(H('9H', '7H', '9C'), T([0, '10S'], [1, '8H']), trump, 2).map((c) => c.id)).toEqual(['9H']);
    // cannot overtrump: any trump
    expect(legalCards(H('7H', '9C'), T([0, '10S'], [1, '11H']), trump, 2).map((c) => c.id)).toEqual(['7H']);
    // trump led: higher trump if you can
    expect(legalCards(H('13H', '7H', '1D'), T([0, '8H']), trump, 1).map((c) => c.id)).toEqual(['13H']);
    expect(legalCards(H('13H', '8H', '1D'), T([0, '10H']), trump, 1).map((c) => c.id)).toEqual(['13H', '8H']); // cannot go higher: any trump
  });
  it('winner: highest trump, else highest of the suit led (A > 10 > K ...)', () => {
    expect(trickWinner(T([0, '1S'], [1, '7H'], [2, '10S'], [3, '9S']), 'H')).toBe(1);
    expect(trickWinner(T([0, '10S'], [1, '1S'], [2, '13S'], [3, '1D']), 'H')).toBe(1);
    expect(trickWinner(T([0, '9H'], [1, '11H'], [2, '1H'], [3, '10H']), 'H')).toBe(1);
  });
});

function playToEnd(s: BState, level: 'easy' | 'medium' | 'hard', seed: number): BState {
  const rng = mulberry32(seed); let guard = 0;
  while (s.phase !== 'ended' && guard++ < 400) {
    const a = aiAction(viewFor(s, s.turn), level, rng); const r = apply(s, s.turn, a);
    if (!r.ok) throw new Error(`${level} seed ${seed}: ${JSON.stringify(a)} -> ${r.error}`);
    s = r.state;
  }
  return s;
}

describe('belote scoring', () => {
  it('every deal is worth 162 card points (plus bonuses) and the winner is decided correctly', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const s = playToEnd(newMatch(seed), (['easy', 'medium', 'hard'] as const)[seed % 3], seed);
      const r = s.result!; const raw = r.teams.reduce((a, t) => a + t.cardPts + t.lastTrick, 0);
      expect(raw).toBe(162);
      if (r.made) expect(r.teams[r.taker].total).toBeGreaterThan(r.teams[1 - r.taker].total);
      else expect(r.teams[1 - r.taker].total).toBeGreaterThanOrEqual(162);
      expect(s.scores[0] + s.scores[1]).toBe(r.teams[0].total + r.teams[1].total);
    }
  });
  it('announces belote then rebelote when K and Q of trump are played by the same hand, and scores 20 to that side', () => {
    let hit = false;
    for (let seed = 1; seed <= 200 && !hit; seed++) {
      let s = newMatch(seed); const rng = mulberry32(seed); const words: string[] = [];
      while (s.phase !== 'ended') { const a = aiAction(viewFor(s, s.turn), 'medium', rng); const r = apply(s, s.turn, a); if (!r.ok) throw new Error(r.error); s = r.state; if (s.announce && words[words.length - 1] !== `${s.announce.n}`) words.push(`${s.announce.n}`); }
      if (s.beloteSeat !== null) { hit = true; expect(words.length).toBe(2); expect(s.result!.teams[s.beloteSeat % 2].belote).toBe(20); }
    }
    expect(hit).toBe(true);
  });
  it('a taker who scores less than the defenders is "dedans": the defenders get 162', () => {
    let seen = false;
    for (let seed = 1; seed <= 120 && !seen; seed++) { const r = playToEnd(newMatch(seed), 'easy', seed).result!; if (!r.made) { seen = true; expect(r.teams[1 - r.taker].total).toBeGreaterThanOrEqual(162); } }
    expect(seen).toBe(true);
  });
  it('plays whole matches to 501 with all three levels and never offers an illegal move', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      let s = newMatch(77), deals = 0;
      while (s.matchWinner === null && deals < 40) { s = playToEnd(s, level, deals + 3); deals++; if (s.matchWinner === null) s = nextDeal(s); }
      expect(s.matchWinner).not.toBeNull(); expect(Math.max(...s.scores)).toBeGreaterThanOrEqual(501);
    }
  });
  it('views never reveal the other hands or the stock', () => {
    const s = newMatch(3); const v = viewFor(s, 0);
    expect(JSON.stringify(v)).not.toContain(s.hands[1][0].id + '"'); expect(v.hand).toHaveLength(5); expect((v as unknown as { stock?: unknown }).stock).toBeUndefined();
  });
});
