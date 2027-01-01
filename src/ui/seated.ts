// A seated game on the shared host: the same controller for a solo game (you + computer seats), a family host and a guest's phone.
import { listDecks, preloadDeck } from '../decks/registry';
import { GameAdapter, GameClient, GameHost, GSnapshot } from '../net/gtable';
import type { HostSetup } from '../net/htable';
import { aiNamesFor } from '../core/ainames';
import { onSettings, ownLook, setLookOverride, settings } from './settings';

export interface SeatedCtl<V, A> {
  readonly me: number; isHost: boolean; host: GameHost<unknown, V, A> | null;
  view(): V | null; names(): string[]; error(): string; act(a: A): string | null; next(): void;
  onChange(fn: () => void): () => void; destroy(): void;
}
export interface OnlineParams { host?: HostSetup; guest?: ConstructorParameters<typeof GameClient>[0] }

/** `saveKey`: where a solo game is saved; resume restores it. */
export function openSeated<S, V, A>(ad: GameAdapter<S, V, A>, params: { online?: OnlineParams; resume?: boolean; target: number; saveKey: string; extra?: Record<string, unknown> }): SeatedCtl<V, A> {
  let offSettings = (): void => undefined;
  if (params.online?.guest) {
    const c = new GameClient<V, A>(params.online.guest);
    c.onChange(() => { const lk = c.look; if (lk && listDecks().some((d) => d.id === lk.deck)) { preloadDeck(lk.deck); setLookOverride(lk); } });
    const ctl = { get me() { return c.seat; }, isHost: false, host: null, view: () => c.view, names: () => c.names, error: () => c.lastError, act: (a: A) => { c.act(a); return null; }, next: () => undefined,
      onChange: (fn: () => void) => c.onChange(fn), destroy: () => { setLookOverride(null); c.close(); } };
    return ctl as SeatedCtl<V, A>;
  }
  const name = settings().playerName.trim() || 'You';
  let snap: GSnapshot<S> | undefined;
  if (params.resume && !params.online) {
    try { const o = JSON.parse(localStorage.getItem(params.saveKey) ?? 'null'); if (o?.state) snap = { state: o.state as S, seats: o.seats ?? [], target: o.target ?? params.target }; } catch { snap = undefined; }
  }
  const host: GameHost<S, V, A> = params.online?.host ? new GameHost(ad, params.online.host, aiNamesFor(ad.seats - 1)) : GameHost.solo(ad, aiNamesFor(ad.seats - 1), name, params.target, snap?.state ?? null);
  if (snap && !params.online) for (let i = 0; i < Math.min(snap.seats.length, host.seats.length); i++) if (i > 0) host.seats[i] = { ...host.seats[i], name: snap.seats[i].name ?? host.seats[i].name };
  host.aiDelay = settings().lowPower ? 450 : settings().reduceMotion ? 400 : 850;
  if (params.online?.host) { host.look = ownLook(); offSettings = onSettings(() => host.setLook(ownLook())); }
  if (!host.state) host.begin(); else if (!params.online) host.setLook(ownLook());
  if (!params.online) host.onChange(() => {
    try {
      const s = host.state;
      if (s && !ad.isMatchOver(s)) localStorage.setItem(params.saveKey, JSON.stringify({ state: s, seats: host.seats, target: host.target, ...params.extra })); else localStorage.removeItem(params.saveKey);
    } catch { /* ignore */ }
  });
  return { me: 0, isHost: true, host: host as unknown as GameHost<unknown, V, A>, view: () => host.viewForSeat(0), names: () => host.names(), error: () => '',
    act: (a) => host.act(0, host.token, a), next: () => host.nextRound(), onChange: (fn) => host.onChange(fn), destroy: () => { offSettings(); host.close(); } };
}
