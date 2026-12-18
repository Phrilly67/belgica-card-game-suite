// Environments. Two kinds:
//  - painted scenes (public/env/<id>/manifest.json): artwork + data describing what moves on it
//    (twinkling lights, water shimmer, snow, slow camera drift, music). Adding one = a folder, no code.
//  - CSS sketches (chalet, mansion, felt): lightweight fallbacks.
// Everything animates with compositor-only CSS except snow (one small canvas, capped, 30 fps).
// Reduce-motion and low-power freeze it all; hidden tabs pause it.
import { h } from './dom';
import { music } from './music';
import { onSettings, settings } from './settings';

interface Light { x: number; y: number; r: number; c: string }
interface Shimmer { x: number; y: number; w: number; h: number }
interface Variant { src: string; w: number; h: number; lights?: Light[]; shimmer?: Shimmer[] }
export interface SceneManifest {
  id: string; name: string; blurb: string; status?: 'placeholder' | 'final'; credit?: string;
  portrait: Variant; landscape?: Variant; snow?: boolean; drift?: boolean; tint?: string; music?: string[];
}
export interface EnvInfo { id: string; name: string; blurb: string; thumb?: string; placeholder?: boolean }

const SKETCHES: EnvInfo[] = [
  { id: 'chalet', name: 'Christmas Chalet', blurb: 'Fairy lights, a frosted window and quiet snowfall.' },
  { id: 'mansion', name: 'Candlelit Mansion', blurb: 'Dark walnut, brass and two restless candles.' },
  { id: 'felt', name: 'Classic Green Felt', blurb: 'The honest card table. Nothing moves.' }
];
const scenes = new Map<string, { m: SceneManifest; base: string }>();

export function listEnvironments(): EnvInfo[] {
  return [
    ...[...scenes.values()].map(({ m, base }) => ({ id: m.id, name: m.name, blurb: m.blurb, thumb: base + m.portrait.src, placeholder: m.status === 'placeholder' })),
    ...SKETCHES
  ];
}
/** kept for older imports */
export const ENVIRONMENTS = SKETCHES;

export async function loadScenes(root = import.meta.env.BASE_URL): Promise<void> {
  try {
    const fresh = `?t=${Date.now()}`;
    const ids: string[] = await (await fetch(`${root}env/index.json${fresh}`, { cache: 'no-store' })).json();
    await Promise.all(ids.map(async (id) => {
      try {
        const base = `${root}env/${id}/`;
        const m = (await (await fetch(base + 'manifest.json' + fresh, { cache: 'no-store' })).json()) as SceneManifest;
        if (m.id && m.portrait?.src) scenes.set(m.id, { m, base });
      } catch { /* skip broken scene */ }
    }));
  } catch { /* offline: sketches still work */ }
}
export const hasScene = (id: string): boolean => scenes.has(id) || SKETCHES.some((s) => s.id === id);
export const defaultEnv = (): string => scenes.keys().next().value ?? 'chalet';

export class Environment {
  readonly el: HTMLElement;
  private canvas: HTMLCanvasElement | null = null;
  private raf = 0;
  private last = 0;
  private flakes: { x: number; y: number; r: number; v: number; d: number }[] = [];
  private off: () => void;
  private ro: ResizeObserver | null = null;
  private orient: 'portrait' | 'landscape' | '' = '';
  private vis = () => (document.hidden ? this.stopSnow() : this.startSnow());

  /** `table` = a game is being played on top: add a readability veil. */
  constructor(host: HTMLElement, private table = false) {
    this.el = h('div', { class: 'env' });
    host.prepend(this.el);
    this.build();
    this.off = onSettings(() => this.build());
    document.addEventListener('visibilitychange', this.vis);
  }

  private frame(): HTMLElement {
    return h('div', { class: 'frame' }, h('i', { class: 'tl' }), h('i', { class: 'tr' }), h('i', { class: 'bl' }), h('i', { class: 'br' }));
  }

