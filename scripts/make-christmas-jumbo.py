#!/usr/bin/env python3
"""Generate "Belgica Christmas Jumbo": the Jumbo legibility (huge numerals, big pips) dressed in Christmas finery.
   python3 scripts/make-christmas-jumbo.py   -> public/decks/christmas-jumbo
Wreath ace, Santa-hat jacks, ermine crowns, red-and-gold frame, holly, faint snowflakes (kept clear of the numerals)."""
import importlib.util, json, math, os, shutil
spec = importlib.util.spec_from_file_location('jumbo', os.path.join(os.path.dirname(__file__), 'make-jumbo-deck.py'))
J = importlib.util.module_from_spec(spec); spec.loader.exec_module(J)
W, H, GOLD, RED, GREEN = J.W, J.H, J.GOLD, '#b3202a', '#1f6b43'
PAL = {'S': '#14191F', 'H': '#C62828', 'D': '#D06A00', 'C': '#15803D'}

def snow(x, y, r, op, col='#9db5a5'):
    arms = ''.join(f'<g transform="rotate({a})"><path d="M0 0V-{r}M0 -{r*.55}L{r*.2} -{r*.75}M0 -{r*.55}L-{r*.2} -{r*.75}" /></g>' for a in range(0, 360, 60))
    return f'<g transform="translate({x} {y})" stroke="{col}" stroke-width="{max(1.6, r/14):.1f}" stroke-linecap="round" fill="none" opacity="{op}">{arms}</g>'

def star(x, y, r, col=GOLD):
    pts = ' '.join(f'{x + (r if i % 2 == 0 else r*.42) * math.sin(i * math.pi / 4):.1f},{y - (r if i % 2 == 0 else r*.42) * math.cos(i * math.pi / 4):.1f}' for i in range(8))
    return f'<polygon points="{pts}" fill="{col}"/>'

def leaf(x, y, rot, k=1.0, col=GREEN):
    return f'<path transform="translate({x:.1f} {y:.1f}) rotate({rot:.1f}) scale({k})" d="M0 0C6-9 20-10 30-2C20 8 6 8 0 0Z" fill="{col}"/>'

def berries(x, y, k=1.0):
    return (f'<g transform="translate({x} {y}) scale({k})"><circle cx="0" cy="0" r="7" fill="#c62828"/><circle cx="12" cy="3" r="6" fill="#d23a3a"/><circle cx="4" cy="12" r="5.6" fill="#b01f2a"/>'
            '<circle cx="-2" cy="-2" r="2" fill="#fff" opacity=".45"/></g>')

def scroll(x, y, rot, k=1.0):  # small gold filigree flourish
    return (f'<g transform="translate({x} {y}) rotate({rot}) scale({k})" fill="none" stroke="{GOLD}" stroke-width="3" stroke-linecap="round">'
            '<path d="M0 0C14 -2 22 -12 14 -20C8 -26 -2 -20 4 -13C8 -9 14 -12 12 -16"/><path d="M0 0C-12 4 -26 0 -34 -10"/><circle cx="-36" cy="-12" r="3" fill="'+GOLD+'"/></g>')

def wreath(cx, cy, r):
    out = ''
    n = 26
    for i in range(n):
        a = i * 360 / n
        px, py = cx + r * math.cos(math.radians(a)), cy + r * math.sin(math.radians(a))
        out += leaf(px, py, a + 90 + (14 if i % 2 else -14), 1.25, GREEN if i % 2 else '#2b8a55')
    for a in (-55, 20, 150, 215):
        out += berries(cx + r * math.cos(math.radians(a)) - 4, cy + r * math.sin(math.radians(a)) - 2, 1.05)
    bow = (f'<g transform="translate({cx} {cy + r + 4})"><path d="M0 0C-26-30-62-26-56 4C-52 22-20 14 0 0Z" fill="{RED}"/><path d="M0 0C26-30 62-26 56 4C52 22 20 14 0 0Z" fill="#c62828"/>'
           f'<path d="M-4 6L-28 46L-14 40L-8 52L2 10Z" fill="{RED}"/><path d="M4 6L28 46L14 40L8 52L-2 10Z" fill="#c62828"/><circle r="9" fill="{GOLD}"/></g>')
    return out + bow

