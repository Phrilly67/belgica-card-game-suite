// The "✕" in every game's top bar: ask once, then leave the game and go back to the game list.
import { h } from './dom';
import { music } from './music';
import { Nav } from './nav';
import { RULES } from './rules';

/** Ending a game throws its saved state away, so the next time you start it you get a fresh one. */
const ended = new Set<string>();
/** True once the player has ended this game: nothing may save it again until a new game starts. */
export const isEnded = (key: string): boolean => ended.has(key);
export const clearEnded = (key: string): void => { ended.delete(key); };

function endGame(key: string): void {
  ended.add(key);
  const wipe = (): void => { try { localStorage.removeItem(key); } catch { /* ignore */ } };
  wipe();
  window.setTimeout(wipe, 400); // in case a computer move was still being saved as the screen closed
  window.setTimeout(wipe, 1500);
}

export type ExitMode = 'solo' | 'host' | 'guest';

export function exitButton(nav: Nav, saveKey: string, mode: ExitMode | (() => ExitMode) = 'solo', onExit?: () => void): HTMLElement {
  const open = (): void => {
    const m = typeof mode === 'function' ? mode() : mode;
    const text = m === 'host' ? 'You are the host: leaving ends the game for everybody at the table.'
      : m === 'guest' ? 'You leave the table. The others will see that you have gone.'
      : 'This ends the game. Next time you play it you get a new game.';
    const ov = h('div', { class: 'overlay', style: 'z-index:8000' }, h('div', { class: 'panel' },
      h('h2', {}, 'Leave this game?'),
      h('p', { class: 'muted' }, text),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => ov.remove() }, 'Stay'),
        h('button', { class: 'btn primary', onclick: () => { ov.remove(); onExit?.(); endGame(saveKey); nav.go('games'); } }, 'Exit game'))));
    document.body.append(ov);
  };
  return h('button', { class: 'btn icon exitbtn', 'aria-label': 'Exit game', title: 'Exit game', onclick: open }, '✕');
}

/** The "i" in every game's top bar: the rules, read without leaving the game. */
export function rulesButton(key: string): HTMLElement {
  const r = RULES[key];
  return h('button', { class: 'btn icon rulesbtn', 'aria-label': 'Rules', title: 'Rules', onclick: () => {
    const ov = h('div', { class: 'overlay', style: 'z-index:8000', onclick: (e: Event) => { if (e.target === ov) ov.remove(); } }, h('div', { class: 'panel rules' },
      h('h2', {}, r.title), h('p', { class: 'goal' }, r.goal), h('ul', {}, ...r.points.map((x) => h('li', {}, x))),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => ov.remove() }, 'Got it'))));
    document.body.append(ov);
  } }, 'i');
}

/** The game's name, shown at the top of every game screen so you always know where you are. */
export function gameTitle(name: string): HTMLElement { return h('div', { class: 'gametitle' }, name); }

/** The ♪ in every game's top bar: music on/off, and a tap also revives music the phone has paused. */
export function musicButton(): HTMLElement {
  const b = h('button', { class: 'btn icon musicbtn', 'aria-label': 'Music', title: 'Music on/off' }, '♪');
  const paint = (): void => { b.classList.toggle('off', !music.on); b.setAttribute('aria-pressed', String(music.on)); };
  b.onclick = (): void => { music.toggle(); paint(); };
  music.onChange(paint); paint();
  return b;
}
