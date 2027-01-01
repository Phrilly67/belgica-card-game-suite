// Cribbage on the shared seated-game host.
import { mulberry32 } from '../../core/cards';
import type { GameAdapter } from '../../net/gtable';
import { Level, aiAction } from './ai';
import { CAction, CState, CView, apply, isEnded, newMatch, nextDeal, viewFor } from './engine';

export function cribbageAdapter(n: 2 | 3 | 4, level: Level): GameAdapter<CState, CView, CAction> {
  return {
    id: 'cribbage', seats: n,
    fresh: (target, seed) => newMatch(n, target, seed),
    next: nextDeal, view: viewFor,
    apply: (s, seat, a) => apply(s, seat, a),
    isEnded, isMatchOver: (s) => s.winner !== null,
    ai: (s, isAi) => {
      const rng = mulberry32((s.seed * 31 + s.version * 7919) >>> 0);
      if (s.phase === 'discard') { const q = s.kept.findIndex((k, i) => k.length === 0 && isAi(i)); return q >= 0 ? { seat: q, action: aiAction(viewFor(s, q), level, rng) } : null; }
      return s.turn >= 0 && isAi(s.turn) ? { seat: s.turn, action: aiAction(viewFor(s, s.turn), level, rng) } : null;
    }
  };
}
