#!/usr/bin/env python3
"""Build the home-screen / PWA icons from the default deck's artwork (A♠, K♥, Joker fan on the Belgian flag)."""
from PIL import Image, ImageDraw, ImageFilter
S = 1024
D = 'public/decks/christmas-v2/faces/'

def bg():
    """Belgian flag (black / yellow / red) behind the cards, with a soft vignette so the cards pop."""
    im = Image.new('RGB', (S, S)); d = ImageDraw.Draw(im)
    for i, col in enumerate(('#111111', '#f6c515', '#d4202e')):
        d.rectangle((i*S/3, 0, (i+1)*S/3, S), fill=col)
    v = Image.new('L', (S, S), 0); vd = ImageDraw.Draw(v)
    vd.ellipse((-S*0.25, -S*0.25, S*1.25, S*1.25), fill=255)
    v = v.filter(ImageFilter.GaussianBlur(120))
    dark = Image.new('RGB', (S, S), '#05070d')
    return Image.composite(im, Image.blend(im, dark, 0.55), v)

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
