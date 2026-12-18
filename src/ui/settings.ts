export type EnvId = 'chalet' | 'mansion' | 'felt';
export interface Settings {
  deck: string;
  back: string;
  env: EnvId;
  reduceMotion: boolean;
  lowPower: boolean;
  jester: boolean;
  vSfx: number;
  vAmbient: number;
  vMusic: number;
  vCelebration: number;
  drawCount: 1 | 3;
  /** draw a large, readable rank/suit tab over decks whose own index is small */
  bigIndex: boolean;
}

const KEY = 'bc.settings.v2';
const OLD_KEY = 'bc.settings.v1'; // v1 stored the placeholder deck as default: carry everything else over
const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const defaults: Settings = {
  deck: 'christmas-v1',
  back: 'midnight-star',
  env: 'chalet',
  reduceMotion: prefersReduced,
  lowPower: false,
  jester: true,
  vSfx: 0.7,
  vAmbient: 0.4,
  vMusic: 0.4,
  vCelebration: 0.8,
  drawCount: 1,
  bigIndex: true
};

let current: Settings = (() => {
  try {
    const v2 = localStorage.getItem(KEY);
    if (v2) return { ...defaults, ...JSON.parse(v2) };
    const { deck: _d, back: _b, ...rest } = JSON.parse(localStorage.getItem(OLD_KEY) ?? '{}') as Partial<Settings>;
    void _d; void _b;
    return { ...defaults, ...rest };
  } catch {
    return { ...defaults };
  }
})();
const subs = new Set<(s: Settings) => void>();

export const settings = (): Settings => current;
export function update(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode */
  }
  subs.forEach((f) => f(current));
}
export function onSettings(fn: (s: Settings) => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}
