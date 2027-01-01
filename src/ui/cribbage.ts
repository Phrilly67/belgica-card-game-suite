// Cribbage table: 2 to 4 players (4 = partnerships). Discard to the crib, peg to 31, then the show.
import { Card, RANK_LABEL, SUIT_SYMBOL } from '../core/cards';
import { faceUrl } from '../decks/registry';
import { Level } from '../games/cribbage/ai';
import { cribbageAdapter } from '../games/cribbage/adapter';
import { CAction, CView, TARGET, discardCount, teamCount, teamOf } from '../games/cribbage/engine';
import { cribValue } from '../games/cribbage/score';
import { preloadCrowd, sfx } from './audio';
import { FAN_DROP, fanAt } from './fan';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { exitButton, gameTitle, musicButton, rulesButton } from './exit';
import { Nav } from './nav';
import { drawFan, seatFan } from './oppfan';
import { OnlineParams, openSeated } from './seated';
import { ruleBox } from './rulebox';
import { settings } from './settings';
import { SpriteLayer } from './sprites';
import { mutateStats } from './stats';

const SAVE = 'bc.cribbage.v1';
export interface CribbageParams { n?: 2 | 3 | 4; target?: number; level?: Level; resume?: boolean; online?: OnlineParams & { level?: Level } }
interface Saved { state: { n: 2 | 3 | 4; winner: number | null }; level: Level; target: number }
const readSaved = (): Saved | null => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return o?.state ? o : null; } catch { return null; } };
export const hasSavedCribbage = (): boolean => { const o = readSaved(); return !!o && o.state.winner === null; };
const LEVELS: { id: Level; label: string }[] = [{ id: 'easy', label: 'Easy' }, { id: 'medium', label: 'Medium' }, { id: 'hard', label: 'Hard' }];

export function seg<T extends string | number>(vals: { v: T; t: string }[], cur: T, set: (v: T) => void, redraw: () => void): HTMLElement {
  return h('div', { class: 'seg' }, ...vals.map((x) => h('button', { class: x.v === cur ? 'on' : '', onclick: () => { set(x.v); redraw(); } }, x.t)));
}

export function mountCribbageSetup(nav: Nav): Screen {
  const root = h('section', { class: 'screen' }); const env = new Environment(root, true);
  let n: 2 | 3 | 4 = 2, target = 121; let level: Level = 'medium';
  const body = h('div', { class: 'page scroll' });
  const draw = (): void => {
    body.replaceChildren(
      h('h1', { class: 'logo', style: 'font-size:34px' }, 'Cribbage'),
      h('p', { class: 'muted' }, n === 4 ? 'Two partnerships of two: you and Tante Martine against the others.' : n === 3 ? 'Three players, every one for themselves.' : 'The classic duel: discard two to the crib, peg, and count.'),
      h('div', { class: 'eyebrow' }, 'Players'), seg([2, 3, 4].map((v) => ({ v: v as 2 | 3 | 4, t: String(v) })), n, (v) => { n = v; }, draw),
      h('div', { class: 'eyebrow' }, 'Game to'), seg([{ v: 121, t: '121' }, { v: 61, t: '61 · short' }], target, (v) => { target = v; }, draw),
      h('div', { class: 'eyebrow' }, 'Computer players'), seg(LEVELS.map((l) => ({ v: l.id, t: l.label })), level, (v) => { level = v; }, draw),
      h('div', { class: 'stack', style: 'margin-top:14px' }, h('button', { class: 'btn primary big', onclick: () => nav.go('cribbage', { n, target, level }) }, 'Deal')));
  };
  draw();
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Cribbage')), musicButton(), rulesButton('cribbage')), body);
  return { el: root, destroy: () => env.destroy() };
}

const miniCard = (c: Card): HTMLElement => h('img', { class: 'minicard', src: faceUrl(settings().deck, c.id), alt: RANK_LABEL[c.rank] + SUIT_SYMBOL[c.suit], draggable: 'false' });

