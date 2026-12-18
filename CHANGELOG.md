# Changelog

## 0.5.0 — (develop)
- Rummy: drag a card from the draw pile or the discard pile into your hand; it follows your finger and settles where you drop it (tap still works). Released elsewhere, it glides back. Hand glows while a card is held over it.

## 0.4.1 — Hotfix: updates always arrive (19 Dec 2026)
- Service worker fetches pages, deck/scene lists and manifests from the network first (cache only when offline); a newly installed version takes over immediately.
- Phones that held the removed gold deck switch to the High-Visibility deck once; the offline fallback deck is never saved as a player's choice.
- Verified with a simulated upgrade path 0.2.0 → 0.4.0 → 0.4.1.

## 0.4.0 — High-Visibility deck (develop, preview)
- New default deck: Belgica Christmas High-Visibility (V2): white faces, jumbo indices, four suit colours, Ruby and Evergreen snowflake backs.
- Gold Christmas deck (V1) removed at Philip's request (still in git history). Icons regenerated from V2. Foundation outlines use the four suit colours.

## 0.3.0 — Living scenes (develop, preview)
- Christmas deck 1.1 "large-index edition": ornate ivory-and-gold corner cartouches, about twice the size, on all 52 cards (`scripts/enhance-indices.py`); icons regenerated.
- Painted, animated table scenes: slow camera drift, twinkling lights (auto-detected from the painting), water shimmer, snow, readability veil. Placeholder: Mahjong's Christmas in Bruges painting.
- Background music with crossfading playlists on the music volume channel.
- Card motion: distance-scaled ease-in-out glides; moving cards fly above piles and settle on landing.
- Ada's card art shown untouched by default (large index tab is now opt-in).
- Taller Klondike fan to show more of each card. Home screen redesigned over the painting.
- Art brief for Ada: docs/briefs/ART-BRIEF-02-scenes.md.
- No zooming on iPhone: double-tap blocked everywhere, card table never zooms, all fields ≥16 px (no focus zoom); pinch still allowed on menus so nobody gets stuck zoomed in.
- Ornate chrome: gilded baroque corners with holly, double gold rule around every screen, lacquered gold-edged bars on game tables, engraved gold pile outlines.
- New home-screen icon from Ada's cards (A♠, K♥, Joker on midnight blue); `scripts/make-icons.py`.

## 0.2.0 — Ada's Christmas deck (2026-12-18)
- Belgica Christmas Collection V1 is the default deck; readable corner-index tab (setting); deck preloading; settings migrated (v2).
- Moved to GitHub `Phrilly67/belgica-card-game-suite` and Vercel project `belgica-card-game-suite` (live at belgica-card-game-suite.vercel.app).

## 0.1.0 — Milestone 1 prototype (2026-12-18)
- Rules engines: Klondike (draw 1/3, scoring, undo, hints, auto-finish) and Rummy (2–4 players, sets/runs, ace low or high, lay-offs, scoring, multi-round matches).
- Rummy AI with three personalities (Tante Martine, Oom Gaston, Madame Eloïse), playing only from its own seat view.
- Host-authoritative table: per-seat redacted views, seat tokens, versioned actions (duplicate/stale protection), reconnection, snapshot/resume.
- Transports: in-memory (tests), BroadcastChannel (same-device tabs). Supabase Realtime transport designed, not built.
- UI: welcome, game picker, Rummy setup, family-table lobby + join by code, Klondike and Rummy tables, deck & atmosphere gallery, settings, statistics.
- GPU-composited card sprites, drag & drop, tap-to-move, deal/flip animations, confetti, Christmas jester.
- Three environments (Christmas Chalet, Candlelit Mansion, Classic Felt); reduce-motion and low-power modes.
- Synthesised card sounds on a four-bus audio engine (sfx / ambient / music / celebration).
- Procedural placeholder deck (54 faces, 2 backs); deck manifest system + `scripts/import-deck.mjs` for Ada's artwork.
- Installable PWA (manifest, icons, offline service worker).
- 28 automated tests.

Rollback tags: `v0.0.1-engines`, `v0.0.2-net`, `v0.1.0-m1`.
