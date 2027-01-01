// "Add to Home Screen" suggestion. iPhone/iPad Safari has no install button, so we show the three steps; Android gets a one-tap install.
import { h } from './dom';

const KEY = 'bc.install.dismissed';
const DAYS = 7;
let deferred: (Event & { prompt: () => Promise<void> }) | null = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as typeof deferred; });

const standalone = (): boolean => !!window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
const isIos = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = (): boolean => /Android/.test(navigator.userAgent);
const recentlyDismissed = (): boolean => { try { return Date.now() - Number(localStorage.getItem(KEY) ?? 0) < DAYS * 86400000; } catch { return false; } };

/** Call when a menu screen is showing. Shows at most once per session and once a week. */
let shown = false;
export function maybeSuggestInstall(): void {
  if (shown || standalone() || recentlyDismissed() || !(isIos() || isAndroid())) return;
  shown = true;
  const close = (): void => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* ignore */ } ov.remove(); };
  const step = (n: number, title: string, sub: string): HTMLElement => h('div', { class: 'istep' }, h('span', { class: 'inum' }, String(n)), h('div', {}, h('b', {}, title), h('small', {}, sub)));
  const body = isIos()
    ? [step(1, 'Tap the Share button', "in Safari's bar at the bottom. Can't see it? Tap ••• first."),
       step(2, 'Tap "Add to Home Screen"', "scroll down the list if you don't see it."),
       step(3, 'Tap "Add", then open the game', 'from the Belgica Cards icon on your Home Screen.')]
    : [h('p', {}, 'Install Belgica Cards as an app: full screen, faster, and it works offline.')];
  const actions = [h('button', { class: 'btn', onclick: close }, 'Not now')];
  if (!isIos()) actions.push(h('button', { class: 'btn primary', onclick: async () => { if (deferred) { await deferred.prompt(); } close(); } }, deferred ? 'Install' : 'Got it'));
  const ov = h('div', { class: 'overlay installov', style: 'position:fixed;z-index:9000' },
    h('div', { class: 'panel install' },
      h('img', { src: './icon-192.png', alt: '', class: 'iicon' }),
      h('h2', {}, 'Install Belgica Cards'),
      h('p', { class: 'isub' }, 'Plays as an app on your phone: full screen, faster, works offline, and your progress stays safe. It takes ten seconds.'),
      ...body, h('div', { class: 'row' }, ...actions)));
  document.body.append(ov);
}
