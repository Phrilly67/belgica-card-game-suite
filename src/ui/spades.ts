// Spades table: you and the player across from you against the other two. Bid, then play 13 tricks; spades are trump.
import { Card } from '../core/cards';
import { Level } from '../games/spades/ai';
import { spadesAdapter } from '../games/spades/adapter';
import { SAction, SView, legalCards } from '../games/spades/engine';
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

const SAVE = 'bc.spades.v1';
export interface SpadesParams { level?: Level; resume?: boolean; online?: OnlineParams & { level?: Level } }
interface Saved { state: { matchWinner: number | null }; level: Level; target: number }
const readSaved = (): Saved | null => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return o?.state ? o : null; } catch { return null; } };
export const hasSavedSpades = (): boolean => { const o = readSaved(); return !!o && o.state.matchWinner === null; };
const LEVELS: { id: Level; label: string }[] = [{ id: 'easy', label: 'Easy' }, { id: 'medium', label: 'Medium' }, { id: 'hard', label: 'Hard' }];

export function mountSpadesSetup(nav: Nav): Screen {
  const root = h('section', { class: 'screen' }); const env = new Environment(root, true); let level: Level = 'medium';
  const body = h('div', { class: 'page scroll' });
  const draw = (): void => {
    body.replaceChildren(h('h1', { class: 'logo', style: 'font-size:34px' }, 'Spades'),
      h('p', { class: 'muted' }, 'You and the player across from you (Tante Martine) against the other two. First side to 500 wins.'),
      h('div', { class: 'eyebrow' }, 'Computer players'), seg(LEVELS.map((l) => ({ v: l.id, t: l.label })), level, (v) => { level = v; }, draw),
      h('div', { class: 'stack', style: 'margin-top:14px' }, h('button', { class: 'btn primary big', onclick: () => nav.go('spades', { level }) }, 'Deal')));
  };
  draw();
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Spades')), musicButton(), rulesButton('spades')), body);
  return { el: root, destroy: () => env.destroy() };
}

