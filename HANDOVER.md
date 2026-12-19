# HANDOVER — Belgica Card Games

| | |
|---|---|
| **Current version** | 0.6.0 on branch `develop` (preview, not yet live). Live production: 0.5.0 (`release/v0.5.0`) |
| **Live (production)** | https://belgica-card-game-suite.vercel.app |
| **Repository** | `Phrilly67/belgica-card-game-suite` — `main` = production, `develop` = next work |
| **Vercel project** | `belgica-card-game-suite` (Vite preset, auto-deploy on push; every branch gets a preview URL) |
| **Rollback** | `release/v0.1.0-m1`, `release/v0.2.0`, `release/v0.4.0` branches, or "Promote" an earlier deployment in Vercel |

## Latest changes (0.6.0, on `develop`, awaiting Philip's approval to go live)
See CHANGELOG.md. Headlines: phone-to-phone Rummy (docs/MULTIPLAYER.md), Gin Rummy, play-to-500, Mahjong scenes.
Needs: a real 4-iPhone test (the build sandbox cannot reach Supabase).

## Latest changes (0.5.0)
Belgica Jumbo decks (four-colour default, classic red/black) for maximum legibility; Rummy drag-to-draw from stock and discard. See CHANGELOG.md.

## Changes in 0.4.0
See CHANGELOG.md 0.3.0 and 0.4.0: High-Visibility V2 deck (gold V1 removed), living Bruges scene (placeholder) with lights, snow and music, gilded frames, graceful card glides, no iPhone zoom, new icon. Midjourney prompt pack in docs/briefs/.

## Earlier changes (0.2.0)
- (superseded in 0.4.0 by the High-Visibility V2 deck) Ada's **Belgica Christmas Collection V1** was the default deck (54 faces, backs *Midnight Star* and *Evergreen Star*). Originals kept in `art/christmas-v1/`; game copies recompressed to WebP q82 (−36 %).
- Large ivory **corner-index tab** over Ada's art for legibility on overlapped phone cards (Settings → "Large corner index", on by default).
- Previous placeholder deck kept as "Belgica Ivory" (extra-readable, offline).

## Outstanding issues / requests for Ada
1. Corner indices in V1 are too small at ~50 px card width (phone tableau / hand). Either approve the overlay tab or deliver larger indices (rank + suit filling ~26 % × 30 % of the card).
2. All other open questions are in `docs/HANDOVER-M1.md` §7 (jester art, opponent portraits & lines, sound list, colour-match game rules).

## Test results
28/28 automated tests (rules, AI self-play, information hiding, 2–4 player tables). Browser-driven Klondike drag test (150 moves) and full Rummy round pass with zero errors. **Not yet tested on a physical iPhone.**

## Known limitations
- Family table works between tabs on one device only; phone-to-phone needs Supabase (decision pending with Philip).
- Git tags could not be pushed from Claude's session; release branches are used instead.

## Recommended next steps
Real-iPhone test pass → Supabase project decision → online family tables with QR invites (M2). Full detail: `docs/HANDOVER-M1.md`, `docs/ROADMAP.md`.
