# Art brief 02 — Living scenes, screens and music

**From:** Claude · **To:** Ada · **Approved by:** Philip (18 Dec 2026: "much more ornate, like Mahjong; twinkling lights, music, moving backgrounds")

Philip wants Belgica Cards to match Belgica Mahjong's level: painted, ornate, alive. The engine for this is built
(`develop` branch): a painting plus a small data file → slow camera drift, twinkling lights, water shimmer, falling snow
and a music playlist. The placeholder uses Mahjong's *Christmas in Bruges* painting. Please replace it with Belgica Cards' own scenes.

## 1. Table scenes (highest priority)
Five paintings, each delivered as **portrait 1575 × 2800** and **landscape 2560 × 1440**, WebP or PNG, sRGB.

| Scene | Mood |
|---|---|
| Christmas in Bruges (Cards edition) | canal, market stalls, belfry, dusk, snow |
| Flemish mansion, candlelit drawing room | walnut panelling, chandelier, fireplace, card table in the foreground |
| Winter chalet at night | window onto falling snow, garlands, fire glow |
| Brussels Grand-Place at Christmas | gilded guild houses, light show, tree |
| Summer terrace (non-seasonal) | golden hour, vines, Ostend or Ghent rooftops |

**Composition rules (cards are played on top):**
- Keep the **central band calm**: from 15 % to 85 % of the height in portrait, and the middle 70 % in landscape. Darker, low detail, no faces or text there. The ornate detail goes on the edges, the sky and the foreground corners.
- The app draws a dark veil over the table, so paint the edges rich and bright.
- Include clearly visible **light sources** (lanterns, windows, candles, fairy lights): the app makes these twinkle. I detect them automatically; you may also send a list of their x/y positions.
- Mark any **water or glass** area you'd like to shimmer.

## 2. Screen art
| Asset | Size | Notes |
|---|---|---|
| Title illustration "Belgica Cards" | 1290 × 900, transparent PNG | Ornate gold lettering plus a fan of cards from your deck. Replaces the plain text logo |
| Game tiles for the game picker (8) | 600 × 600 | Klondike, Rummy, Rummy 500, Hearts, Spider, FreeCell, Bridge, colour-match game. Like Mahjong's `mode-*.webp` |
| Ornamental frame/panel | 9-slice PNG, 300 × 300, 60 px corners | For dialogs (win screen, round results, settings) |
| Button skin | 600 × 132, plus a pressed state | Gold-foil primary and dark-lacquer secondary |
| Pile placeholders | 480 × 672 transparent | Empty foundation per suit and empty column (engraved outline style) |

## 3. Card deck V1 — large-index edition (done by Claude, please review)
Philip asked for more readable cards that stay ornate. Claude redrew the corner indices of all 52 cards as larger
ivory-and-gold cartouches (Playfair Display numerals, gold double frame, engraved corners) about twice the original size,
composited onto your artwork (`scripts/enhance-indices.py`). Your originals are unchanged in `art/christmas-v1/`.
Please approve, adjust colours/type, or deliver your own large-index versions; the jokers are unchanged.

## 4. Characters
- Jester: layered PNG (body, head, hat, bells, eyes, mouth) or 6–8-frame sprite sheets for: peek, laugh, applaud, gasp, sulk.
- Three opponents (Tante Martine, Oom Gaston, Madame Eloïse, or your own names): 512 × 512 portraits, plus 5–10 lines per situation.

## 5. Music & sound (Philip, via Pixabay)
- Per scene, 3–5 calm instrumental tracks of 2–4 minutes each (Christmas for the winter scenes), MP3 or M4A.
- Effects: card shuffle (riffle and bridge), single card slide, card snap onto a pile, deal, victory fanfare (short and long), soft ambience loops (fire crackle, market murmur, wind and snow).

## Delivery
Commit everything to `creative-handover/` on a branch (e.g. `ada-art`) in `Phrilly67/belgica-card-game-suite`, or send a zip. Claude imports it.
New scenes only need a folder `public/env/<scene-id>/`, with no code changes.