def santa_hat(ink):
    return (f'<g transform="translate(240 262)"><path d="M-74 38C-70-24-34-64 16-62C60-60 92-34 100 10C84 4 72 6 62 14C50-8 30-18 6-16C-20-14-44 0-52 38Z" fill="{ink}"/>'
            f'<rect x="-90" y="30" width="180" height="34" rx="17" fill="#fffdf7" stroke="#d9cfb8" stroke-width="3"/>'
            + ''.join(f'<circle cx="{x}" cy="47" r="3.4" fill="#cfc6b2"/>' for x in range(-66, 70, 22))
            + f'<circle cx="104" cy="14" r="17" fill="#fffdf7" stroke="#d9cfb8" stroke-width="3"/></g>')

def ermine_band(y, w=160):
    return (f'<rect x="{240 - w/2}" y="{y}" width="{w}" height="22" rx="8" fill="#fffdf7" stroke="#d9cfb8" stroke-width="3"/>'
            + ''.join(f'<path d="M{x} {y+6}l3 10l-3 -3l-3 3z" fill="#14191F"/>' for x in range(240 - w//2 + 14, 240 + w//2 - 8, 22)))

def court(rank, s, ink):
    if rank == 'J': head = santa_hat(ink)
    elif rank == 'K':
        head = J.crown('K', ink) + ermine_band(290) + leaf(160, 250, 200, 1.3) + leaf(320, 250, -20, 1.3) + berries(150, 262, .8) + berries(322, 262, .8)
    else:
        head = J.crown('Q', ink) + snow(240, 208, 22, 1, GOLD) + ermine_band(290) + leaf(160, 250, 200, 1.3) + leaf(320, 250, -20, 1.3) + berries(150, 262, .8) + berries(322, 262, .8)
    return (f'<rect x="132" y="120" width="216" height="432" rx="26" fill="#fffaf0" stroke="{ink}" stroke-width="6"/>'
            f'<rect x="146" y="134" width="188" height="404" rx="18" fill="none" stroke="{GOLD}" stroke-width="3"/>'
            f'<path d="M156 150Q240 124 324 150" fill="none" stroke="{GREEN}" stroke-width="7" stroke-linecap="round"/>'
            + leaf(180, 143, 20, .8) + leaf(300, 143, 160, .8) + berries(240, 135, .8)
            + head
            + f'<text x="240" y="470" text-anchor="middle" font-family="{J.FONT}" font-weight="800" font-size="150" fill="{ink}">{rank}</text>'
            + J.suit(s, 240, 512, 44, ink))

def body(rank, s, ink):
    if rank == 'A':
        return wreath(240, 330, 150) + J.suit(s, 240, 330, 190, ink)
    if rank in 'JQK':
        return court(rank, s, ink)
    out = ''
    for col, y in J.PIPS[int(rank)]:
        flip = f' transform="rotate(180 {J.COLS[col]} {y})"' if y > 336 else ''
        out += f'<g{flip}>{J.suit(s, J.COLS[col], y, 44, ink)}</g>'
    return out

def frame():
    flakes = ''.join(snow(x, y, r, .13) for x, y, r in [(150, 70, 26), (330, 130, 20), (130, 600, 22), (340, 560, 28), (400, 360, 16), (86, 320, 14), (250, 40, 14), (240, 636, 14)])
    return (f'<rect x="4" y="4" width="{W-8}" height="{H-8}" rx="30" fill="#fffdf7"/>{flakes}'
            f'<rect x="7" y="7" width="{W-14}" height="{H-14}" rx="28" fill="none" stroke="{RED}" stroke-width="9"/>'
            f'<rect x="17" y="17" width="{W-34}" height="{H-34}" rx="20" fill="none" stroke="{GOLD}" stroke-width="3"/>'
            + ''.join(f'<circle cx="{x}" cy="{y}" r="2.6" fill="{GOLD}"/>' for x, y in [(W/2 - 40 + i*20, 17) for i in range(5)] + [(W/2 - 40 + i*20, H - 17) for i in range(5)]))

def corners():
    top_right = f'{scroll(W-62, 78, 0, .8)}{J.holly(W-54, 56, 20, 1.15)}{star(W-110, 38, 9)}'
    bot_left = f'<g transform="rotate(180 {W/2} {H/2})">{scroll(W-62, 78, 0, .8)}{J.holly(W-54, 56, 20, 1.15)}{star(W-110, 38, 9)}</g>'
    sides = star(44, 336, 13) + star(W - 44, 336, 13) + snow(44, 372, 0.1, 0) 
    return top_right + bot_left + sides

def face(rank, s, ink):
    idx = J.index(rank, s, ink)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{frame()}{corners()}{body(rank, s, ink)}'
            f'{idx}<g transform="rotate(180 {W/2} {H/2})">{idx}</g></svg>')

def joker(n, ink):
    bauble = lambda cx, cy, r, c: (f'<g><rect x="{cx-9}" y="{cy-r-14}" width="18" height="14" rx="3" fill="{GOLD}"/><circle cx="{cx}" cy="{cy}" r="{r}" fill="{c}"/>'
                                   f'<path d="M{cx-r*.62} {cy-r*.1}A{r*.65} {r*.65} 0 0 1 {cx} {cy-r*.7}" fill="none" stroke="#fff" stroke-width="5" opacity=".55" stroke-linecap="round"/></g>')
    letters = ''.join(f'<text x="46" y="{110 + i*78}" text-anchor="middle" font-family="{J.FONT}" font-weight="800" font-size="78" fill="{ink}">{ch}</text>' for i, ch in enumerate('JOKER'))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">{frame()}{corners()}'
            + star(240, 190, 62) + bauble(240, 360, 96, ink) + bauble(160, 500, 40, GREEN if ink != GREEN else RED) + bauble(320, 500, 40, '#c62828')
            + f'<circle cx="240" cy="360" r="62" fill="none" stroke="{GOLD}" stroke-width="5" stroke-dasharray="3 9" stroke-linecap="round"/>'
            + f'{letters}<g transform="rotate(180 {W/2} {H/2})">{letters}</g></svg>')

def build():
    d = 'public/decks/christmas-jumbo'; os.makedirs(f'{d}/faces', exist_ok=True)
    faces = {}
    for s in 'SHDC':
        for r in J.RANKS:
            cid = f"{({'A': 1, 'J': 11, 'Q': 12, 'K': 13}.get(r) or int(r))}{s}"
            J.render(face(r, s, PAL[s]), f'{d}/faces/{cid}.webp'); faces[cid] = f'faces/{cid}.webp'
    J.render(joker(1, '#C62828'), f'{d}/faces/JK1.webp'); faces['JK1'] = 'faces/JK1.webp'
    J.render(joker(2, '#15803D'), f'{d}/faces/JK2.webp'); faces['JK2'] = 'faces/JK2.webp'
    backs = []
    for bid, nm in (('ruby-snowflake', 'Ruby Snowflake'), ('evergreen-snowflake', 'Evergreen Snowflake')):
        shutil.copy(f'public/decks/christmas-v2/{bid}.webp', f'{d}/{bid}.webp'); backs.append({'id': bid, 'name': nm, 'file': f'{bid}.webp'})
    json.dump({'id': 'christmas-jumbo', 'name': 'Belgica Christmas Jumbo', 'tagline': 'Giant numerals, wreath aces, Santa-hat jacks, holly and gold',
               'version': '1.0.0', 'kind': 'images', 'status': 'final', 'faces': faces, 'backs': backs, 'defaultBack': 'ruby-snowflake',
               'cornerRadius': 0.075, 'indexSize': 'normal', 'suggestedEnvironment': 'bruges-christmas'}, open(f'{d}/manifest.json', 'w'), indent=2)
    print('christmas-jumbo', len(faces), 'faces')
if __name__ == '__main__': build()
