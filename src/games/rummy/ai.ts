// Rummy AI. Works ONLY from a RummyView, so it cannot peek at other hands or the stock order.
import { aiName } from '../../core/ainames';
import { Card, cardPoints } from '../../core/cards';
import { RummyAction, RummyView, canLayOff, classify } from './engine';

export type AiLevel = 'easy' | 'normal' | 'hard';

export interface Personality {
  id: string;
  name: string;
  level: AiLevel;
  blurb: string;
  /** Warm, family-friendly one-liners. Shown sparingly by the UI. */
  quips: { win: string[]; lose: string[]; meld: string[] };
}

export const PERSONALITIES: Personality[] = [
  {
    id: 'tante-martine',
    name: 'Tante Martine',
    level: 'easy',
    blurb: 'Plays for the gossip, not the glory.',
    quips: {
      win: ['Oh! Did I win? How lovely!'],
      lose: ['Well played, schat. More speculoos?'],
      meld: ['Look at that, three in a row!']
    }
  },
  {
    id: 'oom-gaston',
    name: 'Oom Gaston',
    level: 'normal',
    blurb: 'A steady hand and a long memory for cards.',
    quips: {
      win: ['Experience, my friend. Experience.'],
      lose: ['Hm. I let you have that one.'],
      meld: ['And down they go.']
    }
  },
  {
    id: 'madame-eloise',
    name: 'Madame Eloïse',
    level: 'hard',
    blurb: 'Elegant, patient, and quietly ruthless.',
    quips: {
      win: ['Santé. Another round?'],
      lose: ['Magnifique. You have earned it.'],
      meld: ['Voilà.']
    }
  }
];

// ---------- hand analysis ----------

function candidateMelds(hand: Card[]): number[][] {
  const out: number[][] = [];
  const byRank = new Map<number, number[]>();
  const bySuit = new Map<string, number[]>();
  hand.forEach((c, i) => {
    byRank.set(c.rank, [...(byRank.get(c.rank) ?? []), i]);
    bySuit.set(c.suit, [...(bySuit.get(c.suit) ?? []), i]);
  });
  for (const idx of byRank.values()) {
    if (idx.length >= 3) {
      if (idx.length === 4) out.push(idx);
      for (let a = 0; a < idx.length; a++)
        for (let b = a + 1; b < idx.length; b++)
          for (let c = b + 1; c < idx.length; c++) out.push([idx[a], idx[b], idx[c]]);
    }
  }
  for (const idx of bySuit.values()) {
    // positions of each rank in this suit (ace may count as 1 and 14)
    const pos = new Map<number, number>();
    for (const i of idx) {
      pos.set(hand[i].rank, i);
      if (hand[i].rank === 1) pos.set(14, i);
    }
    for (let start = 1; start <= 12; start++) {
      const seq: number[] = [];
      for (let r = start; r <= 14; r++) {
        const i = pos.get(r);
        if (i === undefined) break;
        seq.push(i);
        if (seq.length >= 3) out.push(seq.slice());
      }
    }
  }
  return out.filter((m) => new Set(m).size === m.length);
}

/** Best disjoint melds in a hand (max points laid down). */
export function bestMelds(hand: Card[]): Card[][] {
  if (hand.length < 3) return [];
  const cands = candidateMelds(hand);
  const memo = new Map<string, { pts: number; pick: number[] }>();
  const value = (m: number[]): number => m.reduce((a, i) => a + cardPoints(hand[i]), 0);
  const search = (from: number, mask: number): { pts: number; pick: number[] } => {
    const key = `${from}:${mask}`;
    const hit = memo.get(key);
    if (hit) return hit;
    let best = { pts: 0, pick: [] as number[] };
    for (let k = from; k < cands.length; k++) {
      const m = cands[k];
      let bits = 0;
      for (const i of m) bits |= 1 << i;
      if (mask & bits) continue;
      const sub = search(k + 1, mask | bits);
      const pts = value(m) + sub.pts;
      if (pts > best.pts) best = { pts, pick: [k, ...sub.pick] };
    }
    memo.set(key, best);
    return best;
  };
  return search(0, 0).pick.map((k) => cands[k].map((i) => hand[i]));
}

const meldedPoints = (hand: Card[]): number =>
  bestMelds(hand).reduce((a, m) => a + m.reduce((b, c) => b + cardPoints(c), 0), 0);

/** How promising a loose card is (pairs, neighbours in suit). Higher = keep. */
function potential(card: Card, others: Card[]): number {
  let p = 0;
  for (const o of others) {
    if (o.id === card.id) continue;
    if (o.rank === card.rank) p += 3;
    if (o.suit === card.suit) {
      const d = Math.abs(o.rank - card.rank);
      if (d === 1) p += 2.5;
      else if (d === 2) p += 1.2;
    }
  }
  return p;
}

// ---------- decision making ----------

const rnd = Math.random;

export function chooseAction(view: RummyView, level: AiLevel): RummyAction {
  const hand = view.hand;

  if (view.phase === 'draw') {
    const top = view.discard[view.discard.length - 1];
    if (top && view.stockCount + view.discard.length > 1) {
      const gain = meldedPoints([...hand, top]) - meldedPoints(hand);
      const layoff = view.melds.some((m) => canLayOff(m, top));
      const wants = gain > 0 || layoff || (level === 'hard' && potential(top, hand) >= 5);
      const mistake = level === 'easy' ? rnd() < 0.3 : level === 'normal' ? rnd() < 0.08 : 0;
      if (wants && !mistake) return { t: 'drawDiscard' };
    }
    return { t: 'drawStock' };
  }

  // play phase: meld → lay off → discard
  const skipChance = level === 'easy' ? 0.25 : 0;
  const melds = bestMelds(hand);
  if (melds.length && rnd() >= skipChance) return { t: 'meld', ids: melds[0].map((c) => c.id) };

  for (const c of hand) {
    if (rnd() < skipChance) continue;
    for (const m of view.melds) {
      if (canLayOff(m, c)) {
        // never strand yourself with a single un-discardable card unless it wins
        return { t: 'layoff', id: c.id, meldId: m.id };
      }
    }
  }

  // discard
  const inMeld = new Set(melds.flat().map((c) => c.id));
  let pool = hand.filter((c) => !inMeld.has(c.id));
  if (!pool.length) pool = hand.slice();
  if (view.drawnFromDiscard && hand.length > 1) pool = pool.filter((c) => c.id !== view.drawnFromDiscard);
  if (!pool.length) pool = hand.filter((c) => c.id !== view.drawnFromDiscard);
  const scored = pool.map((c) => {
    const pot = potential(c, hand);
    const noise = level === 'easy' ? rnd() * 6 : level === 'normal' ? rnd() * 1.5 : 0;
    return { c, s: pot - cardPoints(c) * 0.15 + noise };
  });
  scored.sort((a, b) => a.s - b.s);
  return { t: 'discard', id: scored[0].c.id };
}

/** Utility for the UI: can the currently selected cards be melded as-is? */
export const meldPreview = (cards: Card[]) => classify(cards);

// the first two computer players take the family's custom names (Settings); the third keeps its own unless renamed
PERSONALITIES.forEach((p, i) => {
  const def = p.name;
  Object.defineProperty(p, 'name', { get: () => aiName(i, def), enumerable: true });
});
