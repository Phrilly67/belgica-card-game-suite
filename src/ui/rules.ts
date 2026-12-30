// Basic rules for every game, shown from the (i) button on each game card.
export interface RuleSet { title: string; goal: string; points: string[] }
export const RULES: Record<string, RuleSet> = {
  klondike: {
    title: 'Klondike', goal: 'Move all 52 cards onto the four foundation piles, Ace up to King, one pile per suit.',
    points: ['Seven columns are dealt with only the top card face up.', 'Build down on the columns in alternating colours (a red 6 on a black 7). You can move a whole run at once.', 'Only a King (or a run starting with a King) may go on an empty column.', 'Tap the stock to turn over one card (or three, in Draw 3). Playable cards go to a column or a foundation.', 'Foundations start with an Ace and go up in one suit.', 'Stuck? Undo, or press ✕ to cancel the game.']
  },
  rummy: {
    title: 'Rummy and Gin Rummy', goal: 'Rummy: get rid of all your cards by making melds. Gin Rummy (two players): match your cards into melds and go out by laying down all 7 cards in one go.',
    points: ['Rummy: on your turn draw one card from the stock or the top of the discard pile.', 'A meld is a SET (three or four cards of the same rank) or a RUN (three or more in a row in one suit). Aces are high or low.', 'Lay down melds, or add cards to melds already on the table (one card at a time is fine), then finish by discarding one card.','You can go out in two ways: discard your last card, or put all your remaining cards on the table one by one, melding and adding them to melds, with no discard needed.', 'First to use all their cards wins the round and scores the points left in the others\' hands. Play to 100 or to 500.', 'GIN RUMMY (two players): 7 cards each. On your turn draw one card (stock or top of the discard pile), then discard one. Aces are low only.','Melds are SETS (3 or 4 of a rank) or RUNS (3+ in a row in one suit).','You go out in ONE go: when all 7 of your cards form melds, lay them down and discard your last card. Every card must be matched; there is no knocking with cards left over, and nobody adds cards to melds on the table.','The winner scores the points left in the other hand (ace 1, face cards 10) plus a 25 bonus.']
  },
  hearts: {
    title: 'Hearts', goal: 'Finish with the FEWEST points. There are no trumps in Hearts: it is a game of avoiding tricks.',
    points: ['Each heart you win costs 1 point and the Queen of spades costs 13.', 'Before each hand pass three cards to a neighbour (left, right, across, then keep).', 'The player with the 2 of clubs leads. You must follow suit if you can; the highest card of the suit led wins the trick.', 'You cannot lead a heart until hearts have been "broken" (played).', 'Win ALL the hearts and the Queen ("shoot the moon") and everyone else gets 26.', 'The match ends when someone reaches 100; the lowest score wins.']
  },
  trumps: {
    title: 'Trumps', goal: 'You and North (your partner) against West and East: win more tricks than they do. Our own draft rules.',
    points: ['Each player has 13 cards. The CALLER (it rotates: you, West, North, East) looks at their hand and names the trump suit, then leads.', 'You must follow the suit that was led if you can.', 'If you cannot follow suit you MAY play a trump to win the trick, or throw any other card.', 'A trick is won by the highest trump, or if there is none, by the highest card of the suit led. Ace is high.', 'A side with 7+ tricks scores (tricks minus 6). If the calling side fails, the other side gets 1 extra.', 'First side to 10 points wins.']
  },
  spider: {
    title: 'Spider', goal: 'Build eight complete runs from King down to Ace in one suit; each finished run leaves the table.',
    points: ['Ten columns are dealt; build down in rank (any suit on any card), but only a run of ONE suit can be moved together.', 'Empty columns take any card or run.', 'Tap the stock to deal one card onto every column (no column may be empty).', 'Choose one, two or four suits: more suits is harder.']
  },
  freecell: {
    title: 'FreeCell', goal: 'Move all cards to the four foundations, Ace up to King in each suit. Every deal can be won.',
    points: ['All 52 cards are dealt face up into eight columns.', 'Build down on the columns in alternating colours.', 'Use the four free cells to park single cards temporarily.', 'You can move several cards at once if you have enough free cells and empty columns.', 'Empty columns accept any card.']
  },
  bridge: {
    title: 'Contract Bridge', goal: 'You and North (partners) against West and East: win the tricks you bid for.',
    points: ['BIDDING: each side bids how many tricks above six it will win (level 1–7) and in which suit or No Trump. Highest bid becomes the contract; the others pass. Double and redouble are allowed.', 'The side that named the trump suit first plays the hand: the DECLARER. The partner (dummy) lays their cards face up and the declarer plays them.', 'PLAY: follow suit if you can; trumps beat other suits; highest card wins the trick.', 'SCORING: make your contract for points, with bonuses for overtricks and for bidding game (100+ points) or slam. Fail and the other side scores penalty points.']
  },
  shithead: {
    title: 'Shithead', goal: 'Get rid of all your cards. The last player still holding cards is the Shithead. Our house rules, for 2–4 players.',
    points: ['Everyone gets 3 cards face down, 3 cards face up on top of them, and 3 in hand. The rest is the stock.', 'Before play starts you may swap cards between your hand and your face-up cards: tap a card in your hand, then the face-up card to swap it with. Press Ready when you are happy; the computer players swap too.', 'The player left of the dealer opens with a 3 if they have one; otherwise the next player holding a 3 does; if nobody has a 3, the lowest card (4, 5…) opens.', 'Play the same rank or higher (Ace is highest). You may play several cards of the same rank together. Afterwards draw back up to three cards while the stock lasts.', 'Four cards of one rank in a row on top of the pile burn it. The player who burned it plays again, with any card.', 'TWO: goes on anything. The pile counts as a 2 again, so anything may follow.', 'FIVE: goes on anything, but you must at once play a 5 or higher (another 5 needs yet another card). You may refill your hand meanwhile. If you cannot follow, you pick up the pile. You can never play a lower card on a five.', 'SEVEN: a normal card, but the next player must play a 7 or lower. A seven only goes on a 7 or lower.', 'TEN: burns the pile and you play again. A ten cannot go on a seven.', 'Cannot (or do not want to) play? Pick up the whole pile; the turn passes.', 'Play from your hand first, then your face-up cards, then your face-down cards, one at a time without looking. The face-down cards only come into play once ALL your other cards are gone. If a blind card does not fit, you pick up the pile with it.', 'Tap a card to select it; tap more cards of the same rank to add them; tap a selected card (or Play) to lay them down.'] },
  rush: {
    title: 'UNO', goal: 'For 2–4 players: be first to empty your hand. Match the top card by suit or rank.',
    points: ['Ace = wild (name a suit). 7 = next player draws 2 and misses their turn. Jack = skip. Queen = reverse. Joker = Suit Storm (name a suit; everyone else draws 1).', 'Cannot play? Draw a card, and play it if you can.', 'Down to ONE card? Press UNO! within 5 seconds of playing your second-to-last card (a countdown shows on the button). Too late, and you draw 2 as a penalty. Computer players must do it too.', 'The winner scores the points left in the others\' hands. Play to 100.']
  }
};
