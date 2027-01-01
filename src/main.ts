import './ui/style.css';
import { getDeck, loadInstalledDecks, preloadDeck } from './decks/registry';
import { unlockAudio } from './ui/audio';
import { defaultEnv, hasScene, loadScenes } from './ui/env';
import { music, refreshPlaylist } from './ui/music';
import { mountCribbage, mountCribbageSetup, CribbageParams } from './ui/cribbage';
import { mountSpades, mountSpadesSetup, SpadesParams } from './ui/spades';
import { mountBelote, mountBeloteSetup, BeloteParams } from './ui/belote';
import { mountCanasta, mountCanastaSetup, CanastaParams } from './ui/canasta';
import { mountPresident, mountPresidentSetup, PresidentParams } from './ui/president';
import { startTelemetry, trackRoute } from './core/telemetry';
import { ev } from './core/analytics';
import { Screen } from './ui/dom';
import { mountKlondike } from './ui/klondike';
import { GinParams, mountGin } from './ui/gin';
import { SolParams, mountSolitaire } from './ui/solitaire';
import { HeartsParams, mountHearts } from './ui/hearts';
import { TrumpsParams, mountTrumps } from './ui/trumps';
import { BridgeParams, mountBridge } from './ui/bridge';
import { RushParams, mountRush } from './ui/rush';
import { ShitheadParams, mountShithead } from './ui/shithead';
import { mountDecks, mountGames, mountHome, mountJoin, mountRummySetup, mountSettings, mountStats } from './ui/menus';
import { Nav, Route } from './ui/nav';
import { RummyParams, mountRummy } from './ui/rummy';
import { defaults, onSettings, settings, update } from './ui/settings';
import { presence } from './net/presence';
import { validateRoomCode } from './net/invites';
import { h } from './ui/dom';
import { sfx } from './ui/audio';
import { maybeSuggestInstall } from './ui/install';

const app = document.getElementById('app')!;
let current: Screen | null = null;
let route: Route = 'home';
/** screens where nothing is in progress: an invitation may switch away from them without asking */
const MENU_ROUTES: Route[] = ['home', 'games', 'join', 'decks', 'settings', 'stats', 'rummy-setup'];

