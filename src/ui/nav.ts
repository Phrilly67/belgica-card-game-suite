export type Route = 'home' | 'games' | 'klondike' | 'rummy-setup' | 'rummy' | 'gin' | 'freecell' | 'spider' | 'hearts' | 'trumps' | 'bridge' | 'rush' | 'shithead' | 'decks' | 'settings' | 'join' | 'stats';
export interface Nav {
  go(route: Route, params?: Record<string, unknown>): void;
}
