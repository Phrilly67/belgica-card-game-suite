// Anonymous usage tracking for the admin dashboard: a random device id + the chosen player name + simple events
// (app opened, game started / finished, active minutes). Nothing else leaves the device. Fire-and-forget; never blocks play.
import { settings } from '../ui/settings';
import { analyticsOn, routeChanged, resultRecorded, startAnalytics } from './analytics';

declare const __APP_VERSION__: string;
type Ev = { kind: 'open' | 'game_start' | 'game_end' | 'active'; game?: string; secs?: number; result?: string };
/** set by the admin page on a device the owner has signed in on: that device is then counted as the owner's, never as a player */
const ownerDevice = (): boolean => { try { return localStorage.getItem('bc.owner') === '1'; } catch { return false; } };
const GAMES = new Set(['klondike', 'rummy', 'gin', 'freecell', 'spider', 'hearts', 'trumps', 'bridge', 'rush', 'shithead']);
const DEV_KEY = 'bc.device.v1';
let queue: Ev[] = [];
let lastTick = Date.now();
let activeGame = '';
let gameStartedAt = 0;

function deviceId(): string {
  try {
    let id = localStorage.getItem(DEV_KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEV_KEY, id); }
    return id;
  } catch { return ''; }
}
function platform(): string {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : /Mac/.test(ua) ? 'mac' : /Windows/.test(ua) ? 'windows' : 'other';
  const pwa = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone ? 'app' : 'web';
  return `${os}-${pwa}`;
}
function flush(): void {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
  const id = deviceId();
  if (!url || !key || !id || !queue.length) return;
  const events = queue.splice(0, 20);
  try {
    void fetch(`${url}/rest/v1/rpc/bc_track`, {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
      body: JSON.stringify({ p_device: id, p_name: ownerDevice() ? 'Philstar' : (settings().playerName ?? ''), p_version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '', p_platform: platform(), p_events: events })
    }).catch(() => undefined);
  } catch { /* offline */ }
}
function tick(): void {
  const now = Date.now();
  if (!document.hidden) { const secs = Math.round((now - lastTick) / 1000); if (secs > 0 && secs < 300) queue.push({ kind: 'active', secs, game: activeGame || undefined }); }
  lastTick = now;
}

export function track(kind: Ev['kind'], game?: string, result?: string): void { queue.push({ kind, game, result }); flush(); }
/** Called on every screen change. */
export function trackRoute(route: string): void {
  if (analyticsOn()) { routeChanged(route, settings().deck); return; }
  if (GAMES.has(route) && route !== activeGame) { activeGame = route; gameStartedAt = Date.now(); track('game_start', route); }
  else if (!GAMES.has(route)) activeGame = '';
}
/** Called when a game records a result (stats). Ignored right after a start (Klondike/solitaire count the start there too). */
export function trackResult(): void {
  if (analyticsOn()) { resultRecorded(); return; }
  if (activeGame && Date.now() - gameStartedAt > 5000) track('game_end', activeGame);
}
/** Crawlers, link previewers, deploy screenshots and test browsers are not players. */
const isBot = (): boolean => navigator.webdriver === true || /bot|crawl|spider|headless|lighthouse|preview|vercel|screenshot|facebookexternalhit|slurp/i.test(navigator.userAgent);
export function startTelemetry(): void {
  if (isBot()) return;
  if (analyticsOn()) { startAnalytics(); return; }
  track('open');
  window.setInterval(() => { tick(); flush(); }, 60000);
  document.addEventListener('visibilitychange', () => { tick(); if (document.hidden) flush(); else lastTick = Date.now(); });
}
