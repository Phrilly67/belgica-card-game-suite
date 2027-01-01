// Background music: a shuffled playlist per environment, crossfaded, routed through the "music" bus so the
// volume slider works on iPhone (where <audio>.volume is read-only). Starts only after a user gesture.
import { musicBus, unlockAudio } from './audio';

const FADE = 2.5; // seconds
/** Tracks that play in every scene, mixed in with the scene's own music. */
const BUILTIN = ['cool-jazz', 'sneaky-bass', 'dark-ambient', 'lounge-chill', 'chill-hop'].map((n) => new URL(`music/mix/${n}.m4a`, document.baseURI).href);
let MIX: string[] = BUILTIN;
const PKEY = 'bc.playlist.v1';
/** The admin-edited playlist (cached for offline use); the built-in tracks are the fallback. */
try { const c = JSON.parse(localStorage.getItem(PKEY) ?? 'null') as string[] | null; if (Array.isArray(c) && c.length) MIX = c; } catch { /* ignore */ }
export async function refreshPlaylist(): Promise<void> {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined, key = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
  if (!url || !key) return;
  try {
    const r = await fetch(`${url}/rest/v1/rpc/bc_playlist`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key }, body: '{}' });
    if (!r.ok) return;
    const rows = (await r.json()) as { url: string }[];
    if (!Array.isArray(rows)) return;
    const list = rows.map((x) => new URL(x.url, document.baseURI).href);
    if (!list.length) { MIX = BUILTIN; localStorage.removeItem(PKEY); return; } // admin emptied the list: built-in tracks
    localStorage.setItem(PKEY, JSON.stringify(list));
    MIX = list; // used from the next scene change on
  } catch { /* offline: keep what we have */ }
}
const shuffled = (n: number, avoid = -1): number[] => {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (n > 1 && a[0] === avoid) [a[0], a[1]] = [a[1], a[0]];
  return a;
};

class MusicPlayer {
  private tracks: string[] = [];
  private order: number[] = [];
  private pos = 0;
  private cur: { el: HTMLAudioElement; gain: GainNode } | null = null;
  private wanted = false;
  private muted = false;
  private key = '';
  private listeners = new Set<() => void>();

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.cur?.el.pause();
      else this.kick();
    });
    // Watchdog: phones pause audio on calls, Siri, locking, Bluetooth changes, etc. Recover by ourselves when we can.
    window.setInterval(() => this.kick(true), 4000);
  }

  /** Is music currently audible (wanted and not paused by the user)? */
  get on(): boolean { return this.wanted && !this.muted; }
  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit(): void { this.listeners.forEach((f) => f()); }

  /** The ♪ button: switch music off/on. Turning on also revives a stalled player. Must run from a tap. */
  toggle(): boolean {
    if (this.on) { this.muted = true; this.cur?.el.pause(); this.emit(); return false; }
    this.muted = false; this.wanted = true; unlockAudio(); this.cur?.el ? this.revive() : this.next(); this.emit();
    return true;
  }

  /** Restart playback if it should be playing but is not. quiet=true: only act when no gesture is needed. */
  kick(quiet = false): void {
    if (!this.wanted || this.muted || document.hidden) return;
    const bus = musicBus(); const ctx = bus?.context as AudioContext | undefined;
    if (ctx && ctx.state !== 'running') { void ctx.resume().catch(() => undefined); if (quiet) return; }
    const c = this.cur;
    if (!c) { if (!quiet) this.next(); return; }
    if (c.el.paused || c.el.ended || c.el.error) this.revive();
  }

  private revive(): void {
    const c = this.cur; if (!c) return this.next();
    if (c.el.error || c.el.ended) return this.next();
    void c.el.play().catch(() => { /* still blocked: try a fresh track on the next tap */ });
  }

  /** Use this playlist (no-op if unchanged). */
  setPlaylist(tracks: string[]): void {
    tracks = [...tracks, ...MIX];
    const key = tracks.join('|');
    if (key === this.key) return;
    this.key = key;
    this.tracks = tracks;
    this.order = shuffled(tracks.length);
    this.pos = 0;
    if (this.wanted && !this.muted && !this.cur) this.next(); // already playing: the new random order starts with the next track, no jump
  }

  /** Called from a user gesture (first tap) — iOS refuses audio otherwise. */
  start(): void {
    this.wanted = true;
    if (this.muted) return;
    if (!this.cur) this.next();
    else this.kick();
    this.emit();
  }

  private next(): void {
    const bus = musicBus();
    if (!bus || !this.tracks.length) return;
    const ctx = bus.context as AudioContext;
    if (this.pos >= this.order.length) { this.order = shuffled(this.tracks.length, this.order[this.order.length - 1]); this.pos = 0; } // reshuffle: endless random play
    const src = this.tracks[this.order[this.pos++]];
    const el = new Audio(src);
    el.preload = 'auto';
    el.crossOrigin = 'anonymous';
    const node = ctx.createMediaElementSource(el);
    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    node.connect(gain).connect(bus);
    const old = this.cur;
    this.cur = { el, gain };
    el.addEventListener('ended', () => this.cur?.el === el && this.next());
    el.addEventListener('error', () => { if (this.cur?.el === el) window.setTimeout(() => this.cur?.el === el && this.next(), 1500); });
    el.addEventListener('stalled', () => { if (this.cur?.el === el) window.setTimeout(() => this.cur?.el === el && el.paused && !this.muted && this.revive(), 3000); });
    el.addEventListener('timeupdate', () => {
      // start the next track early so they overlap
      if (this.cur?.el === el && el.duration && el.duration - el.currentTime < FADE && !el.dataset.handed) {
        el.dataset.handed = '1';
        this.next();
      }
    });
    void el.play().then(() => {
      const t = ctx.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(1, t + FADE);
      if (old) {
        old.gain.gain.setValueAtTime(old.gain.gain.value, t);
        old.gain.gain.exponentialRampToValueAtTime(0.0001, t + FADE);
        setTimeout(() => { old.el.pause(); old.el.src = ''; }, FADE * 1000 + 200);
      }
    }).catch(() => undefined);
  }
}

export const music = new MusicPlayer();