export function mountSpades(nav: Nav, params: SpadesParams = {}): Screen {
  const root = h('section', { class: 'screen' }); const env = new Environment(root, true); const jester = new Jester(root);
  const saved = params.resume ? readSaved() : null;
  const level = params.online?.level ?? saved?.level ?? params.level ?? 'medium';
  const ctl = openSeated(spadesAdapter(level), { online: params.online, resume: !!saved, target: 500, saveKey: SAVE, extra: { level } });

  const oppEl = h('div', { class: 'popps' }); const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' }); const bidEl = h('div', { class: 'bidpanel' });
  const board = h('div', { class: 'board' }, layerEl, bidEl); const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const playBtn = h('button', { class: 'btn primary', onclick: () => commit() }, 'Play card');
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Spades'), h('div', { class: 'stats' }, info)), musicButton(), rulesButton('spades'), exitButton(nav, SAVE, params.online?.guest ? 'guest' : params.online?.host ? 'host' : 'solo')),
    oppEl, banner, board, h('div', { class: 'toolbar' }, playBtn));

  let L = { cw: 60, ch: 84, m: 8, W: 0, H: 0 }; let selected: string[] = []; let lastRound = -1; let endShown = false; let endTimer = 0; let showTimer = 0;
  let show: { cards: { seat: number; card: Card }[]; winner: number } | null = null; let prevTricks = 0; let prevRound = -1;
  const mine = (): number => ctl.me; const rel = (s: number): number => (s - mine() + 4) % 4; const seatAt = (r: number): number => (mine() + r) % 4;
  const nm = (s: number): string => (s === mine() ? 'You' : ctl.names()[s] || `Seat ${s + 1}`);
  const layout = (): void => { const W = board.clientWidth, H = board.clientHeight; if (!W) return; const cw = Math.round(Math.max(44, Math.min(80, W * 0.17, (H * 0.2) / 1.4))); L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H }; layer.setSize(L.cw, L.ch); };
  const say = (msg: string): void => { sfx.error(); ruleBox(root, msg); banner.textContent = msg; window.setTimeout(render, 2200); };
  const act = (a: SAction): void => { const e = ctl.act(a); if (e) say(e); };
  const anchor = (seat: number): { x: number; y: number } => rel(seat) === 0 ? { x: L.W / 2 - L.cw / 2, y: L.H } : fanOrigin(seatFan(rel(seat), L), L);
  const trickSpot = (seat: number): { x: number; y: number } => { const r = rel(seat), cx = L.W / 2 - L.cw / 2, cy = Math.max(L.ch * 0.2, L.H * 0.4 - L.ch * 0.55); return r === 0 ? { x: cx, y: cy + L.ch * 0.52 } : r === 2 ? { x: cx, y: cy - L.ch * 0.52 } : r === 1 ? { x: cx - L.cw * 0.85, y: cy } : { x: cx + L.cw * 0.85, y: cy }; };

  function commit(): void {
    const v = ctl.view(); if (!v || show || v.phase !== 'play' || v.turn !== mine() || selected.length !== 1) return;
    const id = selected[0]; const legal = legalCards(v.hand, v.led, v.broken);
    if (!legal.some((c) => c.id === id)) return say(v.led ? 'Follow suit if you can' : 'Spades are not broken yet: lead another suit');
    selected = []; sfx.place(); act({ type: 'play', id });
  }
  function startShow(cards: { seat: number; card: Card }[], winner: number): void {
    window.clearTimeout(showTimer); const sh = { cards, winner }; show = sh;
    showTimer = window.setTimeout(() => {
      const a = anchor(winner);
      sh.cards.forEach((t) => layer.place(t.card.id, { x: a.x, y: a.y, z: 500, up: false, scale: 0.5 }, t.card.id));
      showTimer = window.setTimeout(() => { show = null; sh.cards.forEach((t) => layer.remove(t.card.id)); render(); }, settings().reduceMotion ? 80 : 700);
    }, settings().reduceMotion ? 300 : 1000);
  }
  function onTable(): void {
    const v = ctl.view();
    if (v) {
      const total = v.tricksWon.reduce((a, b) => a + b, 0);
      if (v.round === prevRound && total === prevTricks + 1 && v.lastTrick) { sfx.place(); startShow(v.lastTrick, v.lastWinner); }
      else if (v.round === prevRound && v.trick.length && v.trick[v.trick.length - 1].seat !== mine()) sfx.place();
      prevTricks = total; prevRound = v.round;
    }
    render();
  }
  function bidPanel(v: SView): void {
    const my = v.phase === 'bid' && v.turn === mine();
    bidEl.style.display = my ? '' : 'none';
    if (!my) return;
    bidEl.replaceChildren(h('div', { class: 'bidhead' }, 'Your bid'), h('div', { class: 'bidgrid' }, ...[...Array(14).keys()].map((k) => h('button', { class: `btn small${k === 0 ? '' : ''}`, onclick: () => { sfx.select(); act({ type: 'bid', n: k }); } }, k === 0 ? 'Nil' : String(k)))),
      h('small', {}, v.bids[(mine() + 2) % 4] !== null ? `Partner bid ${v.bids[(mine() + 2) % 4] === 0 ? 'nil' : v.bids[(mine() + 2) % 4]}` : 'Tricks you expect to take. Nil = none at all.'));
  }

  function render(): void {
    const v = ctl.view(); if (!L.W) layout();
    if (!v || !L.W) { banner.textContent = 'Waiting for the host…'; return; }
    const fresh = v.round !== lastRound;
    if (fresh) { lastRound = v.round; endShown = false; selected = []; layer.clear(); show = null; root.querySelector('.endpanel')?.remove(); window.clearTimeout(endTimer); prevTricks = 0; }
    const { cw, ch, m, W, H } = L; const me = mine(); const t = v.team;
    info.textContent = `Us ${v.scores[t]}${v.bags[t] ? ` (${v.bags[t]} bags)` : ''} · Them ${v.scores[1 - t]}`;
    const bidTxt = (p: number): string => (v.bids[p] === null ? '…' : v.bids[p] === 0 ? 'nil' : String(v.bids[p]));
    oppEl.replaceChildren(...[1, 2, 3].map((r) => { const p = seatAt(r); return h('div', { class: `popp${v.turn === p && !show && v.phase !== 'ended' ? ' turn' : ''}` }, h('b', {}, nm(p)), h('span', {}, `bid ${bidTxt(p)} · won ${v.tricksWon[p]}`), r === 2 ? h('i', {}, 'partner') : null); }));
    const keep = new Set<string>();
    const put = (id: string, x: number, y: number, z: number, up: boolean, ex: { rot?: number; from?: { x: number; y: number; up?: boolean }; delay?: number } = {}): void => { keep.add(id); layer.place(id, { x, y, z, up, rot: ex.rot, from: ex.from, delay: ex.delay }, id); };
    const cnt = v.hand.length, step = cnt > 1 ? Math.min(cw * 0.62, (W - 2 * m - cw * 1.35) / (cnt - 1)) : 0, x0 = Math.round((W - (cw + step * (cnt - 1))) / 2), handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    const myTurn = v.phase === 'play' && v.turn === me && !show; const legal = myTurn ? new Set(legalCards(v.hand, v.led, v.broken).map((c) => c.id)) : null;
    v.hand.forEach((c, i) => {
      const sel = selected.includes(c.id), fp = fanAt(i, cnt, ch);
      put(c.id, x0 + i * step, handY + fp.dy - (sel ? lift : 0), 100 + i, true, { rot: fp.rot, from: fresh || !layer.has(c.id) ? { x: W / 2, y: -ch, up: false } : undefined, delay: fresh ? i * 45 : 0 });
      const el = layer.el(c.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', !!legal && !legal.has(c.id));
    });
    (show ? show.cards : v.trick).forEach((p, k) => { const s = trickSpot(p.seat); put(p.card.id, s.x, s.y, 300 + k, true, { from: !layer.has(p.card.id) && p.seat !== me ? { ...anchor(p.seat), up: false } : undefined }); layer.el(p.card.id)?.classList.remove('dim'); });
    for (const r of [1, 2, 3]) drawFan(layer, keep, `opp-${r}`, v.handCounts[seatAt(r)], seatFan(r, L), L, { x: W / 2 - cw / 2, y: -ch }, fresh ? 30 : 0);
    layer.prune(keep);
    bidPanel(v);
    const err = ctl.error();
    if (err) banner.textContent = err;
    else if (v.phase === 'bid') banner.textContent = v.turn === me ? 'Place your bid' : `${nm(v.turn)} is bidding…`;
    else if (v.phase === 'ended') banner.textContent = '';
    else if (show) banner.textContent = `${nm(show.winner)} takes the trick`;
    else if (v.turn === me) banner.textContent = v.trick.length ? 'Your turn · follow suit if you can' : v.broken ? 'Your lead' : 'Your lead · spades are not broken yet';
    else banner.textContent = `${nm(v.turn)} is thinking…`;
    banner.className = `banner${(v.phase === 'bid' || v.phase === 'play') && v.turn === me && !show ? ' me' : ''}`;
    playBtn.toggleAttribute('disabled', !(myTurn && selected.length === 1)); playBtn.style.visibility = v.phase === 'play' ? '' : 'hidden';
    if (v.phase === 'ended' && !show && !endShown) { endShown = true; endTimer = window.setTimeout(showEnd, settings().reduceMotion ? 100 : 900); }
  }

  function showEnd(): void { 
    const v = ctl.view(); if (!v?.result) return; const t = v.team; const over = v.matchWinner !== null; const won = v.matchWinner === t;
    const us = v.result[t], them = v.result[1 - t];
    mutateStats((s) => { s.spades ??= { deals: 0, dealsWon: 0, matchesWon: 0 }; s.spades.deals++; if (us.total > them.total) s.spades.dealsWon++; if (over && won) s.spades.matchesWon++; });
    if (over ? won : us.total > them.total) { sfx.win(); sfx.cheer(); celebrate(root); } else sfx.cheerOther();
    const row = (l: string, a: string | number, b: string | number) => h('tr', {}, h('td', {}, l), h('td', {}, String(a)), h('td', {}, String(b)));
    const ov = h('div', { class: 'overlay endpanel' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, `Deal ${v.round}`), h('h2', {}, over ? (won ? 'You win the match!' : 'They win the match') : us.total >= them.total ? 'Good deal!' : 'Deal over'),
      h('table', {}, h('tr', {}, h('td', {}, ''), h('td', {}, 'Us'), h('td', {}, 'Them')),
        row('Bid / tricks', `${us.bid} / ${us.tricks}`, `${them.bid} / ${them.tricks}`), row('Contract', us.contractPts, them.contractPts), row('Bags', us.bagPts, them.bagPts), row('Nil', us.nilPts, them.nilPts), row('Bag penalty', us.bagPenalty, them.bagPenalty), row('Deal total', us.total, them.total), row('Match score', v.scores[t], v.scores[1 - t])),
      ctl.isHost ? null : h('p', { class: 'muted' }, 'Waiting for the host to deal…'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'), ctl.isHost ? h('button', { class: 'btn primary', onclick: () => { ov.remove(); ctl.next(); } }, over ? 'New match' : 'Next deal') : null)));
    root.append(ov);
  }

  layerEl.addEventListener('pointerdown', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id; const v = ctl.view();
    if (!v || !id || show || v.phase !== 'play' || v.turn !== mine() || !v.hand.some((c) => c.id === id)) return;
    selected = selected.includes(id) ? [] : [id]; sfx.select(); render();
  });
  preloadCrowd(); const off = ctl.onChange(onTable); const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); const v0 = ctl.view(); prevRound = v0?.round ?? -1; prevTricks = v0 ? v0.tricksWon.reduce((a, b) => a + b, 0) : 0; render(); });
  (window as unknown as { __bcDebug: Record<string, unknown> }).__bcDebug = { ...((window as unknown as { __bcDebug?: Record<string, unknown> }).__bcDebug ?? {}), spadesView: () => ctl.view(), spadesAct: (a: SAction) => ctl.act(a) };
  return { el: root, destroy() { window.clearTimeout(endTimer); window.clearTimeout(showTimer); ro.disconnect(); off(); ctl.destroy(); jester.destroy(); env.destroy(); } };
}
