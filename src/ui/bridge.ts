// Contract Bridge table. You are South, partner North is the computer, West and East are the computer.
// When North-South declare you play both hands; when East-West declare you defend and the declarer's dummy is shown face up.
import { Card, randomSeed } from '../core/cards';
import {
  BState, Call, DEN_SYMBOL, SEAT_NAME, aiCall, aiPlayCard, applyCall, applyPlay, bidText, bidValue, callError, contractText, dummySeat, hcp, humanSeats,
  isVul, lastBid, legalCards, newBoard, nextBoard, trickWinner
} from '../games/bridge/engine';
import { preloadCrowd, sfx } from './audio';
import { FAN_DROP, fanAt } from './fan';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { ruleBox } from './rulebox';
import { exitButton, gameTitle, musicButton, rulesButton } from './exit';
import { Nav } from './nav';
import { PILE_SCALE, renderPiles } from './piles';
import { settings } from './settings';
import { SpriteLayer } from './sprites';
import { drawFan, fanHalf, fanOrigin, seatFan } from './oppfan';
import { mutateStats } from './stats';

const SAVE = 'bc.bridge.v1';
export interface BridgeParams { resume?: boolean }
export const hasSavedBridge = (): boolean => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return !!o && o.state.phase !== 'ended'; } catch { return false; } };
const SHORT = ['S', 'W', 'N', 'E'];

