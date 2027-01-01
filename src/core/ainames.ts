// Names of the three computer players. Family members can rename them in Settings; empty = the default.
export const DEFAULT_AI_NAMES = ['Tante Martine', 'Oom Gaston', 'Juf Annelies'] as const;
const KEY = 'bc.ainames.v1';
const MAX = 18;

function stored(): string[] {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(a) ? a.map((x) => (typeof x === 'string' ? x.trim().slice(0, MAX) : '')) : [];
  } catch {
    return [];
  }
}
/** The computer player in slot 0..2 (the saved custom name, else the default or the given fallback). */
export function aiName(slot: number, fallback: string = DEFAULT_AI_NAMES[slot] ?? 'Computer'): string {
  return stored()[slot] || fallback;
}
/** The three names, in seat order. */
export const aiNames = (): string[] => [0, 1, 2].map((i) => aiName(i));
/** A custom name for one slot; '' restores the default. */
export function setAiName(slot: number, name: string): void {
  const a = [0, 1, 2].map((i) => stored()[i] ?? '');
  a[slot] = name.trim().slice(0, MAX);
  try { localStorage.setItem(KEY, JSON.stringify(a)); } catch { /* private mode: name just won't persist */ }
}
export const AI_NAME_MAX = MAX;

/** Names for bigger solo tables (President up to 7 seats): the three family names first, then extra neighbours. */
export const EXTRA_AI_NAMES = ['Buurvrouw Rita', 'Meester Jef', 'Nonkel Bert'] as const;
export const aiNamesFor = (count: number): string[] => [...aiNames(), ...EXTRA_AI_NAMES].slice(0, Math.max(3, count));
