# Canasta — rules specification (Belgica Cards)

Implemented in `src/games/canasta/engine.ts`. Original wording; based on the widely played American/"standard" Canasta family.
Chosen baseline and exclusions are listed so nothing is claimed that is not supported.

## Cards
- Two 52-card decks plus four jokers: **108 physical cards**, each with a unique id (`5H#0` and `5H#1` are different cards that look the same).
- Wild cards: jokers and 2s. Red 3s are bonus cards. Black 3s are blocking cards.
- Point values of cards in melds/hand: Joker 50; 2 and Ace 20; K Q J 10 9 8 = 10; 7 6 5 4 = 5; black 3 = 5; red 3 = 100 bonus.

## Players
- **4 players, partnerships:** seats 0+2 against 1+3. 11 cards each. Draw 1, discard 1. One canasta needed to go out.
- **2 players (separate variant):** 15 cards each. Draw **2**, discard 1. **Two canastas** needed to go out. Everything else is the same.
- Mixed human/AI seats are allowed in both.

## Start of a hand
- Red 3s in the deal are laid down at once and replaced from the stock.
- The top stock card starts the discard pile; a red 3 is covered by turning another card; a wild or black 3 starts the pile **frozen**.

## A turn
1. **Draw** from the stock (a red 3 is laid down and you draw again), **or take the discard pile** (see below).
2. **Meld** (optional): lay down sets of 3+ cards of one rank, or add to your side's existing melds.
3. **Discard** one card (ends the turn). The last stock card ends the game if it cannot be drawn and the pile cannot be taken.

## Melds
- Rank melds only (no runs). 2s and jokers are wild; you cannot meld wild cards alone or meld 2s as a rank.
- A meld needs **more natural cards than wild cards** and at most **3 wild cards**. A side has one meld per rank (additions join it).
- 7 or more cards make a **canasta**: *natural* (no wild cards, 500 bonus) or *mixed* (300 bonus). A natural canasta accepts no wild cards afterwards.
- 3s cannot be melded except black 3s, as a set of three or more black 3s, only when going out (hand left with 0 or 1 card).

## Opening (initial) meld
A side with no melds must meet a minimum based on its score at the start of the hand, counting card values (not bonuses) of everything melded that turn:
negative score 15 · 0–1,499: 50 · 1,500–2,999: 90 · 3,000 and over: 120.

## Taking the discard pile
- The top card may not be a **wild card or black 3** (they block the pile) and the pile must not be empty.
- The top card must be used **at once** in a meld with cards from your hand: added to an existing meld of that rank, or forming a new meld.
- **Frozen pile:** the pile is frozen for everybody when it contains a wild card (or started frozen), and for a side until it has made its opening meld. To take a frozen pile you need **two natural cards** of the top card's rank in hand. An unfrozen pile can also be taken by adding the top card to an existing meld, or with a natural pair or a natural plus a wild card.
- The opening-meld minimum must be met by the top card plus cards from your hand. Afterwards the rest of the pile joins your hand.

## Going out
- A hand ends when a player gets rid of all cards (last card discarded, or everything melded) **and** their side has the required canasta(s). No permission question is asked of the partner (the optional "may I go out?" rule is off).
- Going-out bonus: 100. (Concealed-out extra bonus is **not** supported.)

## Scoring a hand
For each side: card values of all melded cards + canasta bonuses + red 3s (100 each, **800 if one side has all four**; *negative* if the side has no melds) + going-out bonus − values of cards left in both partners' hands.
Match: cumulative, first side to **5,000** wins; if both pass it in the same hand the higher total wins; a tie plays another hand.

## Not supported (so we do not claim them)
Concealed going out, asking partner permission, 3-player/6-player Canasta, Hand-and-Foot, Brazilian/Italian variants, 3-point stops.
