// President on the shared seated-game host (solo and family tables).
import { mulberry32 } from '../../core/cards';
import type { GameAdapter } from '../../net/gtable';
import { aiAction, Level } from './ai';
import { PAction, PState, PView, apply, newMatch, nextRound, viewFor } from './engine';

export function presidentAdapter(n: number, level: Level): GameAdapter<PState, PView, PAction> {
  return {
    id: 'president', seats: n,
    fresh: (rounds, seed) => newMatch(n, rounds, seed),
    next: nextRound,
    view: viewFor,
    apply: (s, seat, a) => apply(s, seat, a),
    isEnded: (s) => s.phase === 'ended',
    isMatchOver: (s) => s.matchWinners !== null,
    ai: (s, isAi) => {
      const rng = mulberry32((s.seed * 31 + s.version * 7919) >>> 0);
      if (s.phase === 'exchange') { const g = s.gives.find((x) => isAi(x.from)); return g ? { seat: g.from, action: aiAction(viewFor(s, g.from), level, rng) } : null; }
      return isAi(s.turn) ? { seat: s.turn, action: aiAction(viewFor(s, s.turn), level, rng) } : null;
    }
  };
}
