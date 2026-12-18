// Background music: a shuffled playlist per environment, crossfaded, routed through the "music" bus so the
// volume slider works on iPhone (where <audio>.volume is read-only). Starts only after a user gesture.
import { musicBus } from './audio';

const FADE = 2.5; // seconds

class MusicPlayer {
  private tracks: string[] = [];
  private order: number[] = [];
  private pos = 0;
  private cur: { el: HTMLAudioElement; gain: GainNode } | null = null;
  private wanted = false;
  private key = '';

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.cur?.el.pause();
      else if (this.wanted && this.cur) void this.cur.el.play().catch(() => undefined);
    });
  }

  /** Use this playlist (no-op if unchanged). */
  setPlaylist(tracks: string[]): void {
    const key = tracks.join('|');
    if (key === this.key) return;
    this.key = key;
    this.tracks = tracks;
    this.order = tracks.map((_, i) => i).sort(() => Math.random() - 0.5);
    this.pos = 0;
    if (this.wanted) this.next();
  }

  /** Called from a user gesture (first tap) — iOS refuses audio otherwise. */
  start(): void {
    this.wanted = true;
    if (!this.cur) this.next();
    else void this.cur.el.play().catch(() => undefined);
  }

  private next(): void {
    const bus = musicBus();
    if (!bus || !this.tracks.length) return;
    const ctx = bus.context as AudioContext;
    const src = this.tracks[this.order[this.pos++ % this.order.length]];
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
