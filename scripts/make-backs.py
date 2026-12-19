#!/usr/bin/env python3
"""Generate extra card backs and add them to every deck: belgica-ornate, xmas-ornate, sparkling-gold (the last gets a CSS glitter pulse via fx:'sparkle').
   python3 scripts/make-backs.py"""
import importlib.util, io, json, math, os, subprocess
from PIL import Image
spec = importlib.util.spec_from_file_location('cj', os.path.join(os.path.dirname(__file__), 'make-christmas-jumbo.py'))
CJ = importlib.util.module_from_spec(spec); spec.loader.exec_module(CJ)
W, H, GOLD = 480, 672, '#d9b04f'

def petals(cx, cy, r, n, fill, stroke='none', rot=0):
    return ''.join(f'<ellipse cx="{cx}" cy="{cy - r/2}" rx="{r*.17}" ry="{r/2}" transform="rotate({rot + i*360/n} {cx} {cy})" fill="{fill}" stroke="{stroke}" stroke-width="1.5"/>' for i in range(n))

def corner(x, y, rot):
    return (f'<g transform="translate({x} {y}) rotate({rot})" fill="none" stroke="{GOLD}" stroke-width="3.2" stroke-linecap="round">'
            '<path d="M0 0C30 0 48 14 48 36C48 52 34 58 26 50C20 44 26 34 34 38"/><path d="M0 0C0 30 14 48 36 48"/><path d="M12 12C28 12 36 22 36 30"/>'
            f'<circle cx="52" cy="6" r="3.4" fill="{GOLD}"/><circle cx="6" cy="52" r="3.4" fill="{GOLD}"/></g>')

def frame(inner=''):
    cs = ''.join(corner(*c) for c in [(30, 30, 0), (W-30, 30, 90), (W-30, H-30, 180), (30, H-30, 270)])
    return (f'<rect x="14" y="14" width="{W-28}" height="{H-28}" rx="26" fill="none" stroke="{GOLD}" stroke-width="5"/>'
            f'<rect x="26" y="26" width="{W-52}" height="{H-52}" rx="18" fill="none" stroke="{GOLD}" stroke-width="2" stroke-dasharray="2 8" stroke-linecap="round"/>' + cs + inner)

def medallion(cx, cy, r, c1, c2):
    return (f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{c1}" stroke="{GOLD}" stroke-width="6"/><circle cx="{cx}" cy="{cy}" r="{r-14}" fill="none" stroke="{GOLD}" stroke-width="2"/>'
            + petals(cx, cy, r - 18, 16, c2, GOLD) + petals(cx, cy, (r - 18) * .62, 8, c1, GOLD, 22.5)
            + f'<circle cx="{cx}" cy="{cy}" r="{r*.15}" fill="{GOLD}"/>')

def lattice(col, op=.28):
    return (f'<defs><pattern id="l" width="48" height="48" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0H48M0 0V48" stroke="{col}" stroke-width="2" opacity="{op}"/>'
            f'<circle cx="24" cy="24" r="3" fill="{col}" opacity="{op}"/></pattern></defs><rect width="{W}" height="{H}" fill="url(#l)"/>')

def belgica():
    bands = f'<rect width="{W/3}" height="{H}" fill="#15171c"/><rect x="{W/3}" width="{W/3}" height="{H}" fill="#e9b923"/><rect x="{2*W/3}" width="{W/3}" height="{H}" fill="#b3202a"/>'
    veil = f'<rect width="{W}" height="{H}" fill="#120a0c" opacity=".62"/>'
    cx, cy = W/2, H/2
    return (bands + veil + lattice(GOLD, .22) + frame() + medallion(cx, cy, 128, '#2a0d12', '#7a1822')
            + f'<text x="{cx}" y="{cy+34}" text-anchor="middle" font-family="{CJ.J.FONT}" font-weight="800" font-size="100" fill="{GOLD}">B</text>'
            + ''.join(f'<path d="M{cx-26} {y}h52" stroke="{GOLD}" stroke-width="3"/>' for y in (cy-168, cy+168)))

def xmas():
    cx, cy = W/2, H/2
    g = ('<defs><radialGradient id="g" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="#1f7a4c"/><stop offset="1" stop-color="#0a2f1f"/></radialGradient></defs>'
         f'<rect width="{W}" height="{H}" fill="url(#g)"/>')
    flakes = ''.join(CJ.snow(x, y, r, .22, '#e9d9a0') for x, y, r in [(90, 120, 30), (390, 150, 24), (80, 560, 26), (400, 540, 32), (120, 330, 18), (370, 340, 20), (240, 70, 20), (240, 610, 20)])
    return (g + lattice('#e9d9a0', .1) + flakes + frame() + CJ.wreath(cx, cy - 10, 105)
            + f'<circle cx="{cx}" cy="{cy-10}" r="64" fill="#7a1822" stroke="{GOLD}" stroke-width="5"/>' + petals(cx, cy - 10, 54, 12, '#b3202a', GOLD)
            + CJ.star(cx, cy - 10, 26) + CJ.J.holly(120, 96, 200, 1.2) + CJ.J.holly(W-120, H-96, 20, 1.2))

def gold():
    cx, cy = W/2, H/2
    g = ('<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a5514"/><stop offset=".25" stop-color="#f2d37a"/><stop offset=".5" stop-color="#b98a2c"/>'
         '<stop offset=".75" stop-color="#f6e2a2"/><stop offset="1" stop-color="#7a5514"/></linearGradient></defs>'
         f'<rect width="{W}" height="{H}" fill="url(#g)"/>')
    dark = '#3a2608'
    fr = frame().replace(GOLD, '#fff0b8').replace('stroke="#fff0b8" stroke-width="5"', f'stroke="{dark}" stroke-width="5"')
    return (g + lattice(dark, .35) + fr + f'<circle cx="{cx}" cy="{cy}" r="120" fill="{dark}" opacity=".85"/>'
            + medallion(cx, cy, 112, '#1a1004', '#c79a3a').replace(GOLD, '#fff0b8') + CJ.star(cx, cy, 30, '#fff0b8'))

def render(svg, out):
    full = f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}"><clipPath id="c"><rect width="{W}" height="{H}" rx="30"/></clipPath><g clip-path="url(#c)">{svg}</g></svg>'
    png = subprocess.run(['rsvg-convert', '-w', str(W), '-h', str(H)], input=full.encode(), capture_output=True, check=True).stdout
    Image.open(io.BytesIO(png)).convert('RGBA').save(out, 'WEBP', quality=88, method=6)

BACKS = [('belgica-ornate', 'Belgica Ornate', belgica(), None), ('xmas-ornate', 'Ornate Christmas', xmas(), None), ('sparkling-gold', 'Sparkling Gold', gold(), 'sparkle')]
if __name__ == '__main__':
    for did in json.load(open('public/decks/index.json')):
        d = f'public/decks/{did}'; m = json.load(open(f'{d}/manifest.json'))
        m['backs'] = [b for b in m['backs'] if b['id'] not in {x[0] for x in BACKS}]
        for bid, name, svg, fx in BACKS:
            render(svg, f'{d}/{bid}.webp'); e = {'id': bid, 'name': name, 'file': f'{bid}.webp'}
            if fx: e['fx'] = fx
            m['backs'].append(e)
        json.dump(m, open(f'{d}/manifest.json', 'w'), indent=2)
        print(did, [b['id'] for b in m['backs']])
