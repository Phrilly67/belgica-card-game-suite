import { describe, expect, it } from 'vitest';
import { BState, Contract, aiCall, aiPlayCard, applyCall, applyPlay, hcp, legalCards, newBoard, nextBoard, scoreContract } from './engine';

const c = (level: number, den: number, dbl: 0 | 1 | 2 = 0): Contract => ({ level, den, declarer: 0, dbl });

describe('bridge scoring', () => {
  it('matches the standard table', () => {
    expect(scoreContract(c(4, 3), false, 10)).toBe(420);
    expect(scoreContract(c(3, 4), false, 9)).toBe(400);
    expect(scoreContract(c(2, 3), false, 8)).toBe(110);
    expect(scoreContract(c(1, 4), false, 8)).toBe(120);
    expect(scoreContract(c(6, 2), true, 12)).toBe(1430);
    expect(scoreContract(c(7, 4), false, 13)).toBe(1520);
    expect(scoreContract(c(4, 2, 1), true, 8)).toBe(-500);
    expect(scoreContract(c(3, 4), true, 6)).toBe(-300);
    expect(scoreContract(c(2, 3, 1), false, 8)).toBe(470); // 120 + 300 game + 50 insult
    expect(scoreContract(c(4, 2, 1), false, 7)).toBe(-500);
  });
});

function playBoard(s0: BState): BState {
  let s = s0;
  for (let g = 0; g < 200 && s.phase === 'bidding'; g++) {
    const call = aiCall(s, s.turn);
    const r = applyCall(s, s.turn, call);
    expect(r.ok).toBe(true);
    if (!r.ok) break;
    s = r.state;
  }
  for (let g = 0; g < 80 && s.phase === 'play'; g++) {
    const id = aiPlayCard(s, s.turn);
    expect(legalCards(s.hands[s.turn], s.trick).some((x) => x.id === id)).toBe(true);
    const r = applyPlay(s, s.turn, id);
    expect(r.ok).toBe(true);
    if (!r.ok) break;
    s = r.state;
  }
  return s;
}

describe('bridge flow', () => {
  it('deals 40 high-card points in total and 13 cards each', () => {
    const s = newBoard(12, 1);
    expect(s.hands.reduce((a, h) => a + hcp(h), 0)).toBe(40);
    expect(s.hands.every((h) => h.length === 13)).toBe(true);
  });
  it('rejects insufficient bids and illegal doubles', () => {
    let s = newBoard(2, 1);
    let r = applyCall(s, s.turn, { t: 'bid', level: 1, den: 3 }); expect(r.ok).toBe(true); if (r.ok) s = r.state;
    expect(applyCall(s, s.turn, { t: 'bid', level: 1, den: 2 }).ok).toBe(false);
    r = applyCall(s, s.turn, { t: 'dbl' }); expect(r.ok).toBe(true); if (r.ok) s = r.state;
    expect(applyCall(s, s.turn, { t: 'dbl' }).ok).toBe(false);
    expect(applyCall(s, s.turn, { t: 'rdbl' }).ok).toBe(true); // the doubled side may redouble
  });
  it('computer boards are legal, scored, and passed-out boards score nothing', () => {
    let contracts = 0, passed = 0, games = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const s = playBoard(newBoard(seed * 31, (seed % 16) + 1));
      expect(s.phase).toBe('ended');
      if (s.result!.passedOut) { passed++; expect(s.result!.nsPoints).toBe(0); continue; }
      contracts++;
      expect(s.tricks[0] + s.tricks[1]).toBe(13);
      expect(s.totals[0]).toBe(-s.totals[1]);
      if (s.contract!.level >= 4 || (s.contract!.level === 3 && s.contract!.den === 4)) games++;
    }
    expect(contracts).toBeGreaterThan(60);
    expect(games).toBeGreaterThan(5);
    expect(passed).toBeLessThan(60);
  });
  it('nextBoard rotates dealer and keeps totals', () => {
    const s = playBoard(newBoard(5, 1));
    const n = nextBoard(s);
    expect(n.board).toBe(2);
    expect(n.totals).toEqual(s.totals);
    expect(n.dealer).not.toBe(s.dealer);
  });
});
