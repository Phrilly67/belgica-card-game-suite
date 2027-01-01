// Spades on the shared seated-game host (4 seats: you and your partner opposite).
import { mulberry32 } from '../../core/cards';
import type { GameAdapter } from '../../net/gtable';
import { Level, aiAction } from './ai';
import { SAction, SState, SView, apply, newMatch, nextDeal, viewFor } from './engine';

export function spadesAdapter(level: Level): GameAdapter<SState, SView, SAction> {
  return {
    id: 'spades', seats: 4,
    fresh: (_t, seed) => newMatch(seed),
    next: nextDeal, view: viewFor,
    apply: (s, seat, a) => apply(s, seat, a),
    isEnded: (s) => s.phase === 'ended', isMatchOver: (s) => s.matchWinner !== null,
    ai: (s, isAi) => isAi(s.turn) ? { seat: s.turn, action: aiAction(viewFor(s, s.turn), level, mulberry32((s.seed * 31 + s.version * 7919) >>> 0)) } : null,
    sweep: (s) => s.phase === 'play' && s.trick.length === 0 && s.lastTrick !== null
  };
}
