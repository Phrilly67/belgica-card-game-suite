import './ui/style.css';
import { getDeck, loadInstalledDecks, preloadDeck } from './decks/registry';
import { unlockAudio } from './ui/audio';
import { defaultEnv, hasScene, loadScenes } from './ui/env';
import { music } from './ui/music';
import { Screen } from './ui/dom';
import { mountKlondike } from './ui/klondike';
import { mountDecks, mountGames, mountHome, mountJoin, mountRummySetup, mountSettings, mountStats } from './ui/menus';
import { Nav, Route } from './ui/nav';
import { RummyParams, mountRummy } from './ui/rummy';
import { onSettings, settings, update } from './ui/settings';

const app = document.getElementById('app')!;
let current: Screen | null = null;

function applyClasses(): void {
  const s = settings();
  document.documentElement.classList.toggle('reduce', s.reduceMotion);
  document.documentElement.classList.toggle('lite', s.lowPower);
}
applyClasses();
onSettings(applyClasses);
// No zooming on iPhone: Safari ignores user-scalable=no, so block pinch gestures and double-tap zoom ourselves.
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  const now = Date.now();
  const onControl = (e.target as Element | null)?.closest?.('button, input, select, label, a');
  if (now - lastTouchEnd < 350 && !onControl) e.preventDefault(); // second tap of a double-tap: no zoom
  lastTouchEnd = now;
}, { passive: false });
document.addEventListener('touchmove', (e) => { if ((e as TouchEvent).touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
window.addEventListener('pointerdown', () => { unlockAudio(); if (settings().vMusic > 0) music.start(); }, { once: true, passive: true });

const nav: Nav = {
  go(route: Route, params: Record<string, unknown> = {}): void {
    current?.destroy();
    current?.el.remove();
    let s: Screen;
    switch (route) {
      case 'games': s = mountGames(nav); break;
      case 'klondike': s = mountKlondike(nav); break;
      case 'rummy-setup': s = mountRummySetup(nav); break;
      case 'rummy': s = mountRummy(nav, params as RummyParams); break;
      case 'decks': s = mountDecks(nav); break;
      case 'settings': s = mountSettings(nav); break;
      case 'join': s = mountJoin(nav, String(params.code ?? '')); break;
      case 'stats': s = mountStats(nav); break;
      default: s = mountHome(nav);
    }
    current = s;
    app.append(s.el);
  }
};

void (async () => {
  await Promise.all([loadInstalledDecks(), loadScenes()]);
  if (!hasScene(settings().env)) update({ env: defaultEnv() });
  // a saved deck that is no longer installed falls back to the default collection
  if (getDeck(settings().deck).id !== settings().deck) update({ deck: 'christmas-v1', back: 'midnight-star' });
  preloadDeck(settings().deck);
  const code = new URLSearchParams(location.search).get('join');
  if (code) nav.go('join', { code: code.toUpperCase().slice(0, 4) });
  else nav.go('home');
  (window as unknown as { __nav: Nav }).__nav = nav; // handy for automated tests
})();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => undefined));
}
