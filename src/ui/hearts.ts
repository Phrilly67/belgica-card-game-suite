// Hearts table: you against three players, who can be computer players or family on their own phones.
// Everything goes through a controller (solo host, family host, or a guest's client), and you always see yourself at the bottom.
import { Card, RANK_LABEL, SUIT_SYMBOL, cardFromId, randomSeed } from '../core/cards';
import { HState, HView, illegalReason, legalPlays, points, trickWinner } from '../games/hearts/engine';
import { HAction, HeartsClient, HeartsHost, HostSetup, HSnapshot } from '../net/htable';
import { listDecks, preloadDeck } from '../decks/registry';
import { preloadCrowd, sfx } from './audio';
import { FAN_DROP, fanAt } from './fan';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { ruleBox } from './rulebox';
import { exitButton, gameTitle, musicButton, rulesButton } from './exit';
import { Nav } from './nav';
import { drawFan, fanHalf, fanOrigin, seatFan } from './oppfan';
import { PILE_SCALE, renderPiles } from './piles';
import { onSettings, ownLook, setLookOverride, settings } from './settings';
import { SpriteLayer } from './sprites';
import { mutateStats } from './stats';

const SAVE = 'bc.hearts.v1';
export interface HeartsParams {
  resume?: boolean; target?: number;
  /** family table: the seats and open channels of the lobby (host), or this seat's detached client link (guest) */
  online?: { host?: HostSetup; guest?: ConstructorParameters<typeof HeartsClient>[0] };
}
export const hasSavedHearts = (): boolean => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return !!o && o.state.matchWinner === null; } catch { return false; } };
const DIR = ['left', 'right', 'across', 'hold'];

interface Ctl {
  me: number; isHost: boolean;
  view(): HView | null; names(): string[]; error(): string;
  pass(ids: string[]): void; play(id: string): void; next(): void;
  onChange(fn: () => void): () => void; destroy(): void;
}

