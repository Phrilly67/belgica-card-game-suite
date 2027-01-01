// Trumps table: you and North (your partner) against West and East. The caller names the trump suit, then everybody follows suit or may trump in.
import { aiNames } from '../core/ainames';
import { Card, SUITS, SUIT_SYMBOL, Suit, isRed, randomSeed } from '../core/cards';
import { TState, TView, applyCall, applyPlay, chooseTrump, choosePlay, legalPlays, newRound, nextRound, teamOf, trickWinner, viewFor } from '../games/trumps/engine';
import { preloadCrowd, sfx } from './audio';
import { FAN_DROP, fanAt } from './fan';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { ruleBox } from './rulebox';
import { exitButton, gameTitle, musicButton, rulesButton } from './exit';
import { Nav } from './nav';
import { settings } from './settings';
import { PILE_SCALE, renderPiles } from './piles';
import { SpriteLayer } from './sprites';
import { drawFan, fanHalf, fanOrigin, seatFan } from './oppfan';
import { mutateStats } from './stats';

const SAVE = 'bc.trumps.v1';
export interface TrumpsParams { resume?: boolean; target?: number }
export const hasSavedTrumps = (): boolean => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return !!o && o.state.matchWinner === null; } catch { return false; } };
const NAMES = ['You', ...aiNames()];
const SUIT_NAME: Record<Suit, string> = { S: 'Spades', H: 'Hearts', D: 'Diamonds', C: 'Clubs' };

