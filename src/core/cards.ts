// Core card primitives shared by every game. No DOM, no game rules.

export type Suit = 'S' | 'H' | 'D' | 'C';
export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const RANK_LABEL = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export interface Card {
  /** Stable id, also the asset key in deck manifests: "1S" (ace of spades) … "13C". */
  id: string;
  suit: Suit;
  rank: number; // 1 (ace) … 13 (king)
}

export const isRed = (s: Suit): boolean => s === 'H' || s === 'D';

export function makeCard(rank: number, suit: Suit): Card {
  return { id: `${rank}${suit}`, rank, suit };
}

export function cardFromId(id: string): Card {
  const suit = id.slice(-1) as Suit;
  return makeCard(parseInt(id.slice(0, -1), 10), suit);
}

export function standardDeck(): Card[] {
  const d: Card[] = [];
  for (const s of SUITS) for (let r = 1; r <= 13; r++) d.push(makeCard(r, s));
  return d;
}

/** Every asset key a complete deck must provide (52 faces + 2 jokers). */
export const ALL_FACE_IDS: string[] = [...standardDeck().map((c) => c.id), 'JK1', 'JK2'];

/** Small, fast, seedable PRNG so every deal is reproducible (replays, daily challenges, sync). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(arr: readonly T[], rng: () => number): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function randomSeed(): number {
  return (Math.random() * 0xffffffff) >>> 0;
}

/** Deadwood-style point value used by Rummy scoring. Ace = 1, faces = 10. */
export const cardPoints = (c: Card): number => Math.min(c.rank, 10);
