# Belgica Cards

A family card table for iPhone, iPad, Android and desktop. Installable web app (PWA).
Creative direction: Ada · Engineering: Claude · Owner: Philip Goedkoop.

**Status:** Milestone 1 prototype — Klondike and Rummy playable. See [docs/HANDOVER-M1.md](docs/HANDOVER-M1.md).

```bash
npm install
npm run dev        # local dev server
npm test           # 28 rules / AI / multiplayer tests
npm run build      # typecheck + production build into dist/
node scripts/import-deck.mjs Belgica-Christmas-Deck-V1.zip christmas-v1 "Belgica Christmas"
```

| Folder | What lives there |
|---|---|
| `src/core` | Cards, seeded RNG, shuffling — shared by every game |
| `src/games/<game>` | Pure rules engine + tests (+ AI). No DOM, no network |
| `src/net` | Transports and the host-authoritative table |
| `src/decks` | Deck manifests, procedural placeholder deck |
| `src/ui` | Screens, sprites, animation, audio, environments |
| `public/decks` | Installed artwork decks (manifest + images) |
| `supabase/` | Database schema for online play (not yet applied) |
| `docs/` | Architecture, multiplayer, decks, roadmap, handover reports |

## Publishing (Vercel)
The Vercel project `belgica-card-game-suite` is linked to this repository. It uses the **Vite** preset
(`npm run build`, output `dist/`). Every push to a branch gets a preview URL; pushes to `main` go to production.
New work goes on a branch (e.g. `develop`) and reaches `main` only with Philip's approval.

The original Memory Match starter is kept in the git history (first commit).

Never deploy to production without Philip's approval. Releases are tagged; roll back by redeploying a tag.
