// A rule in action: whenever a rule applies (a move that is not allowed, a penalty, a special card), say so in a gold-rimmed box.
import { h } from './dom';

let current: HTMLElement | null = null;
let timer = 0;

export function ruleBox(root: HTMLElement, text: string, title = 'Rule', ms = 3200): void {
  current?.remove();
  window.clearTimeout(timer);
  const box = h('div', { class: 'rulebox', role: 'status', 'aria-live': 'polite' }, h('div', { class: 'rulebox-t' }, title), h('div', { class: 'rulebox-m' }, text));
  box.addEventListener('pointerdown', () => box.remove());
  root.append(box);
  current = box;
  timer = window.setTimeout(() => { box.classList.add('out'); window.setTimeout(() => box.remove(), 350); }, ms);
}
export function clearRuleBox(): void { current?.remove(); current = null; window.clearTimeout(timer); }
