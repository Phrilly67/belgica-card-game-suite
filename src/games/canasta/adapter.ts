// Canasta on the shared seated-game host (solo and family tables).
import { mulberry32 } from '../../core/cards';
import type { GameAdapter } from '../../net/gtable';
import { aiAction, Level } from './ai';
import { CAction, CState, CView, apply, newMatch, nextHand, viewFor } from './engine';

export function canastaAdapter(n: 2 | 4, level: Level): GameAdapter<CState, CView, CAction> {
  return {
    id: 'canasta', seats: n,
    fresh: (_t, seed) => newMatch(n, seed),
    next: nextHand,
    view: viewFor,
    apply: (s, seat, a) => apply(s, seat, a),
    isEnded: (s) => s.phase === 'ended',
    isMatchOver: (s) => s.matchWinner !== null,
    ai: (s, isAi) => {
      if (!isAi(s.turn)) return null;
      return { seat: s.turn, action: aiAction(viewFor(s, s.turn), level, mulberry32((s.seed * 31 + s.version * 7919) >>> 0)) };
    }
  };
}
