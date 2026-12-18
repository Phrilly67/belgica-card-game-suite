#!/usr/bin/env python3
"""Build the home-screen / PWA icons from the default deck's artwork (A♠, K♥, Joker fan on midnight blue)."""
from PIL import Image, ImageDraw, ImageFilter
S = 1024
D = 'public/decks/christmas-v1/faces/'

def bg():
    im = Image.new('RGB', (S, S), '#0a1020'); d = ImageDraw.Draw(im)
    for r in range(720, 0, -6):
        t = r / 720
        d.ellipse((S/2-r, S*0.44-r, S/2+r, S*0.44+r), fill=(int(10+30*(1-t)), int(16+40*(1-t)), int(32+80*(1-t))))
    return im

def fan(im, scale):
    for cid, rot, dx in (('1S', -22, -150), ('13H', 0, 0), ('JK1', 22, 150)):
        c = Image.open(D + cid + '.webp').convert('RGBA')
        w, h = int(480*scale*0.95), int(672*scale*0.95)
        c = c.resize((w, h), Image.LANCZOS)
        sh = Image.new('RGBA', (w+120, h+120), (0, 0, 0, 0))
        ImageDraw.Draw(sh).rounded_rectangle((60, 75, w+60, h+75), radius=30, fill=(0, 0, 0, 170))
        sh = sh.filter(ImageFilter.GaussianBlur(22))
        for layer in (sh, c):
            r = layer.rotate(-rot, resample=Image.BICUBIC, expand=True)
            x = int(S/2 + dx*scale/0.62 - r.width/2); y = int(S*0.49 - r.height/2 + abs(rot)*2.2*scale)
            im.paste(r, (x, y), r)
    return im

im = fan(bg(), 0.74)
ImageDraw.Draw(im).rounded_rectangle((46, 46, S-46, S-46), radius=205, outline='#c9a24e', width=9)
for s, n in ((512, 'icon-512.png'), (192, 'icon-192.png'), (180, 'apple-touch-icon.png'), (180, 'icon-180.png')):
    im.resize((s, s), Image.LANCZOS).save('public/' + n)
fan(bg(), 0.58).resize((512, 512), Image.LANCZOS).save('public/icon-maskable-512.png')
print('icons written')