function applyClasses(): void {
  const s = settings();
  document.documentElement.classList.toggle('reduce', s.reduceMotion);
  document.documentElement.classList.toggle('lite', s.lowPower);
}
applyClasses();
onSettings(applyClasses);
// Friends online: join the shared lobby with the chosen name; re-announce when name / visibility change.
const announce = (): void => { void presence.configure(settings().playerName, settings().showOnline, settings().familyCode); };
announce();
onSettings(announce);
// No accidental zooming on iPhone (Safari ignores user-scalable=no): block double-tap zoom everywhere.
// Pinch is left alone on menus on purpose, so if anything ever zooms the player can always pinch back out;
// the card table itself (touch-action: none) never zooms.
let lastTouchEnd = 0;
document.addEventListener('touchend', (e) => {
  const now = Date.now();
  const onControl = (e.target as Element | null)?.closest?.('button, input, select, label, a');
  if (now - lastTouchEnd < 350 && !onControl) e.preventDefault(); // second tap of a double-tap: no zoom
  lastTouchEnd = now;
}, { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
startTelemetry();
void refreshPlaylist();
window.setTimeout(() => { if (MENU_ROUTES.includes(route)) maybeSuggestInstall(); }, 3500);
window.addEventListener('pointerdown', () => { unlockAudio(); if (settings().vMusic > 0) music.start(); else music.kick(); }, { passive: true });

const nav: Nav = {
  go(next: Route, params: Record<string, unknown> = {}): void {
    route = next;
    trackRoute(next);
    current?.destroy();
    current?.el.remove();
    let s: Screen;
    switch (next) {
      case 'games': s = mountGames(nav); break;
      case 'klondike': s = mountKlondike(nav); break;
      case 'rummy-setup': s = mountRummySetup(nav); break;
      case 'gin': s = mountGin(nav, params as GinParams); break;
      case 'freecell': s = mountSolitaire(nav, { game: 'freecell', ...(params as Partial<SolParams>) }); break;
      case 'spider': s = mountSolitaire(nav, { game: 'spider', ...(params as Partial<SolParams>) }); break;
      case 'hearts': s = mountHearts(nav, params as HeartsParams); break;
      case 'trumps': s = mountTrumps(nav, params as TrumpsParams); break;
      case 'bridge': s = mountBridge(nav, params as BridgeParams); break;
      case 'rush': s = mountRush(nav, params as RushParams); break;
      case 'shithead': s = mountShithead(nav, params as ShitheadParams); break;
      case 'rummy': s = mountRummy(nav, params as RummyParams); break;
      case 'cribbage-setup': s = mountCribbageSetup(nav); break;
      case 'cribbage': s = mountCribbage(nav, params as CribbageParams); break;
      case 'spades-setup': s = mountSpadesSetup(nav); break;
      case 'spades': s = mountSpades(nav, params as SpadesParams); break;
      case 'belote-setup': s = mountBeloteSetup(nav); break;
      case 'belote': s = mountBelote(nav, params as BeloteParams); break;
      case 'canasta-setup': s = mountCanastaSetup(nav); break;
      case 'canasta': s = mountCanasta(nav, params as CanastaParams); break;
      case 'president-setup': s = mountPresidentSetup(nav); break;
      case 'president': s = mountPresident(nav, params as PresidentParams); break;
      case 'decks': s = mountDecks(nav); break;
      case 'settings': s = mountSettings(nav); break;
      case 'join': s = mountJoin(nav, String(params.code ?? ''), String(params.error ?? '')); break;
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
  // a saved deck that is no longer installed: switch to the default deck, but only if that one actually loaded
  // (never save the offline fallback as the player's choice because of a network hiccup)
  if (getDeck(settings().deck).id !== settings().deck && getDeck(defaults.deck).id === defaults.deck) {
    update({ deck: defaults.deck, back: getDeck(defaults.deck).defaultBack });
  }
  preloadDeck(settings().deck);
  // a direct link (?join=ABCD) is kept as a pending room: it survives onboarding (the name gate opens on top of the join screen)
  // and is validated, never truncated
  const linkCode = new URLSearchParams(location.search).get('join');
  if (linkCode !== null) {
    const v = validateRoomCode(linkCode);
    nav.go('join', v.ok ? { code: v.code } : { code: '', error: `The link's table code is not valid. ${v.reason}` });
  } else nav.go('home');
  // invitation lifecycle -> analytics (ids and outcomes only: no names, no table codes)
  presence.book.onEvent = (st, inv): void => {
    const kind = ({ sent: 'invite_sent', delivered: 'invite_delivered', accepted: 'invite_accepted', declined: 'invite_declined', failed: 'invite_failed', expired: 'invite_expired' } as Record<string, Parameters<typeof ev>[0]>)[st];
    if (kind) ev(kind, { invite: inv.id, table: inv.session, game: inv.game, category: st === 'failed' ? 'no_ack' : st === 'expired' ? 'no_reply' : undefined });
  };
  presence.onInvite((i) => {
    document.querySelector('.invite-pop')?.remove();
    sfx.deal();
    const busy = !MENU_ROUTES.includes(route); // never pull someone out of a game without asking
    const me = (): string => settings().playerName.trim() || 'Guest';
    const answer = (accepted: boolean): void => presence.reply(i, accepted);
    const join = (): void => { pop.remove(); answer(true); nav.go('rummy', { mode: 'remote', room: i.room, name: me(), inviteId: i.id, inviteSession: i.session }); };
    const decline = (): void => { pop.remove(); answer(false); };
    const pop = h('div', { class: 'overlay invite-pop', 'data-invite': i.id, style: 'z-index:9000' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, 'Invitation'),
      h('h2', {}, `${i.from} is starting a family game`),
      h('p', { class: 'muted' }, busy ? 'You are in the middle of a game. If you join, you leave it.' : 'Tap Join to sit at their table. The host will choose the game.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: decline }, busy ? 'Stay in my game' : 'Not now'),
        h('button', { class: 'btn primary big', onclick: () => {
          if (!busy) return join();
          pop.querySelector('.muted')!.textContent = 'Leave your current game and join this table? Your current game stays as it is if you can resume it.';
          pop.querySelector('.row')!.replaceChildren(h('button', { class: 'btn', onclick: decline }, 'No, stay'), h('button', { class: 'btn primary', onclick: join }, 'Leave and join'));
        } }, 'Join'))));
    document.body.append(pop);
    window.setTimeout(() => pop.remove(), Math.max(0, i.expires - Date.now())); // an expired invitation disappears
  });
  presence.onInviteCancelled((id) => { document.querySelector(`.invite-pop[data-invite="${id}"]`)?.remove(); });
  (window as unknown as { __nav: Nav }).__nav = nav; // handy for automated tests
  // Everyone registers a name once: it is what family see at online tables and in Family online (never "Guest").
  const goodName = (n: string): boolean => n.trim().length >= 2 && !/^(guest|host|you)$/i.test(n.trim());
  if (!goodName(settings().playerName)) {
    const input = h('input', { class: 'codeinput', style: 'font-size:22px;letter-spacing:.04em;width:240px;text-transform:none', maxlength: '20', placeholder: 'Your name', autocomplete: 'given-name', autocapitalize: 'words' });
    const err = h('p', { class: 'note', style: 'min-height:1.3em;color:#ffb4a8' });
    const save = (): void => {
      const n = input.value.trim().replace(/\s+/g, ' ');
      if (!goodName(n)) { err.textContent = 'Please type your real first name (at least 2 letters).'; sfx.error(); return; }
      update({ playerName: n });
      gate.remove();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    const gate = h('div', { class: 'overlay name-gate', style: 'position:fixed;z-index:9500;background:rgba(5,8,18,.92)' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, 'Welcome to Belgica Cards'),
      h('h2', {}, 'What is your name?'),
      h('p', { class: 'muted' }, 'Family see it when you play together online, so everyone knows who is at the table.'),
      input, err,
      h('div', { class: 'row' }, h('button', { class: 'btn primary big', onclick: save }, 'Continue'))));
    document.body.append(gate);
    setTimeout(() => input.focus(), 300);
  }
})();

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !navigator.serviceWorker.controller) return;
    reloaded = true;
    location.reload(); // a new version just took over: show it now, not on the next visit
  });
  window.addEventListener('load', () => void navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => undefined));
}
