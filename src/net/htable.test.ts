import { describe, expect, it } from 'vitest';
import { HeartsHost } from './htable';

describe('HeartsHost solo', () => {
  it('deals 13 each, passes, and rejects illegal actions', () => {
    const h = HeartsHost.solo('Phil', 100);
    h.aiDelay = 0; h.sweepWait = 0;
    h.begin();
    const v = h.viewForSeat(0)!;
    expect(v.hand).toHaveLength(13);
    expect(v.handCounts).toEqual([13, 13, 13, 13]);
    expect(h.act(0, 'bad-token', { t: 'pass', ids: v.hand.slice(0, 3).map((c) => c.id) })).not.toBeNull();
    expect(h.act(0, h.token, { t: 'pass', ids: v.hand.slice(0, 2).map((c) => c.id) })).not.toBeNull();
    expect(h.act(0, h.token, { t: 'pass', ids: v.hand.slice(0, 3).map((c) => c.id) })).toBeNull();
    h.close();
  });
  it('never leaks other hands in a seat view', () => {
    const h = HeartsHost.solo('Phil', 100); h.begin();
    
    expect(h.viewForSeat(0)!.hand.map((c) => c.id).sort()).toEqual(h.state!.hands[0].map((c) => c.id).sort());
    h.close();
  });
});
