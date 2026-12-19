// The "✕" in every game's top bar: ask once, then leave the game and go back to the game list.
import { h } from './dom';
import { Nav } from './nav';

export type ExitMode = 'solo' | 'host' | 'guest';

export function exitButton(nav: Nav, mode: ExitMode | (() => ExitMode) = 'solo'): HTMLElement {
  const open = (): void => {
    const m = typeof mode === 'function' ? mode() : mode;
    const text = m === 'host' ? 'You are the host: leaving ends the game for everybody at the table.'
      : m === 'guest' ? 'You leave the table. The others will see that you have gone.'
      : 'Your game is saved, so you can carry on with it later from the Play screen.';
    const ov = h('div', { class: 'overlay', style: 'z-index:8000' }, h('div', { class: 'panel' },
      h('h2', {}, 'Leave this game?'),
      h('p', { class: 'muted' }, text),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => ov.remove() }, 'Stay'),
        h('button', { class: 'btn primary', onclick: () => { ov.remove(); nav.go('games'); } }, 'Exit game'))));
    document.body.append(ov);
  };
  return h('button', { class: 'btn icon exitbtn', 'aria-label': 'Exit game', title: 'Exit game', onclick: open }, '✕');
}