export function mountBridge(nav: Nav, params: BridgeParams = {}): Screen {
  const root = h('section', { class: 'screen' });
  const env = new Environment(root, true);
  const jester = new Jester(root);
  let state: BState;
  try { const o = params.resume ? JSON.parse(localStorage.getItem(SAVE) ?? 'null') : null; state = o?.state ?? newBoard(randomSeed(), 1); } catch { state = newBoard(randomSeed(), 1); }
  const persist = (): void => { try { if (state.phase === 'ended') localStorage.removeItem(SAVE); else localStorage.setItem(SAVE, JSON.stringify({ state })); } catch { /* ignore */ } };

  const oppEl = h('div', { class: 'opps' });
  const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' });
  const board = h('div', { class: 'board' }, layerEl);
  const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const playBtn = h('button', { class: 'btn primary', onclick: () => commitSelected() }, 'Play card');
  const toolbar = h('div', { class: 'toolbar' }, playBtn);
  const bidPanel = h('div', { class: 'bidpanel' });
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Contract Bridge'), h('div', { class: 'stats' }, info)), musicButton(), rulesButton('bridge'), exitButton(nav, SAVE)),
    oppEl, banner, board, bidPanel, toolbar);

  let L = { cw: 60, ch: 84, m: 8, W: 360, H: 500 };
  let selected = '';
  let lastBoard = -1, endShown = false;
  let show: { cards: { seat: number; card: Card }[]; winner: number } | null = null;
  let timer = 0, showTimer = 0;

  function layout(): void {
    const W = board.clientWidth, H = board.clientHeight;
    const cw = Math.round(Math.max(42, Math.min(80, W * 0.16, (H * 0.21) / 1.4)));
    L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H };
    layer.setSize(L.cw, L.ch);
  }
  const say = (msg: string, err = false): void => { if (err) { sfx.error(); ruleBox(root, msg); } banner.className = 'banner'; banner.textContent = msg; if (err) window.setTimeout(render, 2000); };
  const me = (): number[] => humanSeats(state);
  const anchor = (seat: number): { x: number; y: number } => seat === 0 ? { x: L.W / 2 - L.cw / 2, y: L.H } : fanOrigin(seatFan(seat, L), L);
  /** won tricks are kept per side: N-S pile beside you, E-W pile beside West */
  function pileSpot(side: number): { x: number; y: number } {
    const pw = L.cw * PILE_SCALE, ph = L.ch * PILE_SCALE;
    return side === 0 ? { x: L.W - L.m - pw, y: Math.max(L.H * 0.66, L.H * 0.3 + fanHalf(L) + ph + 14) } : { x: seatFan(1, L).cx - pw / 2, y: L.H * 0.3 + fanHalf(L) + 6 };
  }
  function spot(seat: number): { x: number; y: number } {
    const cx = L.W / 2 - L.cw / 2, cy = L.H * 0.43 - L.ch * 0.5;
    return seat === 0 ? { x: cx, y: cy + L.ch * 0.5 } : seat === 2 ? { x: cx, y: cy - L.ch * 0.5 } : seat === 1 ? { x: cx - L.cw * 0.9, y: cy } : { x: cx + L.cw * 0.9, y: cy };
  }

  function call(seat: number, c: Call): boolean {
    const r = applyCall(state, seat, c);
    if (!r.ok) { say(r.error, true); return false; }
    state = r.state; sfx.select(); persist(); render();
    if (state.phase === 'play' && state.contract) say(`Contract ${contractText(state.contract)}`);
    return true;
  }
  function play(seat: number, id: string): boolean {
    const r = applyPlay(state, seat, id);
    if (!r.ok) { say(r.error, true); return false; }
    const wasLast = state.trick.length === 3;
    const card = state.hands[seat].find((c) => c.id === id)!;
    const cards = [...state.trick, { seat, card }];
    const den = state.contract!.den;
    state = r.state; selected = ''; sfx.place();
    if (wasLast) {
      show = { cards, winner: trickWinner(cards, den) };
      persist(); render();
      showTimer = window.setTimeout(() => {
        const sh = show!, a = pileSpot(sh.winner % 2);
        sh.cards.forEach((t) => layer.place(t.card.id, { x: a.x - (L.cw * (1 - PILE_SCALE)) / 2, y: a.y - (L.ch * (1 - PILE_SCALE)) / 2, z: 500, up: false, scale: PILE_SCALE }, t.card.id));
        showTimer = window.setTimeout(() => { show = null; sh.cards.forEach((t) => layer.remove(t.card.id)); render(); }, settings().reduceMotion ? 80 : 760);
      }, settings().reduceMotion ? 300 : 1000);
    } else { persist(); render(); }
    return true;
  }
  function commitSelected(): void {
    if (state.phase !== 'play' || show || !selected) return;
    const seat = state.turn;
    if (me().includes(seat)) play(seat, selected);
  }

  function scheduleAi(): void {
    window.clearTimeout(timer);
    if (show || state.phase === 'ended') return;
    const slow = settings().lowPower ? 420 : settings().reduceMotion ? 360 : 800;
    if (state.phase === 'bidding' && state.turn !== 0) timer = window.setTimeout(() => { if (state.phase === 'bidding' && state.turn !== 0) call(state.turn, aiCall(state, state.turn)); }, slow);
    else if (state.phase === 'play' && !me().includes(state.turn)) timer = window.setTimeout(() => { if (state.phase === 'play' && !me().includes(state.turn) && !show) play(state.turn, aiPlayCard(state, state.turn)); }, slow);
  }

  function auctionTable(): HTMLElement {
    const cells: HTMLElement[] = SHORT.map((x) => h('b', {}, x));
    for (let i = 0; i < state.dealer; i++) cells.push(h('span', {}, ''));
    state.calls.forEach((c) => cells.push(h('span', { class: c.call.t === 'bid' && (c.call.den === 1 || c.call.den === 2) ? 'red' : c.call.t === 'dbl' || c.call.t === 'rdbl' ? 'red' : '' }, bidText(c.call))));
    return h('div', { class: 'auction' }, ...cells);
  }
  function drawBidPanel(): void {
    const mine = state.phase === 'bidding' && state.turn === 0;
    const lb = lastBid(state);
    const btns: HTMLElement[] = [];
    for (let level = 1; level <= 7; level++) for (let den = 0; den < 5; den++) {
      const bad = !!callError(state, 0, { t: 'bid', level, den }) || !mine;
      const b = h('button', { class: den === 1 || den === 2 ? 'red' : '', onclick: () => call(0, { t: 'bid', level, den }) }, `${level}${DEN_SYMBOL[den]}`);
      b.toggleAttribute('disabled', bad); if (lb && lb.level === level && lb.den === den) b.classList.add('cur');
      btns.push(b);
    }
    const act = (label: string, c: Call): HTMLElement => { const b = h('button', { class: 'btn', style: 'padding:7px 16px;min-height:0', onclick: () => call(0, c) }, label); b.toggleAttribute('disabled', !mine || !!callError(state, 0, c)); return b; };
    const at = auctionTable(); bidPanel.replaceChildren(at, h('div', { class: 'bidgrid' }, ...btns), h('div', { style: 'display:flex;gap:8px' }, act('Pass', { t: 'pass' }), act('Double', { t: 'dbl' }), act('Redouble', { t: 'rdbl' })));
    at.scrollTop = at.scrollHeight;
  }

  function render(): void {
    if (!L.W) layout();
    const fresh = state.board !== lastBoard;
    if (fresh) { lastBoard = state.board; endShown = false; selected = ''; layer.clear(); show = null; }
    const { cw, ch, m, W, H } = L;
    const c = state.contract;
    const bidding = state.phase === 'bidding';
    bidPanel.style.display = bidding ? '' : 'none'; toolbar.style.display = bidding ? 'none' : '';
    const vul = state.vul === 'none' ? 'Nobody vul' : state.vul === 'both' ? 'All vul' : state.vul === 'ns' ? 'N-S vul' : 'E-W vul';
    info.textContent = `Board ${state.board} · ${vul} · N-S ${state.totals[0]} · E-W ${state.totals[1]}`;
    const tricks = state.tricks;
    oppEl.replaceChildren(...[1, 2, 3].map((p) => h('div', { class: `opp${state.turn === p && state.phase !== 'ended' ? ' turn' : ''}` },
      h('b', {}, `${SEAT_NAME[p]}${c && p === c.declarer ? ' · declarer' : c && p === dummySeat(c) ? ' · dummy' : ''}`), h('span', {}, `${state.hands[p].length} cards`))));
    const keep = new Set<string>();
    const put = (id: string, x: number, y: number, z: number, up: boolean, ex: { rot?: number; s?: number; from?: { x: number; y: number; up?: boolean }; delay?: number } = {}): void => {
      keep.add(id); const s = ex.s ?? 1;
      layer.place(id, { x: x - (cw * (1 - s)) / 2, y: y - (ch * (1 - s)) / 2, z, up, scale: s, rot: ex.rot, from: ex.from, delay: ex.delay }, id);
    };
    const canSee = (seat: number): boolean => seat === 0 || (state.phase !== 'bidding' && !!c && ((c.declarer % 2 === 0 && seat === 2) || (state.dummyUp && seat === dummySeat(c))));
    const hs = me();
    // South's hand (bottom, fanned)
    const sh = state.hands[0], n = sh.length;
    const step = n > 1 ? Math.min(cw * 0.62, (W - 2 * m - cw * 1.35) / (n - 1)) : 0;
    const x0 = Math.round((W - (cw + step * (n - 1))) / 2), handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    const legalNow = state.phase === 'play' && !show ? new Set(legalCards(state.hands[state.turn], state.trick).map((x) => x.id)) : null;
    const turnSeat = state.turn;
    sh.forEach((card, i) => {
      const sel = selected === card.id, fp = fanAt(i, n, ch);
      put(card.id, x0 + i * step, handY + fp.dy - (sel ? lift : 0), 100 + i, true, { rot: fp.rot, from: fresh || !layer.has(card.id) ? { x: W / 2, y: -ch, up: false } : undefined, delay: fresh ? i * 45 : 0 });
      const el = layer.el(card.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', !!legalNow && turnSeat === 0 && !legalNow.has(card.id));
    });
    // the second visible hand (North for you as declarer, or the dummy) in a face-up row at the top
    const topSeat = [2, 1, 3].find((p) => p !== 0 && canSee(p));
    if (topSeat !== undefined) {
      const th = state.hands[topSeat], s = 0.64, tw = cw * s, tn = th.length;
      const tstep = tn > 1 ? Math.min(tw * 0.62, (W - 2 * m - tw) / (tn - 1)) : 0;
      const tx0 = Math.round((W - (tw + tstep * (tn - 1))) / 2);
      th.forEach((card, i) => {
        const sel = selected === card.id;
        put(card.id, tx0 + i * tstep - (cw * (1 - s)) / 2 + (cw * (1 - s)) / 2, m * 0.4 + (sel ? ch * 0.22 : 0), 50 + i, true, { s, from: !layer.has(card.id) ? { x: W / 2, y: -ch, up: true } : undefined });
        const el = layer.el(card.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', !!legalNow && turnSeat === topSeat && hs.includes(topSeat) && !legalNow.has(card.id));
      });
    }
    // the hidden hands, face down (the visible hand or dummy is the face-up row above)
    for (const seat of [1, 2, 3]) if (!canSee(seat)) drawFan(layer, keep, `opp-${seat}`, state.hands[seat].length, seatFan(seat, L), L, { x: W / 2 - cw / 2, y: -ch }, fresh ? 30 : 0);
    // trick
    const tr = show ? show.cards : state.trick;
    tr.forEach((t, k) => { const p = spot(t.seat), a = anchor(t.seat); put(t.card.id, p.x, p.y, 300 + k, true, { from: !layer.has(t.card.id) && !canSee(t.seat) ? { x: a.x, y: a.y, up: false } : undefined }); layer.el(t.card.id)?.classList.remove('dim'); });
    renderPiles(layer, keep, [0, 1].map((s) => ({ key: String(s), ...pileSpot(s), n: state.tricks[s] - (show && show.winner % 2 === s ? 1 : 0), label: `${s ? 'E-W' : 'N-S'} ${state.tricks[s] - (show && show.winner % 2 === s ? 1 : 0)}` })));
    layer.prune(keep);

    // banner
    if (state.phase === 'bidding') {
      banner.className = state.turn === 0 ? 'banner me' : 'banner';
      banner.textContent = state.turn === 0 ? `Your bid · ${hcp(sh)} high-card points` : `${SEAT_NAME[state.turn]} is bidding…`;
      drawBidPanel();
    } else if (state.phase === 'play' && c) {
      const need = 6 + c.level, side = c.declarer % 2;
      const tag = `${contractText(c)} · N-S ${tricks[0]} · E-W ${tricks[1]} · needs ${need - 0 > 0 ? (side === 0 ? `${Math.max(0, need - tricks[0])} more` : `${Math.max(0, need - tricks[1])} more`) : ''}`;
      if (show) { banner.className = 'banner'; banner.textContent = `${SEAT_NAME[show.winner]} wins the trick`; }
      else if (hs.includes(state.turn)) { banner.className = 'banner me'; banner.textContent = state.turn === 0 ? `Your play · ${tag}` : `Play North's card · ${tag}`; }
      else { banner.className = 'banner'; banner.textContent = `${SEAT_NAME[state.turn]} is thinking… · ${tag}`; }
    } else { banner.className = 'banner'; banner.textContent = ''; }
    playBtn.toggleAttribute('disabled', !(state.phase === 'play' && !show && hs.includes(state.turn) && selected));
    if (state.phase === 'ended' && !show && !endShown) { endShown = true; window.setTimeout(showEnd, settings().reduceMotion ? 100 : 900); }
    scheduleAi();
  }

  function showEnd(): void {
    const r = state.result!;
    const ns = r.nsPoints;
    mutateStats((s) => { s.bridge ??= { boards: 0, made: 0 }; s.bridge.boards++; if (!r.passedOut && r.contract) { const need = 6 + r.contract.level; if (r.tricks >= need) s.bridge.made++; } });
    if (ns > 0) { sfx.win(); sfx.cheer(); celebrate(root); } else if (ns < 0) { sfx.boo(); sfx.cheerOther(); }
    const c = r.contract;
    const made = c ? r.tricks - (6 + c.level) : 0;
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, `Board ${state.board}`),
      h('h2', {}, r.passedOut ? 'Passed out' : c!.declarer % 2 === 0 ? (made >= 0 ? 'Contract made!' : 'Contract failed') : (made >= 0 ? 'They made it' : 'You beat them!')),
      r.passedOut ? h('p', { class: 'muted' }, 'Four passes: nobody scores.') : h('p', { class: 'muted' }, `${contractText(c!)} · ${r.tricks} tricks (${made >= 0 ? (made ? `+${made}` : 'exactly') : made}) · ${ns >= 0 ? 'N-S score' : 'E-W score'} ${Math.abs(ns)}`),
      h('table', {}, h('tr', {}, h('td', {}, 'Side'), h('td', {}, 'Total')), h('tr', {}, h('td', {}, 'You & North'), h('td', {}, String(state.totals[0]))), h('tr', {}, h('td', {}, 'West & East'), h('td', {}, String(state.totals[1])))),
      h('p', { class: 'ask' }, 'Play another round?'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'),
        h('button', { class: 'btn primary', onclick: () => { ov.remove(); state = nextBoard(state); persist(); render(); } }, 'Yes, next board'))));
    root.append(ov);
  }

  layerEl.addEventListener('pointerdown', (e) => {
    if (state.phase !== 'play' || show) return;
    const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id;
    if (!id) return;
    const seat = state.turn;
    if (!me().includes(seat) || !state.hands[seat].some((c) => c.id === id)) return;
    if (selected === id) return commitSelected();
    selected = id; sfx.select(); render();
  });

  preloadCrowd();
  const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); render(); });
  void isVul; void bidValue;
  (window as unknown as { __bcDebug: unknown }).__bcDebug = { bridge: () => state, bridgeCall: (c: Call) => call(0, c), bridgePlay: (seat: number, id: string) => play(seat, id) };
  return { el: root, destroy() { window.clearTimeout(timer); window.clearTimeout(showTimer); ro.disconnect(); jester.destroy(); env.destroy(); } };
}
