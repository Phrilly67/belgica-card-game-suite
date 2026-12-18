#!/usr/bin/env python3
"""Generate the "Belgica Jumbo" decks: maximum-legibility faces drawn in code.
   python3 scripts/make-jumbo-deck.py            -> public/decks/jumbo-4c and public/decks/jumbo-2c
Huge condensed numerals (~40 % of card width) with a big suit underneath, warm-white faces,
crowned medallions for court cards. Needs rsvg-convert and the Roboto Condensed ExtraBold font."""
import io, json, os, shutil, subprocess
from PIL import Image

W, H = 480, 672
PATH = {
  'S': 'M50 0C88 32 100 50 100 66C100 82 87 92 74 92C65 92 57 88 52 80C53 91 57 97 66 102L34 102C43 97 47 91 48 80C43 88 35 92 26 92C13 92 0 82 0 66C0 50 12 32 50 0Z',
  'H': 'M50 94C8 62 0 42 0 26C0 10 13 0 26 0C37 0 46 6 50 16C54 6 63 0 74 0C87 0 100 10 100 26C100 42 92 62 50 94Z',
  'D': 'M50 0C60 24 74 38 92 50C74 62 60 76 50 100C40 76 26 62 8 50C26 38 40 24 50 0Z',
  'C': 'M50 2A24 24 0 1 1 49.9 2ZM26 42A24 24 0 1 1 25.9 42ZM74 42A24 24 0 1 1 73.9 42ZM46 56H54L62 102H38Z',
}
PALETTES = {
  'jumbo-4c': {'S': '#14191F', 'H': '#C62828', 'D': '#D06A00', 'C': '#15803D'},
  'jumbo-2c': {'S': '#14191F', 'H': '#C62828', 'D': '#C62828', 'C': '#14191F'},
}
RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']
FONT = "Roboto Condensed"
GOLD = '#c79a3a'

def suit(s, cx, cy, size, ink):
    k = size / 100
    return f'<path transform="translate({cx - 50*k:.1f} {cy - 52*k:.1f}) scale({k:.3f})" d="{PATH[s]}" fill="{ink}"/>'

def holly(x, y, rot, k=1.0):
    return f'''<g transform="translate({x} {y}) rotate({rot}) scale({k})">
  <path d="M0 0C-8-14-26-15-32-4C-24-1-21 10-12 8C-6 14 3 11 0 0Z" fill="#1f6b43"/>
  <path d="M0 0C12-13 28-10 31 3C23 5 21 16 12 12C6 18-3 13 0 0Z" fill="#2b8a55"/>
  <circle cx="-3" cy="3" r="6" fill="#c62828"/><circle cx="6" cy="6" r="5" fill="#d23a3a"/><circle cx="-6" cy="11" r="4.4" fill="#b01f2a"/></g>'''

def index(rank, s, ink):
    # "10" keeps normal letter spacing but is drawn a little narrower so both digits stay crisp and separate
    sx = 0.8 if rank == '10' else 1.0
    return (f'<g transform="translate(22 166) scale({sx} 1)"><text x="0" y="0" font-family="{FONT}" font-weight="800" font-size="178" fill="{ink}">{rank}</text></g>'
            + suit(s, 74, 238, 100, ink))

COLS = {'L': 200, 'M': 245, 'R': 290}
PIPS = {
  2: [('M', 150), ('M', 522)], 3: [('M', 150), ('M', 336), ('M', 522)],
  4: [('L', 150), ('R', 150), ('L', 522), ('R', 522)], 5: [('L', 150), ('R', 150), ('M', 336), ('L', 522), ('R', 522)],
  6: [('L', 150), ('R', 150), ('L', 336), ('R', 336), ('L', 522), ('R', 522)],
  7: [('L', 150), ('R', 150), ('M', 243), ('L', 336), ('R', 336), ('L', 522), ('R', 522)],
  8: [('L', 150), ('R', 150), ('M', 243), ('L', 336), ('R', 336), ('M', 429), ('L', 522), ('R', 522)],
  9: [('L', 150), ('R', 150), ('L', 274), ('R', 274), ('M', 336), ('L', 398), ('R', 398), ('L', 522), ('R', 522)],
  10: [('L', 150), ('R', 150), ('M', 212), ('L', 274), ('R', 274), ('L', 398), ('R', 398), ('M', 460), ('L', 522), ('R', 522)],
}

def crown(kind, ink):
    if kind == 'K':
        return f'''<g transform="translate(240 250)"><path d="M-70 40L-80-30L-38 8L0-48L38 8L80-30L70 40Z" fill="{ink}"/>
  <rect x="-72" y="40" width="144" height="22" rx="5" fill="{ink}"/><circle cx="-80" cy="-34" r="10" fill="{GOLD}"/><circle cx="0" cy="-54" r="11" fill="{GOLD}"/><circle cx="80" cy="-34" r="10" fill="{GOLD}"/>
  <circle cx="-36" cy="50" r="6" fill="{GOLD}"/><circle cx="0" cy="50" r="6" fill="{GOLD}"/><circle cx="36" cy="50" r="6" fill="{GOLD}"/></g>'''
    if kind == 'Q':
        return f'''<g transform="translate(240 250)"><path d="M-72 48C-72 0-40-30 0-30C40-30 72 0 72 48Z" fill="none" stroke="{ink}" stroke-width="14"/>
  <path d="M-72 48C-50 20-24 8 0 8C24 8 50 20 72 48" fill="none" stroke="{ink}" stroke-width="10"/><rect x="-80" y="46" width="160" height="18" rx="6" fill="{ink}"/>
  <circle cx="0" cy="-42" r="13" fill="{GOLD}"/><circle cx="-46" cy="-22" r="8" fill="{GOLD}"/><circle cx="46" cy="-22" r="8" fill="{GOLD}"/></g>'''
    return f'''<g transform="translate(240 256)"><path d="M-74 40C-74-10-40-40 4-40C40-40 70-16 74 40Z" fill="{ink}"/><rect x="-82" y="36" width="164" height="20" rx="6" fill="{ink}"/>
  <path d="M30-36C70-80 120-66 132-30C106-50 80-46 58-26Z" fill="{GOLD}"/><circle cx="-34" cy="46" r="6" fill="{GOLD}"/><circle cx="34" cy="46" r="6" fill="{GOLD}"/></g>'''

