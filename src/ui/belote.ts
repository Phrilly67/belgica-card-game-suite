// Belote table: you and the player across from you against the other two. Turned-up card, two bidding rounds, eight tricks.
import { Card, SUIT_SYMBOL, Suit, isRed } from '../core/cards';
import { Level } from '../games/belote/ai';
import { beloteAdapter } from '../games/belote/adapter';
import { BAction, BView, TARGET, legalCards } from '../games/belote/engine';
import { preloadCrowd, sfx } from './audio';
import { FAN_DROP, fanAt } from './fan';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { exitButton, gameTitle, musicButton, rulesButton } from './exit';
import { Nav } from './nav';
import { drawFan, fanOrigin, seatFan } from './oppfan';
import { OnlineParams, openSeated } from './seated';
import { ruleBox } from './rulebox';
import { settings } from './settings';
import { SpriteLayer } from './sprites';
import { mutateStats } from './stats';
import { seg } from './cribbage';

const SAVE = 'bc.belote.v1';
const SUIT_NAME: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
export interface BeloteParams { level?: Level; resume?: boolean; online?: OnlineParams & { level?: Level } }
interface Saved { state: { matchWinner: number | null }; level: Level; target: number }
const readSaved = (): Saved | null => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return o?.state ? o : null; } catch { return null; } };
export const hasSavedBelote = (): boolean => { const o = readSaved(); return !!o && o.state.matchWinner === null; };
const LEVELS: { id: Level; label: string }[] = [{ id: 'easy', label: 'Easy' }, { id: 'medium', label: 'Medium' }, { id: 'hard', label: 'Hard' }];
const suitBtn = (s: Suit, onclick: () => void): HTMLElement => h('button', { class: `btn small suit${isRed(s) ? ' red' : ''}`, 'aria-label': `Trump: ${SUIT_NAME[s]}`, onclick }, SUIT_SYMBOL[s]);

export function mountBeloteSetup(nav: Nav): Screen {
  const root = h('section', { class: 'screen' }); const env = new Environment(root, true); let level: Level = 'medium';
  const body = h('div', { class: 'page scroll' });
  const draw = (): void => {
    body.replaceChildren(h('h1', { class: 'logo', style: 'font-size:34px' }, 'Belote'),
      h('p', { class: 'muted' }, `You and the player across from you (Tante Martine) against the other two. A card is turned up: take it as trump or pass. First side to ${TARGET} wins.`),
      h('div', { class: 'eyebrow' }, 'Computer players'), seg(LEVELS.map((l) => ({ v: l.id, t: l.label })), level, (v) => { level = v; }, draw),
      h('div', { class: 'stack', style: 'margin-top:14px' }, h('button', { class: 'btn primary big', onclick: () => nav.go('belote', { level }) }, 'Deal')));
  };
  draw();
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Belote')), musicButton(), rulesButton('belote')), body);
  return { el: root, destroy: () => env.destroy() };
}

