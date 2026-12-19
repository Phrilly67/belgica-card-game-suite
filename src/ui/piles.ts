// Won-trick piles: a small face-down stack beside each player's spot, one card per trick won (max 6 drawn),
// with a count badge. Shared by the trick-taking games (Hearts, Bridge).
import { h } from './dom';
import { SpriteLayer } from './sprites';

export interface PileSpec { key: string; x: number; y: number; n: number; label?: string }
export const PILE_SCALE = 0.5;

/** Draw the piles into `layer`; ids go into `keep` so the caller's prune leaves them alone. */
export function renderPiles(layer: SpriteLayer, keep: Set<string>, piles: PileSpec[], z = 40): void {
  layer.root.querySelectorAll('.pilecount').forEach((e) => e.remove());
  const { cw, ch } = layer;
  for (const p of piles) {
    const shown = Math.min(6, p.n);
    for (let k = 0; k < shown; k++) {
      const id = `pile-${p.key}-${k}`;
      keep.add(id);
      layer.place(id, { x: p.x - (cw * (1 - PILE_SCALE)) / 2 + k * 1.8, y: p.y - (ch * (1 - PILE_SCALE)) / 2 - k * 1.8, z: z + k, up: false, scale: PILE_SCALE }, '');
    }
    if (p.n > 0) {
      const b = h('div', { class: 'pilecount' }, p.label ?? String(p.n));
      b.style.left = `${p.x + (cw * PILE_SCALE) / 2}px`;
      b.style.top = `${p.y + ch * PILE_SCALE + 3}px`;
      layer.root.append(b);
    }
  }
}
