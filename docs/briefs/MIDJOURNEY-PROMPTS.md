# Midjourney prompts — Belgica Cards artwork

Paste each prompt into Midjourney, pick the best of the four results, **Upscale (Subtle)**, then download.
Make each scene twice: portrait (`--ar 9:16`) for phones and landscape (`--ar 16:9`) for tablets and computers.
Send the images to Claude, who resizes, compresses, adds the twinkling lights and music, and puts them in the game.

**Same look across everything:** after the first scene you like, use that image as a style reference: add
`--sref <image URL>` to every later prompt. Keep the shared style line unchanged.

**Shared style line** (already included below):
`ornate painterly illustration, rich oil-painting detail, warm candlelight and gold leaf accents, Belgian heritage, luxurious premium Christmas-card quality, cinematic lighting`

**Calm-centre rule** (already included): cards are played on top, so the middle must stay quiet.

---

## 1. Christmas in Bruges (Cards edition)
```
Christmas evening in Bruges, frozen canal reflecting golden lanterns, stepped-gable brick houses with wreaths and garlands, the Belfry tower at dusk, snow-covered Christmas market stalls glowing at the edges, falling snow, pink and violet winter sky, ornate painterly illustration, rich oil-painting detail, warm candlelight and gold leaf accents, Belgian heritage, luxurious premium Christmas-card quality, cinematic lighting, rich detail at the edges and corners, calm darker uncluttered open area in the centre of the image --ar 9:16 --stylize 250 --no text, letters, words, signature, watermark, people in the centre
```

## 2. Candlelit Flemish mansion
```
Luxurious Flemish mansion drawing room at Christmas night, carved dark walnut panelling, crystal chandelier with candles, marble fireplace with crackling fire, tall decorated Christmas tree with gold ornaments, oil portraits in gilded frames, view across a large green-baize card table that fills the centre of the image, ornate painterly illustration, rich oil-painting detail, warm candlelight and gold leaf accents, Belgian heritage, luxurious premium Christmas-card quality, cinematic lighting, rich detail at the edges and corners, calm darker uncluttered open area in the centre of the image --ar 9:16 --stylize 250 --no text, letters, words, signature, watermark, people
```

## 3. Winter chalet at night
```
Cosy Ardennes wooden chalet interior on a snowy Christmas night, large frosted window showing falling snow and pine forest under moonlight, garlands of fir and red berries, fairy lights along the beams, glowing fireplace, lanterns and candles, ornate painterly illustration, rich oil-painting detail, warm candlelight and gold leaf accents, Belgian heritage, luxurious premium Christmas-card quality, cinematic lighting, rich detail at the edges and corners, calm darker uncluttered open area in the centre of the image --ar 9:16 --stylize 250 --no text, letters, words, signature, watermark, people
```

## 4. Brussels Grand-Place at Christmas
```
Brussels Grand-Place on Christmas night, gilded baroque guild houses and the Town Hall spire illuminated in gold, giant Christmas tree, festive light show, snow falling, deep blue night sky, ornate painterly illustration, rich oil-painting detail, warm candlelight and gold leaf accents, Belgian heritage, luxurious premium Christmas-card quality, cinematic lighting, rich detail at the edges and corners, calm darker uncluttered open area in the centre of the image --ar 9:16 --stylize 250 --no text, letters, words, signature, watermark, crowds in the centre
```

## 5. Summer terrace (all year round)
```
Elegant summer terrace overlooking the medieval rooftops and towers of Ghent at golden hour, climbing vines and roses, wrought-iron balustrade, lanterns starting to glow, warm sunset sky, ornate painterly illustration, rich oil-painting detail, warm golden light and gold leaf accents, Belgian heritage, luxurious premium quality, cinematic lighting, rich detail at the edges and corners, calm darker uncluttered open area in the centre of the image --ar 9:16 --stylize 250 --no text, letters, words, signature, watermark, people
```

**Landscape versions:** the same prompt with `--ar 16:9` in place of `--ar 9:16`.

---

## 6. Title crest (Claude adds the lettering "BELGICA CARDS")
```
Ornate gilded heraldic crest for a luxury Belgian playing-card brand, Belgian lion, crown, fan of antique gold playing cards, holly and fir sprigs, empty ribbon banner across the bottom, gold leaf and deep red enamel, symmetrical, centred on a plain solid black background, ornate painterly illustration, rich detail --ar 4:3 --stylize 300 --no text, letters, words, signature, watermark
```

## 7. Game tiles (one per game, square)
Replace `[SUBJECT]` each time:
```
[SUBJECT], ornate gilded square medallion frame, deep midnight-blue velvet background, antique gold playing cards, holly accents, ornate painterly illustration, rich oil-painting detail, gold leaf, luxurious premium quality, centred composition --ar 1:1 --stylize 250 --no text, letters, words, signature, watermark
```
| Game | [SUBJECT] |
|---|---|
| Klondike | `a cascading staircase of playing cards in seven columns` |
| Rummy | `a fan of playing cards showing three matching kings and a run of hearts` |
| Rummy 500 | `stacked gold coins beside a fan of playing cards and a scorecard` |
| Hearts | `a single glowing red heart card with a queen of spades in shadow` |
| Spider | `an elegant silver spider on a web woven from playing cards` |
| FreeCell | `four golden open card frames above neat columns of cards` |
| Bridge | `four hands of cards around a table seen from above with a bidding box` |
| Colour-match game | `swirling playing cards in red, blue, green and gold, playful and festive` |

## 8. Dialog frame (win screen, results, settings)
```
Ornate rectangular gilded frame border with Flemish baroque scrollwork and holly in the corners, perfectly symmetrical, flat front view, empty plain dark navy centre, gold leaf, rich detail --ar 3:4 --stylize 200 --no text, letters, words, signature, watermark, perspective
```