export function mountCribbage(nav: Nav, params: CribbageParams = {}): Screen {
  const root = h('section', { class: 'screen' }); const env = new Environment(root, true); const jester = new Jester(root);
  const saved = params.resume ? readSaved() : null;
  const n = (params.online?.host ? Math.max(2, Math.min(4, params.online.host.seats.length)) : saved?.state.n ?? params.n ?? 2) as 2 | 3 | 4;
  const level = params.online?.level ?? saved?.level ?? params.level ?? 'medium';
  const target = saved?.target ?? params.target ?? TARGET;
  const ctl = openSeated(cribbageAdapter(n, level), { online: params.online, resume: !!saved, target, saveKey: SAVE, extra: { level } });

  const oppEl = h('div', { class: 'popps' }); const scoreEl = h('div', { class: 'cribscore' }); const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' }); const countLbl = h('div', { class: 'pilelbl big' }); const cribLbl = h('div', { class: 'pilelbl' });
  const board = h('div', { class: 'board' }, layerEl, countLbl, cribLbl); const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const playBtn = h('button', { class: 'btn primary', onclick: () => commit() }, 'Play');
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Cribbage'), h('div', { class: 'stats' }, info)), musicButton(), rulesButton('cribbage'), exitButton(nav, SAVE, params.online?.guest ? 'guest' : params.online?.host ? 'host' : 'solo')),
    scoreEl, oppEl, banner, board, h('div', { class: 'toolbar' }, playBtn));

  let L = { cw: 60, ch: 84, m: 8, W: 0, H: 0 }; let selected: string[] = []; let lastDeal = -1; let endShown = false; let endTimer = 0; let toCrib: string[] = []; let cribTimer = 0; let lastEvtKey = ''; let evtText = ''; let evtTimer = 0;
  const nm = (s: number): string => (s === ctl.me ? 'You' : ctl.names()[s] || `Seat ${s + 1}`);
  const teamName = (t: number, v: CView): string => (v.n === 4 ? (t === v.team ? 'Us' : 'Them') : nm(t));
  const layout = (): void => { const W = board.clientWidth, H = board.clientHeight; if (!W) return; const cw = Math.round(Math.max(44, Math.min(78, W * 0.16, (H * (W > H * 1.6 ? 0.34 : 0.2)) / 1.4))); L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H }; layer.setSize(L.cw, L.ch); };
  const say = (msg: string): void => { sfx.error(); ruleBox(root, msg); banner.textContent = msg; window.setTimeout(render, 2200); };
  const act = (a: CAction): void => { const e = ctl.act(a); if (e) say(e); };
  const spots = (count: number): number[] => (count === 1 ? [2] : count === 2 ? [1, 3] : [1, 2, 3]);

  function commit(): void {
    const v = ctl.view(); if (!v) return;
    if (v.phase === 'discard') { const need = discardCount(v.n); if (v.discarded[ctl.me]) return; if (selected.length !== need) return say(`Choose ${need} card${need > 1 ? 's' : ''} for the crib`); const ids = selected.slice(); selected = []; sfx.deal(); toCrib = ids; act({ type: 'discard', ids }); render(); return; }
    if (v.phase === 'peg' && v.turn === ctl.me) { if (selected.length !== 1) return say('Select one card to play'); const id = selected[0]; selected = []; sfx.place(); act({ type: 'play', id }); }
  }

  function render(): void {
    const v = ctl.view(); if (!L.W) layout();
    if (!v || !L.W) { banner.textContent = 'Waiting for the host…'; return; }
    const fresh = v.deal !== lastDeal;
    if (fresh) { lastDeal = v.deal; endShown = false; selected = []; layer.clear(); lastEvtKey = ''; evtText = ''; root.querySelector('.endpanel')?.remove(); window.clearTimeout(endTimer); }
    const { cw, ch, m, W, H } = L; const mine = ctl.me; const myTurn = v.phase === 'peg' && v.turn === mine;
    info.textContent = `Deal ${v.deal} · ${nm(v.dealer)} deal${v.dealer === mine ? '' : 's'}`;
    const teams = teamCount(v.n);
    scoreEl.replaceChildren(...[...Array(teams).keys()].map((t) => h('div', { class: `srow${t === v.team ? ' me' : ''}` }, h('span', { class: 'sn' }, teamName(t, v)), h('div', { class: 'track' }, h('i', { style: `width:${Math.min(100, (v.scores[t] / v.target) * 100)}%` }), h('b', { style: `left:calc(${Math.min(100, (v.scores[t] / v.target) * 100)}% - 6px)` })), h('span', { class: 'sv' }, String(v.scores[t])))));
    const others = [...Array(v.n).keys()].map((i) => (mine + 1 + i) % v.n).filter((s) => s !== mine);
    oppEl.replaceChildren(...others.map((p) => h('div', { class: `popp${v.turn === p && v.phase === 'peg' ? ' turn' : ''}` }, h('b', {}, nm(p)), h('span', {}, v.phase === 'discard' ? (v.discarded[p] ? 'in the crib ✓' : 'choosing…') : `${v.handCounts[p]} card${v.handCounts[p] === 1 ? '' : 's'}`), v.n === 4 && (p + 2) % 4 === mine ? h('i', {}, 'partner') : null)));
    const keep = new Set<string>();
    const put = (id: string, art: string, x: number, y: number, z: number, up: boolean, s = 1, ex: { rot?: number; from?: { x: number; y: number; up?: boolean }; delay?: number } = {}): void => {
      keep.add(id); layer.place(id, { x: x - (cw * (1 - s)) / 2, y: y - (ch * (1 - s)) / 2, z, up, scale: s, rot: ex.rot, from: ex.from && { x: ex.from.x - (cw * (1 - s)) / 2, y: ex.from.y - (ch * (1 - s)) / 2, up: ex.from.up }, delay: ex.delay }, art);
    };
    // the other hands, face down
    const sp = spots(others.length);
    others.forEach((p, i) => drawFan(layer, keep, `opp-${p}`, v.handCounts[p], seatFan(sp[i], L), L, { x: W / 2 - cw / 2, y: -ch }, fresh ? 30 : 0));
    // crib and starter
    const cribY = Math.max(ch * 0.55, H * 0.13), cs = 0.72;
    const cx = W / 2 - cw * cs - m;
    const crib = v.phase === 'discard' ? v.discarded.filter(Boolean).length * discardCount(v.n) + (v.n === 3 ? 1 : 0) : 4;
    // my discards slide face-down onto the crib
    if (fresh) toCrib = [];
    toCrib.forEach((id, k) => put(id, id, cx + (Math.min(4, crib) - 1) * 3, cribY - (Math.min(4, crib) - 1) * 2, 45 + k, false, cs));
    if (toCrib.length && v.phase !== 'discard' && !cribTimer) cribTimer = window.setTimeout(() => { toCrib = []; cribTimer = 0; render(); }, 900);
    for (let k = 0; k < Math.min(4, crib); k++) put(`crib-${k}`, '', cx + k * 3, cribY - k * 2, 30 + k, false, cs);
    cribLbl.textContent = `Crib · ${nm(v.dealer).split(" ")[0]}`; cribLbl.style.left = `${cx - 20}px`; cribLbl.style.top = `${cribY + ch * cs + 2}px`; cribLbl.style.width = `${cw * cs + 40}px`; cribLbl.style.whiteSpace = "nowrap";
    if (v.starter) put(v.starter.id, v.starter.id, W / 2 + m, cribY, 34, true, cs, { from: !layer.has(v.starter.id) ? { x: cx, y: cribY, up: false } : undefined });
    // the run of cards being pegged
    const st = v.stack.map((p) => p.card), sy = cribY + ch * cs + 46, stp = Math.min(cw * 0.55, (W - 2 * m - cw) / Math.max(1, st.length - 1));
    const sx0 = (W - (cw + stp * Math.max(0, st.length - 1))) / 2;
    st.forEach((c, i) => put(c.id, c.id, sx0 + i * stp, sy, 60 + i, true, 1, { from: !layer.has(c.id) ? { x: W / 2 - cw / 2, y: v.stack[i].seat === mine ? H : -ch, up: true } : undefined }));
    countLbl.textContent = v.phase === 'peg' ? `Count ${v.count}` : ''; countLbl.style.left = '0'; countLbl.style.width = `${W}px`; countLbl.style.top = `${sy - 24}px`;
    // my hand
    const cnt = v.hand.length, step = cnt > 1 ? Math.min(cw * 0.7, (W - 2 * m - cw * 1.2) / (cnt - 1)) : 0, x0 = Math.round((W - (cw + step * (cnt - 1))) / 2), handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    v.hand.forEach((c, i) => {
      const sel = selected.includes(c.id), fp = fanAt(i, cnt, ch);
      put(c.id, c.id, x0 + i * step, handY + fp.dy - (sel ? lift : 0), 100 + i, true, 1, { rot: fp.rot, from: fresh || !layer.has(c.id) ? { x: W / 2, y: -ch, up: false } : undefined, delay: fresh ? i * 45 : 0 });
      const el = layer.el(c.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', v.phase === 'peg' && v.count + cribValue(c) > 31);
    });
    layer.prune(keep);
    const last = v.events[v.events.length - 1]; const key = last ? `${v.events.length}:${last.seat}:${last.text}:${last.pts}` : '';
    if (key && key !== lastEvtKey && v.phase !== 'discard') { lastEvtKey = key; evtText = `${nm(last.seat)}: ${last.text} +${last.pts}`; if (last.pts >= 2) sfx.select(); window.clearTimeout(evtTimer); evtTimer = window.setTimeout(() => { evtText = ''; render(); }, 2600); }
    const err = ctl.error();
    if (err) banner.textContent = err;
    else if (v.phase === 'discard') banner.textContent = v.discarded[mine] ? 'Waiting for the others…' : `Choose ${discardCount(v.n)} card${discardCount(v.n) > 1 ? 's' : ''} for ${v.dealer === mine || (v.n === 4 && (v.dealer + 2) % 4 === mine) ? 'your' : 'their'} crib (${selected.length}/${discardCount(v.n)})`;
    else if (v.phase === 'peg') banner.textContent = evtText || (myTurn ? (v.stack.length ? 'Your play · keep the count at 31 or under' : 'You lead') : `${nm(v.turn)} is playing…`);
    else banner.textContent = evtText;
    banner.className = `banner${myTurn || (v.phase === 'discard' && !v.discarded[mine]) ? ' me' : ''}`;
    (playBtn as HTMLButtonElement).textContent = v.phase === 'discard' ? `To crib ${selected.length}/${discardCount(v.n)}` : 'Play card';
    playBtn.toggleAttribute('disabled', v.phase === 'discard' ? v.discarded[mine] || selected.length !== discardCount(v.n) : !(myTurn && selected.length === 1));
    playBtn.style.visibility = v.phase === 'show' || v.phase === 'ended' ? 'hidden' : '';
    if ((v.phase === 'show' || v.phase === 'ended') && !endShown) { endShown = true; endTimer = window.setTimeout(showEnd, settings().reduceMotion ? 100 : 1300); }
  }

  function showEnd(): void {
    const v = ctl.view(); if (!v) return; const over = v.winner !== null; const won = v.winner === v.team;
    if (over) mutateStats((s) => { s.cribbage ??= { matches: 0, matchesWon: 0 }; s.cribbage.matches++; if (won) s.cribbage.matchesWon++; });
    if (over ? won : false) { sfx.win(); sfx.cheer(); celebrate(root); } else if (over) sfx.cheerOther();
    const rows = (v.show ?? []).map((e) => h('div', { class: 'showrow' }, h('div', { class: 'who' }, h('b', {}, e.what === 'crib' ? `Crib (${nm(e.seat)})` : nm(e.seat)), h('span', {}, `+${e.score.total}`)),
      h('div', { class: 'body' }, h('div', { class: 'cards' }, ...e.cards.map(miniCard), v.starter ? h('i', {}, '+') : null, v.starter ? miniCard(v.starter) : null),
      h('small', {}, [e.score.fifteens && `15s ${e.score.fifteens}`, e.score.pairs && `pairs ${e.score.pairs}`, e.score.runs && `runs ${e.score.runs}`, e.score.flush && `flush ${e.score.flush}`, e.score.nobs && 'nobs 1'].filter(Boolean).join(' · ') || 'nothing'))));
    const ov = h('div', { class: 'overlay endpanel' }, h('div', { class: 'panel scroll show' },
      h('div', { class: 'eyebrow' }, `Deal ${v.deal}`),
      h('h2', {}, over ? (won ? (v.n === 4 ? 'Your side wins!' : 'You win!') : `${teamName(v.winner!, v)} win${v.n === 4 ? '' : 's'}`) : 'The show'),
      ...rows,
      h('div', { class: 'srow tot' }, ...[...Array(teamCount(v.n)).keys()].map((t) => h('span', {}, `${teamName(t, v)} ${v.scores[t]}`))),
      ctl.isHost ? null : h('p', { class: 'muted' }, 'Waiting for the host to deal…'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'), ctl.isHost ? h('button', { class: 'btn primary', onclick: () => { ov.remove(); ctl.next(); } }, over ? 'New match' : 'Next deal') : null)));
    root.append(ov);
  }

  layerEl.addEventListener('pointerdown', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id; const v = ctl.view(); if (!v || !id || !v.hand.some((c) => c.id === id)) return;
    if (v.phase === 'discard') { if (v.discarded[ctl.me]) return; const need = discardCount(v.n); selected = selected.includes(id) ? selected.filter((x) => x !== id) : selected.length < need ? [...selected, id] : [...selected.slice(1), id]; }
    else if (v.phase === 'peg' && v.turn === ctl.me) selected = selected.includes(id) ? [] : [id];
    else return;
    sfx.select(); render();
  });
  preloadCrowd(); const off = ctl.onChange(render); const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); render(); });
  (window as unknown as { __bcDebug: Record<string, unknown> }).__bcDebug = { ...((window as unknown as { __bcDebug?: Record<string, unknown> }).__bcDebug ?? {}), cribbageView: () => ctl.view(), cribbageAct: (a: CAction) => ctl.act(a) };
  void teamOf;
  return { el: root, destroy() { window.clearTimeout(endTimer); window.clearTimeout(evtTimer); ro.disconnect(); off(); ctl.destroy(); jester.destroy(); env.destroy(); } };
}
