export type Route = 'home' | 'games' | 'klondike' | 'rummy-setup' | 'rummy' | 'gin' | 'freecell' | 'spider' | 'hearts' | 'trumps' | 'bridge' | 'rush' | 'shithead' | 'cribbage-setup' | 'cribbage' | 'spades-setup' | 'spades' | 'belote-setup' | 'belote' | 'president-setup' | 'president' | 'canasta-setup' | 'canasta' | 'decks' | 'settings' | 'join' | 'stats';
export interface Nav {
  go(route: Route, params?: Record<string, unknown>): void;
}
