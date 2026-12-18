# Architecture

```
            ┌─────────── UI (src/ui) ───────────┐
            │ screens · sprites · fx · audio    │   renders only a RummyView / KState
            └──────────────┬────────────────────┘
                           │ Controller (act / onChange / view)
┌──────────────────────────▼──────────────────────────┐
│ TableHost (src/net/table.ts) — authoritative state  │
│  seats + tokens · version checks · AI scheduling     │
└───────┬──────────────────────────────┬──────────────┘
        │ applyAction / viewFor         │ Channel (transport-agnostic)
┌───────▼─────────┐            ┌───────▼────────────────────────────┐
│ Rules engines   │            │ MemoryHub · BroadcastChannel ·      │
│ src/games/*     │            │ (next) Supabase Realtime · WebRTC   │
└───────┬─────────┘            └────────────────────────────────────┘
        │ AI reads RummyView only (same information as a human)
┌───────▼─────────┐
│ AI (games/*/ai) │
└─────────────────┘
```

## Separation (as required in the brief)
| Concern | Module | Rule |
|---|---|---|
| Rules & scoring | `src/games/<game>/engine.ts` | Pure functions over JSON state. Deterministic from a seed. |
| AI | `src/games/<game>/ai.ts` | Input = the seat's view only. Cannot see hidden cards. |
| Networking | `src/net/*` | Knows nothing about rendering; games plug in via applyAction/viewFor. |
| Artwork & themes | `src/decks/*`, `public/decks/*`, `src/ui/env.ts` | Decks are data (manifest). Games ask for `faceUrl(deck, cardId)`. |
| Animation & audio | `src/ui/sprites.ts`, `fx.ts`, `audio.ts` | CSS transforms; four audio buses. |
| UI | `src/ui/*` | Screens. |
| Auth / DB | `supabase/` | Not wired yet (needs approval). |

## Adding a game
1. `src/games/<name>/engine.ts` exporting `newGame/newRound`, `applyAction(state, seat, action, expectedVersion)`, `viewFor(state, seat)`.
2. Tests next to it (rules, information hiding, AI self-play).
3. A screen in `src/ui/`. Multiplayer comes for free once `TableHost` is generalised over the engine interface (M2 task — today it is typed to Rummy).

## Performance approach
- One DOM node per card, moved only with `transform: translate3d` → compositor-only animation, no layout.
- State change = new target transform; CSS transitions tween. No per-frame JS during play.
- Buried cards draw no shadow (`.flat`). Snow canvas capped at 55 flakes, 30 fps, paused when hidden.
- Bundle: 69 KB JS / 16 KB CSS (26 KB + 5 KB gzipped). Card art is SVG, cached as data URIs.
