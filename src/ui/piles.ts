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
    // one card back per trick, laid alternately upright and crosswise so the count can be read at a glance
    const PER = 7, step = cw * 0.2, rowH = ch * PILE_SCALE * 0.62, tw = ch * PILE_SCALE;
    const cols = Math.min(PER, Math.max(1, p.n)), rowsN = Math.ceil(p.n / PER);
    const W = layer.root.clientWidth || 0, spanW = step * (cols - 1) + tw;
    let ox = p.x;
    if (W && ox + spanW > W - 4) ox = Math.max(4, W - 4 - spanW);
    for (let k = 0; k < p.n; k++) {
      const id = `pile-${p.key}-${k}`;
      keep.add(id);
      const col = k % PER, row = Math.floor(k / PER), cross = k % 2 === 1;
      const mx = ox + tw / 2 + col * step, my = p.y + (ch * PILE_SCALE) / 2 + row * rowH;
      layer.place(id, { x: mx - cw / 2, y: my - ch / 2, z: z + k, up: false, scale: PILE_SCALE, rot: cross ? 90 : 0 }, '');
    }
    if (p.n > 0) {
      const b = h('div', { class: 'pilecount' }, p.label ?? String(p.n));
      b.style.left = `${Math.min(Math.max(ox + (cw * PILE_SCALE) / 2, 44), (W || 9999) - 44)}px`;
      b.style.top = `${p.y + (rowsN - 1) * rowH + ch * PILE_SCALE + 3}px`;
      layer.root.append(b);
    }
  }
}
