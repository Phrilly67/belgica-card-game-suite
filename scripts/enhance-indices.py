#!/usr/bin/env python3
"""Readable, ornate corner indices for an illustrated deck.
Redraws each card's top-left and bottom-right index as a larger ivory-and-gold cartouche (Playfair Display),
composited onto the original artwork, which stays untouched in art/<deck>/.
   python3 scripts/enhance-indices.py art/christmas-v1/cards public/decks/christmas-v1/faces
Needs rsvg-convert and the Playfair Display font installed (see docs/DECKS.md)."""
import io, os, subprocess, sys
from PIL import Image

W, H = 480, 672
SUITS = {
  'S': ('#17181c', 'M50 0C88 32 100 50 100 66C100 82 87 92 74 92C65 92 57 88 52 80C53 91 57 97 66 102L34 102C43 97 47 91 48 80C43 88 35 92 26 92C13 92 0 82 0 66C0 50 12 32 50 0Z'),
  'H': ('#a11b26', 'M50 94C8 62 0 42 0 26C0 10 13 0 26 0C37 0 46 6 50 16C54 6 63 0 74 0C87 0 100 10 100 26C100 42 92 62 50 94Z'),
  'D': ('#a11b26', 'M50 0C60 24 74 38 92 50C74 62 60 76 50 100C40 76 26 62 8 50C26 38 40 24 50 0Z'),
  'C': ('#17181c', 'M50 2A24 24 0 1 1 49.9 2ZM26 42A24 24 0 1 1 25.9 42ZM74 42A24 24 0 1 1 73.9 42ZM46 56H54L62 102H38Z'),
}
RANK = {'A': 'A', 'J': 'J', 'Q': 'Q', 'K': 'K'}
# cartouche box (covers Ada's original index box at x19–95, y18–136)
X0, Y0, BW, BH = 13, 13, 96, 182

def cartouche(rank, suit):
    ink, path = SUITS[suit]
    cx = BW / 2
    fs, sx = (100, 1.0) if rank != '10' else (92, 0.74)
    return f'''
  <g filter="url(#sh)">
    <rect x="0" y="0" width="{BW}" height="{BH}" rx="13" fill="url(#parch)" stroke="#6e5016" stroke-width="3"/>
  </g>
  <rect x="1.5" y="1.5" width="{BW-3}" height="{BH-3}" rx="11.5" fill="none" stroke="url(#gold)" stroke-width="3.2"/>
  <rect x="5" y="5" width="{BW-10}" height="{BH-10}" rx="9" fill="none" stroke="url(#goldR)" stroke-width="1.8"/>
  <path d="M10 26Q10 10 26 10M{BW-10} 26Q{BW-10} 10 {BW-26} 10M10 {BH-26}Q10 {BH-10} 26 {BH-10}M{BW-10} {BH-26}Q{BW-10} {BH-10} {BW-26} {BH-10}" fill="none" stroke="#9c7a2c" stroke-width="1.3"/>
  <rect x="9.5" y="9.5" width="{BW-19}" height="{BH-19}" rx="6" fill="none" stroke="#8a6a26" stroke-width=".9" opacity=".8"/>
  <path d="M{cx-9} 0L{cx} -7L{cx+9} 0L{cx} 7Z" fill="url(#gold)" stroke="#6e5016" stroke-width="1"/>
  <path d="M{cx-9} {BH}L{cx} {BH-7}L{cx+9} {BH}L{cx} {BH+7}Z" fill="url(#gold)" stroke="#6e5016" stroke-width="1"/>
  <g transform="translate({cx} 98) scale({sx} 1)">
    <text x="0" y="0" text-anchor="middle" font-family="Playfair Display" font-weight="800" font-size="{fs}" fill="{ink}">{rank}</text>
  </g>
  <line x1="{cx-22}" y1="111" x2="{cx+22}" y2="111" stroke="url(#gold)" stroke-width="1.6"/>
  <g transform="translate({cx-27} 120) scale(.54)"><path d="{path}" fill="{ink}" stroke="#00000033" stroke-width="2"/></g>'''

def overlay(rank, suit):
    c = cartouche(rank, suit)
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<defs>
  <linearGradient id="parch" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbf1d2"/><stop offset=".5" stop-color="#f1e0b0"/><stop offset="1" stop-color="#e2c98c"/></linearGradient>
  <linearGradient id="goldR" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#f6e2a2"/><stop offset=".5" stop-color="#c59a3e"/><stop offset="1" stop-color="#7d5c1a"/></linearGradient>
  <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6e2a2"/><stop offset=".45" stop-color="#cfa449"/><stop offset="1" stop-color="#8d6a22"/></linearGradient>
  <filter id="sh" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2.4" flood-color="#3a2604" flood-opacity=".55"/></filter>
</defs>
<g transform="translate({X0} {Y0})">{c}</g>
<g transform="rotate(180 {W/2} {H/2}) translate({X0} {Y0})">{c}</g>
</svg>'''
    png = subprocess.run(['rsvg-convert', '-w', str(W), '-h', str(H)], input=svg.encode(), capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(png)).convert('RGBA')

def main(src, dst):
    os.makedirs(dst, exist_ok=True)
    n = 0
    for s in 'SHDC':
        for r in ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']:
            card = Image.open(os.path.join(src, f'{r}{s}.webp')).convert('RGBA')
            out = Image.alpha_composite(card, overlay(r, s))
            rank_no = {'A': 1, 'J': 11, 'Q': 12, 'K': 13}.get(r) or int(r)
            out.save(os.path.join(dst, f'{rank_no}{s}.webp'), 'WEBP', quality=84, method=6)
            n += 1
    print(f'{n} cards written to {dst}')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
