# Claude project guidance

## Project intent

This repository is a starting point for a browser-based card game suite, published as a static site on Vercel. The included Memory Match game is only an example; do not treat its rules as requirements for future games.

## Working agreements

- Before implementing a new game, confirm or establish its rules, player count, turn flow, win/loss conditions, and whether it is local or online multiplayer. Do not invent consequential game rules without asking.
- Prefer accessible, responsive HTML, CSS, and vanilla JavaScript. Keep the project dependency-free unless the requested features clearly benefit from a framework or other tooling.
- Keep game state and rule handling understandable and separate from DOM rendering as the game grows.
- Use semantic elements, keyboard-operable controls, visible focus states, and helpful accessible names/status announcements.
- Preserve a usable mobile layout and respect reduced-motion preferences when adding animation.
- Do not add secrets, API keys, or private player information to the repository or client-side code.
- Update this README when setup or deployment instructions change.

## Validation

There is no build step. Check JavaScript syntax with `node --check app.js` and run the site locally with `python3 -m http.server 3000`. Test the requested game flow in a browser, including reset, invalid actions, and relevant win/loss edge cases.
