// Hearts table: you (South) against three computer players. Tap a card to lift it, tap again (or press Play) to play it.
import { Card, RANK_LABEL, SUIT_SYMBOL, isRed, randomSeed } from '../core/cards';
import { PERSONALITIES } from '../games/rummy/ai';
import { HState, HView, applyPass, applyPlay, choosePass, choosePlay, isQS, legalPlays, newRound, nextRound, points, trickWinner, viewFor } from '../games/hearts/engine';
import { preloadCrowd, sfx } from './audio';
import { FAN_DROP, fanAt } from './fan';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { Nav } from './nav';
import { settings } from './settings';
import { PILE_SCALE, renderPiles } from './piles';
import { SpriteLayer } from './sprites';
import { drawFan, fanHalf, fanOrigin, seatFan } from './oppfan';
import { mutateStats } from './stats';

const SAVE = 'bc.hearts.v1';
export interface HeartsParams { resume?: boolean; target?: number }
export const hasSavedHearts = (): boolean => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return !!o && o.state.matchWinner === null; } catch { return false; } };
const NAMES = ['You', 'Tante Martine', 'Oom Gaston', 'Juf Annelies'];
const DIR = ['left', 'right', 'across', 'hold'];

export function mountHearts(nav: Nav, params: HeartsParams = {}): Screen {
  const root = h('section', { class: 'screen' });
  const env = new Environment(root, true);
  const jester = new Jester(root);
  let state: HState;
  try { const o = params.resume ? JSON.parse(localStorage.getItem(SAVE) ?? 'null') : null; state = o?.state ?? newRound(randomSeed(), 1, [0, 0, 0, 0], params.target ?? 100); } catch { state = newRound(randomSeed(), 1, [0, 0, 0, 0], params.target ?? 100); }
  const persist = (): void => { try { if (state.matchWinner !== null) localStorage.removeItem(SAVE); else localStorage.setItem(SAVE, JSON.stringify({ state })); } catch { /* ignore */ } };

  const oppEl = h('div', { class: 'opps' });
  const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' });
  const board = h('div', { class: 'board' }, layerEl);
  const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const playBtn = h('button', { class: 'btn primary', onclick: () => commitSelected() }, 'Play');
  root.append(
    h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, h('div', { class: 'stats' }, info))),
    oppEl, banner, board, h('div', { class: 'toolbar' }, playBtn));

  let L = { cw: 60, ch: 84, m: 8, W: 360, H: 500 };
  let selected: string[] = [];
  let lastRound = -1, endShown = false;
  let show: { cards: { seat: number; card: Card }[]; winner: number } | null = null;
  let timer = 0, showTimer = 0;
  const view = (): HView => viewFor(state, 0);

  function layout(): void {
    const W = board.clientWidth, H = board.clientHeight;
    const cw = Math.round(Math.max(46, Math.min(84, W * 0.17, (H * 0.2) / 1.4)));
    L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H };
    layer.setSize(L.cw, L.ch);
  }
  const say = (msg: string, err = false): void => { if (err) sfx.error(); banner.className = 'banner'; banner.textContent = msg; if (err) window.setTimeout(render, 2000); };

  const anchor = (seat: number): { x: number; y: number } => seat === 0 ? { x: L.W / 2 - L.cw / 2, y: L.H } : fanOrigin(seatFan(seat, L), L);
  /** where a player's won-trick pile sits (top-left of the half-size stack), clear of the face-down fans */
  function pileSpot(seat: number): { x: number; y: number } {
    const pw = L.cw * PILE_SCALE, ph = L.ch * PILE_SCALE, fh = fanHalf(L);
    return seat === 1 ? { x: seatFan(1, L).cx - pw / 2, y: L.H * 0.3 + fh + 6 } : seat === 3 ? { x: seatFan(3, L).cx - pw / 2, y: L.H * 0.3 + fh + 6 }
      : seat === 2 ? { x: L.W / 2 + fh + 12, y: L.m } : { x: L.W - L.m - pw, y: Math.max(L.H * 0.62, L.H * 0.3 + fh + ph + 14) };
  }
  function trickSpot(seat: number): { x: number; y: number } {
    const cx = L.W / 2 - L.cw / 2, cy = Math.max(L.ch * 0.2, L.H * 0.4 - L.ch * 0.55);
    return seat === 0 ? { x: cx, y: cy + L.ch * 0.52 } : seat === 2 ? { x: cx, y: cy - L.ch * 0.52 } : seat === 1 ? { x: cx - L.cw * 0.85, y: cy } : { x: cx + L.cw * 0.85, y: cy };
  }

  function after(next: HState, seat: number, id: string): void {
    const wasLast = state.trick.length === 3;
    const card = state.hands[seat].find((c) => c.id === id)!;
    const cards = [...state.trick, { seat, card }];
    state = next; selected = [];
    sfx.place();
    if (wasLast) {
      show = { cards, winner: trickWinner(cards) };
      persist(); render();
      showTimer = window.setTimeout(() => {
        const sh = show!; const a = pileSpot(sh.winner);
        sh.cards.forEach((t) => layer.place(t.card.id, { x: a.x - (L.cw * (1 - PILE_SCALE)) / 2, y: a.y - (L.ch * (1 - PILE_SCALE)) / 2, z: 500, up: false, scale: PILE_SCALE }, t.card.id));
        showTimer = window.setTimeout(() => {
          show = null; sh.cards.forEach((t) => layer.remove(t.card.id));
          if (sh.cards.some((t) => points(t.card) > 0) && sh.winner !== 0) sfx.select();
          render();
        }, settings().reduceMotion ? 80 : 760);
      }, settings().reduceMotion ? 300 : 1000);
    } else { persist(); render(); }
  }
  function playCard(seat: number, id: string): boolean {
    const r = applyPlay(state, seat, id);
    if (!r.ok) { say(r.error, true); return false; }
    after(r.state, seat, id);
    return true;
  }
  function commitSelected(): void {
    const v = view();
    if (show) return;
    if (v.phase === 'pass') {
      if (selected.length !== 3) return say('Pick three cards to pass', true);
      let r = applyPass(state, 0, selected);
      if (!r.ok) return say(r.error, true);
      for (let i = 1; i < 4; i++) { const rr = applyPass(r.state, i, choosePass(viewFor(r.state, i))); if (rr.ok) r = rr; }
      const before = new Set(state.hands[0].map((c) => c.id));
      state = r.state; selected = [];
      const got = state.hands[0].filter((c) => !before.has(c.id));
      sfx.deal(); persist(); render();
      if (got.length) say(`You received ${got.map((c) => RANK_LABEL[c.rank] + SUIT_SYMBOL[c.suit]).join('  ')}`);
      return;
    }
    if (v.phase === 'play' && v.turn === 0 && selected.length === 1) playCard(0, selected[0]);
  }

  function scheduleAi(): void {
    window.clearTimeout(timer);
    if (show || state.phase !== 'play' || state.turn === 0) return;
    const slow = settings().lowPower ? 420 : settings().reduceMotion ? 380 : 780;
    timer = window.setTimeout(() => { if (state.phase === 'play' && state.turn !== 0 && !show) playCard(state.turn, choosePlay(viewFor(state, state.turn))); }, slow);
  }

  function render(): void {
    const v = view();
    if (!L.W) layout();
    const fresh = v.round !== lastRound;
    if (fresh) { lastRound = v.round; endShown = false; selected = []; layer.clear(); show = null; }
    const { cw, ch, m, W, H } = L;
    info.textContent = `Round ${v.round} · to ${v.target} · you ${v.scores[0]} · ${v.scores.slice(1).join(' · ')}`;
    const pts = (seat: number): number => v.taken[seat].reduce((a, c) => a + points(c), 0);
    oppEl.replaceChildren(...[1, 2, 3].map((p) => h('div', { class: `opp${v.turn === p && v.phase === 'play' ? ' turn' : ''}` }, h('b', {}, NAMES[p]), h('span', {}, `${v.handCounts[p]} cards · ${pts(p)} pts`))));
    const keep = new Set<string>();
    const put = (id: string, x: number, y: number, z: number, up: boolean, ex: { rot?: number; from?: { x: number; y: number; up?: boolean }; s?: number; delay?: number } = {}): void => {
      keep.add(id); layer.place(id, { x, y, z, up, rot: ex.rot, from: ex.from, scale: ex.s, delay: ex.delay }, id);
    };
    // hand
    const n = v.hand.length, step = n > 1 ? Math.min(cw * 0.62, (W - 2 * m - cw * 1.35) / (n - 1)) : 0;
    const total = cw + step * (n - 1), x0 = Math.round((W - total) / 2);
    const handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    const legal = v.phase === 'play' && v.turn === 0 && !show ? new Set(legalPlays(v).map((c) => c.id)) : null;
    v.hand.forEach((c, i) => {
      const sel = selected.includes(c.id), fp = fanAt(i, n, ch);
      put(c.id, x0 + i * step, handY + fp.dy - (sel ? lift : 0), 100 + i, true, { rot: fp.rot, from: fresh || !layer.has(c.id) ? { x: W / 2, y: -ch, up: false } : undefined, delay: fresh ? i * 45 : 0 });
      const el = layer.el(c.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', !!legal && !legal.has(c.id));
    });
    // trick in the middle
    const tr = show ? show.cards : v.trick;
    tr.forEach((t, k) => { const p = trickSpot(t.seat); const a = anchor(t.seat); put(t.card.id, p.x, p.y, 300 + k, true, { from: !layer.has(t.card.id) && t.seat !== 0 ? { x: a.x, y: a.y, up: false } : undefined }); layer.el(t.card.id)?.classList.remove('dim'); });
    renderPiles(layer, keep, [0, 1, 2, 3].map((s) => ({ key: String(s), ...pileSpot(s), n: Math.floor(v.taken[s].length / 4) - (show && show.winner === s ? 1 : 0), label: `${s === 0 ? 'You' : NAMES[s].split(' ').pop()} ${Math.floor(v.taken[s].length / 4) - (show && show.winner === s ? 1 : 0)}` })));
    // the other players' hands, face down
    for (const seat of [1, 2, 3]) drawFan(layer, keep, `opp-${seat}`, v.handCounts[seat], seatFan(seat, L), L, fresh ? { x: W / 2 - cw / 2, y: -ch } : { x: W / 2 - cw / 2, y: -ch }, fresh ? 30 : 0);
    layer.prune(keep);

    if (v.phase === 'pass') { banner.className = 'banner me'; banner.textContent = `Pick 3 cards to pass ${DIR[v.passDir]} (${selected.length}/3)`; }
    else if (v.phase === 'ended') { banner.className = 'banner'; banner.textContent = ''; }
    else if (show) { banner.className = 'banner'; banner.textContent = `${NAMES[show.winner]} takes the trick`; }
    else if (v.turn === 0) { banner.className = 'banner me'; banner.textContent = v.trick.length ? 'Your turn · follow suit if you can' : v.tricksDone === 0 ? 'You lead the 2 of clubs' : 'Your lead'; }
    else { banner.className = 'banner'; banner.textContent = `${NAMES[v.turn]} is thinking…`; }
    (playBtn as HTMLButtonElement).textContent = v.phase === 'pass' ? `Pass ${selected.length}/3` : 'Play card';
    playBtn.toggleAttribute('disabled', v.phase === 'pass' ? selected.length !== 3 : !(v.turn === 0 && selected.length === 1 && v.phase === 'play' && !show));
    playBtn.style.visibility = v.phase === 'ended' ? 'hidden' : '';
    if (v.phase === 'ended' && !show && !endShown) { endShown = true; window.setTimeout(showEnd, settings().reduceMotion ? 100 : 800); }
    scheduleAi();
  }

  function showEnd(): void {
    const v = view();
    const rp = v.roundPts ?? [0, 0, 0, 0];
    const matchOver = v.matchWinner !== null;
    const meBest = rp[0] === Math.min(...rp);
    mutateStats((s) => { s.hearts ??= { rounds: 0, matchesWon: 0 }; s.hearts.rounds++; if (v.matchWinner === 0) s.hearts.matchesWon++; });
    if (matchOver ? v.matchWinner === 0 : meBest) { sfx.win(); sfx.cheer(); celebrate(root); } else { if (matchOver || rp[0] === Math.max(...rp)) sfx.boo(); sfx.cheerOther(); }
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, `Round ${v.round}`),
      h('h2', {}, matchOver ? (v.matchWinner === 0 ? 'You win the match!' : `${NAMES[v.matchWinner!]} wins the match`) : v.moon !== null ? `${NAMES[v.moon]} shot the moon!` : 'Round over'),
      v.moon !== null ? h('p', { class: 'muted' }, 'All 26 points to one player: everybody else takes 26.') : null,
      h('table', {}, h('tr', {}, h('td', {}, 'Player'), h('td', {}, 'Round'), h('td', {}, 'Total')),
        ...[0, 1, 2, 3].map((p) => h('tr', {}, h('td', {}, NAMES[p]), h('td', {}, String(rp[p])), h('td', {}, String(v.scores[p]))))),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Menu'),
        h('button', { class: 'btn primary', onclick: () => { ov.remove(); state = matchOver ? newRound(randomSeed(), 1, [0, 0, 0, 0], state.target) : nextRound(state); persist(); render(); } }, matchOver ? 'New match' : 'Next round'))));
    root.append(ov);
  }

  layerEl.addEventListener('pointerdown', (e) => {
    if (show) return;
    const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id;
    const v = view();
    if (!id || !v.hand.some((c) => c.id === id)) return;
    if (v.phase === 'pass') {
      selected = selected.includes(id) ? selected.filter((x) => x !== id) : selected.length < 3 ? [...selected, id] : selected;
      sfx.select(); render(); return;
    }
    if (v.phase !== 'play' || v.turn !== 0) return;
    if (selected[0] === id) return commitSelected();
    selected = [id]; sfx.select(); render();
  });

  preloadCrowd();
  const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); render(); });
  void PERSONALITIES; void isRed; void isQS;
  (window as unknown as { __bcDebug: unknown }).__bcDebug = { hearts: () => state, heartsPlay: (id: string) => playCard(0, id) };
  return { el: root, destroy() { window.clearTimeout(timer); window.clearTimeout(showTimer); ro.disconnect(); jester.destroy(); env.destroy(); } };
}
