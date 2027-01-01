import { trackResult } from '../core/telemetry';
export interface Stats {
  klondike: { played: number; won: number; bestScore: number; bestTime: number };
  rummy: { rounds: number; roundsWon: number; matchesWon: number };
  gin?: { hands: number; handsWon: number; matchesWon: number };
  freecell?: { played: number; won: number };
  spider?: { played: number; won: number };
  hearts?: { rounds: number; matchesWon: number };
  trumps?: { rounds: number; roundsWon: number; matchesWon: number };
  bridge?: { boards: number; made: number };
  shithead?: { games: number; shithead: number };
  rush?: { rounds: number; roundsWon: number; matchesWon: number };
  cribbage?: { matches: number; matchesWon: number };
  spades?: { deals: number; dealsWon: number; matchesWon: number };
  belote?: { deals: number; dealsWon: number; matchesWon: number };
  president?: { rounds: number; firsts: number; matchesWon: number };
  canasta?: { hands: number; handsWon: number; matchesWon: number };
}
const KEY = 'bc.stats.v1';
const blank = (): Stats => ({
  klondike: { played: 0, won: 0, bestScore: 0, bestTime: 0 },
  rummy: { rounds: 0, roundsWon: 0, matchesWon: 0 }
});
export function getStats(): Stats {
  try {
    return { ...blank(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return blank();
  }
}
export function mutateStats(fn: (s: Stats) => void): void {
  trackResult();
  const s = getStats();
  fn(s);
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}
