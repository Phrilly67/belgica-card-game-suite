# Changelog

## 0.10.0 (preview, not released)
Multiplayer reliability (Issue #1).
- A guest is "joined" only after the current host confirmed a seat for that attempt. Join states: joining, waiting for host, joined, reconnecting, refused (full / already started), timed out (Retry, Edit code, Leave), table closed.
- Explicit Leave is authenticated and idempotent and frees the seat at once. Phones that vanish are marked reconnecting after 12 s and (in the lobby) released after 45 s. Returning players reclaim their seat with their token (replaced on every reclaim, so older sessions stop working). Nobody is seated by name alone; a fresh session at a full table asks the host, who can let them in, refuse, or remove a stale seat.
- The host enforces start rules for every start and every hand-off: Only us needs connected people within the game's real limits (Hearts 4, Rummy/UNO 2 to 4); reconnecting players are not counted. Starting with computers warns about invitees who have not joined.
- Host closing the table tells the guests ("Table closed"); silence from the host shows "Reconnecting…".
- Invitations have an id, recipient, table session and expiry; retries reuse the id; the recipient acknowledges, accepts or declines; the host sees Sending / Delivered / Accepted / Declined / Could not reach / Expired and Joined only from the roster. Closing or starting the table cancels open invitations. An invitation never pulls someone out of a game without asking.
- Join links: the pending room survives onboarding, the name fills in after registration, codes are normalised and validated (exactly 4 characters from the code alphabet, never truncated). Clearer wording: "Share Belgica Cards" (the app) vs "Invite to this table"; table code vs family code.
- The table screen stays neutral ("Family table") until a game is chosen, and gameplay buttons are hidden while waiting.
## 0.12.0 (2027-01-01): Canasta, President, Cribbage, Spades, music button

- **Belote** (classic, 4 players, partners, first to 501): turned-up card with two bidding rounds, Belote/Rebelote call-outs, trump badge, dedans and capot scoring, online for family tables. Rules: `docs/rules/belote.md` (please review the marked choices).
- **Music after AirPods**: music now recovers when AirPods come out, Bluetooth changes, calls or Siri (iOS 'interrupted' audio state handled); the ♪ button restarts it if the phone stopped it.
- President: cards slide in from the player's seat and the trick sweeps to the taker; discards slide to the pile (Canasta, Cribbage crib).
- Admin: editable music playlist, chat button, Philstar label, collapsed sections; robots/crawlers are no longer counted as players.

- Issue #4 batch B (preview): Cribbage (2-4 players) and Spades, with rules docs, engines, AI, solo and online. See docs/ISSUE-4-BATCH-B.md.
- Music: the ♪ button in every game is now a music on/off switch, and music recovers after the phone pauses audio.
- Fix (database, already live): admin overview query failed, so the admin page wrongly said "not an admin" (migration 0002b).
- New: President (3-7 players, Easy/Medium/Hard computer players, exchange of cards between rounds, titles, 3/5/10 rounds) and Canasta (4 players in partnerships or the 2-player variant, first to 5,000).
- Both play solo and online through the family lobby (host-authoritative, private views per seat, rejoin). The lobby grows to 7 seats for President and back to 4 for other games; with computer players on, President plays with at least 5 seats.
- Rules documents: docs/rules/president.md, docs/rules/canasta.md. Engines, AI and tests: src/games/president, src/games/canasta; online tests in src/net/seated-online.test.ts.

## 0.9.39
- Admin: activity reported per player name; devices using the name "Phil star" are left out of all totals and shown in their own "My activity" section.

## 0.9.38
- Admin Home Screen icon is now the Belgica Cards icon with an ADMIN band across the bottom.

## 0.9.37
- Admin dashboard has its own Home Screen icon (emerald and gold shield), name "Cards Admin" and manifest; the admin page is never cached by the service worker.

## 0.9.36
- Admin dashboard at /admin.html (email-code sign-in, admin users only): players, last seen, sessions, games and minutes played, per-game stats, 14-day activity, recent events.
- Anonymous usage tracking (random device id + chosen name + app opens, game starts/finishes, active minutes) stored in the belgica schema of the existing Supabase project; migration 0002.

## 0.9.35
- Music: the Christmas tracks are removed; only the five new tracks play (shuffled, endless).

## 0.9.34
- Music: five new tracks (cool jazz, sneaky bass, dark ambient, lounge chill, chill hop) join the scene music; all tracks play in random order, endlessly (reshuffled after every full round, never the same track twice in a row).

## 0.9.33
- Shithead Swedish move: you can now turn over the top deck card on any turn, also onto a pile. If it is too low you pick up the whole pile including that card.

## 0.9.32
- Settings (deck, card back, scene, names, volumes), stats and saved games are now also backed up in IndexedDB and restored automatically if the phone clears the app's storage; the app asks the browser to keep its storage.

## 0.9.31
- Shithead: burned cards now stay on the table as a face-down 'Burned' pile with a count, instead of flying off screen.

## 0.9.30
- Shithead: when the pile is empty you may tap the deck to turn over its top card and play it (Swedish move).
- Shithead: tapping a selected card again now deselects it; only the Play button plays.

## 0.9.29
- Hearts, Trumps, Bridge: won tricks are laid one card per trick, alternately upright and crosswise, so you can count them at a glance.
- Trumps round summary uses the (renamed) computer players' names instead of fixed ones.

## 0.9.28
- Shithead: before play starts you can swap cards between your hand and your face-up cards (tap a hand card, then the face-up card; press Ready). The computer players swap too. Rules text says face-down cards are played only after all other cards are gone.
- Reduce motion: dealing delays are skipped in every game.

## 0.9.27
- UNO: cards are named by suit (Spades, Hearts, Diamonds, Clubs) everywhere — table label, messages, suit picker and rules — instead of colours. "Colour Storm" is now "Suit Storm".

## 0.9.26
- New game: Shithead (2–4 players, Philip's house rules): 3 down, 3 up, 3 in hand; 2, 5, 7 and 10 are special; four of a kind burns; pick-up, blind play from the face-down cards, last player left is the Shithead. Computer players, rules and stats included.
- Shithead is dealt card by card, laid next to each other, with a rustle sound for every card.

## 0.9.25
- Gin Rummy: when a hand ends, both hands are laid face up on the table one card at a time (winner first, melds then leftover cards) before the score box appears.
- Rummy: when someone goes out, the other players' leftover cards are turned face up and laid out one by one before the score box.

## 0.9.24
- Settings → Computer players: rename the three computer players (Tante Martine, Oom Gaston, Juf Annelies). Used in Trumps, Hearts, UNO, Rummy and Gin from the next new game; empty restores the original.

## 0.9.23
- Two brighter Belgian-flag card backs in every deck: "Belgica Bright" (vivid black/yellow/red) and "Belgica Sunny" (softer, lighter).
- Opponents' face-down hands (Trumps, Hearts, Bridge, Rummy) are fanned out wider so you can count their cards at a glance.

## 0.9.22
- All games: tapping a card in your hand now just slides it up in place, instead of briefly jumping on top of the neighbouring cards.

## 0.9.21
- Rummy: add cards to melds already on the table more easily — select one or several cards and tap a meld (it glows when they fit); tapping a meld that doesn't fit now explains why.

## 0.10.0 (preview, not released)
Multiplayer reliability (Issue #1).
- A guest is "joined" only after the current host confirmed a seat for that attempt. Join states: joining, waiting for host, joined, reconnecting, refused (full / already started), timed out (Retry, Edit code, Leave), table closed.
- Explicit Leave is authenticated and idempotent and frees the seat at once. Phones that vanish are marked reconnecting after 12 s and (in the lobby) released after 45 s. Returning players reclaim their seat with their token (replaced on every reclaim, so older sessions stop working). Nobody is seated by name alone; a fresh session at a full table asks the host, who can let them in, refuse, or remove a stale seat.
- The host enforces start rules for every start and every hand-off: Only us needs connected people within the game's real limits (Hearts 4, Rummy/UNO 2 to 4); reconnecting players are not counted. Starting with computers warns about invitees who have not joined.
- Host closing the table tells the guests ("Table closed"); silence from the host shows "Reconnecting…".
- Invitations have an id, recipient, table session and expiry; retries reuse the id; the recipient acknowledges, accepts or declines; the host sees Sending / Delivered / Accepted / Declined / Could not reach / Expired and Joined only from the roster. Closing or starting the table cancels open invitations. An invitation never pulls someone out of a game without asking.
- Join links: the pending room survives onboarding, the name fills in after registration, codes are normalised and validated (exactly 4 characters from the code alphabet, never truncated). Clearer wording: "Share Belgica Cards" (the app) vs "Invite to this table"; table code vs family code.
- The table screen stays neutral ("Family table") until a game is chosen, and gameplay buttons are hidden while waiting.

## 0.9.20
- Removed the Christmas Gold deck (wrong deck). The High-Visibility Christmas deck you sent is already installed as "Belgica Christmas High-Visibility" (identical card for card).

## 0.9.19
- Exit really exits: Klondike no longer re-saves the game as the screen closes, so the menu shows Play, not Continue.
- New deck: Belgica Christmas Gold (brushed gold faces, holly corners, two ornate backs). Pick it under Decks.

## 0.9.18
- One way out of a game: the gold ✕ at the top right. The extra "Cancel" button at the bottom of Klondike, Spider and FreeCell is gone (tapping an empty spot still drops a card selection).

## 0.9.17
- UNO can now be played online with family: pick UNO in the table lobby (2-4 players; computer players fill empty seats, or choose Only us). The host starts, everybody sees their own hand, the 5-second Uno! call and penalty run on the host for every player.
- Shared seated-game host/client (GameHost/GameClient) with the same reliability layer as Hearts; the next online games plug into it.
- Leaving an online table no longer wipes a saved single-player Hearts/UNO game.

## 0.9.16
- Rummy: rules text and the turn hint now say you can go out by putting all your cards on the table one by one (meld or add to melds), no final discard needed. (The engine already allowed it; covered by a test run.)

## 0.9.15
- Rules now announce themselves: when a move is not allowed, or a rule kicks in (UNO special cards, the Uno! penalty), a gold-rimmed box appears on the table with the rule, in every game.

## 0.9.14
- UNO: a 7 no longer forces the next player to stack another 7. The next player simply draws 2 and misses a turn, so you can always play the same suit or the same number.

## 0.9.13
- Gin Rummy simplified: 7 cards, and you go out only by laying down all 7 in one go (every card matched), then discarding. No knocking with cards left over, no Big Gin, no laying off. Button is now "Go out". Winner scores the other hand's points + 25.

## 0.9.12
- Colour Rush is now called UNO. "Bel!" is now "UNO!": when you are down to one card you have 5 seconds (countdown on the UNO! button) to call it, otherwise you draw 2. Computer players are held to the same rule. Rules text updated.

## 0.9.11
- The ✕ button now really ends the game: the saved game is thrown away, so the next time you play it you get a new game (no more "Continue").

## 0.9.10
- Gin Rummy is now the 7-card version: 7 cards each, and no laying off onto the table (you go out in one go; the other hand is shown as it is). Rules text updated.
- Fixed the Rummy / Gin Rummy setup screen where the toggle and score buttons ran off the panel on phones.

## 0.9.9
- An (i) Rules button at the top right of every game, next to the exit button.
- The game name is shown at the top of every game screen.
- When a round, hand, board or game finishes you are asked "Play another round?": Yes continues, Close game returns to the game list.

## 0.9.8
- Every game now has a ✕ Exit button in the top bar (Klondike, Spider, FreeCell, Rummy, Gin, Hearts, Trumps, Colour Rush, Bridge). It asks once, then returns to the game list; online games warn that the host leaving ends the table.
- Groundwork for online play in the remaining games (shared seated-game host/client).

## 0.9.7 — online play regression fixes
Found by running the real online path (relay, presence, invites, secure channel) against a local stand-in for the Realtime service, with four phones, up to 30% lost messages and a service outage.
- Joining a table no longer fails when a message is lost: guests keep asking until the host answers (before: about half of joins under heavy loss never connected). A guest who asks again never takes a second seat.
- Moves that get no answer are sent again; the guest also checks in whenever it has heard nothing for a few seconds, and when the app wakes up or the network returns. Lost views, moves and invitations now repair themselves instead of leaving a frozen screen.
- Encryption keys are re-announced every few seconds and a reloaded host's new key is used (a lost key message used to strand a phone for good).
- Messages that fail to send while the connection drops are kept and sent when it returns; reconnecting is faster (under 3 s instead of up to 10 s) and the app reconnects as soon as it is visible/online again.
- The host's seat list is repeated while the table waits, invitations are sent twice (duplicates are ignored), and Family online re-announces itself after a phone wakes up.
- Hearts online gets the same repair logic.
- Tall panels (family lobby, rules) scroll; the home screen friends list scrolls.
- Online is a private family circle (Family code); the home screen shows who is online with a one-tap Play together.
- Tests: 77 unit tests (new: lossy connections, "Only us"), plus end-to-end runs: invite → join → Rummy and Hearts through the real relay path; join under 30% loss 10/10; full 4-phone Hearts round under 30% loss; outage and recovery within about a second of the service returning; guest reload rejoins the same seat.

## 0.9.6
- Online is now a private family circle: set a Family code (home screen or Settings) and only phones with the same code see each other. Strangers and unnamed "Guest" entries no longer show up.
- Family online is shown on the home screen with a one-tap "Play together" button.
- Your own second device is labelled "your other device".

## 0.9.5
- Fix: the family lobby ("Who is playing?") and other tall panels now scroll when they are taller than the screen.

## 0.9.4
- Family table: the host now chooses "Computer players" (fill empty seats) or "Only us" (just the people who joined). Rummy needs at least 2 people for "Only us"; Hearts needs all 4 seats.

## 0.9.3
- Hearts can now be played online with family: the host picks Hearts in the family lobby (4 players) and presses Start. Every player sees themselves at the bottom, with face-down fans for the others.
- Only the host starts the next round; empty seats are filled by computer players.

## 0.9.2 — Static screens
- Game screens no longer jump: the banner, the opponents' name row and the top bar have fixed heights (long text is cut with …, never wrapped), the toolbar keeps its size, and buttons that come and go (Play, Bel!, Pass, Finish…) are hidden in place instead of removed. Measured through a whole Trumps round: every bar stays at the same position.

## 0.9.1 — The host chooses the game
- Family tables: the host invites players, they accept, then the HOST chooses the game from a menu of games that can be played online (Rummy, Rummy 500). Guests see "<host> is choosing the game…" and then the chosen game.
- Nothing is dealt automatically any more: the Start button stays disabled until a game is chosen, and the game only begins when the host presses it.
- Wording: "Play online with family", invitations no longer say Rummy.

## 0.9.0 — Trumps, rules buttons, face-down fans
- New game **Trumps** (draft rules, for Philip's review): you + North vs West + East; the caller (rotates) names the trump suit; follow suit, or trump in when you cannot; 7+ tricks scores; first to 10. Engine `src/games/trumps` with tests (71 total).
- Every game card has a round (i) button in its bottom-right corner that opens the basic rules (`src/ui/rules.ts`).
- Hearts, Trumps, Bridge and Colour Rush now show the other players' hands as face-down fans (left, top, right) so you can see how many cards each holds; piles moved clear of them. Rummy and Gin already did.

## 0.8.9 — Crowd reactions for every winner
- When someone else wins a round or match (Rummy, Gin, Colour Rush, Hearts, Bridge) you now hear the booing and then the crowd applauding the winner. Your own wins still get cheering and clapping. Klondike now preloads the crowd sounds too.

## 0.8.8 — Rummy table layout
- Pile counters (draw pile / discard pile) moved into the bottom-left corner of the piles so they no longer cover melds.
- Opponents now sit around the table: left, top-middle and right (one opponent: top; two: left and right), each with their face-down cards under their name.

## 0.8.7 — Belgian-flag app icon
- Home-screen icon: the card fan now sits on the Belgian flag (black, yellow, red). App name everywhere is **Belgica Cards** (short name too).

## 0.8.6 — Reduce motion off for everyone
- Reduce motion no longer follows the phone's accessibility setting: it is off for new installs, and switched off once for existing players. It can still be turned on in Settings.

## 0.8.5 — Default card back
- **Belgica Ornate** (black-gold-red) is the default card back for new installs and for both offered decks. Players still on the old default back are moved to it once; anyone else keeps their choice.

## 0.8.4 — Defaults match Phil's settings
- New installs start with Phil's volume mix: card sounds 70%, ambience 60%, music 55%, celebrations 80% (jester on, Show me online on, other toggles off). Existing players keep what they already chose.

## 0.8.3 — Everyone registers a name
- On first launch (and for existing players who have no name yet) a welcome screen asks for a name before anything else; "Guest", "Host" and "You" are not accepted. The name is used in Family online, invitations and at online tables. It can be changed in Settings → Your name.

## 0.8.2 — Guests see the table while waiting
- Invited players now land on the real table (host's scene and deck, a deck waiting to be dealt) with a small "You are in!" sheet, instead of a full-screen "waiting for host" panel.
- If you invited family from the Family online list, the game **deals automatically** (3-second countdown) once everyone you invited has sat down. Start game still works any time.
- Online hosts without a name set show as "Host" rather than "You".

## 0.8.1 — Fewer decks, new default
- The deck picker now offers only **Belgica Jumbo Classic** and **Belgica Christmas High-Visibility**. Ivory, Christmas Collection, Christmas Jumbo and Belgica Jumbo are hidden (still installed, so nothing breaks).
- **Belgica Jumbo Classic** is the default for new installs; anyone with a hidden deck selected is moved to it.

## 0.8.0 — Simple online play
- Games screen: big green **Play Rummy online with family** button and a **Family online** list at the top. Anyone with the app open appears automatically.
- **Play together**: one tap next to a family member starts a table and sends them an invitation. They get a pop-up anywhere in the app and join with one tap. No codes.
- Host lobby is now two steps: **+ Add to game** next to online family, then **Start game**. The table code and the message invite remain as small fallbacks.
- Your own name (Settings → Your name) is used at the table instead of "You"/"Guest".

## 0.7.7 — Guests see the host's table
- Online Rummy: the host's deck, card back and background scene are sent to every guest, so everyone sees the same table. Guests' own settings are untouched and return when they leave; if the host changes deck or scene mid-game, guests follow.

## 0.7.6 — Invite friends
- Green **Invite friends** button at the bottom of the main screen: opens the phone's share sheet with a link to the game (copies the link where sharing isn't available).

## 0.7.5 — Cancel button
- Klondike, Spider and FreeCell have a **✕ Cancel** button. With a card selected it drops the selection; otherwise it asks to cancel the game (discarding the saved game) and returns to the games menu.

## 0.7.4 — Won-trick piles
- Hearts: each player's won tricks stack face-down beside their spot (one card per trick, with name and count). Bridge: N-S and E-W piles with trick counts. Trick cards now sweep onto the winner's pile.

## 0.7.3 — Smoother card movement everywhere
- Deals now fan out one card at a time in Hearts, Bridge and Colour Rush (was: all cards at once); Spider's stock deal rolls across the ten columns.
- Cards that arrive mid-game (e.g. after the Hearts pass) glide in from the table edge instead of appearing.
- Hearts and Bridge tricks now complete their sweep to the winner before the cards are cleared (the clear used to cut the glide short).

## 0.7.2 — Invite button and Friends online
- Family-table lobby: big gold **Invite players** button (share sheet) plus **Copy invite link**.
- **Friends online**: live list of people with the app open (shared Realtime presence, no accounts, no database). Anyone hosting an open table shows a **Join table** button. Shown on the games screen and in the host lobby.
- Settings: **Your name** and **Show me online** (on by default; turn off to appear hidden).

## 0.7.1 — New card backs
- Three new card backs on every deck: **Belgica Ornate**, **Ornate Christmas** and **Sparkling Gold** (gold foil with gently pulsing glitter; pauses in low-power mode and with reduced motion).
- Backs can declare an `fx` in the deck manifest; `scripts/make-backs.py` generates the art and updates all manifests.

## 0.7.0 — Five new games, Christmas Jumbo deck, gold navigation
- **New games**: Hearts (pass 3, shoot the moon, play to 100), Spider (1/2/4 suits, hints, undo), FreeCell (auto-to-foundation, undo, hints),
  Contract Bridge (you + computer North vs West/East; bidding box, scoring with vulnerability; you play both hands when N-S declare) and
  **Colour Rush**, our original colour-matching shedding game (A wild, 7 draw-2 stackable, J skip, Q reverse, Joker Colour Storm, call Bel! on your second-to-last card).
  Rules for Hearts/Spider/FreeCell/Bridge are the standard ones; Colour Rush rules are a first draft awaiting Philip/Ada approval. All single-device vs computer for now.
- **Belgica Christmas Jumbo** deck: huge numerals, wreath aces, Santa-hat jacks, holly and gold. Original **gold deck** restored and is the default for new installs.
- Computer-played cards now glide in from the opponent's side (Gin, Colour Rush, Hearts, Bridge).
- Bigger, gold-and-crimson navigation buttons.

## 0.6.0 — Phone-to-phone Rummy, Gin Rummy, Mahjong scenes
- **Play Rummy on four iPhones**: host opens a table, shares a code/invite link, up to 3 friends join from their own
  phones (Supabase Realtime Broadcast on the existing `mahjong-belgica` project, end-to-end sealed per seat).
  Invite button (share sheet), connection status, screen wake-lock, automatic re-join after iOS suspends the app.
- **Gin Rummy** (vs the computer) is now a variant in Rummy setup: knock/gin/big gin/undercut, lay-offs, live
  deadwood counter, melds grouped in your hand. Engine + 11 tests (300 computer-vs-computer hands).
- Rummy: play-to **500** added; the "Rummy 500" placeholder tile is gone; family tables open all seats by default.
- Rummy: opponents' hands shown as face-down fans.
- **Your hand is held in a fan** (arc + tilt) in Rummy and Gin; dragging and tapping unchanged.
- **Crowd reactions**: three applause clips for the winner (Klondike, Rummy, Gin), three booing clips for everyone who lost; a stalemate stays quiet. Clips are *synthesised placeholders* (`scripts/make-crowd-sounds.py`); drop real recordings named `clap-1..3.m4a` / `boo-1..3.m4a` into `public/sfx/crowd/` to replace them.
- Scenes: Christmas Chalet and Candlelit Mansion removed; **Antwerp at Dusk** and **Ghent Graslei** added from the
  Mahjong Belgica artwork (placeholders until Belgica Cards scenes exist). Scene order now follows `index.json`.

## 0.5.0 — Jumbo decks & drag-to-draw (live 19 Dec 2026)
- New default decks "Belgica Jumbo" (four colours) and "Belgica Jumbo Classic" (red/black): giant condensed numerals and suits, generated by `scripts/make-jumbo-deck.py`. High-Visibility deck stays in the collection. Everyone switches to Jumbo once.
- Rummy: drag a card from the draw pile or the discard pile into your hand; it follows your finger and settles where you drop it (tap still works). Released elsewhere, it glides back. Hand glows while a card is held over it.

## 0.4.1 — Hotfix: updates always arrive (19 Dec 2026)
- Service worker fetches pages, deck/scene lists and manifests from the network first (cache only when offline); a newly installed version takes over immediately.
- Phones that held the removed gold deck switch to the High-Visibility deck once; the offline fallback deck is never saved as a player's choice.
- Verified with a simulated upgrade path 0.2.0 → 0.4.0 → 0.4.1.

## 0.4.0 — High-Visibility deck (develop, preview)
- New default deck: Belgica Christmas High-Visibility (V2): white faces, jumbo indices, four suit colours, Ruby and Evergreen snowflake backs.
- Gold Christmas deck (V1) removed at Philip's request (still in git history). Icons regenerated from V2. Foundation outlines use the four suit colours.

## 0.3.0 — Living scenes (develop, preview)
- Christmas deck 1.1 "large-index edition": ornate ivory-and-gold corner cartouches, about twice the size, on all 52 cards (`scripts/enhance-indices.py`); icons regenerated.
- Painted, animated table scenes: slow camera drift, twinkling lights (auto-detected from the painting), water shimmer, snow, readability veil. Placeholder: Mahjong's Christmas in Bruges painting.
- Background music with crossfading playlists on the music volume channel.
- Card motion: distance-scaled ease-in-out glides; moving cards fly above piles and settle on landing.
- Ada's card art shown untouched by default (large index tab is now opt-in).
- Taller Klondike fan to show more of each card. Home screen redesigned over the painting.
- Art brief for Ada: docs/briefs/ART-BRIEF-02-scenes.md.
- No zooming on iPhone: double-tap blocked everywhere, card table never zooms, all fields ≥16 px (no focus zoom); pinch still allowed on menus so nobody gets stuck zoomed in.
- Ornate chrome: gilded baroque corners with holly, double gold rule around every screen, lacquered gold-edged bars on game tables, engraved gold pile outlines.
- New home-screen icon from Ada's cards (A♠, K♥, Joker on midnight blue); `scripts/make-icons.py`.

## 0.2.0 — Ada's Christmas deck (2026-12-18)
- Belgica Christmas Collection V1 is the default deck; readable corner-index tab (setting); deck preloading; settings migrated (v2).
- Moved to GitHub `Phrilly67/belgica-card-game-suite` and Vercel project `belgica-card-game-suite` (live at belgica-card-game-suite.vercel.app).

## 0.1.0 — Milestone 1 prototype (2026-12-18)
- Rules engines: Klondike (draw 1/3, scoring, undo, hints, auto-finish) and Rummy (2–4 players, sets/runs, ace low or high, lay-offs, scoring, multi-round matches).
- Rummy AI with three personalities (Tante Martine, Oom Gaston, Madame Eloïse), playing only from its own seat view.
- Host-authoritative table: per-seat redacted views, seat tokens, versioned actions (duplicate/stale protection), reconnection, snapshot/resume.
- Transports: in-memory (tests), BroadcastChannel (same-device tabs). Supabase Realtime transport designed, not built.
- UI: welcome, game picker, Rummy setup, family-table lobby + join by code, Klondike and Rummy tables, deck & atmosphere gallery, settings, statistics.
- GPU-composited card sprites, drag & drop, tap-to-move, deal/flip animations, confetti, Christmas jester.
- Three environments (Christmas Chalet, Candlelit Mansion, Classic Felt); reduce-motion and low-power modes.
- Synthesised card sounds on a four-bus audio engine (sfx / ambient / music / celebration).
- Procedural placeholder deck (54 faces, 2 backs); deck manifest system + `scripts/import-deck.mjs` for Ada's artwork.
- Installable PWA (manifest, icons, offline service worker).
- 28 automated tests.

Rollback tags: `v0.0.1-engines`, `v0.0.2-net`, `v0.1.0-m1`.
