import { DEFAULT_DECK, HIDDEN_DECKS } from '../decks/registry';
export type EnvId = string;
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
  /** shown to friends in the online list and at family tables */
  playerName: string;
  /** appear in other people's "Friends online" list */
  showOnline: boolean;
  /** private family circle: only phones with the same code see each other online */
  familyCode: string;
}

const KEY = 'bc.settings.v5';
const OLD_KEYS = ['bc.settings.v4', 'bc.settings.v3', 'bc.settings.v2', 'bc.settings.v1']; // v1 stored the placeholder deck as default: carry everything else over

export const defaults: Settings = {
  deck: DEFAULT_DECK.deck,
  back: DEFAULT_DECK.back,
  env: 'bruges-christmas',
  reduceMotion: false,
  lowPower: false,
  jester: true,
  vSfx: 0.7,
  vAmbient: 0.6,
  vMusic: 0.55,
  vCelebration: 0.8,
  drawCount: 1,
  bigIndex: false,
  playerName: '',
  showOnline: true,
  familyCode: ''
};

let current: Settings = (() => {
  try {
    const cur = localStorage.getItem(KEY);
    if (cur) return { ...defaults, ...JSON.parse(cur) };
    // older versions: keep volumes, motion and scene choices, but switch everyone to the current default deck once
    const old = OLD_KEYS.map((k) => localStorage.getItem(k)).find(Boolean);
    const { deck: _d, back: _b, bigIndex: _i, ...rest } = JSON.parse(old ?? '{}') as Partial<Settings>;
    void _d; void _b; void _i;
    return { ...defaults, ...rest };
  } catch {
    return { ...defaults };
  }
})();
// a saved choice of a deck that is no longer offered moves to the default deck
if (HIDDEN_DECKS.has(current.deck)) current = { ...current, deck: DEFAULT_DECK.deck, back: DEFAULT_DECK.back };
// one-time: the old default back becomes the new default (Belgica Ornate)
try {
  if (!localStorage.getItem('bc.backMig1')) {
    localStorage.setItem('bc.backMig1', '1');
    if (current.back === 'ruby-snowflake' || current.back === 'midnight-star') current = { ...current, back: DEFAULT_DECK.back };
  }
} catch { /* ignore */ }
// one-time: Reduce motion is off for everyone (it can still be switched on in Settings)
try {
  if (!localStorage.getItem('bc.motionMig1')) {
    localStorage.setItem('bc.motionMig1', '1');
    if (current.reduceMotion) { current = { ...current, reduceMotion: false }; localStorage.setItem(KEY, JSON.stringify(current)); }
  }
} catch { /* ignore */ }
const subs = new Set<(s: Settings) => void>();

/** A table's look (deck, back, scene) pushed by an online host: applied on top of the guest's own settings, never saved. */
export type Look = Pick<Settings, 'deck' | 'back' | 'env'>;
let lookOverride: Look | null = null;
let effective: Settings = current;
const recompute = (): void => { effective = lookOverride ? { ...current, ...lookOverride } : current; };
export const settings = (): Settings => effective;
/** The player's own choice, ignoring any table override (what a host advertises). */
export const ownLook = (): Look => ({ deck: current.deck, back: current.back, env: current.env });
export function setLookOverride(look: Look | null): void {
  if (JSON.stringify(look) === JSON.stringify(lookOverride)) return;
  lookOverride = look; recompute(); subs.forEach((f) => f(effective));
}
export function update(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
  recompute();
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* private mode */
  }
  subs.forEach((f) => f(effective));
}
export function onSettings(fn: (s: Settings) => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}
