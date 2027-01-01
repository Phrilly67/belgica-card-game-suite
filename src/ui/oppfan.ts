// Face-down fans for the other players (backs only: the faces never reach this device), so you can see how many cards each one holds.
import type { SpriteLayer } from './sprites';

export const OPP_FAN = 0.42;
/** gap between neighbouring cards in an opponent's fan, as a share of one visible card width: wide enough to count the cards at a glance */
export const OPP_STEP = 0.62;
export interface Geo { W: number; H: number; cw: number; ch: number; m: number }
export interface FanSpot { cx: number; cy: number; axis: 'h' | 'v'; side: 'top' | 'left' | 'right'; maxSpan?: number }

/** half the length of a full 13-card fan (used to park piles clear of it) */
export const fanHalf = (L: Geo): number => (L.cw * OPP_FAN * (12 * OPP_STEP + 1)) / 2;
/** seats 1 = West (left), 2 = North (top), 3 = East (right) */
export function seatFan(seat: number, L: Geo, sideY = 0.3): FanSpot {
  if (seat === 1) return { cx: L.m + (L.ch * OPP_FAN) / 2 + 2, cy: L.H * sideY, axis: 'v', side: 'left' };
  if (seat === 3) return { cx: L.W - L.m - (L.ch * OPP_FAN) / 2 - 2, cy: L.H * sideY, axis: 'v', side: 'right' };
  return { cx: L.W / 2, cy: 4 + (L.ch * OPP_FAN) / 2, axis: 'h', side: 'top' };
}
/** unscaled top-left that puts a card's centre on a fan's centre (where cards fly out of / into) */
export const fanOrigin = (f: FanSpot, L: Geo): { x: number; y: number } => ({ x: f.cx - L.cw / 2, y: f.cy - L.ch / 2 });

export function drawFan(layer: SpriteLayer, keep: Set<string>, prefix: string, count: number, f: FanSpot, L: Geo, from?: { x: number; y: number }, delayEach = 0): void {
  const vw = L.cw * OPP_FAN;
  const st = f.maxSpan ? Math.min(vw * OPP_STEP, Math.max(2, (f.maxSpan - vw) / Math.max(1, count - 1))) : vw * OPP_STEP;
  for (let k = 0; k < count; k++) {
    const t = count > 1 ? k / (count - 1) - 0.5 : 0;
    const off = (k - (count - 1) / 2) * st;
    const tilt = t * Math.min(26, count * 3);
    let x: number, y: number, rot: number;
    if (f.axis === 'h') { x = f.cx + off; y = f.cy + Math.abs(t) * 6; rot = tilt; }
    else { x = f.cx + (f.side === 'left' ? -1 : 1) * -Math.abs(t) * 6; y = f.cy + off; rot = (f.side === 'left' ? 90 : -90) + tilt; }
    const id = `${prefix}-${k}`;
    keep.add(id);
    layer.place(id, { x: x - L.cw / 2, y: y - L.ch / 2, z: 40 + k, up: false, scale: OPP_FAN, rot, from: !layer.has(id) && from ? { ...from, up: false } : undefined, delay: delayEach * k }, '');
  }
}
