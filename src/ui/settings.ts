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
}

const KEY = 'bc.settings.v1';
const prefersReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const defaults: Settings = {
  deck: 'christmas-placeholder',
  back: 'midnight-gold',
  env: 'chalet',
  reduceMotion: prefersReduced,
  lowPower: false,
  jester: true,
  vSfx: 0.7,
  vAmbient: 0.4,
  vMusic: 0.4,
  vCelebration: 0.8,
  drawCount: 1
};

let current: Settings = (() => {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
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