export function mountBelote(nav: Nav, params: BeloteParams = {}): Screen {
  const root = h('section', { class: 'screen' }); const env = new Environment(root, true); const jester = new Jester(root);
  const saved = params.resume ? readSaved() : null;
  const level = params.online?.level ?? saved?.level ?? params.level ?? 'medium';
  const ctl = openSeated(beloteAdapter(level), { online: params.online, resume: !!saved, target: TARGET, saveKey: SAVE, extra: { level } });

  const oppEl = h('div', { class: 'popps' }); const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' }); const bidEl = h('div', { class: 'bidpanel belote' });
  const badge = h('div', { class: 'btrump' }); const toast = h('div', { class: 'belotetoast' });
  const board = h('div', { class: 'board' }, layerEl, badge, toast, bidEl); const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const playBtn = h('button', { class: 'btn primary', onclick: () => commit() }, 'Play card');
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Belote'), h('div', { class: 'stats' }, info)), musicButton(), rulesButton('belote'), exitButton(nav, SAVE, params.online?.guest ? 'guest' : params.online?.host ? 'host' : 'solo')),
    oppEl, banner, board, h('div', { class: 'toolbar' }, playBtn));

  let L = { cw: 60, ch: 84, m: 8, W: 0, H: 0 }; let selected: string[] = []; let lastRound = -1; let endShown = false; let endTimer = 0; let showTimer = 0; let toastTimer = 0; let upTimer = 0;
  let wonPiles: { ids: string[]; us: boolean }[] = []; let show: { cards: { seat: number; card: Card }[]; winner: number } | null = null; let prevTricks = 0; let prevRound = -1; let lastAnn = -1; let prevUp: Card | null = null; let leavingUp: { card: Card; to: number } | null = null;
  const mine = (): number => ctl.me; const rel = (s: number): number => (s - mine() + 4) % 4; const seatAt = (r: number): number => (mine() + r) % 4;
  const nm = (s: number): string => (s === mine() ? 'You' : ctl.names()[s] || `Seat ${s + 1}`);
  const layout = (): void => { const W = board.clientWidth, H = board.clientHeight; if (!W) return; const cw = Math.round(Math.max(44, Math.min(80, W * 0.17, (H * 0.2) / 1.4))); L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H }; layer.setSize(L.cw, L.ch); };
  const say = (msg: string): void => { sfx.error(); ruleBox(root, msg); banner.textContent = msg; window.setTimeout(render, 2200); };
  const act = (a: BAction): void => { const e = ctl.act(a); if (e) say(e); };
  const anchor = (seat: number): { x: number; y: number } => rel(seat) === 0 ? { x: L.W / 2 - L.cw / 2, y: L.H } : fanOrigin(seatFan(rel(seat), L), L);
  const trickSpot = (seat: number): { x: number; y: number } => { const r = rel(seat), cx = L.W / 2 - L.cw / 2, cy = Math.max(L.ch * 0.2, L.H * 0.4 - L.ch * 0.55); return r === 0 ? { x: cx, y: cy + L.ch * 0.52 } : r === 2 ? { x: cx, y: cy - L.ch * 0.52 } : r === 1 ? { x: cx - L.cw * 0.85, y: cy } : { x: cx + L.cw * 0.85, y: cy }; };
  const upSpot = (): { x: number; y: number } => ({ x: L.W / 2 - L.cw * 0.55, y: Math.max(L.ch * 0.2, L.H * 0.4 - L.ch * 0.55) });

  function commit(): void {
    const v = ctl.view(); if (!v || show || v.phase !== 'play' || v.turn !== mine() || selected.length !== 1) return;
    const id = selected[0];
    if (!legalCards(v.hand, v.trick, v.trump!, v.seat).some((c) => c.id === id)) return say(hint(v) || 'You cannot play that card');
    selected = []; sfx.place(); act({ type: 'play', id });
  }
  /** why some cards are greyed out */
  function hint(v: BView): string {
    if (!v.trick.length) return '';
    const led = v.trick[0].card.suit, tr = v.trump!;
    if (v.hand.some((c) => c.suit === led)) return led === tr ? 'Trump was led: play a higher trump if you can' : 'Follow suit';
    return v.hand.some((c) => c.suit === tr) ? 'You have no ' + SUIT_NAME[led] + ': you have to trump' : '';
  }
  function startShow(cards: { seat: number; card: Card }[], winner: number): void {
    window.clearTimeout(showTimer); const sh = { cards, winner }; show = sh;
    showTimer = window.setTimeout(() => {
      const a = anchor(winner);
      sh.cards.forEach((t) => layer.place(t.card.id, { x: a.x, y: a.y, z: 500, up: false, scale: 0.5 }, t.card.id));
      showTimer = window.setTimeout(() => { show = null; wonPiles.push({ ids: sh.cards.map((t) => t.card.id), us: winner % 2 === mine() % 2 }); render(); }, settings().reduceMotion ? 80 : 700);
    }, settings().reduceMotion ? 300 : 1000);
  }
  function flash(text: string): void {
    window.clearTimeout(toastTimer); toast.textContent = text; toast.classList.remove('on'); void toast.offsetWidth; toast.classList.add('on');
    toastTimer = window.setTimeout(() => toast.classList.remove('on'), 1800);
  }
  function onTable(): void {
    const v = ctl.view();
    if (v) {
      const total = v.tricksWon.reduce((a, b) => a + b, 0);
      if (v.round === prevRound && total === prevTricks + 1 && v.lastTrick) { sfx.place(); startShow(v.lastTrick, v.lastWinner); }
      else if (v.round === prevRound && v.trick.length && v.trick[v.trick.length - 1].seat !== mine()) sfx.place();
      if (v.announce && v.announce.n !== lastAnn) { lastAnn = v.announce.n; sfx.select(); flash(`${nm(v.announce.seat)}: ${v.announce.word}!`); }
      prevTricks = total; prevRound = v.round;
    }
    render();
  }
  function bidPanel(v: BView): void {
    const my = (v.phase === 'bid1' || v.phase === 'bid2') && v.turn === mine();
    bidEl.style.display = my ? '' : 'none';
    if (!my) return;
    const pass = h('button', { class: 'btn small', onclick: () => { sfx.select(); act({ type: 'pass' }); } }, 'Pass');
    if (v.phase === 'bid1') {
      const s = v.up!.suit;
      bidEl.replaceChildren(h('div', { class: 'bidhead' }, `Take ${SUIT_SYMBOL[s]} as trump?`),
        h('div', { class: 'bidgrid two' }, h('button', { class: 'btn primary small', onclick: () => { sfx.deal(); act({ type: 'take' }); } }, `Take ${SUIT_SYMBOL[s]}`), pass),
        h('small', {}, 'Taking gives you the turned-up card. Your side must then score more than the other.'));
    } else {
      bidEl.replaceChildren(h('div', { class: 'bidhead' }, 'Name a different trump suit'),
        h('div', { class: 'bidgrid five' }, ...(['S', 'H', 'D', 'C'] as Suit[]).filter((s) => s !== v.up!.suit).map((s) => suitBtn(s, () => { sfx.deal(); act({ type: 'take', suit: s }); })), pass),
        h('small', {}, `${SUIT_SYMBOL[v.up!.suit]} was offered in the first round and is not allowed.`));
    }
  }

  function render(): void {
    const v = ctl.view(); if (!L.W) layout();
    if (!v || !L.W) { banner.textContent = 'Waiting for the host…'; return; }
    const fresh = v.round !== lastRound || (v.phase === 'bid1' && !layer.has(v.up?.id ?? ''));
    if (v.round !== lastRound) { lastRound = v.round; endShown = false; show = null; wonPiles = []; root.querySelector('.endpanel')?.remove(); window.clearTimeout(endTimer); prevTricks = 0; }
    if (fresh) { selected = []; layer.clear(); prevUp = null; leavingUp = null; }
    const { cw, ch, m, W, H } = L; const me = mine(); const t = v.team; const tr = v.trump;
    info.textContent = `Us ${v.scores[t]} · Them ${v.scores[1 - t]} · to ${TARGET}`;
    const status = (p: number): string => v.phase === 'bid1' || v.phase === 'bid2' ? (v.bidLog[p] === 'pass' ? 'pass' : v.turn === p ? 'thinking…' : '') : v.taker === p ? `took ${SUIT_SYMBOL[tr!]}` : `won ${v.tricksWon[p]}`;
    oppEl.replaceChildren(...[1, 2, 3].map((r) => { const p = seatAt(r); return h('div', { class: `popp${v.turn === p && !show && v.phase !== 'ended' ? ' turn' : ''}` }, h('b', {}, nm(p)), h('span', {}, status(p) || (p === v.dealer ? 'dealer' : ' ')), r === 2 ? h('i', {}, 'partner') : p === v.dealer && status(p) ? h('i', {}, 'dealer') : null); }));
    badge.replaceChildren(...(tr ? [h('b', { class: isRed(tr) ? 'red' : '' }, SUIT_SYMBOL[tr]), h('small', {}, `trump · ${v.taker === null ? '' : nm(v.taker)}`)] : []));
    badge.classList.toggle('on', !!tr);
    const keep = new Set<string>();
    const put = (id: string, x: number, y: number, z: number, up: boolean, ex: { rot?: number; from?: { x: number; y: number; up?: boolean }; delay?: number; scale?: number } = {}): void => { keep.add(id); layer.place(id, { x, y, z, up, rot: ex.rot, from: ex.from, delay: ex.delay, scale: ex.scale }, id); };
    // my hand
    const cnt = v.hand.length, step = cnt > 1 ? Math.min(cw * 0.62, (W - 2 * m - cw * 1.35) / (cnt - 1)) : 0, x0 = Math.round((W - (cw + step * (cnt - 1))) / 2), handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    const myTurn = v.phase === 'play' && v.turn === me && !show; const legal = myTurn ? new Set(legalCards(v.hand, v.trick, v.trump!, me).map((c) => c.id)) : null;
    v.hand.forEach((c, i) => {
      const sel = selected.includes(c.id), fp = fanAt(i, cnt, ch);
      put(c.id, x0 + i * step, handY + fp.dy - (sel ? lift : 0), 100 + i, true, { rot: fp.rot, from: fresh || !layer.has(c.id) ? (fresh ? { x: W / 2, y: -ch, up: false } : { x: upSpot().x, y: upSpot().y, up: true }) : undefined, delay: fresh ? i * 70 : 0 });
      const el = layer.el(c.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', !!legal && !legal.has(c.id)); el?.classList.toggle('trumpc', !!tr && c.suit === tr);
    });
    // the turned-up card and the stock it came from
    if (v.up) {
      prevUp = v.up;
      for (let i = 0; i < 3; i++) { keep.add(`stk${i}`); layer.place(`stk${i}`, { x: W / 2 + cw * 0.05 + i * 1.5, y: upSpot().y - i * 1.5, z: 20 + i, up: false, from: !layer.has(`stk${i}`) ? { x: W / 2, y: -ch, up: false } : undefined, delay: fresh ? 5 * 70 + i * 50 : 0 }, ''); }
      put(v.up.id, upSpot().x, upSpot().y, 40, true, { from: !layer.has(v.up.id) ? { x: W / 2 + cw * 0.05, y: upSpot().y, up: false } : undefined, delay: fresh ? 5 * 70 + 200 : 0 });
    } else if (prevUp && v.phase === 'play' && v.taker !== null) {
      // the turned-up card goes to whoever took it
      const card = prevUp; prevUp = null;
      if (v.taker !== me && !settings().reduceMotion) { leavingUp = { card, to: v.taker }; window.clearTimeout(upTimer); upTimer = window.setTimeout(() => { leavingUp = null; render(); }, 800); }
    }
    if (leavingUp) { const a = anchor(leavingUp.to); put(leavingUp.card.id, a.x, a.y, 45, false, { scale: 0.7 }); }
    // tricks already taken stay on the table, face down, beside the side that won them
    { const cnt2 = [0, 0]; wonPiles.forEach((pl) => { const k = pl.us ? 0 : 1, n = cnt2[k]++; pl.ids.forEach((id, i) => put(id, pl.us ? m + n * 7 + i * 1.5 : W - m - cw * 1.05 - n * 7 - i * 1.5, H * 0.5 - ch * 0.3 + (pl.us ? 0 : -ch * 0.15) - n * 3 - i * 1.5, 30 + n * 4 + i, false, { scale: 0.6 })); }); }
    // the trick in progress
    (show ? show.cards : v.trick).forEach((p, k) => { const s = trickSpot(p.seat); put(p.card.id, s.x, s.y, 300 + k, true, { from: !layer.has(p.card.id) && p.seat !== me ? { ...anchor(p.seat), up: false } : undefined }); layer.el(p.card.id)?.classList.remove('dim'); layer.el(p.card.id)?.classList.toggle('trumpc', !!tr && p.card.suit === tr); });
    for (const r of [1, 2, 3]) drawFan(layer, keep, `opp-${r}`, v.handCounts[seatAt(r)], seatFan(r, L), L, { x: W / 2 - cw / 2, y: -ch }, fresh ? 30 : 0);
    layer.prune(keep);
    bidPanel(v);
    const err = ctl.error();
    if (err) banner.textContent = err;
    else if (v.note && v.phase !== 'play' && v.phase !== 'ended' && v.turn !== me) banner.textContent = v.note;
    else if (v.phase === 'bid1') banner.textContent = v.turn === me ? `Take ${SUIT_SYMBOL[v.up!.suit]}, or pass` : `${nm(v.turn)} is deciding…`;
    else if (v.phase === 'bid2') banner.textContent = v.turn === me ? 'Name a trump suit, or pass' : `${nm(v.turn)} is deciding…`;
    else if (v.phase === 'ended') banner.textContent = '';
    else if (show) banner.textContent = `${nm(show.winner)} takes the trick`;
    else if (v.turn === me) banner.textContent = hint(v) || (v.trick.length ? 'Your turn' : 'Your lead');
    else banner.textContent = `${nm(v.turn)} is thinking…`;
    banner.className = `banner${v.phase !== 'ended' && v.turn === me && !show ? ' me' : ''}`;
    playBtn.toggleAttribute('disabled', !(myTurn && selected.length === 1)); playBtn.style.visibility = v.phase === 'play' ? '' : 'hidden';
    if (v.phase === 'ended' && !show && !endShown) { endShown = true; endTimer = window.setTimeout(showEnd, settings().reduceMotion ? 100 : 900); }
  }

  function showEnd(): void {
    const v = ctl.view(); if (!v?.result) return; const t = v.team; const r = v.result; const over = v.matchWinner !== null; const won = v.matchWinner === t;
    const us = r.teams[t], them = r.teams[1 - t]; const weTook = r.taker === t;
    mutateStats((s) => { s.belote ??= { deals: 0, dealsWon: 0, matchesWon: 0 }; s.belote.deals++; if (us.total > them.total) s.belote.dealsWon++; if (over && won) s.belote.matchesWon++; });
    if (over ? won : us.total > them.total) { sfx.win(); sfx.cheer(); celebrate(root); } else sfx.cheerOther();
    const row = (l: string, a: string | number, b: string | number) => h('tr', {}, h('td', {}, l), h('td', {}, String(a)), h('td', {}, String(b)));
    const verdict = r.capot ? (weTook ? 'Capot! Every trick is yours: +90' : 'Capot for them: every trick') : r.made ? (weTook ? 'Contract made' : 'They made their contract') : (weTook ? 'Dedans: you fell short, they get all 162' : 'Dedans: they fell short, you get all 162!');
    const ov = h('div', { class: 'overlay endpanel' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, `Deal ${v.round} · trump ${SUIT_SYMBOL[r.trump]}`), h('h2', {}, over ? (won ? 'You win the match!' : 'They win the match') : verdict),
      over ? h('p', { class: 'muted' }, verdict) : null,
      h('table', {}, h('tr', {}, h('td', {}, ''), h('td', {}, 'Us'), h('td', {}, 'Them')),
        row('Tricks', us.tricks, them.tricks), row('Card points', us.cardPts, them.cardPts), row('Last trick', us.lastTrick, them.lastTrick), row('Belote', us.belote, them.belote), row('Capot', us.capot, them.capot), row('Deal total', us.total, them.total), row('Match score', v.scores[t], v.scores[1 - t])),
      ctl.isHost ? null : h('p', { class: 'muted' }, 'Waiting for the host to deal…'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'), ctl.isHost ? h('button', { class: 'btn primary', onclick: () => { ov.remove(); ctl.next(); } }, over ? 'New match' : 'Next deal') : null)));
    root.append(ov);
  }

  layerEl.addEventListener('pointerdown', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id; const v = ctl.view();
    if (!v || !id || show || v.phase !== 'play' || v.turn !== mine() || !v.hand.some((c) => c.id === id)) return;
    selected = selected.includes(id) ? [] : [id]; sfx.select(); render();
  });
  layerEl.addEventListener('dblclick', (e) => { const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id; if (id && selected.includes(id)) commit(); });
  preloadCrowd(); const off = ctl.onChange(onTable); const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); const v0 = ctl.view(); prevRound = v0?.round ?? -1; prevTricks = v0 ? v0.tricksWon.reduce((a, b) => a + b, 0) : 0; lastAnn = v0?.announce?.n ?? -1; render(); });
  (window as unknown as { __bcDebug: Record<string, unknown> }).__bcDebug = { ...((window as unknown as { __bcDebug?: Record<string, unknown> }).__bcDebug ?? {}), beloteView: () => ctl.view(), beloteAct: (a: BAction) => ctl.act(a) };
  return { el: root, destroy() { window.clearTimeout(endTimer); window.clearTimeout(showTimer); window.clearTimeout(toastTimer); window.clearTimeout(upTimer); ro.disconnect(); off(); ctl.destroy(); jester.destroy(); env.destroy(); } };
}
