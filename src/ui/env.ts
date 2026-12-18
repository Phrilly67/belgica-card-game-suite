// Atmospheric environments. CSS does the heavy lifting (flicker, pulse); only the chalet's snow uses a
// canvas, capped in particle count and throttled to ~30 fps. Everything stops under reduce-motion
// and when the tab is hidden.
import { h } from './dom';
import { EnvId, onSettings, settings } from './settings';

export const ENVIRONMENTS: { id: EnvId; name: string; blurb: string }[] = [
  { id: 'chalet', name: 'Christmas Chalet', blurb: 'Fairy lights, a frosted window and quiet snowfall.' },
  { id: 'mansion', name: 'Candlelit Mansion', blurb: 'Dark walnut, brass and two restless candles.' },
  { id: 'felt', name: 'Classic Green Felt', blurb: 'The honest card table. Nothing moves.' }
];

export class Environment {
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement | null = null;
  private raf = 0;
  private last = 0;
  private flakes: { x: number; y: number; r: number; v: number; d: number }[] = [];
  private off: () => void;
  private vis = () => (document.hidden ? this.stopSnow() : this.startSnow());

  constructor(host: HTMLElement) {
    this.el = h('div', { class: 'env' });
    host.prepend(this.el);
    this.build(settings().env);
    this.off = onSettings(() => this.build(settings().env));
    document.addEventListener('visibilitychange', this.vis);
  }

  private build(id: EnvId): void {
    this.stopSnow();
    this.el.className = `env env-${id}${settings().reduceMotion ? ' still' : ''}${settings().lowPower ? ' lite' : ''}`;
    this.el.replaceChildren();
    if (id === 'chalet') {
      const lights = h('div', { class: 'lights' });
      for (let i = 0; i < 18; i++) lights.append(h('i', { style: `--i:${i}` }));
      this.canvas = h('canvas', { class: 'snow' });
      this.el.append(h('div', { class: 'window' }, this.canvas), lights, h('div', { class: 'vignette' }));
      this.startSnow();
    } else if (id === 'mansion') {
      this.el.append(
        h('div', { class: 'candle c1' }, h('b'), h('span')),
        h('div', { class: 'candle c2' }, h('b'), h('span')),
        h('div', { class: 'vignette' })
      );
    } else {
      this.el.append(h('div', { class: 'vignette' }));
    }
  }

  private startSnow(): void {
    const s = settings();
    if (!this.canvas || s.reduceMotion || document.hidden) return;
    const canvas = this.canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const count = s.lowPower ? 0 : 55;
    const w = (canvas.width = 360);
    const hgt = (canvas.height = 240);
    this.flakes = Array.from({ length: count }, () => ({
      x: Math.random() * w, y: Math.random() * hgt, r: 0.8 + Math.random() * 2, v: 8 + Math.random() * 18, d: Math.random() * 6.28
    }));
    const tick = (t: number) => {
      this.raf = requestAnimationFrame(tick);
      if (t - this.last < 33) return; // ~30 fps is plenty for snow
      const dt = Math.min(0.1, (t - this.last) / 1000);
      this.last = t;
      ctx.clearRect(0, 0, w, hgt);
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (const f of this.flakes) {
        f.y += f.v * dt;
        f.x += Math.sin(t / 1400 + f.d) * 6 * dt;
        if (f.y > hgt + 3) {
          f.y = -3;
          f.x = Math.random() * w;
        }
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, 6.283);
        ctx.fill();
      }
    };
    this.raf = requestAnimationFrame(tick);
  }

  private stopSnow(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  destroy(): void {
    this.stopSnow();
    this.off();
    document.removeEventListener('visibilitychange', this.vis);
    this.el.remove();
  }
}