  private build(): void {
    this.stopSnow();
    this.ro?.disconnect();
    this.orient = '';
    const s = settings();
    const id = hasScene(s.env) ? s.env : defaultEnv();
    const scene = scenes.get(id);
    this.el.className = `env env-${scene ? 'scene' : id}${s.reduceMotion ? ' still' : ''}${s.lowPower ? ' lite' : ''}${this.table ? ' table' : ''}`;
    this.el.replaceChildren();
    if (scene) return this.buildScene(scene.m, scene.base);
    music.setPlaylist([]);
    if (id === 'chalet') {
      const lights = h('div', { class: 'lights' });
      for (let i = 0; i < 18; i++) lights.append(h('i', { style: `--i:${i}` }));
      this.canvas = h('canvas', { class: 'snow' });
      this.el.append(h('div', { class: 'window' }, this.canvas), lights, h('div', { class: 'vignette' }));
      this.startSnow();
    } else if (id === 'mansion') {
      this.el.append(h('div', { class: 'candle c1' }, h('b'), h('span')), h('div', { class: 'candle c2' }, h('b'), h('span')), h('div', { class: 'vignette' }));
    } else this.el.append(h('div', { class: 'vignette' }));
    this.el.append(this.frame());
  }

  private buildScene(m: SceneManifest, base: string): void {
    music.setPlaylist((m.music ?? []).map((u) => new URL(u, new URL(base, location.href)).href));
    const stage = h('div', { class: 'stage' });
    const veil = h('div', { class: 'veil', style: m.tint ? `--tint:${m.tint}` : '' });
    this.canvas = m.snow ? h('canvas', { class: 'snow full' }) : null;
    this.el.append(stage, ...(this.canvas ? [this.canvas] : []), veil, this.frame());
    const layout = (): void => {
      const W = this.el.clientWidth || innerWidth;
      const H = this.el.clientHeight || innerHeight;
      const o: 'portrait' | 'landscape' = W / H > 1.05 && m.landscape ? 'landscape' : 'portrait';
      const v = o === 'landscape' ? m.landscape! : m.portrait;
      // "cover" sizing, done by hand so the lights stay glued to the painting
      const k = Math.max(W / v.w, H / v.h) * (m.drift === false ? 1 : 1.06);
      const sw = v.w * k, sh = v.h * k;
      Object.assign(stage.style, { width: `${sw}px`, height: `${sh}px`, left: `${(W - sw) / 2}px`, top: `${(H - sh) / 2}px` });
      if (o === this.orient) return;
      this.orient = o;
      const s = settings();
      const lightsOn = !s.lowPower;
      stage.replaceChildren(
        h('img', { class: 'paint', src: base + v.src, alt: '', decoding: 'async', draggable: 'false' }),
        ...(lightsOn ? (v.shimmer ?? []).map((r) => h('div', { class: 'shimmer', style: `left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%` })) : []),
        ...(lightsOn ? (v.lights ?? []).slice(0, 60).map((l) => h('i', {
          class: 'glow',
          style: `left:${l.x * 100}%;top:${l.y * 100}%;--s:${(l.r * 2.4).toFixed(4)};--c:${l.c};--d:${(2.2 + Math.random() * 3.6).toFixed(2)}s;--p:${(-Math.random() * 6).toFixed(2)}s;--a:${(0.55 + Math.random() * 0.45).toFixed(2)}`
        })) : [])
      );
    };
    layout();
    this.ro = new ResizeObserver(layout);
    this.ro.observe(this.el);
    this.startSnow();
  }

  private startSnow(): void {
    const s = settings();
    if (!this.canvas || s.reduceMotion || s.lowPower || document.hidden || this.raf) return;
    const canvas = this.canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const full = canvas.classList.contains('full');
    const w = (canvas.width = full ? 390 : 360);
    const hgt = (canvas.height = full ? 780 : 240);
    const count = full ? 70 : 55;
    this.flakes = Array.from({ length: count }, () => ({
      x: Math.random() * w, y: Math.random() * hgt, r: 0.6 + Math.random() * (full ? 1.8 : 2), v: 10 + Math.random() * 22, d: Math.random() * 6.28
    }));
    const tick = (t: number) => {
      this.raf = requestAnimationFrame(tick);
      if (t - this.last < 33) return; // ~30 fps is plenty for snow
      const dt = Math.min(0.1, (t - this.last) / 1000);
      this.last = t;
      ctx.clearRect(0, 0, w, hgt);
      for (const f of this.flakes) {
        f.y += f.v * dt;
        f.x += Math.sin(t / 1400 + f.d) * 7 * dt;
        if (f.y > hgt + 3) { f.y = -3; f.x = Math.random() * w; }
        ctx.globalAlpha = 0.45 + f.r * 0.25;
        ctx.fillStyle = '#fff';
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
    this.ro?.disconnect();
    this.off();
    document.removeEventListener('visibilitychange', this.vis);
    this.el.remove();
  }
}
