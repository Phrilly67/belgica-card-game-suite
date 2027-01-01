// Browser adapter for the analytics core. Active only when VITE_BC_NS is set (e.g. "bcs" for previews); otherwise the older
// tracker in telemetry.ts stays in charge. Nothing here may ever block or break play.
import { Analytics, REF_RE, newRef, type Fields, type Kind } from './analytics-core';

declare const __APP_VERSION__: string;
const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
export const NS = (import.meta.env.VITE_BC_NS as string | undefined) ?? '';
const ENV = (import.meta.env.VITE_BC_ENV as string | undefined) === 'preview' ? 'preview' : 'production';
export const analyticsOn = (): boolean => !!(NS && URL_ && KEY);

const platform = (): string => {
  const ua = navigator.userAgent;
  const os = /iPhone|iPad/.test(ua) ? 'ios' : /Android/.test(ua) ? 'android' : /Mac/.test(ua) ? 'mac' : /Windows/.test(ua) ? 'windows' : 'other';
  const pwa = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone ? 'app' : 'web';
  return `${os}-${pwa}`;
};
let an: Analytics | null = null;
let accessToken = '';
/** signed-in players send their token so events carry their account id */
export const setAnalyticsToken = (t: string): void => { accessToken = t; };

function get(): Analytics | null {
  if (!analyticsOn()) return null;
  if (!an) an = new Analytics({
    now: Date.now, uuid: () => crypto.randomUUID(),
    store: { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* full */ } } },
    send: async (installation, events) => {
      try {
        const r = await fetch(`${URL_}/rest/v1/rpc/${NS}_ingest`, {
          method: 'POST', keepalive: events.length < 10,
          headers: { 'Content-Type': 'application/json', apikey: KEY!, Authorization: `Bearer ${accessToken || KEY}` },
          body: JSON.stringify({ p_installation: installation, p_build: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '', p_platform: platform(), p_env: ENV, p_events: events })
        });
        if (!r.ok) return r.status >= 400 && r.status < 500 && r.status !== 429 ? events.length : null; // a rejected batch would never succeed: drop it
        const n = Number(await r.json());
        return Number.isFinite(n) ? n : null;
      } catch { return null; }
    }
  });
  return an;
}
export const ev = (kind: Kind, f: Fields = {}): void => { get()?.track(kind, f); };

let game = '', mode = 'solo', startedAt = 0, lastBeat = Date.now();
const GAMES = new Set(['klondike', 'rummy', 'gin', 'freecell', 'spider', 'hearts', 'trumps', 'bridge', 'rush', 'shithead']);
export const setMode = (m: 'solo' | 'online'): void => { mode = m; };
function endGame(result: 'completed' | 'exit', outcome?: string): void {
  if (!game) return;
  ev('game_end', { game, mode, result, outcome, secs: Math.min(900, Math.round((Date.now() - startedAt) / 1000)) });
  if (result === 'completed') startedAt = Date.now();
}
export function routeChanged(route: string, deck: string): void {
  if (!analyticsOn()) return;
  if (game && game !== route) { endGame('exit'); game = ''; }
  if (GAMES.has(route) && route !== game) { game = route; mode = route === 'rummy' ? mode : 'solo'; startedAt = Date.now(); ev('game_start', { game, mode, deck }); }
}
export function resultRecorded(outcome?: 'win' | 'loss' | 'draw'): void { if (analyticsOn() && game && Date.now() - startedAt > 5000) endGame('completed', outcome); }

/** ?ref=… on arrival: count the opened link, then remove it from the address bar */
function captureReferral(): void {
  try {
    const u = new URL(location.href); const ref = u.searchParams.get('ref');
    if (ref === null) return;
    u.searchParams.delete('ref'); history.replaceState(null, '', u.pathname + u.search + u.hash);
    if (REF_RE.test(ref)) ev('referral_open', { ref: ref.toLowerCase() });
  } catch { /* ignore */ }
}
/** a link to share: adds an opaque ref and records the attempt. Call trackShareResult with the same ref afterwards. */
export function shareLink(base: string, channel: 'native' | 'copy'): { url: string; ref: string } {
  const ref = newRef(() => crypto.randomUUID());
  ev('share_attempt', { ref, channel });
  return { url: base + (base.includes('?') ? '&' : '?') + 'ref=' + ref, ref };
}
export const shareResult = (ref: string, result: 'ok' | 'cancel' | 'error', channel?: string): void => ev('share_result', { ref, result, channel });

export function startAnalytics(): void {
  if (!analyticsOn()) return;
  captureReferral();
  ev('app_open');
  window.setInterval(() => {
    const now = Date.now(); const secs = Math.round((now - lastBeat) / 1000); lastBeat = now;
    if (!document.hidden && secs > 0 && secs < 300) ev('heartbeat', { secs, game: game || undefined, mode: game ? mode : undefined });
  }, 30_000);
  document.addEventListener('visibilitychange', () => { lastBeat = Date.now(); if (document.hidden) void get()?.flush(true); });
  window.addEventListener('pagehide', () => void get()?.flush(true));
}
