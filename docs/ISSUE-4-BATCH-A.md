# Issue #4, batch A: Canasta and President (preview, not released)

Branch `feature/canasta-president`. Production is untouched; merge only with Philip's approval.

## What is in it
| Item | Where |
|---|---|
| Rules specs | `docs/rules/president.md`, `docs/rules/canasta.md` |
| Pure rule engines + seeded AI (Easy/Medium/Hard, see only their own seat's view) | `src/games/president/`, `src/games/canasta/` |
| Table screens, setup screens, launch tiles | `src/ui/president.ts`, `src/ui/canasta.ts`, `src/ui/menus.ts` |
| Solo + online through the shared host (`GameHost`/`GameClient`) | `src/games/*/adapter.ts`, `src/ui/seated.ts` |
| Family lobby: 7 seats for President, Canasta 2 or 4 | `src/net/table.ts` (`GAME_SEATS`, `GAME_LIMITS`) |
| Stats (`president`, `canasta` in local stats) | `src/ui/stats.ts` |

## Tests
- Engines: 9 President + 12 Canasta tests (rank order, illegal plays, trick clearing, exchange for 3-7 players, deck conservation, exact scoring worked example 760/150, red 3s, mixed vs natural canasta, frozen pile, 2-player variant, private views, seeded simulations of full rounds/matches at all levels).
- Online: `src/net/seated-online.test.ts` (lobby growth to 7 seats, Canasta needs 2 or 4, host + 2 guests + 4 computers play a whole President round over a shared channel with private views).
- Browser (Playwright, 390x844 portrait and 844x390 landscape): setup, deal, 7-player President table, playing cards, exchange, round-end panel; Canasta 4-player and 2-player tables, draw, opening-minimum rejection, discard.

## Known gaps (honest list)
- Not yet tested on real phones or with real Supabase relays (sandbox cannot reach them). Online is verified in-process only.
- Canasta round-end panel and match end were not driven through the browser (engine tests cover the scoring); President's were.
- Admin/named-player analytics hooks for these games come with Issue #3 (branch `feature/admin-accounts`); they use the common `game_start/game_end` events.
- Batches B (Cribbage, Spades) and C (Skat) follow after Ada reviews this batch.

## Rollback
Nothing here is on `main`. To abandon: delete the branch. If merged later: `git revert -m 1 <merge sha>` or redeploy the previous `release/vX.Y.Z` branch.
