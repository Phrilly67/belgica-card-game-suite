# Belgica Card Game Suite

A zero-dependency starter for building browser-based card games with Claude and publishing them on Vercel. It includes a small, playable Memory Match example that can be replaced or extended with your own rules and game modes.

## Run locally

Open `index.html` in a browser, or serve the project directory locally:

```bash
python3 -m http.server 3000
```

Then visit [http://localhost:3000](http://localhost:3000).

## Build with Claude

Open this repository in Claude Code and describe the game you want to make. Claude should follow the project guidance in [`CLAUDE.md`](CLAUDE.md). Start by specifying the rules, player count, turn flow, and whether the game is single-player or multiplayer.

The starter uses plain HTML, CSS, and JavaScript so there is no package installation or build step. Keep that setup unless the project needs a framework or build tooling.

## Publish with Vercel

1. Push this repository to GitHub.
2. In [Vercel](https://vercel.com/new), import `Phrilly67/belgica-card-game-suite`.
3. Keep the framework preset as **Other**. Leave the build command and output directory blank; the app is served from the repository root.
4. Deploy. Vercel will provide a public URL and can redeploy on every push to the connected branch.

## Project files

- `index.html` — app structure and game controls
- `styles.css` — responsive visual design
- `app.js` — example game state and interaction
- `CLAUDE.md` — guidance for Claude Code
