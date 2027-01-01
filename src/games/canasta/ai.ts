// Canasta computer players. They see only their seat's view: own hand, public melds, the open discard pile and counts.
import { minimalPickup, CAction, CCard, CView, Ctx, Plan, ctxOf, isBlack3, isWild, tryMelds, tryPickup, cardPts } from './engine';

export type Level = 'easy' | 'medium' | 'hard';
const natOf = (hand: CCard[], rank: number): CCard[] => hand.filter((c) => !isWild(c) && c.rank === rank);

function groups(hand: CCard[], skip: number[] = []): { rank: number; cards: CCard[] }[] {
  const out: { rank: number; cards: CCard[] }[] = [];
  for (const r of [1, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4]) { if (skip.includes(r)) continue; const c = natOf(hand, r); if (c.length >= 3) out.push({ rank: r, cards: c }); }
  return out;
}

function pickupPlans(ctx: Ctx): Plan[] | null {
  const top = ctx.pile[ctx.pile.length - 1]; if (!top) return null;
  const nat = natOf(ctx.hand, top.rank), wild = ctx.hand.filter(isWild);
  const bases: Plan[] = [];
  if (nat.length >= 2) bases.push({ rank: top.rank, uids: nat.map((c) => c.uid) });
  if (ctx.myMelds.some((m) => m.rank === top.rank)) bases.push({ rank: top.rank, uids: nat.map((c) => c.uid) });
  if (nat.length >= 1 && wild.length >= 1) bases.push({ rank: top.rank, uids: [nat[0].uid, wild[0].uid] });
  for (const base of bases) {
    const plans = [base];
    if (tryPickup(ctx, plans).ok) return plans;
    for (const g of groups(ctx.hand, [top.rank]).sort((a, b) => b.cards.length * b.rank - a.cards.length * a.rank)) { // reach the opening minimum with other sets from the hand
      plans.push({ rank: g.rank, uids: g.cards.map((c) => c.uid) });
      if (tryPickup(ctx, plans).ok) return plans;
    }
  }
  return null;
}

function meldPlans(ctx: Ctx, level: Level): Plan[] {
  let plans: Plan[] = [];
  const add = (p: Plan): void => { const t = [...plans, p]; if (tryMelds(ctx, t).ok) plans = t; };
  for (const m of ctx.myMelds) { const nat = natOf(ctx.hand, m.rank); if (nat.length) add({ rank: m.rank, uids: nat.map((c) => c.uid) }); }
  for (const g of groups(ctx.hand, plans.map((p) => p.rank))) add({ rank: g.rank, uids: g.cards.map((c) => c.uid) });
  if (level !== 'easy') {
    const wilds = ctx.hand.filter(isWild);
    let w = 0;
    for (const m of ctx.myMelds) { // a wild card that finishes a canasta
      const used = plans.flatMap((p) => p.uids);
      if (m.cards.length === 6 && w < wilds.length && !used.includes(wilds[w].uid) && m.cards.filter(isWild).length < 3) { const before = plans; add({ rank: m.rank, uids: [wilds[w].uid] }); if (plans !== before) w++; }
    }
    if (level === 'hard' || ctx.hand.length > 7) for (const r of [1, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4]) { // two naturals + a wild make a new meld
      const used = plans.flatMap((p) => p.uids); const nat = natOf(ctx.hand, r).filter((c) => !used.includes(c.uid)); const free = wilds.filter((c) => !used.includes(c.uid));
      if (nat.length === 2 && free.length && !plans.some((p) => p.rank === r) && !ctx.myMelds.some((m) => m.rank === r)) add({ rank: r, uids: [...nat.map((c) => c.uid), free[0].uid] });
    }
  }
  if (!plans.length) return [];
  const r = tryMelds(ctx, plans); if (!r.ok) return [];
  if (ctx.myMelds.length === 0 && r.pts < ctx.minMeld) return []; // cannot open yet
  return plans;
}

function discardChoice(v: CView, level: Level, rng: () => number): string {
  const hand = v.hand; if (hand.length === 1) return hand[0].uid;
  if (level === 'easy') { const pool = hand.filter((c) => !isWild(c)); const p = pool.length ? pool : hand; return p[Math.floor(rng() * p.length)].uid; }
  const enemy = v.melds[1 - v.team].map((m) => m.rank);
  const mine = v.melds[v.team].map((m) => m.rank);
  let best = hand[0], bestCost = Infinity;
  for (const c of hand) {
    const same = hand.filter((x) => x.rank === c.rank).length;
    let cost = isWild(c) ? 200 : same * 12 + (mine.includes(c.rank) ? 40 : 0) + cardPts(c) * 0.3;
    if (isBlack3(c)) cost = -60; // a black 3 is the safest discard: it blocks the pile
    if (level === 'hard' && enemy.includes(c.rank) && !v.frozen) cost += 35; // do not feed the opponents' melds
    cost += rng() * 0.5;
    if (cost < bestCost) { bestCost = cost; best = c; }
  }
  return best.uid;
}

export function aiAction(v: CView, level: Level, rng: () => number): CAction {
  const ctx = ctxOf(v);
  if (v.phase === 'draw') {
    if (v.stockCount === 0) { const forced = pickupPlans(ctx) ?? minimalPickup(ctx); if (forced) return { type: 'pickup', plans: forced }; }
    if (level !== 'easy') {
      const pl = pickupPlans(ctx);
      const top = v.pile[v.pile.length - 1];
      if (pl && top && (v.pile.length >= (level === 'hard' ? 2 : 3) || ctx.myMelds.some((m) => m.rank === top.rank))) return { type: 'pickup', plans: pl };
    }
    return { type: 'draw' };
  }
  const plans = meldPlans(ctx, level);
  if (plans.length) return { type: 'meld', plans };
  return { type: 'discard', uid: discardChoice(v, level, rng) };
}
