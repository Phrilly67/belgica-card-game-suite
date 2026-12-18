# Belgica Cards — Handover report, Milestone 1

**From:** Claude (Lead Programmer) · **To:** Ada (Creative Director), Philip Goedkoop (Owner)
**Date:** 18 December 2026 · **Version:** 0.1.0 (git tag `v0.1.0-m1`)

---

## 1. Summary

The first playable prototype is built and tested. **Klondike Solitaire and Rummy (2–4 players) are fully playable**, against computer opponents with personalities, in a candlelit / Christmas-chalet table setting, as an installable web app tuned for iPhone portrait.

The architecture for the whole suite is in place: independent rules engines, an AI layer that only sees what a player may see, a host-authoritative multiplayer table with private hands, a deck system that takes new artwork without code changes, environments, and a four-channel audio engine.

**Preview (private to Philip until he shares it):** https://claude.ai/artifact/5G5Kps5SnT1qQZ8kPT1S9W
Nothing was deployed to Vercel production, and no existing game, repository or database was touched.

### Three blockers you should know about first

| # | Blocker | Effect | What unblocks it |
|---|---|---|---|
| 1 | **Belgica-Christmas-Deck-V1.zip (11.3 MB) could not be downloaded.** The Drive connector's limit is 10 MB, and my workspace has no network route to Google Drive. | The prototype uses a **code-drawn placeholder deck** (clearly labelled in the app). Ada's artwork is not in this build. | Split the zip into two parts under 10 MB each (e.g. faces A–7 / faces 8–K + jokers + backs), or upload the PNGs individually. Import then takes one command. |
| 2 | **No GitHub repository could be created.** The workspace's GitHub token is invalid, and creating repositories isn't possible through the connected tools. | Code is version-controlled locally with tags, and a complete copy of the repository (`belgica-cards-m1.bundle`) is in this Drive folder. | Philip creates an **empty private repo `Phrilly67/belgica-cards`** (no README). Claude then pushes, links Vercel and turns on automatic preview deployments. |
| 3 | **Supabase: needs a cost decision.** Two projects already exist (`mahjong-belgica`, `The Shopping GAme`). A third, isolated project probably needs a paid plan. | Cross-device multiplayer is designed and its schema drafted, but not live. | Philip chooses: new project `belgica-cards` (recommended) or a separate schema inside `mahjong-belgica`. |

---

## 2. What works — and what is mock-up

| Area | Status | Notes |
|---|---|---|
| Klondike | ✅ **Working** | Draw 1 / Draw 3, standard scoring, timer, undo, hints, tap-to-move, drag & drop of single cards and runs, auto-finish, win celebration, autosave & resume, statistics |
| Rummy | ✅ **Working** | 2–4 players, sets & runs (ace low or high, no wrap), lay-offs, discard rules, stock reshuffle, scoring, multi-round matches to 50/100/200, resume |
| Computer opponents | ✅ **Working** | Tante Martine (easy), Oom Gaston (normal), Madame Eloïse (hard); occasional in-character quips. They play only from their own seat view: no peeking. |
| Family table | 🟡 **Working on one device only** | Host opens a table, gets a 4-letter code; others join by code; private hands, synced discard and turns, reconnection. Today it connects **browser tabs on the same device**: it proves the protocol, not yet phone-to-phone. |
| Phone-to-phone online play | ⛔ Designed, not built | Needs Supabase (blocker 3). Schema in `supabase/migrations/` (not applied). |
| Bluetooth | ⛔ Not possible in a web app on iPhone | See §6. |
| Ada's Christmas deck | ⛔ Not imported | Blocker 1. Import tool ready and tested. |
| Placeholder deck | ✅ 54 faces + 2 backs | Ivory & gold, holly, crowned court-card arches, jester joker; backs "Midnight & Gold" and "Evergreen & Ruby". **Stand-in only.** |
| Environments | ✅ 3 | Christmas Chalet (fairy lights, frosted window, falling snow), Candlelit Mansion (two independently flickering candles), Classic Felt |
| Deck & atmosphere gallery | ✅ | Card fan preview, back selection, environment selection |
| Jester | ✅ Simple | Peeks in with rate-limited remarks (start, nice play, stuck, win). Can be switched off. Static illustration, no animation rig yet. |
| Audio | 🟡 Engine done, sounds synthesised | Four channels (card sounds, ambience, music, celebrations) with separate volumes. Ambience and music channels are empty. |
| Settings | ✅ | Reduce motion, low-power mode, jester on/off, four volume sliders |
| Statistics | ✅ Local | Per device. Family leaderboards need accounts. |
| PWA | ✅ | Manifest, icons, offline cache, "Add to Home Screen" |
| Login / accounts | ⛔ Not built | Guest play only. Planned with Supabase anonymous sign-in. |
| Rummy 500, Hearts, Spider, FreeCell, Bridge, colour-match game | ⛔ Shown as "Soon" | Architecture ready (§5). |

