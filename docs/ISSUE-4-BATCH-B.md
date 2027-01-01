# Issue #4, batch B: Cribbage and Spades (preview, not released)

Lives on branch `feature/canasta-president` (PR #5) alongside batch A, so Ada has one preview to test. No version bump and no release branch.

## Rules
`docs/rules/cribbage.md`, `docs/rules/spades.md`. Pure engines in `src/games/cribbage` and `src/games/spades`.

## Tests (Vitest, all passing)
- Cribbage (23): 29-point hand, double runs, flush rules, his heels/nobs, peg scoring (15/31/pairs/runs/go/last card), deals for 2/3/4 players, win mid-play, seeded full matches for 2/3/4 players at all three levels.
- Spades (16): exact scoring examples (made bid, bags, failed bid, nil made/failed, 10-bag penalty, win at 500, lose at -200), follow-suit and spade-break rules, seeded full matches.
- Online: host + guest seat views hide foreign cards (Spades, Cribbage 2/3/4), lobby limits (`GAME_LIMITS`).
- Whole suite: see CHANGELOG / PR for the current count.

## Solo / online
Easy, Medium, Hard computer players that only see their own seat's view. Online through the family lobby (host-authoritative, per-seat views, rejoin). Cribbage 2-4 players (4 = partnerships), Spades 4 players (2 partnerships).

## Screenshots
`docs/screenshots/batch-b/` (portrait 390x844 and landscape 844x390): Cribbage discard, pegging, the show; Spades bidding, play, deal summary.

## Also in this update
- The ♪ button in every game's top bar is now a real music switch (it used to only play a card sound). The music player also recovers by itself after the phone pauses audio.

## Not verified
Real phones, real online play over the internet, and Skat (batch C, not started).
