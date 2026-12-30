import { Card } from '../../core/cards';
import { SAction, SView, canPlay, rv, zoneOf } from './engine';

/** A modest computer player: lowest legal rank first, keep the wild cards (2, 5, 10) for emergencies, play all copies of a rank. */
export function chooseAction(v: SView): SAction {
  const me = v.seat;
  const zone = v.hand.length ? 'hand' : v.up[me].length ? 'up' : v.downCounts[me] ? 'down' : null;
  void zoneOf;
  if (zone === 'down') return { t: 'blind', index: Math.floor(Math.random() * v.downCounts[me]) };
  const cards = zone === 'hand' ? v.hand : v.up[me];
  const legal = cards.filter((c) => canPlay(c, v));
  if (!legal.length) return v.pile.length && v.opening === null ? { t: 'pickup' } : { t: 'play', ids: [cards[0].id] };
  // a little unpredictability also keeps two computer players from repeating the same exchange forever
  if (legal.length > 1 && Math.random() < 0.12) { const r = legal.filter((c) => c.rank !== 5 || cards.some((x) => rv(x) >= 5 && x.id !== c.id))[0]; if (r) return { t: 'play', ids: cards.filter((c) => c.rank === r.rank).map((c) => c.id) }; }
  const wild = (c: Card): boolean => c.rank === 2 || c.rank === 5 || c.rank === 10;
  const hasFollow = (rank: number): boolean => rank !== 5 || cards.some((c) => rv(c) >= 5 && c.rank !== 5) || cards.filter((c) => c.rank === 5).length >= 2;
  const plain = legal.filter((c) => !wild(c));
  const pool = (plain.length ? plain : legal).filter((c) => hasFollow(c.rank));
  const pick = (pool.length ? pool : legal.filter((c) => c.rank !== 5)).slice().sort((a, b) => rv(a) - rv(b))[0];
  if (!pick) return v.pile.length ? { t: 'pickup' } : { t: 'play', ids: [legal[0].id] }; // only an unfollowable five left and nothing to pick up: lay it
  const same = cards.filter((c) => c.rank === pick.rank);
  // when following a five, play a single card so a high card stays for later; otherwise lay every copy
  return { t: 'play', ids: (v.mustFollow ? same.slice(0, 1) : same).map((c) => c.id) };
}
