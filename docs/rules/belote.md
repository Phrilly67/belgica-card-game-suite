# Belote (classic) — rules as implemented

*Status: built by Claude on Phil's request ("Add Belote. Make it smooth and be creative"). Rule choices below are the common Belote classique ones; please review them (Ada / Phil) before the next release. Anything marked **choice** is a decision we could change.*

## Setup
- 4 players, two partnerships (seats 0+2 against 1+3). 32 cards: 7, 8, 9, 10, J, Q, K, A.
- Dealing: 3 cards then 2 to each player (5 each), starting left of the dealer; the next card is turned up. The dealer rotates every deal.

## Bidding
1. **Round one**, starting left of the dealer: take the turned-up card's suit as trump, or pass. The taker gets the turned card plus two more; everybody else gets three. Everyone has 8 cards.
2. **Round two** (all four passed): in turn, name any suit except the turned-up one, or pass.
3. If all four pass again the cards are thrown in and the next dealer deals again (same deal number).

## Card values
| | J | 9 | A | 10 | K | Q | 8 | 7 |
|---|---|---|---|---|---|---|---|---|
| Trump | 20 | 14 | 11 | 10 | 4 | 3 | 0 | 0 |
| Other suits | 2 | 0 | 11 | 10 | 4 | 3 | 0 | 0 |

Order in trumps (high to low): J 9 A 10 K Q 8 7. Other suits: A 10 K Q J 9 8 7. All cards 152 + 10 for the last trick = **162**.

## Play (eight tricks, player left of the dealer leads)
- You must follow suit.
- If you cannot follow, you must **trump** — unless your **partner is currently winning the trick** (then you may play anything). *(choice: this is the usual classic rule)*
- If a trump is already on the table you must **go higher** if you can; if you cannot you still have to play a trump (when you must trump at all).
- If trump is led you must play a higher trump if you can, otherwise any trump; with no trump play anything.

## Belote and Rebelote
King and Queen of trump in the **same hand**: announce "Belote" with the first one you play and "Rebelote" with the second: **+20** for your side. The bonus always stays with the side that holds it, even when the contract fails.

## Scoring a deal
- Each side counts the card points in its tricks, +10 for the last trick (*dix de der*), +20 belote.
- **Capot** (one side takes all 8 tricks): +90.
- The side that took the trump needs **more points than the other side** (belote counted). *(choice: a tie counts as failure; the tied-deal "litige" rule is not implemented.)*
- If it fails (**dedans**): the defenders score all 162 (plus their own belote); the taker's side scores only its own belote.
- Match: first side to **501** (choice; 1,000 is also common). If both cross 501 in the same deal the higher score wins; a tie plays on.

## Not implemented (yet)
Coinche / surcoinche (doubling), announcements of sequences (tierce, cinquante, cent), the "litige" carry-over, different targets.

## Computer players
Easy: plays legal cards with a noisy hand evaluation. Medium: evaluates trump strength (Jack, Nine, Ace, length, outside aces), leads trump when it took, feeds its partner's winning tricks. Hard: no noise, counts played cards to know which of its cards are master, takes the last-seat dealer's chance to go in round two.
