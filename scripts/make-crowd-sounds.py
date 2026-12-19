#!/usr/bin/env python3
"""Synthesises PLACEHOLDER crowd clips: 3x applause, 3x booing  ->  public/sfx/crowd/{clap,boo}-N.m4a
Replace any file with a real recording of the same name (m4a/aac, <= ~6 s) and nothing else needs to change."""
import os, subprocess, numpy as np
from scipy.signal import butter, sosfilt
SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sfx', 'crowd'); os.makedirs(OUT, exist_ok=True)

def bp(x, lo, hi, order=2): return sosfilt(butter(order, [lo, hi], 'band', fs=SR, output='sos'), x)
def lp(x, f): return sosfilt(butter(2, f, 'low', fs=SR, output='sos'), x)

def applause(seed, dur, hands, peak):
    rng = np.random.default_rng(seed); n = int(dur * SR); y = np.zeros(n)
    t = np.arange(n) / SR
    # crowd density: swell, plateau, fade
    dens = np.clip(t / (dur * .22), 0, 1) ** 1.3 * np.clip((dur - t) / (dur * .45), 0, 1) ** 1.2
    dens = np.maximum(dens, 0) * peak
    clicks = int(hands * dur)
    for _ in range(clicks):
        i = int(rng.random() * n)
        if rng.random() > dens[min(i, n - 1)]: continue
        L = int(rng.uniform(.004, .012) * SR); k = rng.standard_normal(L) * np.exp(-np.arange(L) / (L * .18))
        f = rng.uniform(1200, 3800); k = bp(np.pad(k, (0, 64)), f * .7, f * 1.4)[:L] if L > 40 else k
        j = min(L, n - i); y[i:i + j] += k[:j] * rng.uniform(.3, 1)
    room = bp(rng.standard_normal(n), 400, 5000) * dens * .06          # the hall itself
    y = y + room
    return y / (np.abs(y).max() + 1e-9) * .8

def boo(seed, dur, voices, glide):
    rng = np.random.default_rng(seed); n = int(dur * SR); t = np.arange(n) / SR; y = np.zeros(n)
    env = np.clip(t / .35, 0, 1) * np.clip((dur - t) / (dur * .4), 0, 1)
    for _ in range(voices):
        f0 = rng.uniform(95, 190) * (1 + .06 * rng.standard_normal())
        start = rng.uniform(0, dur * .25); vib = rng.uniform(4, 6.5)
        f = f0 * (1 - glide * np.clip((t - start) / dur, 0, 1)) * (1 + .012 * np.sin(2 * np.pi * vib * t + rng.random() * 6))
        ph = 2 * np.pi * np.cumsum(f) / SR
        saw = sum(np.sin(h * ph) / h for h in range(1, 18))                  # glottal-ish source
        v = bp(saw, 250, 380) * 1.0 + bp(saw, 700, 950) * .45 + bp(saw, 2200, 2900) * .05   # "oo" formants
        on = np.clip((t - start) / .12, 0, 1)
        y += v * on * rng.uniform(.5, 1)
    y = y * env + bp(rng.standard_normal(n), 200, 3000) * env * .05
    y = lp(y, 4200)
    return y / (np.abs(y).max() + 1e-9) * .8

specs = [('clap-1', applause(1, 3.6, 900, .9)), ('clap-2', applause(2, 4.4, 1400, 1.0)), ('clap-3', applause(3, 3.0, 650, .8)),
         ('boo-1', boo(11, 2.8, 14, .22)), ('boo-2', boo(12, 3.4, 22, .30)), ('boo-3', boo(13, 2.4, 9, .18))]
for name, y in specs:
    pcm = (np.clip(y, -1, 1) * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', 'afade=t=out:st=%.2f:d=0.4' % (len(y) / SR - .4),
                    '-c:a', 'aac', '-b:a', '64k', os.path.join(OUT, name + '.m4a')], input=pcm, check=True)
    print(name, round(len(y) / SR, 1), 's')
