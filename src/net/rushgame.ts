// UNO as a seated game for GameHost / GameClient (solo and family tables).
import { GameAdapter } from './gtable';
import { RAction, RState, RView, UNO_SECONDS, applyAction, chooseAction, matchWinner, newRound, nextRound, viewFor } from '../games/rush/engine';

const LEVEL: Array<'easy' | 'normal' | 'hard'> = ['normal', 'easy', 'normal', 'hard'];

export function rushAdapter(n: number): GameAdapter<RState, RView, RAction> {
  return {
    id: 'rush', seats: n,
    fresh: (target, seed) => newRound(seed, n, 1, [], target),
    next: (s) => nextRound(s),
    view: (s, seat) => viewFor(s, seat),
    apply: (s, seat, a, names) => applyAction(s, seat, a, (p) => names[p] ?? `Seat ${p + 1}`),
    isEnded: (s) => s.phase === 'ended',
    isMatchOver: (s) => matchWinner(s) !== null,
    ai: (s, isAi) => (s.phase === 'play' && isAi(s.turn) ? { seat: s.turn, action: chooseAction(viewFor(s, s.turn), LEVEL[s.turn % LEVEL.length]) } : null),
    deadline: (s) => (s.owes === null || s.owes === undefined || s.phase !== 'play' ? null : { seat: s.owes, ms: UNO_SECONDS * 1000, action: { t: 'penalty' }, key: `${s.round}:${s.owes}` })
  };
}
