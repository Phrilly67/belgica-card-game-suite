export type Route = 'home' | 'games' | 'klondike' | 'rummy-setup' | 'rummy' | 'gin' | 'decks' | 'settings' | 'join' | 'stats';
export interface Nav {
  go(route: Route, params?: Record<string, unknown>): void;
}
