# Cribbage — rules as implemented

Standard six-card / five-card cribbage, played to **121** (a "short game" of 61 can be chosen). 2, 3 or 4 players; with 4 players two partnerships (seats 0+2 against 1+3) each keep one score.

## Deal
- 2 players: 6 cards each, each puts 2 in the crib. 3 players: 5 cards each plus 1 dealt face-down to the crib, each puts 1 in the crib. 4 players: 5 cards each, each puts 1 in the crib.
- Everybody ends with 4 cards. The crib (4 cards) belongs to the dealer. The dealer rotates clockwise every deal (the first dealer comes from the seed).
- The starter card is then turned from the rest of the deck. If it is a Jack, the dealer scores **2 ("his heels")** at once.

## The play (pegging)
- The player left of the dealer plays first, then clockwise. Each card adds its value (A = 1, 2–10 face value, J Q K = 10) to a running count that may not pass 31.
- A player who cannot play without passing 31 says "go" (done automatically). When nobody can play, the player who played last scores **1 for go** (**2** for exactly 31, no extra go point); the count restarts with the next player who still has cards.
- Points while playing: **15** = 2; **31** = 2; **pair** = 2, **three of a kind** = 6, **four of a kind** = 12 (consecutive same ranks at the end of the count); **run** of 3 or more in the last cards played, in any order (A is low, no wrap) = its length.
- The last card played scores 1 (go) unless the count is 31.

## The show
Starting left of the dealer, each hand is scored with the starter as a fifth card, then the dealer's crib last:
- every combination of cards adding to **15** = 2;
- every **pair** = 2;
- every **run** of 3+ (only the longest run, counted once per combination, so a double run scores twice) = its length;
- **flush**: all four hand cards one suit = 4, +1 if the starter is also that suit. In the crib only a five-card flush scores (5);
- **nobs**: a Jack in the hand (or in the crib, when scoring the crib) of the starter's suit = 1.

## Winning
The first side to reach the target wins **immediately**, even in the middle of the play or the show, so the order of scoring matters (play first, then non-dealer, dealer, crib).

## Not included
Muggins, misscore penalties, 5-card crib variants and the 5-handed game.