def face(rank, s, ink):
    body = ''
    if rank == 'A':
        body = suit(s, 240, 336, 230, ink) + f'<circle cx="240" cy="336" r="150" fill="none" stroke="{GOLD}" stroke-width="4" stroke-dasharray="2 10" stroke-linecap="round"/>'
    elif rank in ('J', 'Q', 'K'):
        body = (f'<rect x="132" y="120" width="216" height="432" rx="26" fill="#fffaf0" stroke="{ink}" stroke-width="6"/>'
                f'<rect x="146" y="134" width="188" height="404" rx="18" fill="none" stroke="{GOLD}" stroke-width="3"/>'
                + crown(rank, ink)
                + f'<text x="240" y="470" text-anchor="middle" font-family="{FONT}" font-weight="800" font-size="150" fill="{ink}">{rank}</text>'
                + suit(s, 240, 512, 44, ink))
    else:
        for col, y in PIPS[int(rank)]:
            flip = f' transform="rotate(180 {COLS[col]} {y})"' if y > 336 else ''
            body += f'<g{flip}>{suit(s, COLS[col], y, 44, ink)}</g>'
    idx = index(rank, s, ink)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<rect x="4" y="4" width="{W-8}" height="{H-8}" rx="30" fill="#fffdf7" stroke="#cfc6b2" stroke-width="2.5"/>
<rect x="13" y="13" width="{W-26}" height="{H-26}" rx="22" fill="none" stroke="#efe6d0" stroke-width="2"/>
{holly(W-58, 52, 20, 1.0)}{holly(58, H-52, 200, 1.0)}
{body}
{idx}<g transform="rotate(180 {W/2} {H/2})">{idx}</g>
</svg>'''

def joker(n, ink):
    star = ''.join(f'<path transform="rotate({a} 240 336)" d="M240 196L256 320L240 336L224 320Z" fill="{ink}"/>' for a in range(0, 360, 45))
    letters = ''.join(f'<text x="46" y="{110 + i*78}" text-anchor="middle" font-family="{FONT}" font-weight="800" font-size="78" fill="{ink}">{ch}</text>' for i, ch in enumerate('JOKER'))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<rect x="4" y="4" width="{W-8}" height="{H-8}" rx="30" fill="#fffdf7" stroke="#cfc6b2" stroke-width="2.5"/>
<rect x="13" y="13" width="{W-26}" height="{H-26}" rx="22" fill="none" stroke="#efe6d0" stroke-width="2"/>
{star}<circle cx="240" cy="336" r="38" fill="{GOLD}"/><circle cx="240" cy="336" r="20" fill="#fffdf7"/>
{letters}<g transform="rotate(180 {W/2} {H/2})">{letters}</g>{holly(W-58, 52, 20)}{holly(58, H-52, 200)}
</svg>'''

def render(svg, out):
    png = subprocess.run(['rsvg-convert', '-w', str(W), '-h', str(H)], input=svg.encode(), capture_output=True, check=True).stdout
    Image.open(io.BytesIO(png)).convert('RGBA').save(out, 'WEBP', quality=88, method=6)

def build(deck_id, name, tagline, pal, backs_from):
    d = f'public/decks/{deck_id}'
    os.makedirs(f'{d}/faces', exist_ok=True)
    faces = {}
    for s in 'SHDC':
        for r in RANKS:
            cid = f"{({'A': 1, 'J': 11, 'Q': 12, 'K': 13}.get(r) or int(r))}{s}"
            render(face(r, s, pal[s]), f'{d}/faces/{cid}.webp'); faces[cid] = f'faces/{cid}.webp'
    render(joker(1, '#C62828'), f'{d}/faces/JK1.webp'); faces['JK1'] = 'faces/JK1.webp'
    render(joker(2, '#15803D'), f'{d}/faces/JK2.webp'); faces['JK2'] = 'faces/JK2.webp'
    backs = []
    for bid, nm in (('ruby-snowflake', 'Ruby Snowflake'), ('evergreen-snowflake', 'Evergreen Snowflake')):
        shutil.copy(f'{backs_from}/{bid}.webp', f'{d}/{bid}.webp'); backs.append({'id': bid, 'name': nm, 'file': f'{bid}.webp'})
    json.dump({'id': deck_id, 'name': name, 'tagline': tagline, 'version': '1.0.0', 'kind': 'images', 'status': 'final',
               'faces': faces, 'backs': backs, 'defaultBack': 'ruby-snowflake', 'cornerRadius': 0.075, 'indexSize': 'normal',
               'suggestedEnvironment': 'bruges-christmas'}, open(f'{d}/manifest.json', 'w'), indent=2)
    print(deck_id, len(faces), 'faces')

if __name__ == '__main__':
    build('jumbo-4c', 'Belgica Jumbo', 'Giant numerals, four suit colours: the easiest to read', PALETTES['jumbo-4c'], 'public/decks/christmas-v2')
    build('jumbo-2c', 'Belgica Jumbo Classic', 'Giant numerals, classic red and black', PALETTES['jumbo-2c'], 'public/decks/christmas-v2')
