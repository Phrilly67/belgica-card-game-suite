// Fan geometry for a held hand: cards keep their horizontal spacing, but arc downwards towards the ends and
// tilt outwards, like cards held in a real hand. Pure maths, shared by Rummy and Gin.
export const FAN_DROP = 0.1; // ends sit this fraction of a card height lower than the middle
export interface FanPos { dy: number; rot: number }
export function fanAt(i: number, n: number, ch: number): FanPos {
  if (n < 2) return { dy: 0, rot: 0 };
  const t = i / (n - 1) - 0.5; // -0.5 .. 0.5
  const spread = Math.min(34, 3.4 * n); // degrees between the outermost cards; fewer cards, gentler fan
  return { dy: 4 * t * t * ch * FAN_DROP, rot: t * spread };
}