export function mountHearts(nav: Nav, params: HeartsParams = {}): Screen {
  const root = h('section', { class: 'screen' });
  const env = new Environment(root, true);
  const jester = new Jester(root);
  let host: HeartsHost | null = null;
  let ctl: Ctl;
  let offSettings = (): void => undefined;
  if (params.online?.guest) {
    const c = new HeartsClient(params.online.guest);
    c.onChange(() => { const lk = c.look; if (lk && listDecks().some((d) => d.id === lk.deck)) { preloadDeck(lk.deck); setLookOverride(lk); } });
    ctl = { me: c.seat, isHost: false, view: () => c.view, names: () => c.names, error: () => c.lastError,
      pass: (ids) => c.act({ t: 'pass', ids }), play: (id) => c.act({ t: 'play', id }), next: () => undefined, onChange: (fn) => c.onChange(fn), destroy: () => { setLookOverride(null); c.close(); } };
    Object.defineProperty(ctl, 'me', { get: () => c.seat });
  } else {
    const name = settings().playerName.trim() || 'You';
    let snap: HSnapshot | undefined;
    if (params.resume && !params.online) { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); if (o?.state) snap = { state: o.state as HState, seats: o.seats ?? [], target: o.state.target }; } catch { snap = undefined; } }
    if (snap && snap.seats.length !== 4) snap = { ...snap, seats: HeartsHost.solo(name, snap.target).seats };
    host = params.online?.host ? new HeartsHost(params.online.host) : HeartsHost.solo(name, params.target ?? 100, snap);
    const hs = host;
    hs.aiDelay = settings().lowPower ? 450 : settings().reduceMotion ? 400 : 800;
    hs.sweepWait = settings().reduceMotion ? 500 : 1900;
    if (params.online?.host) { hs.look = ownLook(); offSettings = onSettings(() => hs.setLook(ownLook())); }
    if (!hs.state) hs.begin(); else if (!params.online) hs.setLook(ownLook());
    const me0 = 0;
    ctl = { me: me0, isHost: true, view: () => hs.viewForSeat(me0), names: () => hs.names(), error: () => '',
      pass: (ids) => { const e = hs.act(me0, hs.token, { t: 'pass', ids }); if (e) say(e, true); },
      play: (id) => { const e = hs.act(me0, hs.token, { t: 'play', id }); if (e) say(e, true); },
      next: () => hs.nextRound(), onChange: (fn) => hs.onChange(fn), destroy: () => hs.close() };
    if (!params.online) hs.onChange(() => { try { if (hs.state && hs.state.matchWinner === null) localStorage.setItem(SAVE, JSON.stringify({ state: hs.state, seats: hs.seats })); else localStorage.removeItem(SAVE); } catch { /* ignore */ } });
  }

  const oppEl = h('div', { class: 'opps' });
  const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' });
  const board = h('div', { class: 'board' }, layerEl);
  const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const playBtn = h('button', { class: 'btn primary', onclick: () => commitSelected() }, 'Play');
  root.append(
    h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Hearts'), h('div', { class: 'stats' }, info)), musicButton(), rulesButton('hearts'), exitButton(nav, params.online ? 'bc.hearts.online' : SAVE, params.online?.guest ? 'guest' : params.online?.host ? 'host' : 'solo')),
    oppEl, banner, board, h('div', { class: 'toolbar' }, playBtn));

  let L = { cw: 60, ch: 84, m: 8, W: 360, H: 500 };
  let selected: string[] = [];
  let lastRound = -1, endShown = false;
  let show: { cards: { seat: number; card: Card }[]; winner: number } | null = null;
  let showTimer = 0, endTimer = 0, flash = '';
  let prev: HView | null = null;
  const view = (): HView | null => ctl.view();
  const me = (): number => ctl.me;
  const rel = (seat: number): number => (seat - me() + 4) % 4;
  const seatAt = (r: number): number => (me() + r) % 4;
  const nm = (seat: number): string => (seat === me() ? 'You' : ctl.names()[seat] || `Seat ${seat + 1}`);

  function layout(): void {
    const W = board.clientWidth, H = board.clientHeight;
    const cw = Math.round(Math.max(46, Math.min(84, W * 0.17, (H * 0.2) / 1.4)));
    L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H };
    layer.setSize(L.cw, L.ch);
  }
  function say(msg: string, err = false): void { if (err) { sfx.error(); ruleBox(root, msg); } banner.className = 'banner'; banner.textContent = msg; if (err) window.setTimeout(render, 2000); }

  const anchor = (seat: number): { x: number; y: number } => rel(seat) === 0 ? { x: L.W / 2 - L.cw / 2, y: L.H } : fanOrigin(seatFan(rel(seat), L), L);
  /** where a player's won-trick pile sits (top-left of the half-size stack), clear of the face-down fans */
  function pileSpot(seat: number): { x: number; y: number } {
    const r = rel(seat), pw = L.cw * PILE_SCALE, ph = L.ch * PILE_SCALE, fh = fanHalf(L);
    return r === 1 ? { x: seatFan(1, L).cx - pw / 2, y: L.H * 0.3 + fh + 6 } : r === 3 ? { x: seatFan(3, L).cx - pw / 2, y: L.H * 0.3 + fh + 6 }
      : r === 2 ? { x: L.W / 2 + fh + 12, y: L.m } : { x: L.W - L.m - pw, y: Math.max(L.H * 0.62, L.H * 0.3 + fh + ph + 14) };
  }
  function trickSpot(seat: number): { x: number; y: number } {
    const r = rel(seat), cx = L.W / 2 - L.cw / 2, cy = Math.max(L.ch * 0.2, L.H * 0.4 - L.ch * 0.55);
    return r === 0 ? { x: cx, y: cy + L.ch * 0.52 } : r === 2 ? { x: cx, y: cy - L.ch * 0.52 } : r === 1 ? { x: cx - L.cw * 0.85, y: cy } : { x: cx + L.cw * 0.85, y: cy };
  }

  /** a finished trick: show it on the table for a moment, then sweep it onto the winner's pile */
  function startShow(cards: { seat: number; card: Card }[]): void {
    window.clearTimeout(showTimer);
    const sh = { cards, winner: trickWinner(cards) };
    show = sh;
    showTimer = window.setTimeout(() => {
      const a = pileSpot(sh.winner);
      sh.cards.forEach((t) => layer.place(t.card.id, { x: a.x - (L.cw * (1 - PILE_SCALE)) / 2, y: a.y - (L.ch * (1 - PILE_SCALE)) / 2, z: 500, up: false, scale: PILE_SCALE }, t.card.id));
      showTimer = window.setTimeout(() => {
        show = null; sh.cards.forEach((t) => layer.remove(t.card.id));
        if (sh.cards.some((t) => points(t.card) > 0) && sh.winner !== me()) sfx.select();
        render(); showEndIfDue();
      }, settings().reduceMotion ? 80 : 760);
    }, settings().reduceMotion ? 300 : 1000);
  }

  /** every change from the table: spot a completed trick, a fresh round, cards received */
  function onTable(): void {
    const v = view();
    if (v) {
      if (prev && prev.round === v.round && prev.trick.length === 3 && v.tricksDone === prev.tricksDone + 1 && v.played.length) {
        const last = cardFromId(v.played[v.played.length - 1]);
        sfx.place();
        startShow([...prev.trick, { seat: prev.turn, card: last }]);
      } else if (prev && prev.round === v.round && v.trick.length > prev.trick.length && v.trick[v.trick.length - 1].seat !== me()) sfx.place();
      if (prev && prev.round === v.round && prev.phase === 'pass' && v.phase === 'play' && v.hand.length === 13) {
        const had = new Set(prev.hand.map((c) => c.id));
        const got = v.hand.filter((c) => !had.has(c.id));
        if (got.length) { flash = `You received ${got.map((c) => RANK_LABEL[c.rank] + SUIT_SYMBOL[c.suit]).join('  ')}`; selected = []; }
      }
      prev = v;
    }
    render();
  }

  function commitSelected(): void {
    const v = view();
    if (!v || show) return;
    if (v.phase === 'pass') {
      if (v.passed) return;
      if (selected.length !== 3) return say('Pick three cards to pass', true);
      sfx.deal(); ctl.pass(selected.slice()); return;
    }
    if (v.phase === 'play' && v.turn === me() && selected.length === 1) {
      const card = v.hand.find((c) => c.id === selected[0]);
      const why = card ? illegalReason(v, card) : 'You do not hold that card';
      if (why) return say(why, true);
      const id = selected[0]; selected = []; sfx.place(); ctl.play(id);
    }
  }

  function render(): void {
    const v = view();
    if (!L.W) layout();
    if (!v) { banner.className = 'banner'; banner.textContent = 'Waiting for the host…'; playBtn.toggleAttribute('disabled', true); return; }
    const fresh = v.round !== lastRound;
    if (fresh) { lastRound = v.round; endShown = false; selected = []; layer.clear(); show = null; flash = ''; root.querySelector('.endpanel')?.remove(); window.clearTimeout(endTimer); }
    const { cw, ch, m, W, H } = L;
    const mine = me();
    info.textContent = `Round ${v.round} · to ${v.target} · you ${v.scores[mine]}${[1, 2, 3].map((r) => ` · ${v.scores[seatAt(r)]}`).join('')}`;
    const pts = (seat: number): number => v.taken[seat].reduce((a, c) => a + points(c), 0);
    oppEl.replaceChildren(...[1, 2, 3].map((r) => { const p = seatAt(r); return h('div', { class: `opp${v.turn === p && v.phase === 'play' ? ' turn' : ''}` }, h('b', {}, nm(p)), h('span', {}, `${v.handCounts[p]} cards · ${pts(p)} pts`)); }));
    const keep = new Set<string>();
    const put = (id: string, x: number, y: number, z: number, up: boolean, ex: { rot?: number; from?: { x: number; y: number; up?: boolean }; s?: number; delay?: number } = {}): void => {
      keep.add(id); layer.place(id, { x, y, z, up, rot: ex.rot, from: ex.from, scale: ex.s, delay: ex.delay }, id);
    };
    // hand
    const n = v.hand.length, step = n > 1 ? Math.min(cw * 0.62, (W - 2 * m - cw * 1.35) / (n - 1)) : 0;
    const total = cw + step * (n - 1), x0 = Math.round((W - total) / 2);
    const handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    const myTurn = v.phase === 'play' && v.turn === mine && !show;
    const legal = myTurn ? new Set(legalPlays(v).map((c) => c.id)) : null;
    v.hand.forEach((c, i) => {
      const sel = selected.includes(c.id), fp = fanAt(i, n, ch);
      put(c.id, x0 + i * step, handY + fp.dy - (sel ? lift : 0), 100 + i, true, { rot: fp.rot, from: fresh || !layer.has(c.id) ? { x: W / 2, y: -ch, up: false } : undefined, delay: fresh ? i * 45 : 0 });
      const el = layer.el(c.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', !!legal && !legal.has(c.id));
    });
    // trick in the middle
    const tr = show ? show.cards : v.trick;
    tr.forEach((t, k) => { const p = trickSpot(t.seat); const a = anchor(t.seat); put(t.card.id, p.x, p.y, 300 + k, true, { from: !layer.has(t.card.id) && t.seat !== mine ? { x: a.x, y: a.y, up: false } : undefined }); layer.el(t.card.id)?.classList.remove('dim'); });
    const won = (s: number): number => Math.floor(v.taken[s].length / 4) - (show && show.winner === s ? 1 : 0);
    renderPiles(layer, keep, [0, 1, 2, 3].map((s) => ({ key: String(s), ...pileSpot(s), n: won(s), label: `${s === mine ? 'You' : nm(s).split(' ').pop()} ${won(s)}` })));
    // the other players' hands, face down
    for (const r of [1, 2, 3]) drawFan(layer, keep, `opp-${r}`, v.handCounts[seatAt(r)], seatFan(r, L), L, { x: W / 2 - cw / 2, y: -ch }, fresh ? 30 : 0);
    layer.prune(keep);

    const err = ctl.error();
    if (err) { banner.className = 'banner'; banner.textContent = err; }
    else if (v.phase === 'pass') { banner.className = 'banner me'; banner.textContent = v.passed ? 'Waiting for the others to pass…' : `Pick 3 cards to pass ${DIR[v.passDir]} (${selected.length}/3)`; }
    else if (v.phase === 'ended') { banner.className = 'banner'; banner.textContent = ''; }
    else if (show) { banner.className = 'banner'; banner.textContent = `${nm(show.winner)} takes the trick`; }
    else if (flash && v.tricksDone === 0 && !v.trick.length && v.turn !== mine) { banner.className = 'banner'; banner.textContent = flash; }
    else if (v.turn === mine) { banner.className = 'banner me'; banner.textContent = v.trick.length ? 'Your turn · follow suit if you can' : v.tricksDone === 0 ? 'You lead the 2 of clubs' : 'Your lead'; }
    else { banner.className = 'banner'; banner.textContent = `${nm(v.turn)} is thinking…`; }
    (playBtn as HTMLButtonElement).textContent = v.phase === 'pass' ? `Pass ${selected.length}/3` : 'Play card';
    playBtn.toggleAttribute('disabled', v.phase === 'pass' ? v.passed || selected.length !== 3 : !(v.turn === mine && selected.length === 1 && v.phase === 'play' && !show));
    playBtn.style.visibility = v.phase === 'ended' ? 'hidden' : '';
    showEndIfDue();
  }
  function showEndIfDue(): void {
    const v = view();
    if (v && v.phase === 'ended' && !show && !endShown) { endShown = true; endTimer = window.setTimeout(showEnd, settings().reduceMotion ? 100 : 800); }
  }

  function showEnd(): void {
    const v = view();
    if (!v) return;
    const mine = me();
    const rp = v.roundPts ?? [0, 0, 0, 0];
    const matchOver = v.matchWinner !== null;
    const meBest = rp[mine] === Math.min(...rp);
    mutateStats((s) => { s.hearts ??= { rounds: 0, matchesWon: 0 }; s.hearts.rounds++; if (v.matchWinner === mine) s.hearts.matchesWon++; });
    if (matchOver ? v.matchWinner === mine : meBest) { sfx.win(); sfx.cheer(); celebrate(root); } else { if (matchOver || rp[mine] === Math.max(...rp)) sfx.boo(); sfx.cheerOther(); }
    const ov = h('div', { class: 'overlay endpanel' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, `Round ${v.round}`),
      h('h2', {}, matchOver ? (v.matchWinner === mine ? 'You win the match!' : `${nm(v.matchWinner!)} wins the match`) : v.moon !== null ? `${nm(v.moon)} shot the moon!` : 'Round over'),
      v.moon !== null ? h('p', { class: 'muted' }, 'All 26 points to one player: everybody else takes 26.') : null,
      h('table', {}, h('tr', {}, h('td', {}, 'Player'), h('td', {}, 'Round'), h('td', {}, 'Total')),
        ...[0, 1, 2, 3].map((p) => h('tr', {}, h('td', {}, nm(p)), h('td', {}, String(rp[p])), h('td', {}, String(v.scores[p]))))),
      ctl.isHost ? null : h('p', { class: 'muted' }, 'Waiting for the host to start the next round…'),
      h('p', { class: 'ask' }, 'Play another round?'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'),
        ctl.isHost ? h('button', { class: 'btn primary', onclick: () => { ov.remove(); ctl.next(); } }, matchOver ? 'Yes, new match' : 'Yes, next round') : null)));
    root.append(ov);
  }

  layerEl.addEventListener('pointerdown', (e) => {
    if (show) return;
    const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id;
    const v = view();
    if (!v || !id || !v.hand.some((c) => c.id === id)) return;
    if (v.phase === 'pass') {
      if (v.passed) return;
      selected = selected.includes(id) ? selected.filter((x) => x !== id) : selected.length < 3 ? [...selected, id] : selected;
      sfx.select(); render(); return;
    }
    if (v.phase !== 'play' || v.turn !== me()) return;
    if (selected[0] === id) return commitSelected();
    selected = [id]; sfx.select(); render();
  });

  preloadCrowd();
  const offCtl = ctl.onChange(onTable);
  const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); prev = view(); render(); });
  void randomSeed; void (null as unknown as HAction);
  (window as unknown as { __bcDebug: unknown }).__bcDebug = { hearts: () => host?.state, heartsPlay: (id: string) => ctl.play(id), heartsView: () => view(), heartsPass: (ids: string[]) => ctl.pass(ids), heartsLegal: () => { const v = view(); return v && v.phase === 'play' && v.turn === me() ? legalPlays(v).map((c) => c.id) : []; } };
  return { el: root, destroy() { window.clearTimeout(showTimer); window.clearTimeout(endTimer); ro.disconnect(); offCtl(); offSettings(); ctl.destroy(); jester.destroy(); env.destroy(); } };
}
