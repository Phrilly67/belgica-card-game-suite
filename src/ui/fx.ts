// Celebrations and the mischievous Christmas jester. Both honour reduce-motion and the jester toggle.
import { h } from './dom';
import { settings } from './settings';

export function celebrate(host: HTMLElement, ms = 2600): void {
  const s = settings();
  if (s.reduceMotion) return;
  const canvas = h('canvas', { class: 'confetti' });
  host.append(canvas);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = (canvas.width = host.clientWidth * dpr);
  const H = (canvas.height = host.clientHeight * dpr);
  const ctx = canvas.getContext('2d')!;
  const colors = ['#e6cd8a', '#b8923a', '#a3202c', '#2f7650', '#f7f0dd', '#5b7bd5'];
  const n = s.lowPower ? 60 : 160;
  const ps = Array.from({ length: n }, () => ({
    x: W / 2 + (Math.random() - 0.5) * W * 0.2, y: H * 0.62,
    vx: (Math.random() - 0.5) * 16 * dpr, vy: (-6 - Math.random() * 14) * dpr,
    r: (3 + Math.random() * 4) * dpr, c: colors[(Math.random() * colors.length) | 0], a: Math.random() * 6, va: (Math.random() - 0.5) * 0.4
  }));
  const t0 = performance.now();
  const step = (t: number) => {
    const age = t - t0;
    ctx.clearRect(0, 0, W, H);
    for (const p of ps) {
      p.vy += 0.35 * dpr;
      p.x += p.vx;
      p.y += p.vy;
      p.a += p.va;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.a);
      ctx.globalAlpha = Math.max(0, 1 - age / ms);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
      ctx.restore();
    }
    if (age < ms) requestAnimationFrame(step);
    else canvas.remove();
  };
  requestAnimationFrame(step);
}

const JESTER_SVG = `<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<path d="M8 34C6 14 14 6 22 4C24 14 28 18 32 20C36 18 40 14 42 4C50 6 58 14 56 34Z" fill="#a3202c" stroke="#14213d" stroke-width="2"/>
<path d="M22 4C27 18 37 18 42 4C38 12 26 12 22 4Z" fill="#245c3f"/>
<circle cx="22" cy="4" r="4" fill="#e6cd8a" stroke="#b8923a"/><circle cx="42" cy="4" r="4" fill="#e6cd8a" stroke="#b8923a"/>
<circle cx="7" cy="35" r="4" fill="#e6cd8a" stroke="#b8923a"/><circle cx="57" cy="35" r="4" fill="#e6cd8a" stroke="#b8923a"/>
<circle cx="32" cy="45" r="15" fill="#fff6e2" stroke="#14213d" stroke-width="2"/>
<circle cx="27" cy="42" r="2" fill="#14213d"/><circle cx="37" cy="42" r="2" fill="#14213d"/>
<path d="M26 49C29 54 35 54 38 49" fill="none" stroke="#a3202c" stroke-width="2" stroke-linecap="round"/></svg>`;

export const QUIPS = {
  win: ['Magnifique! Even the snowmen are clapping.', 'Well played! Shall we tell the neighbours?', 'A triumph worthy of a Flemish tapestry.'],
  stuck: ['Hmm. That column has a mind of its own.', 'No moves left. A fresh deal, perhaps?', 'Even I would resign here, and I wear bells.'],
  start: ['Ah, a fresh deck. Smells like speculoos.', 'May the cards be ever in your favour.'],
  nice: ['Oooh, tidy.', 'Hup! Straight to the foundation.', 'Smooth as Belgian chocolate.'],
  hand: ['Careful, I can almost see your cards. (I cannot. Promise.)']
};

export class Jester {
  readonly el: HTMLElement;
  private bubble: HTMLElement;
  private timer = 0;
  private last = 0;
  constructor(host: HTMLElement) {
    this.bubble = h('div', { class: 'bubble' });
    this.el = h('div', { class: 'jester', 'aria-hidden': 'true' });
    this.el.innerHTML = JESTER_SVG;
    this.el.append(this.bubble);
    host.append(this.el);
  }
  /** `force` bypasses the cool-down (used for wins). Quiet by default: surprises must feel special. */
  say(text: string, force = false): void {
    if (!settings().jester) return;
    const now = Date.now();
    if (!force && now - this.last < 25000) return;
    this.last = now;
    this.bubble.textContent = text;
    this.el.classList.add('show');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.el.classList.remove('show'), 3800);
  }
  pick(list: string[], force = false): void {
    this.say(list[(Math.random() * list.length) | 0], force);
  }
  destroy(): void {
    clearTimeout(this.timer);
    this.el.remove();
  }
}
