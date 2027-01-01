// Cribbage computer players. They see only their own view: own hand, the cards played, counts. Never the other hands or the crib.
import { Card, standardDeck } from '../../core/cards';
import { CAction, CView, discardCount } from './engine';
import { cribValue, pegScore, scoreHand } from './score';

export type Level = 'easy' | 'medium' | 'hard';

function combos<T>(a: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (a.length < k) return [];
  return [...combos(a.slice(1), k - 1).map((c) => [a[0], ...c]), ...combos(a.slice(1), k)];
}

/** expected hand score over every starter the seat cannot see */
function expected(keep: Card[], unseen: Card[]): number {
  let t = 0; for (const st of unseen) t += scoreHand(keep, st).total; return t / unseen.length;
}

export function discardChoice(v: CView, level: Level, rng: () => number): Card[] {
  const need = discardCount(v.n);
  if (level === 'easy') return v.hand.slice().sort(() => rng() - 0.5).slice(0, need);
  const keeps = combos(v.hand, v.hand.length - need);
  const mine = v.dealer === v.seat || (v.n === 4 && (v.dealer + 2) % 4 === v.seat);
  const seen = new Set(v.hand.map((c) => c.id));
  const unseen = standardDeck().filter((c) => !seen.has(c.id));
  let best: Card[] = keeps[0], bestV = -1e9;
  for (const keep of keeps) {
    const tossed = v.hand.filter((c) => !keep.includes(c));
    let val: number;
    if (level === 'medium') val = keep.length === 4 ? scoreHand(keep, { id: '0X', suit: 'X', rank: 0 } as unknown as Card).total : 0;
    else {
      val = expected(keep, unseen);
      // the crib helps the dealer and hurts everybody else: pairs, fifteens, neighbours and fives are dangerous to hand over
      let cribBonus = tossed.filter((c) => c.rank === 5).length * 1.2;
      if (tossed.length === 2) {
        if (tossed[0].rank === tossed[1].rank) cribBonus += 2;
        if (cribValue(tossed[0]) + cribValue(tossed[1]) === 15) cribBonus += 2;
        if (Math.abs(tossed[0].rank - tossed[1].rank) === 1) cribBonus += 1;
      }
      val += mine ? cribBonus * 0.6 : -cribBonus * 0.6;
    }
    val += rng() * 0.01;
    if (val > bestV) { bestV = val; best = keep; }
  }
  return v.hand.filter((c) => !best.includes(c));
}

export function pegChoice(v: CView, level: Level, rng: () => number): Card {
  const legal = v.hand.filter((c) => v.count + cribValue(c) <= 31);
  if (level === 'easy') return legal[Math.floor(rng() * legal.length)];
  const stack = v.stack.map((p) => p.card);
  const scored = legal.map((c) => {
    const pts = pegScore([...stack, c]).total; const nc = v.count + cribValue(c);
    let val = pts * 10;
    if (level === 'hard') {
      if (nc === 5 || nc === 21 || nc === 10) val -= 4; // hands the opponent a fifteen or a thirty-one
      if (!stack.length && c.rank === 5) val -= 3;
      if (!stack.length) val += c.rank <= 4 ? 1 : 0;
      if (nc < 15 && v.hand.length > 1) val -= 0.2 * cribValue(c); // keep low cards for later
    } else val -= 0.1 * cribValue(c);
    return { c, val: val + rng() * 0.01 };
  });
  return scored.sort((a, b) => b.val - a.val)[0].c;
}

export function aiAction(v: CView, level: Level, rng: () => number): CAction {
  if (v.phase === 'discard') return { type: 'discard', ids: discardChoice(v, level, rng).map((c) => c.id) };
  return { type: 'play', id: pegChoice(v, level, rng).id };
}
