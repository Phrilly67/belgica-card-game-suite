// President computer players. They see only their own view (hand, table, counts): never the other hands.
import { Card } from '../../core/cards';
import { PAction, PView, legalSets, prank } from './engine';

export type Level = 'easy' | 'medium' | 'hard';

export function aiAction(v: PView, level: Level, rng: () => number): PAction {
  if (v.phase === 'exchange') {
    const g = v.gives.find((x) => x.from === v.seat)!;
    const hand = v.hand.slice();
    const pick = level === 'easy' ? hand.sort(() => rng() - 0.5).slice(0, g.count) : hand.sort((a, b) => prank(a) - prank(b)).slice(0, g.count);
    return { type: 'give', ids: pick.map((c) => c.id) };
  }
  const sets = legalSets(v.hand, v.table);
  if (!sets.length) return { type: 'pass' };
  const rankOf = (ids: string[]): number => prank(v.hand.find((c) => c.id === ids[0])!);
  if (level === 'easy') {
    if (v.table && rng() < 0.25) return { type: 'pass' };
    return { type: 'play', ids: sets[Math.floor(rng() * sets.length)] };
  }
  if (level === 'medium') return { type: 'play', ids: sets[0] }; // the lowest set that is legal
  // hard: lowest set, but keep pairs/triples together, hold back aces and twos unless it wins the game or someone is close to going out
  const group = (r: number): number => v.hand.filter((c: Card) => prank(c) === r).length;
  const nearOut = Math.min(...v.handCounts.filter((_, i) => i !== v.seat && !v.out.includes(i)));
  const scored = sets.map((ids) => {
    const r = rankOf(ids); const splits = group(r) > ids.length ? 3 : 0; // breaking up a bigger set is a cost
    return { ids, r, cost: r + splits + (r >= 14 ? 6 : 0) };
  }).sort((a, b) => a.cost - b.cost);
  const best = scored[0];
  if (v.table && best.r >= 14 && nearOut > 3 && v.hand.length > 3) return { type: 'pass' };
  return { type: 'play', ids: best.ids };
}
