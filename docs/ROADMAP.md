# Roadmap

| Milestone | Content |
|---|---|
| **M1 (done)** | Engines (Klondike, Rummy), AI, host-authoritative table, PWA, Klondike & Rummy tables, placeholder deck, deck import pipeline, environments, audio engine, 28 tests |
| M2 — Real deck & online | Import Ada's Christmas V1 deck · Supabase project + auth (guest/anonymous) · edge-function authority · cross-device tables with QR invites · resume · real-iPhone test pass |
| M3 — Polish & fun | Recorded card sounds, ambience, music · jester animations · AI reactions · tutorials · results/awards ceremony · haptics (Android; iOS has no web vibration) |
| M4 — More games | Rummy 500, Spider, FreeCell, Hearts (generalise TableHost over a Game interface first) |
| M5 — Bridge & original shedding game | Contract Bridge (bidding UI + AI) · Ada's colour-matching game |
| M6 — Engagement | Daily challenge (seeded deals), family leaderboards, tournaments, collectible decks, TV/spectator mode |
| Later | Native wrapper for offline Bluetooth/peer tables |

## Backlog (known gaps)
- Klondike: no "winnable deals only" option; undo history isn't persisted across reloads.
- Rummy: jokers unused; no "Rummy!" bonus rule; round-end screen doesn't show opponents' remaining cards yet.
- Hand drag-reorder works; multi-card drag to meld not yet.
- Portrait-optimised; landscape works but isn't tuned.
- Accessibility: buttons are labelled; cards are not yet announced to screen readers.
