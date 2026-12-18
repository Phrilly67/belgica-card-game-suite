# Claude project guidance — Belgica Cards

## Project intent
Belgica Card Games: a premium, family-oriented suite of card games (Klondike and Rummy first; Rummy 500, Hearts,
Spider, FreeCell, Bridge and an original colour-matching game to follow), installable as a PWA and published on Vercel.
Creative direction by Ada (ChatGPT), engineering by Claude, final approval by Philip Goedkoop.
Read `docs/HANDOVER-M1.md`, `docs/ARCHITECTURE.md` and `docs/ROADMAP.md` before starting work.

## Stack
TypeScript + Vite (no UI framework), Vitest. The starter's "no build step" rule was replaced because the suite needs
typed, unit-tested rule engines shared with a future server referee. Keep runtime dependencies at zero unless clearly justified.

## Working agreements
- Confirm consequential game rules with Philip/Ada before implementing a new game; don't invent them.
- Rules engines (`src/games/*`) stay pure and DOM-free; AI only sees a seat's view; never leak hidden cards.
- New decks are data (`public/decks/<id>/manifest.json`); never hard-code artwork in game logic.
- Accessible controls, visible focus, mobile-first layout, respect reduced motion.
- No secrets, keys or private player data in the repository or client code.
- Develop on a branch; Vercel previews for testing; `main`/production only after Philip's approval. Tag every release.
- Keep `docs/HANDOVER-*.md`, `CHANGELOG.md` and `README.md` current for Ada.

## Validation
`npm install && npm test && npm run build`. Then test the game flows in a phone-sized browser (draw, invalid moves,
undo, win/round end, reload/resume).
