# President — rules specification (Belgica Cards)

Status: baseline implemented in `src/games/president/engine.ts`. House rules (revolution, special clearing) are **not** in the baseline.
Reference: the traditional "President / Scum / Asshole" climbing family; this wording and the friendly titles are original.

## Setup
- 3 to 7 players, one 52-card deck, no jokers. The whole deck is dealt clockwise; hands may differ by one card.
- Rank order, low to high: 3 4 5 6 7 8 9 10 J Q K A **2**. Suits never matter.

## First leader
- Round 1: the holder of the 3 of clubs leads.
- Later rounds: the player who finished **last** in the previous round (the Jester) leads, after the exchange.

## Play
- The leader plays a **set**: 1 to 4 cards of the same rank. The leader may not pass.
- Next players in clockwise order either play a set of the **same size and strictly higher rank**, or **pass**.
- A player who passed stays out until the trick is cleared (no re-entry within a trick).
- The trick is cleared when every other player still in the round has passed since the last play. The player who made the last play leads next; if that player has gone out, the next player still in the round, clockwise, leads.
- A player who plays their last card is **out**. The round ends when one player is left; that player finishes last.
- Impossible moves: a player with no legal set must pass (pass is always legal except when leading, and a leader always has a legal play because any single card is a set).

## Titles (names can be changed in settings; none is humiliating)
| Players | Titles by finishing place |
|---|---|
| 3 | President, Citizen, Jester |
| 4 | President, Vice President, Vice Jester, Jester |
| 5 | President, Vice President, Citizen, Vice Jester, Jester |
| 6 | President, Vice President, Citizen, Citizen, Vice Jester, Jester |
| 7 | President, Vice President, Citizen, Citizen, Citizen, Vice Jester, Jester |

## Exchange at the start of rounds 2+
- 3 players: the Jester gives their single highest card to the President; the President gives any one card back.
- 4–7 players: the Jester gives their two highest cards to the President, who gives back any two; the Vice Jester gives their single highest card to the Vice President, who gives back any one.
- The cards the losers give are always their highest (nothing to choose). What the winners give back is their choice.

## Scoring and match
- Points for a round: players − finishing place (President gets players−1, last gets 0).
- A match is a fixed number of rounds (default 5; 3 or 10 selectable). Highest total wins; ties are shared.
- No betting or stakes of any kind.

## Not in the baseline (may be added later, off by default)
Revolution (four of a kind reverses the order), "2 clears the table", jokers, skip-on-equal.