export function mountTrumps(nav: Nav, params: TrumpsParams = {}): Screen {
  aiNames().forEach((n, i) => { NAMES[i + 1] = n; });
  const root = h('section', { class: 'screen' });
  const env = new Environment(root, true);
  const jester = new Jester(root);
  let state: TState;
  const fresh0 = (): TState => newRound(randomSeed(), 1, [0, 0], params.target ?? 10);
  try { const o = params.resume ? JSON.parse(localStorage.getItem(SAVE) ?? 'null') : null; state = o?.state ?? fresh0(); } catch { state = fresh0(); }
  const persist = (): void => { try { if (state.matchWinner !== null) localStorage.removeItem(SAVE); else localStorage.setItem(SAVE, JSON.stringify({ state })); } catch { /* ignore */ } };

  const oppEl = h('div', { class: 'opps' });
  const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' });
  const badge = h('div', { class: 'trumpbadge' });
  const callEl = h('div', { class: 'callpick' });
  const board = h('div', { class: 'board' }, layerEl, badge, callEl);
  const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const playBtn = h('button', { class: 'btn primary', onclick: () => commitSelected() }, 'Play card');
  root.append(
    h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Trumps'), h('div', { class: 'stats' }, info)), musicButton(), rulesButton('trumps'), exitButton(nav, SAVE)),
    oppEl, banner, board, h('div', { class: 'toolbar' }, playBtn));

  let L = { cw: 60, ch: 84, m: 8, W: 360, H: 500 };
  let selected: string[] = [];
  let lastRound = -1, endShown = false;
  let show: { cards: { seat: number; card: Card }[]; winner: number } | null = null;
  let timer = 0, showTimer = 0;
  const view = (): TView => viewFor(state, 0);

  function layout(): void {
    const W = board.clientWidth, H = board.clientHeight;
    const cw = Math.round(Math.max(46, Math.min(84, W * 0.17, (H * 0.2) / 1.4)));
    L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H };
    layer.setSize(L.cw, L.ch);
  }
  const say = (msg: string, err = false): void => { if (err) { sfx.error(); ruleBox(root, msg); } banner.className = 'banner'; banner.textContent = msg; if (err) window.setTimeout(render, 2000); };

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

  function after(next: TState, seat: number, id: string): void {
    const wasLast = state.trick.length === 3;
    const card = state.hands[seat].find((c) => c.id === id)!;
    const cards = [...state.trick, { seat, card }];
    const trumped = state.trick.length > 0 && card.suit === state.trump && state.trick[0].card.suit !== state.trump;
    state = next; selected = [];
    sfx.place();
    if (trumped) { sfx.select(); if (seat !== 0) say(`${NAMES[seat]} trumps in!`); }
    if (wasLast) {
      show = { cards, winner: trickWinner(cards, state.trump) };
      persist(); render();
      showTimer = window.setTimeout(() => {
        const sh = show!; const a = pileSpot(sh.winner);
        sh.cards.forEach((t) => layer.place(t.card.id, { x: a.x - (L.cw * (1 - PILE_SCALE)) / 2, y: a.y - (L.ch * (1 - PILE_SCALE)) / 2, z: 500, up: false, scale: PILE_SCALE }, t.card.id));
        showTimer = window.setTimeout(() => { show = null; sh.cards.forEach((t) => layer.remove(t.card.id)); render(); }, settings().reduceMotion ? 80 : 760);
      }, settings().reduceMotion ? 300 : 1000);
    } else { persist(); render(); }
  }
  function playCard(seat: number, id: string): boolean {
    const r = applyPlay(state, seat, id);
    if (!r.ok) { say(r.error, true); return false; }
    after(r.state, seat, id);
    return true;
  }
  function callTrump(seat: number, suit: Suit): void {
    const r = applyCall(state, seat, suit);
    if (!r.ok) return say(r.error, true);
    state = r.state; sfx.deal(); persist(); render();
    if (seat !== 0) say(`${NAMES[seat]} chose ${SUIT_SYMBOL[suit]} ${SUIT_NAME[suit]} as trumps`);
  }
  function commitSelected(): void {
    const v = view();
    if (show) return;
    if (v.phase === 'play' && v.turn === 0 && selected.length === 1) playCard(0, selected[0]);
  }

  function scheduleAi(): void {
    window.clearTimeout(timer);
    if (show || state.phase === 'ended') return;
    const slow = settings().lowPower ? 420 : settings().reduceMotion ? 380 : 780;
    if (state.phase === 'call' && state.caller !== 0) timer = window.setTimeout(() => { if (state.phase === 'call' && state.caller !== 0) callTrump(state.caller, chooseTrump(viewFor(state, state.caller))); }, slow + 600);
    else if (state.phase === 'play' && state.turn !== 0) timer = window.setTimeout(() => { if (state.phase === 'play' && state.turn !== 0 && !show) playCard(state.turn, choosePlay(viewFor(state, state.turn))); }, slow);
  }

  function render(): void {
    const v = view();
    if (!L.W) layout();
    const fresh = v.round !== lastRound;
    if (fresh) { lastRound = v.round; endShown = false; selected = []; layer.clear(); show = null; }
    const { cw, ch, m, W, H } = L;
    info.textContent = `Round ${v.round} · first to ${v.target} · us ${v.scores[0]} · them ${v.scores[1]}`;
    const tricksOf = (seat: number): number => Math.floor(v.taken[seat].length / 4);
    oppEl.replaceChildren(...[1, 2, 3].map((p) => h('div', { class: `opp${v.turn === p && v.phase === 'play' ? ' turn' : ''}` },
      h('b', {}, p === 2 ? `★ ${NAMES[p]}` : NAMES[p]), h('span', {}, `${v.handCounts[p]} cards · ${tricksOf(p)} tricks`))));
    badge.style.display = v.trump ? '' : 'none';
    if (v.trump) { badge.textContent = `Trumps ${SUIT_SYMBOL[v.trump]}`; badge.className = `trumpbadge${isRed(v.trump) ? ' red' : ''}`; }

    const keep = new Set<string>();
    const put = (id: string, x: number, y: number, z: number, up: boolean, ex: { rot?: number; from?: { x: number; y: number; up?: boolean }; s?: number; delay?: number } = {}): void => {
      keep.add(id); layer.place(id, { x, y, z, up, rot: ex.rot, from: ex.from, scale: ex.s, delay: ex.delay }, id);
    };
    const n = v.hand.length, step = n > 1 ? Math.min(cw * 0.62, (W - 2 * m - cw * 1.35) / (n - 1)) : 0;
    const total = cw + step * (n - 1), x0 = Math.round((W - total) / 2);
    const handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    const legal = v.phase === 'play' && v.turn === 0 && !show ? new Set(legalPlays(v).map((c) => c.id)) : null;
    v.hand.forEach((c, i) => {
      const sel = selected.includes(c.id), fp = fanAt(i, n, ch);
      put(c.id, x0 + i * step, handY + fp.dy - (sel ? lift : 0), 100 + i, true, { rot: fp.rot, from: fresh || !layer.has(c.id) ? { x: W / 2, y: -ch, up: false } : undefined, delay: fresh ? i * 45 : 0 });
      const el = layer.el(c.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', !!legal && !legal.has(c.id));
      el?.classList.toggle('trumpcard', !!v.trump && c.suit === v.trump);
    });
    const trk = show ? show.cards : v.trick;
    trk.forEach((t, k) => { const p = trickSpot(t.seat); const a = anchor(t.seat); put(t.card.id, p.x, p.y, 300 + k, true, { from: !layer.has(t.card.id) && t.seat !== 0 ? { x: a.x, y: a.y, up: false } : undefined }); layer.el(t.card.id)?.classList.remove('dim'); });
    renderPiles(layer, keep, [0, 1, 2, 3].map((s) => { const k = tricksOf(s) - (show && show.winner === s ? 1 : 0); return { key: String(s), ...pileSpot(s), n: k, label: `${s === 0 ? 'You' : NAMES[s].split(' ').pop()} ${k}` }; }));
    // the other players' hands, face down
    for (const seat of [1, 2, 3]) drawFan(layer, keep, `opp-${seat}`, v.handCounts[seat], seatFan(seat, L), L, fresh ? { x: W / 2 - cw / 2, y: -ch } : { x: W / 2 - cw / 2, y: -ch }, fresh ? 30 : 0);
    layer.prune(keep);

    // the caller names trumps
    callEl.replaceChildren();
    callEl.style.display = v.phase === 'call' && v.caller === 0 ? '' : 'none';
    if (v.phase === 'call' && v.caller === 0) {
      callEl.append(h('div', { class: 'calltitle' }, 'Your call: choose trumps'),
        h('div', { class: 'callrow' }, ...SUITS.map((su) => h('button', { class: `suitbtn${isRed(su) ? ' red' : ''}`, 'aria-label': SUIT_NAME[su], onclick: () => callTrump(0, su) }, SUIT_SYMBOL[su]))));
    }

    if (v.phase === 'call') { banner.className = v.caller === 0 ? 'banner me' : 'banner'; banner.textContent = v.caller === 0 ? 'You choose the trump suit' : `${NAMES[v.caller]} is choosing trumps…`; }
    else if (v.phase === 'ended') { banner.className = 'banner'; banner.textContent = ''; }
    else if (show) { banner.className = 'banner'; banner.textContent = `${NAMES[show.winner]} takes the trick`; }
    else if (v.turn === 0) {
      banner.className = 'banner me';
      const lead = v.trick[0]?.card.suit;
      const void_ = !!lead && !v.hand.some((c) => c.suit === lead);
      banner.textContent = !v.trick.length ? 'Your lead' : void_ ? `No ${SUIT_NAME[lead!].toLowerCase()}: you may play a trump` : 'Your turn · follow suit';
    } else { banner.className = 'banner'; banner.textContent = `${NAMES[v.turn]} is thinking…`; }
    playBtn.toggleAttribute('disabled', !(v.phase === 'play' && v.turn === 0 && selected.length === 1 && !show));
    playBtn.style.visibility = v.phase === 'ended' ? 'hidden' : '';
    if (v.phase === 'ended' && !show && !endShown) { endShown = true; window.setTimeout(showEnd, settings().reduceMotion ? 100 : 800); }
    scheduleAi();
  }

  function showEnd(): void {
    const v = view();
    const r = v.result!;
    const matchOver = v.matchWinner !== null;
    const weWon = matchOver ? v.matchWinner === 0 : r.pts[0] > r.pts[1];
    mutateStats((s) => { s.trumps ??= { rounds: 0, roundsWon: 0, matchesWon: 0 }; s.trumps.rounds++; if (r.pts[0] > r.pts[1]) s.trumps.roundsWon++; if (v.matchWinner === 0) s.trumps.matchesWon++; });
    if (weWon) { sfx.win(); sfx.cheer(); celebrate(root); } else { sfx.boo(); sfx.cheerOther(); }
    const callerNames = r.callerTeam === 0 ? 'Your side' : 'Their side';
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, `Round ${v.round} · trumps ${v.trump ? SUIT_SYMBOL[v.trump] : ''}`),
      h('h2', {}, matchOver ? (v.matchWinner === 0 ? 'You win the match!' : 'They win the match') : r.pts[0] > r.pts[1] ? 'Your side takes the round' : 'Their side takes the round'),
      h('p', { class: 'muted' }, `${callerNames} called trumps and ${r.made ? 'made it' : 'fell short'} (${r.tricks[r.callerTeam]} tricks, 7 needed).`),
      h('table', {}, h('tr', {}, h('td', {}, 'Side'), h('td', {}, 'Tricks'), h('td', {}, 'Round'), h('td', {}, 'Total')),
        h('tr', {}, h('td', {}, `You + ${NAMES[2]}`), h('td', {}, String(r.tricks[0])), h('td', {}, `+${r.pts[0]}`), h('td', {}, String(v.scores[0]))),
        h('tr', {}, h('td', {}, `${NAMES[1]} + ${NAMES[3]}`), h('td', {}, String(r.tricks[1])), h('td', {}, `+${r.pts[1]}`), h('td', {}, String(v.scores[1])))),
      h('p', { class: 'ask' }, 'Play another round?'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'),
        h('button', { class: 'btn primary', onclick: () => { ov.remove(); state = matchOver ? newRound(randomSeed(), 1, [0, 0], state.target) : nextRound(state); persist(); render(); } }, matchOver ? 'Yes, new match' : 'Yes, next round'))));
    root.append(ov);
  }

  layerEl.addEventListener('pointerdown', (e) => {
    if (show) return;
    const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id;
    const v = view();
    if (!id || !v.hand.some((c) => c.id === id)) return;
    if (v.phase !== 'play' || v.turn !== 0) return;
    if (selected[0] === id) return commitSelected();
    selected = [id]; sfx.select(); render();
  });

  preloadCrowd();
  const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); render(); });
  void teamOf;
  (window as unknown as { __bcDebug: unknown }).__bcDebug = { trumps: () => state, trumpsPlay: (id: string) => playCard(0, id), trumpsCall: (s: Suit) => callTrump(0, s) };
  return { el: root, destroy() { window.clearTimeout(timer); window.clearTimeout(showTimer); ro.disconnect(); jester.destroy(); env.destroy(); } };
}
