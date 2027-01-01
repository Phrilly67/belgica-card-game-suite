// Background music: a shuffled playlist per environment, crossfaded, routed through the "music" bus so the
// volume slider works on iPhone (where <audio>.volume is read-only). Starts only after a user gesture.
import { audioRunning, musicBus, onAudioState, unlockAudio } from './audio';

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
    window.setInterval(() => { this.kick(true); if (this.playing !== this.lastPlaying) { this.lastPlaying = this.playing; this.emit(); } }, 4000);
    // Headphones out, Bluetooth switching, calls, Siri: the system pauses us and only tells us through these events
    onAudioState(() => { if (audioRunning()) this.kick(true); else if (this.wanted && !this.muted) this.recover(); });
    window.addEventListener('pageshow', () => this.kick());
    window.addEventListener('focus', () => this.kick());
    try { navigator.mediaDevices?.addEventListener('devicechange', () => this.recover()); } catch { /* not available */ }
  }
  private lastPlaying = false;
  private recoverTimers: number[] = [];
  /** Actually making sound right now? */
  get playing(): boolean { return !!this.cur && !this.cur.el.paused && !this.cur.el.ended && audioRunning(); }

  /** The system stopped the music (AirPods out, call…): keep trying, then start a fresh track if the old one is dead. */
  recover(): void {
    if (!this.wanted || this.muted) return;
    this.recoverTimers.forEach((t) => window.clearTimeout(t)); this.recoverTimers = [];
    [300, 1500, 4000, 9000].forEach((ms) => this.recoverTimers.push(window.setTimeout(() => {
      if (!this.wanted || this.muted || document.hidden || this.playing) return;
      unlockAudio();
      const c = this.cur;
      if (!c || c.el.error || c.el.ended) return this.next();
      void c.el.play().then(() => { if (this.playing) this.emit(); }).catch(() => undefined);
      this.recoverTimers.push(window.setTimeout(() => { if (this.wanted && !this.muted && !document.hidden && !this.playing && this.cur === c) this.next(); }, 900));
    }, ms)));
  }

  /** Is music currently audible (wanted and not paused by the user)? */
  get on(): boolean { return this.wanted && !this.muted && (this.playing || !this.cur); }
  onChange(fn: () => void): () => void { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit(): void { this.listeners.forEach((f) => f()); }

  /** The ♪ button: switch music off/on. Turning on also revives a stalled player. Must run from a tap. */
  toggle(): boolean {
    if (this.wanted && !this.muted && this.playing) { this.muted = true; this.cur?.el.pause(); this.emit(); return false; }
    // off, or stalled by the system (AirPods out…): start again, with a fresh track if the old one will not resume
    this.muted = false; this.wanted = true; unlockAudio();
    const c = this.cur;
    if (!c) this.next(); else { this.revive(); window.setTimeout(() => { if (this.wanted && !this.muted && !this.playing && this.cur === c) this.next(); this.emit(); }, 700); }
    this.emit();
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
    else { this.kick(); if (!this.playing) this.recover(); }
    this.emit();
  }

  /** Two permanent <audio> elements that take turns. iOS only lets an element play without a tap if it was started by a tap
   *  once, so we never create new ones: the next song is just a new src on the element that is free. */
  private pool: { el: HTMLAudioElement; gain: GainNode }[] = [];
  private poolFor(ctx: AudioContext, bus: GainNode): void {
    if (this.pool.length) return;
    for (let k = 0; k < 2; k++) {
      const el = new Audio(); el.preload = 'auto'; el.crossOrigin = 'anonymous';
      const gain = ctx.createGain(); gain.gain.value = 0.0001;
      ctx.createMediaElementSource(el).connect(gain).connect(bus);
      this.pool.push({ el, gain });
      el.addEventListener('ended', () => this.cur?.el === el && this.next());
      el.addEventListener('pause', () => { if (this.cur?.el === el && !el.ended && this.wanted && !this.muted && !document.hidden) { this.emit(); this.recover(); } });
      el.addEventListener('playing', () => { if (this.cur?.el === el) this.emit(); });
      el.addEventListener('error', () => { if (this.cur?.el === el && el.getAttribute('src')) window.setTimeout(() => this.cur?.el === el && this.next(), 1500); });
      el.addEventListener('stalled', () => { if (this.cur?.el === el) window.setTimeout(() => this.cur?.el === el && el.paused && !this.muted && this.revive(), 3000); });
      el.addEventListener('timeupdate', () => {
        // start the next track early so they overlap; if that fails, 'ended' still starts it
        if (this.cur?.el === el && isFinite(el.duration) && el.duration - el.currentTime < FADE && !el.dataset.handed) { el.dataset.handed = '1'; this.next(); }
      });
    }
  }

  private next(): void {
    const bus = musicBus();
    if (!bus || !this.tracks.length) return;
    const ctx = bus.context as AudioContext;
    this.poolFor(ctx, bus);
    if (this.pos >= this.order.length) { this.order = shuffled(this.tracks.length, this.order[this.order.length - 1]); this.pos = 0; } // reshuffle: endless random play
    const src = this.tracks[this.order[this.pos++]];
    const old = this.cur;
    const slot = this.pool.find((x) => x !== old) ?? this.pool[0];
    const { el, gain } = slot;
    delete el.dataset.handed;
    el.src = src; el.load();
    gain.gain.cancelScheduledValues(ctx.currentTime); gain.gain.value = 0.0001;
    this.cur = slot;
    void el.play().then(() => {
      const t = ctx.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(1, t + FADE);
      if (old && old !== slot) {
        old.gain.gain.cancelScheduledValues(t);
        old.gain.gain.setValueAtTime(Math.max(0.0001, old.gain.gain.value), t);
        old.gain.gain.exponentialRampToValueAtTime(0.0001, t + FADE);
        window.setTimeout(() => { if (this.cur !== old) old.el.pause(); }, FADE * 1000 + 200);
      }
    }).catch(() => { window.setTimeout(() => { if (this.cur === slot && this.wanted && !this.muted && slot.el.paused) this.recover(); }, 300); });
  }
}

export const music = new MusicPlayer();
