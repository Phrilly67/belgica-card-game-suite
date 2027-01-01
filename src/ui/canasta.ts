// Canasta table: 2 players, or 4 in partnerships. Select cards in your hand, then Meld, Take pile or Discard.
// Tapping one of your team's melds adds the selected cards to it. Solo, or at a family table via the shared lobby.
import { RANK_LABEL } from '../core/cards';
import { aiAction as _u, Level } from '../games/canasta/ai';
import { canastaAdapter } from '../games/canasta/adapter';
import { CAction, CCard, CView, Plan, TARGET, canastaCount, canastasNeeded, isWild } from '../games/canasta/engine';
import { preloadCrowd, sfx } from './audio';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { exitButton, gameTitle, musicButton, rulesButton } from './exit';
import { Nav } from './nav';
import { OnlineParams, openSeated } from './seated';
import { ruleBox } from './rulebox';
import { settings } from './settings';
import { SpriteLayer } from './sprites';
import { mutateStats } from './stats';

void _u;
const SAVE = 'bc.canasta.v1';
export interface CanastaParams { n?: 2 | 4; level?: Level; resume?: boolean; online?: OnlineParams & { n?: 2 | 4; level?: Level } }
interface Saved { state: { n: 2 | 4; matchWinner: number | null }; level: Level; target: number }
const readSaved = (): Saved | null => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return o?.state ? o : null; } catch { return null; } };
export const hasSavedCanasta = (): boolean => { const o = readSaved(); return !!o && o.state.matchWinner === null; };
const LEVELS: { id: Level; label: string }[] = [{ id: 'easy', label: 'Easy' }, { id: 'medium', label: 'Medium' }, { id: 'hard', label: 'Hard' }];

/** Turn selected cards into meld plans. `force` = the rank the wilds and naturals must join (taking the pile / adding to a meld). */
export function buildPlans(cards: CCard[], have: number[], force?: number): Plan[] | string {
  const nats = new Map<number, string[]>(); const wilds: string[] = [];
  for (const c of cards) { if (isWild(c)) wilds.push(c.uid); else nats.set(c.rank, [...(nats.get(c.rank) ?? []), c.uid]); }
  if (force !== undefined) { if (!nats.has(force)) nats.set(force, []); }
  if (!nats.size) return 'Select a natural card together with the wild cards';
  const plans = [...nats.entries()].map(([rank, uids]) => ({ rank, uids: uids.slice() }));
  const need = (p: Plan): number => (have.includes(p.rank) ? 0 : Math.max(0, 3 - p.uids.length));
  const w = wilds.slice();
  for (const p of [...plans].sort((a, b) => a.uids.length - b.uids.length)) { if (p === plans.find((x) => x.rank === force) || force === undefined) while (need(p) > 0 && w.length) p.uids.push(w.pop()!); }
  if (w.length) { const tgt = plans.find((p) => p.rank === force) ?? [...plans].sort((a, b) => b.uids.length - a.uids.length)[0]; tgt.uids.push(...w); }
  return plans;
}

export function mountCanastaSetup(nav: Nav): Screen {
  const root = h('section', { class: 'screen' }); const env = new Environment(root, true);
  let n: 2 | 4 = 4; let level: Level = 'medium';
  const body = h('div', { class: 'page scroll' });
  const seg = <T extends string | number>(vals: { v: T; t: string }[], cur: T, set: (v: T) => void): HTMLElement =>
    h('div', { class: 'seg' }, ...vals.map((x) => h('button', { class: x.v === cur ? 'on' : '', onclick: () => { set(x.v); draw(); } }, x.t)));
  const draw = (): void => {
    body.replaceChildren(
      h('h1', { class: 'logo', style: 'font-size:34px' }, 'Canasta'),
      h('p', { class: 'muted' }, n === 4 ? 'Partnerships of two: you and Tante Martine against the others. First side to 5,000 wins.' : 'The two-player game: a bigger hand, two cards per draw and two canastas to go out.'),
      h('div', { class: 'eyebrow' }, 'Players'), seg([{ v: 4 as 2 | 4, t: '4 · partners' }, { v: 2 as 2 | 4, t: '2 · duel' }], n, (v) => { n = v; }),
      h('div', { class: 'eyebrow' }, 'Computer players'), seg(LEVELS.map((l) => ({ v: l.id, t: l.label })), level, (v) => { level = v; }),
      h('div', { class: 'stack', style: 'margin-top:14px' }, h('button', { class: 'btn primary big', onclick: () => nav.go('canasta', { n, level }) }, 'Deal')));
  };
  draw();
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Canasta')), musicButton(), rulesButton('canasta')), body);
  return { el: root, destroy: () => env.destroy() };
}

