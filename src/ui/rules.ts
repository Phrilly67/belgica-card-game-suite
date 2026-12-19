// Basic rules for every game, shown from the (i) button on each game card.
export interface RuleSet { title: string; goal: string; points: string[] }
export const RULES: Record<string, RuleSet> = {
  klondike: {
    title: 'Klondike', goal: 'Move all 52 cards onto the four foundation piles, Ace up to King, one pile per suit.',
    points: ['Seven columns are dealt with only the top card face up.', 'Build down on the columns in alternating colours (a red 6 on a black 7). You can move a whole run at once.', 'Only a King (or a run starting with a King) may go on an empty column.', 'Tap the stock to turn over one card (or three, in Draw 3). Playable cards go to a column or a foundation.', 'Foundations start with an Ace and go up in one suit.', 'Stuck? Undo, or press ✕ to cancel the game.']
  },
  rummy: {
    title: 'Rummy and Gin Rummy', goal: 'Rummy: get rid of all your cards by making melds. Gin Rummy (two players): match your cards into melds and knock with 10 or fewer points left over, with no laying off.',
    points: ['Rummy: on your turn draw one card from the stock or the top of the discard pile.', 'A meld is a SET (three or four cards of the same rank) or a RUN (three or more in a row in one suit). Aces are high or low.', 'Lay down melds, or add a card to a meld already on the table, then finish by discarding one card.', 'First to use all their cards wins the round and scores the points left in the others\' hands. Play to 100 or to 500.', 'GIN RUMMY (two players): 7 cards each. On your turn draw one card (stock or top of the discard pile), then discard one. Aces are low only.','Melds are SETS (3 or 4 of a rank) or RUNS (3+ in a row in one suit). Unmatched cards count against you: ace 1, face cards 10.','You go out in ONE go: knock when your unmatched cards total 10 or less, and both hands are shown at once. Nobody adds cards to melds on the table (no laying off).','Knocker scores the difference in unmatched points. Gin (every card matched) scores the other hand\'s points plus 25; Big Gin (all 8 cards matched, no discard) plus 31. If the other player has equal or fewer unmatched points they undercut you and score the difference plus 25.']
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
  rush: {
    title: 'UNO', goal: 'For 2–4 players: be first to empty your hand. Match the top card by colour (suit) or rank.',
    points: ['Ace = wild (name a colour). 7 = next player draws 2 (and 7s can be stacked). Jack = skip. Queen = reverse. Joker = Colour Storm (name a colour; everyone else draws 1).', 'Cannot play? Draw a card, and play it if you can.', 'Down to ONE card? Press UNO! within 5 seconds of playing your second-to-last card (a countdown shows on the button). Too late, and you draw 2 as a penalty. Computer players must do it too.', 'The winner scores the points left in the others\' hands. Play to 100.']
  }
};
