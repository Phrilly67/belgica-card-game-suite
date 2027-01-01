// Modular audio engine. Buses: sfx / ambient / music / celebration, each with its own volume.
// M1 ships synthesised card sounds (no files, no loading). Recorded sounds, ambience and music plug into
// the same buses later (see docs/ROADMAP.md).
import { onSettings, settings } from './settings';

let ctx: AudioContext | null = null;
let buses: Record<'sfx' | 'ambient' | 'music' | 'celebration', GainNode> | null = null;
let noise: AudioBuffer | null = null;

function ensure(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  ctx.addEventListener('statechange', () => stateListeners.forEach((f) => f()));
  const mk = () => {
    const g = ctx!.createGain();
    g.connect(ctx!.destination);
    return g;
  };
  buses = { sfx: mk(), ambient: mk(), music: mk(), celebration: mk() };
  noise = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  applyVolumes();
  return ctx;
}
function applyVolumes(): void {
  if (!buses) return;
  const s = settings();
  buses.sfx.gain.value = s.vSfx;
  buses.ambient.gain.value = s.vAmbient;
  buses.music.gain.value = s.vMusic;
  buses.celebration.gain.value = s.vCelebration;
}
onSettings(applyVolumes);

/** iOS only starts audio inside a user gesture. Call from the first pointerdown. */
/** The music volume bus (created on first use). */
export function musicBus(): GainNode | null {
  ensure();
  return buses?.music ?? null;
}

export function unlockAudio(): void {
  const c = ensure();
  // 'interrupted' is iOS's state after AirPods come out, a call or Siri: it must be resumed just like 'suspended'
  if (c && c.state !== 'running') void c.resume().catch(() => undefined);
}
const stateListeners = new Set<() => void>();
/** Called when the audio system changes state (running / suspended / interrupted). */
export function onAudioState(fn: () => void): void { stateListeners.add(fn); ensure(); }
export const audioRunning = (): boolean => ctx?.state === 'running';

function burst(opts: { freq: number; q: number; dur: number; gain: number; type?: BiquadFilterType; delay?: number }): void {
  const c = ensure();
  if (!c || !buses || !noise) return;
  const t = c.currentTime + (opts.delay ?? 0);
  const src = c.createBufferSource();
  src.buffer = noise;
  const f = c.createBiquadFilter();
  f.type = opts.type ?? 'bandpass';
  f.frequency.value = opts.freq;
  f.Q.value = opts.q;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(opts.gain, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + opts.dur);
  src.connect(f).connect(g).connect(buses.sfx);
  src.start(t, Math.random() * 0.15, opts.dur + 0.02);
}

function tone(freq: number, dur: number, gain: number, delay = 0, bus: 'sfx' | 'celebration' = 'sfx', type: OscillatorType = 'sine'): void {
  const c = ensure();
  if (!c || !buses) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(buses[bus]);
  o.start(t);
  o.stop(t + dur + 0.05);
}

// ---- crowd clips (public/sfx/crowd/clap-1..3, boo-1..3): applause for the winner, booing for everyone else ----
const crowdCache = new Map<string, Promise<AudioBuffer | null>>();
const lastPick: Record<string, number> = {};
function crowdClip(name: string): Promise<AudioBuffer | null> {
  let p = crowdCache.get(name);
  if (!p) {
    p = (async () => {
      const c = ensure();
      if (!c) return null;
      try {
        const r = await fetch(`${import.meta.env.BASE_URL}sfx/crowd/${name}.m4a`);
        if (!r.ok) return null;
        return await c.decodeAudioData(await r.arrayBuffer());
      } catch { return null; }
    })();
    crowdCache.set(name, p);
  }
  return p;
}
/** Plays one of the three clips of a kind at random (never the same one twice in a row). */
async function crowd(kind: 'clap' | 'boo', delayMs = 0, level = 1): Promise<void> {
  const c = ensure();
  if (!c || !buses) return;
  let k = 1 + Math.floor(Math.random() * 3);
  if (k === lastPick[kind]) k = (k % 3) + 1;
  lastPick[kind] = k;
  const buf = await crowdClip(`${kind}-${k}`);
  if (!buf) return;
  const src = c.createBufferSource();
  src.buffer = buf;
  if (level < 1) { const g = c.createGain(); g.gain.value = level; src.connect(g); g.connect(buses.celebration); } else src.connect(buses.celebration);
  src.start(c.currentTime + delayMs / 1000);
}
/** Warm the cache while a round is being played so the reaction is instant at the end. */
export function preloadCrowd(): void { for (const n of ['clap-1', 'clap-2', 'clap-3', 'boo-1', 'boo-2', 'boo-3']) void crowdClip(n); }

export const sfx = {
  cheer: () => void crowd('clap'),
  boo: () => void crowd('boo'),
  /** the crowd applauds whoever beat you: starts as the booing fades */
  cheerOther: () => void crowd('clap', 1500, 0.6),
  slide: () => burst({ freq: 2400, q: 0.7, dur: 0.09, gain: 0.5 }),
  flip: () => burst({ freq: 4200, q: 1.2, dur: 0.05, gain: 0.45 }),
  place: () => {
    burst({ freq: 900, q: 0.8, dur: 0.07, gain: 0.7, type: 'lowpass' });
    tone(150, 0.06, 0.12);
  },
  deal: () => burst({ freq: 3000, q: 0.9, dur: 0.06, gain: 0.35 }),
  /** a card rustling onto the table: a quick, slightly different papery swish every time */
  rustle: () => {
    const f = 2400 + Math.random() * 2200;
    burst({ freq: f, q: 0.6, dur: 0.07, gain: 0.5 });
    burst({ freq: f * 1.35, q: 0.9, dur: 0.05, gain: 0.3, delay: 0.028 });
    burst({ freq: 1200 + Math.random() * 600, q: 0.8, dur: 0.05, gain: 0.25, type: 'lowpass', delay: 0.05 });
  },
  select: () => tone(880, 0.05, 0.05),
  error: () => tone(130, 0.14, 0.2, 0, 'sfx', 'triangle'),
  meld: () => {
    tone(523, 0.18, 0.08);
    tone(659, 0.2, 0.07, 0.07);
  },
  win: () => {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, 0.5, 0.12, i * 0.11, 'celebration', 'triangle'));
  }
};
