# Decks — asset structure

A deck is a folder in `public/decks/<deck-id>/` plus one line in `public/decks/index.json`. No code changes.

```
public/decks/christmas-v1/
  manifest.json
  faces/1S.webp … 13C.webp, JK1.webp, JK2.webp     (54 files)
  back-1.webp, back-2.webp
```

`manifest.json`
```json
{ "id": "christmas-v1", "name": "Belgica Christmas", "tagline": "…", "version": "1.0.0",
  "kind": "images", "status": "final",
  "faces": { "1S": "faces/1S.webp", "…": "…", "JK2": "faces/JK2.webp" },
  "backs": [ { "id": "back-1", "name": "Midnight Gold", "file": "back-1.webp" } ],
  "defaultBack": "back-1", "suggestedEnvironment": "chalet" }
```
Card ids: rank 1–13 (A=1, J=11, Q=12, K=13) + suit S/H/D/C; jokers JK1, JK2.
The app validates every manifest and skips incomplete decks (falls back to the placeholder).

## Artwork spec (request to Ada)
- Aspect **5 : 7**. Deliver at **750 × 1050 px** (crisp on 3× iPhone at the largest on-screen size).
- Rounded corners are drawn by the app (radius 7.5 % of width): keep the art rectangular, important detail ≥ 4 % inside.
- **Corner index** (rank + suit) top-left and bottom-right, occupying roughly the top 30 % × left 26 %.
  Tableau and hands overlap cards so only that strip is visible — it must read at 50 px card width.
- PNG or WebP, sRGB, < 250 KB per face after compression.
- Naming: any of `AS.png`, `ace_of_spades.png`, `10H.png`, `Q-clubs.png`, `joker 1.png`, `card back gold.png`
  (Dutch/French names also understood). `scripts/import-deck.mjs` reports anything it can't map.