export function mountCanasta(nav: Nav, params: CanastaParams = {}): Screen {
  const root = h('section', { class: 'screen' }); const env = new Environment(root, true); const jester = new Jester(root);
  const saved = params.resume ? readSaved() : null;
  const n = (params.online?.host ? (params.online.host.seats.length === 2 ? 2 : 4) : saved?.state.n ?? params.n ?? 4) as 2 | 4;
  const level = params.online?.level ?? saved?.level ?? params.level ?? 'medium';
  const ctl = openSeated(canastaAdapter(n, level), { online: params.online, resume: !!saved, target: TARGET, saveKey: SAVE, extra: { level } });

  const oppEl = h('div', { class: 'popps' }); const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' }); const stockLbl = h('div', { class: 'pilelbl' }); const pileLbl = h('div', { class: 'pilelbl' });
  const board = h('div', { class: 'board' }, layerEl, stockLbl, pileLbl); const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const bDraw = h('button', { class: 'btn', onclick: () => draw() }, 'Draw');
  const bTake = h('button', { class: 'btn', onclick: () => take() }, 'Take pile');
  const bMeld = h('button', { class: 'btn', onclick: () => meld() }, 'Meld');
  const bDisc = h('button', { class: 'btn primary', onclick: () => discard() }, 'Discard');
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Canasta'), h('div', { class: 'stats' }, info)), musicButton(), rulesButton('canasta'), exitButton(nav, SAVE, params.online?.guest ? 'guest' : params.online?.host ? 'host' : 'solo')),
    oppEl, banner, board, h('div', { class: 'toolbar' }, bDraw, bTake, bMeld, bDisc));

  let L = { cw: 60, ch: 84, m: 8, W: 0, H: 0 };
  let selected: string[] = []; let lastRound = -1; let endShown = false; let endTimer = 0;
  const nm = (seat: number): string => (seat === ctl.me ? 'You' : ctl.names()[seat] || `Seat ${seat + 1}`);
  const sel = (v: CView): CCard[] => v.hand.filter((c) => selected.includes(c.uid));

  function layout(): void {
    const W = board.clientWidth, H = board.clientHeight; if (!W) return;
    const cw = Math.round(Math.max(36, Math.min(72, W * 0.16, (H * (W > H * 1.6 ? 0.32 : 0.2)) / 1.4)));
    L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H }; layer.setSize(L.cw, L.ch);
  }
  function say(msg: string): void { sfx.error(); ruleBox(root, msg); banner.textContent = msg; window.setTimeout(render, 2200); }
  const act = (a: CAction): boolean => { const e = ctl.act(a); if (e) { say(e); return false; } return true; };
  function draw(): void { const v = ctl.view(); if (!v || v.turn !== ctl.me || v.phase !== 'draw') return; selected = []; sfx.deal(); act({ type: 'draw' }); }
  function take(): void {
    const v = ctl.view(); if (!v || v.turn !== ctl.me || v.phase !== 'draw') return;
    const top = v.pile[v.pile.length - 1]; if (!top) return say('The discard pile is empty');
    const plans = buildPlans(sel(v), v.melds[v.team].map((m) => m.rank), top.rank);
    if (typeof plans === 'string') return say(plans);
    selected = []; sfx.place(); act({ type: 'pickup', plans });
  }
  function meld(): void {
    const v = ctl.view(); if (!v || v.turn !== ctl.me || v.phase !== 'play') return;
    if (!selected.length) return say('Select the cards to meld first');
    const plans = buildPlans(sel(v), v.melds[v.team].map((m) => m.rank));
    if (typeof plans === 'string') return say(plans);
    selected = []; sfx.place(); act({ type: 'meld', plans });
  }
  function addTo(rank: number): void {
    const v = ctl.view(); if (!v || v.turn !== ctl.me || v.phase !== 'play' || !selected.length) return;
    const plans = buildPlans(sel(v), v.melds[v.team].map((m) => m.rank), rank);
    if (typeof plans === 'string') return say(plans);
    selected = []; sfx.place(); act({ type: 'meld', plans });
  }
  function discard(): void {
    const v = ctl.view(); if (!v || v.turn !== ctl.me || v.phase !== 'play') return;
    if (selected.length !== 1) return say('Select exactly one card to discard');
    const uid = selected[0]; selected = []; sfx.place(); act({ type: 'discard', uid });
  }

  function render(): void {
    const v = ctl.view(); if (!L.W) layout();
    if (!v || !L.W) { banner.textContent = 'Waiting for the host…'; return; }
    const fresh = v.round !== lastRound;
    if (fresh) { lastRound = v.round; endShown = false; selected = []; layer.clear(); root.querySelector('.endpanel')?.remove(); window.clearTimeout(endTimer); }
    selected = selected.filter((u) => v.hand.some((c) => c.uid === u));
    const { cw, ch, m, W, H } = L; const t = v.team; const myTurn = v.turn === ctl.me && v.phase !== 'ended';
    const oppTeams = [...Array(2).keys()].filter((x) => x !== t);
    info.textContent = `Hand ${v.round} · us ${v.scores[t]} · them ${v.scores[oppTeams[0]]}`;
    const others = [...Array(v.n).keys()].filter((s) => s !== ctl.me);
    oppEl.replaceChildren(...others.map((p) => h('div', { class: `popp${v.turn === p && v.phase !== 'ended' ? ' turn' : ''}` }, h('b', {}, nm(p)), h('span', {}, `${v.handCounts[p]} cards`), v.n === 4 && (p + 2) % 4 === ctl.me ? h('i', {}, 'partner') : null)));
    const keep = new Set<string>();
    const put = (id: string, art: string, x: number, y: number, z: number, up: boolean, s = 1, ex: { rot?: number; from?: { x: number; y: number; up?: boolean }; delay?: number } = {}): void => {
      keep.add(id); layer.place(id, { x: x - (cw * (1 - s)) / 2, y: y - (ch * (1 - s)) / 2, z, up, scale: s, rot: ex.rot, from: ex.from && { x: ex.from.x - (cw * (1 - s)) / 2, y: ex.from.y - (ch * (1 - s)) / 2, up: ex.from.up }, delay: ex.delay }, art);
    };
    // melds: top strip = the other side, middle strip = ours
    const meldRow = (team: number, y0: number, s: number, z0: number, xs = m, xmax = W - m): number => {
      const cs = cw * s, st = cs * 0.34, gap = cs * 0.35, rowH = ch * s + 3; let x = xs, y = y0, rows = 1;
      const groups: { key: string; cards: CCard[]; rank: number }[] = [];
      if (v.red3[team].length) groups.push({ key: 'r3', cards: v.red3[team], rank: -1 });
      v.melds[team].forEach((ml) => groups.push({ key: `m${ml.rank}`, cards: ml.cards, rank: ml.rank }));
      for (const g of groups) {
        const w = cs + st * (g.cards.length - 1);
        if (x + w > xmax && x > xs) { x = xs; y += rowH; rows++; }
        g.cards.forEach((c, i) => put(c.uid, c.id, x + i * st, y, z0 + i, true, s, { from: !layer.has(c.uid) ? { x: W / 2, y: H / 2, up: true } : undefined }));
        if (g.rank > 0 && g.cards.length >= 7) { const nat = g.cards.every((c) => !isWild(c)); const el = layer.el(g.cards[g.cards.length - 1].uid); el?.classList.toggle('canasta-nat', nat); el?.classList.toggle('canasta-mix', !nat); }
        x += w + gap;
      }
      return rows * rowH;
    };
    const oppH = meldRow(oppTeams[0], m * 0.5, 0.4, 20);
    // stock and discard pile
    const wide = W > H * 1.6, ss = wide ? 0.9 : 0.78, sw = cw * ss;
    const sy = wide ? oppH + m : Math.max(oppH + m, H * 0.2);
    const sx = wide ? m + 2 : W / 2 - sw - m * 2;
    for (let i = 0; i < Math.min(3, Math.ceil(v.stockCount / 10)); i++) put(`stk${i}`, '', sx + i * 1.5, sy - i * 1.5, 50 + i, false, ss);
    stockLbl.textContent = `${v.stockCount}`; stockLbl.style.left = `${sx}px`; stockLbl.style.top = `${sy + ch * ss + 1}px`; stockLbl.style.width = `${sw}px`;
    const px = wide ? sx + sw + m * 2 : W / 2 + m * 2, pv = v.pile.slice(-3);
    pv.forEach((c, i) => put(c.uid, c.id, px + (i - pv.length + 1) * cw * 0.14, sy, 60 + i, true, ss, { from: !fresh && !layer.has(c.uid) ? { x: W / 2 - cw / 2, y: -ch, up: false } : undefined })); // an opponent's discard slides in from their side
    pileLbl.textContent = v.pile.length ? `${v.pile.length}${v.frozen ? ' · frozen' : ''}` : 'empty'; pileLbl.style.left = `${px}px`; pileLbl.style.top = `${sy + ch * ss + 1}px`; pileLbl.style.width = `${sw}px`; pileLbl.classList.toggle('frozen', v.frozen);
    if (wide) meldRow(t, sy, 0.56, 120, px + sw + cw * 0.6 + m * 2); else meldRow(t, sy + ch * ss + 20, 0.56, 120);
    // my hand: one fan row, or two rows when there are many cards
    const cnt = v.hand.length, one = cnt <= 14 || (W - 2 * m - cw) / Math.max(1, cnt - 1) >= cw * 0.42, perRow = one ? cnt : Math.ceil(cnt / 2), rows = one ? 1 : 2;
    const step = perRow > 1 ? Math.min(cw * 0.68, (W - 2 * m - cw) / (perRow - 1)) : 0, rowStep = ch * 0.5, lift = ch * 0.3;
    const handBase = H - ch - m * 0.5 - (rows - 1) * rowStep;
    v.hand.forEach((c, i) => {
      const r = Math.floor(i / perRow), k = i % perRow, rc = r === 0 ? perRow : cnt - perRow;
      const x0 = (W - (cw + step * (rc - 1))) / 2; const s = selected.includes(c.uid);
      put(c.uid, c.id, x0 + k * step, handBase + r * rowStep - (s ? lift : 0), 200 + r * 40 + k, true, 1, { from: fresh || !layer.has(c.uid) ? { x: W / 2, y: -ch, up: false } : undefined, delay: fresh ? i * 25 : 0 });
      layer.el(c.uid)?.classList.toggle('sel', s);
    });
    layer.prune(keep);
    const err = ctl.error();
    if (err) banner.textContent = err;
    else if (v.phase === 'ended') banner.textContent = '';
    else if (myTurn) banner.textContent = v.phase === 'draw' ? `Draw ${v.n === 2 ? '2 cards' : 'a card'}, or select cards to take the pile` : selected.length ? 'Meld, add to a meld, or discard one' : 'Select cards to meld, or one to discard';
    else banner.textContent = `${nm(v.turn)} is playing…`;
    banner.className = `banner${myTurn ? ' me' : ''}`;
    const dph = myTurn && v.phase === 'draw', pph = myTurn && v.phase === 'play';
    bDraw.toggleAttribute('disabled', !dph); bTake.toggleAttribute('disabled', !(dph && v.pile.length > 0 && selected.length > 0));
    bMeld.toggleAttribute('disabled', !(pph && selected.length > 0)); bDisc.toggleAttribute('disabled', !(pph && selected.length === 1));
    bTake.style.display = dph ? '' : 'none'; bDraw.style.display = dph ? '' : 'none'; bMeld.style.display = pph ? '' : 'none'; bDisc.style.display = pph ? '' : 'none';
    if (!myTurn && v.phase !== 'ended') { for (const b of [bDraw, bTake]) b.style.display = ''; bMeld.style.display = ''; bDisc.style.display = ''; }
    if (v.phase === 'ended' && !endShown) { endShown = true; endTimer = window.setTimeout(showEnd, settings().reduceMotion ? 100 : 900); }
  }

  function showEnd(): void {
    const v = ctl.view(); if (!v || !v.result) return; const t = v.team; const over = v.matchWinner !== null; const won = v.matchWinner === t;
    const hw = v.result.reduce((b, r) => (r.total > b.total ? r : b), v.result[0]).team === t;
    mutateStats((s) => { s.canasta ??= { hands: 0, handsWon: 0, matchesWon: 0 }; s.canasta.hands++; if (hw) s.canasta.handsWon++; if (over && won) s.canasta.matchesWon++; });
    if (over ? won : hw) { sfx.win(); sfx.cheer(); celebrate(root); } else sfx.cheerOther();
    type R = NonNullable<CView['result']>[number];
    const rows: [string, (r: R) => number][] = [['Melds', (r) => r.meldPts], ['Canastas', (r) => r.canasta], ['Red 3s', (r) => r.red3], ['Going out', (r) => r.out], ['Cards left', (r) => -r.hand], ['Hand total', (r) => r.total]];
    const me = v.result.find((r) => r.team === t)!, them = v.result.find((r) => r.team !== t)!;
    const ov = h('div', { class: 'overlay endpanel' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, `Hand ${v.round}${v.endReason ? ' · ' + v.endReason : ''}`),
      h('h2', {}, over ? (won ? 'You win the match!' : 'They win the match') : hw ? 'You won the hand!' : 'They won the hand'),
      h('table', {}, h('tr', {}, h('td', {}, ''), h('td', {}, 'Us'), h('td', {}, 'Them')), ...rows.map(([l, f]) => h('tr', {}, h('td', {}, l), h('td', {}, String(f(me))), h('td', {}, String(f(them))))),
        h('tr', {}, h('td', {}, 'Match score'), h('td', {}, String(v.scores[t])), h('td', {}, String(v.scores[them.team])))),
      ctl.isHost ? null : h('p', { class: 'muted' }, 'Waiting for the host to deal the next hand…'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'), ctl.isHost ? h('button', { class: 'btn primary', onclick: () => { ov.remove(); ctl.next(); } }, over ? 'New match' : 'Next hand') : null)));
    root.append(ov);
  }

  layerEl.addEventListener('pointerdown', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id; const v = ctl.view(); if (!v || !id) return;
    if (id.startsWith('stk')) return draw();
    if (v.hand.some((c) => c.uid === id)) { if (v.turn !== ctl.me) return; selected = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]; sfx.select(); render(); return; }
    const top = v.pile[v.pile.length - 1]; if (top && id === top.uid && v.phase === 'draw' && v.turn === ctl.me) return take();
    const ml = v.melds[v.team].find((x) => x.cards.some((c) => c.uid === id)); if (ml) addTo(ml.rank);
  });

  preloadCrowd(); const off = ctl.onChange(() => { sfx.select(); render(); }); const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); render(); });
  (window as unknown as { __bcDebug: Record<string, unknown> }).__bcDebug = { ...((window as unknown as { __bcDebug?: Record<string, unknown> }).__bcDebug ?? {}), canastaView: () => ctl.view(), canastaAct: (a: CAction) => ctl.act(a) };
  void RANK_LABEL; void canastaCount; void canastasNeeded;
  return { el: root, destroy() { window.clearTimeout(endTimer); ro.disconnect(); off(); ctl.destroy(); jester.destroy(); env.destroy(); } };
}