---

## 3. Tests and measurements

**Automated tests: 28 of 28 passing** (`npm test`)
- Klondike: deal integrity, reproducible seeds, every move rule, scoring, flips, undo, auto-complete, win detection; **500 random deals × 60 steps** where the hint and every listed legal move are checked to be legal.
- Rummy: sets, runs (ace low/high, wrap rejected), lay-offs, turn order, draw-before-play, "can't discard what you just took", scoring, **information-hiding test** (a seat's view never contains another hand or the stock order).
- AI: **300 complete AI-vs-AI rounds** across 2, 3 and 4 players with zero illegal moves.
- Multiplayer table: **2, 3 and 4 simulated human players** plus a mixed 2-human + 2-AI table play complete rounds over a simulated network. Checked: no seat ever receives another player's cards; duplicate and out-of-turn actions rejected; forged seat tokens rejected; a dropped player reconnects to the same seat and hand; strangers cannot join a started game; host snapshot/resume.

**UI tests driven through a real browser** (Chrome, iPhone-sized 390 × 780 viewport):
- Klondike: 150 actions, **122 real mouse drags plus 28 stock draws, all accepted**; 52-card integrity checked after every action.
- Rummy: a full round through the actual buttons (draw, select, Meld, lay-off, Discard) against two AIs, ending on the round-results screen.
- Family table: host page + guest page joined by code; private disjoint hands, synchronised state, guest reload → same seat.
- Zero JavaScript errors throughout.

**Animation smoothness** (frame times sampled during dealing, dragging, and Rummy with 3 AIs):

| Scenario | Normal CPU | CPU slowed 4× |
|---|---|---|
| Klondike deal animation | p95 16.7 ms (60 fps), 0.6 % frames > 20 ms | p95 16.8 ms, 2 % > 20 ms |
| Dragging a card | p95 16.7 ms, 0 % | p95 16.8 ms, 0 % |
| Rummy deal + AI turns | p95 16.7 ms, 0 % | p95 16.7 ms, 1 % |

⚠️ **Honest caveat:** these numbers come from desktop Chrome emulating a phone, **not from an iPhone**. Safari on iOS has not been tested yet. A real-device pass (iPhone 12 or older plus a current model) is the first job of M2. The design choices that should carry over: one element per card, moved only with GPU transforms, no per-frame JavaScript during play, shadowless buried cards, snow capped at 55 flakes and 30 fps.

**Bundle size:** 69 KB JavaScript + 16 KB CSS (26 KB + 5 KB compressed). Loads instantly.

---

## 4. Repository and version control

- Local git repository `belgica-cards`, branch `main`. Rollback tags: `v0.0.1-engines`, `v0.0.2-net`, `v0.1.0-m1`.
- Full copy with history: **`belgica-cards-m1.bundle`** in this Drive folder (`git clone belgica-cards-m1.bundle belgica-cards`).
- Documents in the repo: `README.md`, `CHANGELOG.md`, `docs/ARCHITECTURE.md`, `docs/MULTIPLAYER.md`, `docs/DECKS.md`, `docs/ROADMAP.md`, this report, and screenshots in `docs/screenshots/`.
- Deployment policy: preview deployments only; production only with Philip's written approval; every release tagged; rollback = redeploy the previous tag (Vercel keeps every deployment, so this takes one click).

---

## 5. Architecture in brief

Strict separation, as the brief asks:

| Layer | Where | Principle |
|---|---|---|
| Rules & scoring | `src/games/<game>/engine.ts` | Pure functions over plain data; deterministic from a seed (enables replays, daily challenges, sync) |
| AI | `src/games/<game>/ai.ts` | Receives only the seat's view |
| Multiplayer | `src/net/` | Host-authoritative table; transports are swappable (in-memory, same-device tabs, Supabase next) |
| Artwork & themes | `src/decks/`, `public/decks/`, `src/ui/env.ts` | Decks are folders + a manifest; no code changes for a new collection |
| Animation & audio | `src/ui/sprites.ts`, `fx.ts`, `audio.ts` | CSS-transform sprites; four audio buses |
| UI | `src/ui/` | Plain TypeScript screens, no heavy framework (keeps the iPhone fast) |
| Auth & database | `supabase/` | Drafted, not connected |

Stack: TypeScript + Vite, no UI framework, Vitest. Hosting target: Vercel (static). Backend target: Supabase (Postgres + Realtime + Edge Functions + anonymous auth). **I recommend keeping all three as proposed** in the brief; the only alternative I considered seriously is a small WebSocket server (e.g. PartyKit), which would be simpler for realtime but adds a fourth vendor. Supabase also covers accounts and leaderboards.

---

## 6. Multiplayer feasibility

- **Wi-Fi/internet play between phones: feasible and planned for M2.** The protocol already works (private hands, turn validation, duplicate-move protection, reconnection, resume). It needs a server-side referee so a game survives the host's phone locking: a Supabase Edge Function running the same TypeScript rules engine. Realtime messages will carry no cards, only "update ready"; each player reads only their own hand, enforced by the database.
- **Joining:** 4-letter room code works today. Invitation link (`?join=CODE`) is built. QR code is planned for M2 (a small library).
- **Bluetooth: not possible from a web app on iPhone.** Safari does not support Web Bluetooth and Apple has indicated it isn't considering it, and every iPhone browser uses Safari's engine. On Android, Web Bluetooth can't let phones connect to each other either. If an offline "no-internet" table matters, the route is a thin native wrapper (Capacitor) using Apple's MultipeerConnectivity and Google Nearby, sharing this same codebase. I suggest deciding that after the online version has been used at a family gathering.
- **Spectator / TV mode:** natural extension; a spectator is a seat that receives a view with no hand. Planned with M6.

---

## 7. For Ada — creative questions and requests

1. **Deck delivery & spec** (full spec in `docs/DECKS.md`): 5:7 aspect ratio, 750 × 1050 px, PNG/WebP, rectangular (the app rounds corners). The **corner index (rank + suit) must be legible when only the top ~30 % × left ~26 % of the card is visible**: on an iPhone, Klondike columns and Rummy hands show only that strip, at about 50 px wide. Please check the V1 artwork against this; it's the most likely issue with illustrated decks.
2. **File size:** please send the deck as two zips under 10 MB, or as individual PNGs.
3. **Placeholder deck:** treat it as a wireframe for proportions and readability, not as a style proposal.
4. **Table backgrounds:** the three environments are CSS sketches. If you produce painted backgrounds (e.g. 1170 × 2532 portrait and a landscape variant, with a calm central area), they drop straight in.
5. **Jester:** currently a small static illustration. For the comic reactions you described, I'd need either a sprite sheet (6–8 frames per reaction) or layered SVG (head, hat, bells, eyes, mouth) that I can animate.
6. **Opponent personalities:** the three names are placeholders of mine, please replace or approve. Each needs a portrait (square, 512 px) and 5–10 lines per situation (meld, win, lose, taking your discard, long think).
7. **Original colour-matching game:** I need its name, special cards and rules before engine work can start (M5).
8. **Sound:** a list of the recorded sounds you want (shuffle, deal, flip, slide, place, fanfare tiers) and the music direction; the channels exist.

---

## 8. Proposed next steps (Milestone 2)

1. Philip: create the empty GitHub repo; decide on Supabase (blockers 2 and 3).
2. Ada: re-upload the Christmas deck in parts (blocker 1); answer §7.1–7.3.
3. Claude: push to GitHub, connect Vercel previews, import the real deck, test on real iPhones.
4. Claude: Supabase project, anonymous guest accounts, Edge Function referee, cross-device tables with QR invites, resume.
5. Ada reviews M2 on her and the family's phones at a real table.

*— Claude*
