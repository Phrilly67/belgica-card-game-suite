#!/usr/bin/env python3
"""Find twinkle-worthy light sources (lanterns, windows, fairy lights) in a painted background.
   python3 scripts/detect-lights.py <image> [max_points]  ->  JSON list of {x,y,r,c} (x,y,r normalised 0..1)
Ada can hand-edit the output; it only seeds the animation."""
import json, sys
from PIL import Image, ImageFilter
import numpy as np

def detect(path, maxn=48):
    im = Image.open(path).convert('RGB')
    W = 360
    small = im.resize((W, round(im.height * W / im.width)), Image.LANCZOS)
    a = np.asarray(small).astype(np.float32) / 255
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    warm = np.clip((r - b) * 1.6, 0, 1)
    score = lum * (0.55 + 0.45 * warm)
    blur = np.asarray(Image.fromarray((score * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(5))).astype(np.float32) / 255
    peak = score - blur  # local highlight relative to surroundings
    H = score.shape[0]
    pts = []
    order = np.dstack(np.unravel_index(np.argsort(-peak.ravel()), peak.shape))[0]
    for y, x in order:
        if peak[y, x] < 0.10 or score[y, x] < 0.55 or len(pts) >= maxn:
            break
        if any((x - px) ** 2 + (y - py) ** 2 < 14 ** 2 for px, py, _ in pts):
            continue
        pts.append((x, y, a[y, x]))
    out = []
    for x, y, c in pts:
        col = '#%02x%02x%02x' % tuple(int(min(255, v * 255 * 1.1)) for v in c)
        out.append({'x': round(x / W, 4), 'y': round(y / H, 4), 'r': round(0.018 + 0.02 * float(peak[y, x]), 4), 'c': col})
    return out

if __name__ == '__main__':
    print(json.dumps(detect(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 48)))
