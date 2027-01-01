// President table (3–7 players). You are always at the bottom; the others are shown as chips with their card counts,
// status (passed / out) and, after the first round, their title. Solo, or at a family table via the shared lobby.
import { RANK_LABEL, SUIT_SYMBOL } from '../core/cards';
import { aiAction as _unused, Level } from '../games/president/ai';
import { presidentAdapter } from '../games/president/adapter';
import { PAction, PView, canPass, legalSets, prank, titles } from '../games/president/engine';
import { preloadCrowd, sfx } from './audio';
import { FAN_DROP, fanAt } from './fan';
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

void _unused;
const SAVE = 'bc.president.v1';
export interface PresidentParams { n?: number; rounds?: number; level?: Level; resume?: boolean; online?: OnlineParams & { n?: number; level?: Level } }
interface Saved { state: { n: number }; level: Level; target: number }
const readSaved = (): Saved | null => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return o?.state ? o : null; } catch { return null; } };
export const hasSavedPresident = (): boolean => { const o = readSaved(); return !!o && (o.state as unknown as { matchWinners: unknown }).matchWinners === null; };
const LEVELS: { id: Level; label: string }[] = [{ id: 'easy', label: 'Easy' }, { id: 'medium', label: 'Medium' }, { id: 'hard', label: 'Hard' }];
const label = (c: { rank: number; suit: string }): string => RANK_LABEL[c.rank] + SUIT_SYMBOL[c.suit as 'S'];

export function mountPresidentSetup(nav: Nav): Screen {
  const root = h('section', { class: 'screen' }); const env = new Environment(root, true);
  let n = 5, rounds = 5; let level: Level = 'medium';
  const body = h('div', { class: 'page scroll' });
  const seg = <T extends string | number>(vals: { v: T; t: string }[], cur: T, set: (v: T) => void): HTMLElement =>
    h('div', { class: 'seg' }, ...vals.map((x) => h('button', { class: x.v === cur ? 'on' : '', onclick: () => { set(x.v); draw(); } }, x.t)));
  const draw = (): void => {
    body.replaceChildren(
      h('h1', { class: 'logo', style: 'font-size:34px' }, 'President'),
      h('p', { class: 'muted' }, 'Climb to the top: get rid of your cards first. 3 to 7 players, you and the computer.'),
      h('div', { class: 'eyebrow' }, 'Players'), seg([3, 4, 5, 6, 7].map((v) => ({ v, t: String(v) })), n, (v) => { n = v; }),
      h('div', { class: 'eyebrow' }, 'Rounds'), seg([3, 5, 10].map((v) => ({ v, t: String(v) })), rounds, (v) => { rounds = v; }),
      h('div', { class: 'eyebrow' }, 'Computer players'), seg(LEVELS.map((l) => ({ v: l.id, t: l.label })), level, (v) => { level = v; }),
      h('div', { class: 'stack', style: 'margin-top:14px' }, h('button', { class: 'btn primary big', onclick: () => nav.go('president', { n, rounds, level }) }, 'Deal')));
  };
  draw();
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('President')), musicButton(), rulesButton('president')), body);
  return { el: root, destroy: () => env.destroy() };
}

export function mountPresident(nav: Nav, params: PresidentParams = {}): Screen {
  const root = h('section', { class: 'screen' }); const env = new Environment(root, true); const jester = new Jester(root);
  const saved = params.resume ? readSaved() : null;
  const n = params.online?.host ? params.online.host.seats.length : saved?.state.n ?? params.n ?? 5;
  const level = params.online?.level ?? saved?.level ?? params.level ?? 'medium';
  const ctl = openSeated(presidentAdapter(n, level), { online: params.online, resume: !!saved, target: saved?.target ?? params.rounds ?? 5, saveKey: SAVE, extra: { level } });

  const oppEl = h('div', { class: 'popps' });
  const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' }); const board = h('div', { class: 'board' }, layerEl); const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const playBtn = h('button', { class: 'btn primary', onclick: () => commit() }, 'Play');
  const passBtn = h('button', { class: 'btn', onclick: () => doPass() }, 'Pass');
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('President'), h('div', { class: 'stats' }, info)), musicButton(), rulesButton('president'), exitButton(nav, SAVE, params.online?.guest ? 'guest' : params.online?.host ? 'host' : 'solo')),
    oppEl, banner, board, h('div', { class: 'toolbar' }, passBtn, playBtn));

  let L = { cw: 60, ch: 84, m: 8, W: 360, H: 500 };
  let selected: string[] = []; let lastRound = -1; let endShown = false; let endTimer = 0; let prev: PView | null = null;
  // the table pile: earlier sets stay underneath (slightly skewed) until the trick ends, then sweep to whoever took it
  type Pos = { id: string; x: number; y: number };
  let curSet: { lead: string; by: number; pos: Pos[] } | null = null; let pile: (Pos & { rot: number })[][] = []; let sweep: { ids: Pos[]; timer: number } | null = null;
  const skew = (id: string): number => { let n = 0; for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) % 997; return (n % 15) - 7; };
  const nm = (seat: number): string => (seat === ctl.me ? 'You' : ctl.names()[seat] || `Seat ${seat + 1}`);
  const titleOf = (v: PView, seat: number): string => { if (!v.prevOrder) return ''; const i = v.prevOrder.indexOf(seat); return i >= 0 ? titles(v.n)[i] : ''; };

  function layout(): void {
    const W = board.clientWidth, H = board.clientHeight;
    const cw = Math.round(Math.max(44, Math.min(80, W * 0.17, (H * 0.22) / 1.4)));
    L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H }; layer.setSize(L.cw, L.ch);
  }
  function say(msg: string, err = false): void { if (err) { sfx.error(); ruleBox(root, msg); } banner.className = 'banner'; banner.textContent = msg; if (err) window.setTimeout(render, 2000); }
  const act = (a: PAction): void => { const e = ctl.act(a); if (e) say(e, true); };
  function doPass(): void { const v = ctl.view(); if (!v || v.phase !== 'play' || v.turn !== ctl.me) return; if (!canPass(v)) return say('You lead: play a card', true); selected = []; sfx.select(); act({ type: 'pass' }); }
  function commit(): void {
    const v = ctl.view(); if (!v) return;
    if (v.phase === 'exchange') {
      const g = v.gives.find((x) => x.from === ctl.me); if (!g) return;
      if (selected.length !== g.count) return say(`Pick ${g.count} card${g.count > 1 ? 's' : ''} to give to ${nm(g.to)}`, true);
      const ids = selected.slice(); selected = []; sfx.deal(); act({ type: 'give', ids }); return;
    }
    if (v.phase !== 'play' || v.turn !== ctl.me) return;
    if (!selected.length) return say('Tap the cards you want to play', true);
    const ids = selected.slice(); selected = []; sfx.place(); act({ type: 'play', ids });
  }

  function onTable(): void {
    const v = ctl.view();
    if (v && prev && prev.round === v.round && v.table && (!prev.table || v.table.cards[0].id !== prev.table.cards[0].id) && v.table.by !== ctl.me) sfx.place();
    if (v) prev = v;
    render();
  }

  function render(): void {
    const v = ctl.view(); if (!L.W) layout();
    if (!v) { banner.className = 'banner'; banner.textContent = 'Waiting for the host…'; playBtn.toggleAttribute('disabled', true); return; }
    const fresh = v.round !== lastRound;
    if (fresh) { lastRound = v.round; endShown = false; selected = []; layer.clear(); curSet = null; pile = []; if (sweep) { window.clearTimeout(sweep.timer); sweep = null; } root.querySelector('.endpanel')?.remove(); window.clearTimeout(endTimer); }
    const { cw, ch, m, W, H } = L; const mine = ctl.me; const myTurn = v.phase === 'play' && v.turn === mine;
    info.textContent = `Round ${v.round}/${v.rounds} · you ${v.scores[mine]} pts${v.out.includes(mine) ? ` · out #${v.out.indexOf(mine) + 1}` : ''}`;
    const others = [...Array(v.n).keys()].map((i) => (mine + 1 + i) % v.n).filter((s) => s !== mine);
    oppEl.replaceChildren(...others.map((p) => {
      const place = v.out.indexOf(p); const t = titleOf(v, p);
      const st = place >= 0 ? `out #${place + 1}` : v.phase === 'play' && v.table && v.passed[p] ? 'passed' : `${v.handCounts[p]} card${v.handCounts[p] === 1 ? '' : 's'}`;
      return h('div', { class: `popp${v.turn === p && v.phase === 'play' && place < 0 ? ' turn' : ''}${place >= 0 ? ' done' : ''}` }, h('b', {}, nm(p)), h('span', {}, st), t ? h('i', {}, t) : null);
    }));
    const keep = new Set<string>();
    const put = (id: string, x: number, y: number, z: number, up: boolean, ex: { rot?: number; from?: { x: number; y: number; up?: boolean }; delay?: number; s?: number } = {}): void => { keep.add(id); layer.place(id, { x, y, z, up, rot: ex.rot, from: ex.from, delay: ex.delay, scale: ex.s }, id); };
    // my hand (up to 18 cards: the fan squeezes)
    const cnt = v.hand.length, step = cnt > 1 ? Math.min(cw * 0.62, (W - 2 * m - cw * 1.35) / (cnt - 1)) : 0;
    const x0 = Math.round((W - (cw + step * (cnt - 1))) / 2), handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    const ranks = myTurn ? new Set(legalSets(v.hand, v.table).map((s) => prank(v.hand.find((c) => c.id === s[0])!))) : null;
    const gv = v.phase === 'exchange' ? v.gives.find((x) => x.from === mine) : undefined;
    // big hands (13+ cards) go in two overlapping rows so every corner number stays readable
    const two = cnt > 12, per = Math.ceil(cnt / 2);
    const rowStep = (n: number): number => (n > 1 ? Math.min(cw * 0.7, (W - 2 * m - cw) / (n - 1)) : 0);
    v.hand.forEach((c, i) => {
      const sel = selected.includes(c.id), fp = two ? { dy: 0, rot: 0 } : fanAt(i, cnt, ch);
      const row = two && i < per ? 0 : 1, rn = two ? (row === 0 ? per : cnt - per) : cnt, rj = two && row === 1 ? i - per : i, rs = two ? rowStep(rn) : step;
      const cx = two ? Math.round((W - (cw + rs * (rn - 1))) / 2) + rj * rs : x0 + i * step, cy = two && row === 0 ? handY - ch * 0.42 : handY;
      put(c.id, cx, cy + fp.dy - (sel ? lift : 0), 100 + i, true, { rot: fp.rot, from: fresh || !layer.has(c.id) ? { x: W / 2, y: -ch, up: false } : undefined, delay: fresh ? i * 35 : 0 });
      const el = layer.el(c.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', !!ranks && !ranks.has(prank(c)) && !(gv));
    });
    // the set on the table, with earlier sets of this trick left underneath
    const seat = (p: number): { x: number; y: number } => {
      if (p === mine) return { x: W / 2 - cw / 2, y: H };
      const k = others.indexOf(p); return { x: W * (k + 1) / (others.length + 1) - cw / 2, y: -ch };
    };
    const reduce = settings().reduceMotion;
    if (v.table) {
      if (sweep) { window.clearTimeout(sweep.timer); sweep = null; }
      const lead = v.table.cards[0].id;
      if (curSet && curSet.lead !== lead) { pile.push(curSet.pos.map((q) => ({ ...q, rot: skew(q.id) }))); if (pile.length > 3) pile.shift(); }
      const k = v.table.cards.length, sw = cw * 0.8, tw = cw + sw * (k - 1), tx = Math.round((W - tw) / 2), ty = Math.max(ch * 0.15, H * 0.38 - ch * 0.6);
      const isNew = !curSet || curSet.lead !== lead;
      const from = seat(v.table.by);
      const pos: Pos[] = v.table.cards.map((c, i) => ({ id: c.id, x: tx + i * sw, y: ty }));
      pos.forEach((q, i) => put(q.id, q.x, q.y, 300 + i, true, { from: !layer.has(q.id) ? { x: from.x, y: from.y, up: true } : undefined, delay: isNew ? i * 60 : 0 }));
      curSet = { lead, by: v.table.by, pos };
      pile.forEach((set, si) => set.forEach((q, i) => put(q.id, q.x + (si - pile.length) * 5, q.y + (si - pile.length) * 4, 200 + si * 10 + i, true, { rot: q.rot })));
    } else if (curSet || pile.length) {
      // trick over: everything slides to the player who took it, then disappears
      const all = [...pile.flat(), ...(curSet ? curSet.pos : [])]; const to = seat(curSet ? curSet.by : mine);
      if (!reduce && all.length && v.phase === 'play') {
        all.forEach((q, i) => put(q.id, to.x, to.y, 400 + i, true, { delay: i * 25 }));
        sweep = { ids: all, timer: window.setTimeout(() => { sweep = null; render(); }, 900) };
      }
      curSet = null; pile = [];
    }
    if (sweep) sweep.ids.forEach((q) => keep.add(q.id));
    layer.prune(keep);
    // banner and buttons
    const err = ctl.error();
    if (err) { banner.className = 'banner'; banner.textContent = err; }
    else if (v.phase === 'exchange') {
      banner.className = 'banner me';
      banner.textContent = gv ? `Choose ${gv.count} card${gv.count > 1 ? 's' : ''} to give to ${nm(gv.to)} (${selected.length}/${gv.count})` : `Waiting for ${v.gives.map((g) => nm(g.from)).join(' and ')} to hand cards back…`;
    } else if (v.phase === 'ended') { banner.className = 'banner'; banner.textContent = ''; }
    else if (myTurn) { banner.className = 'banner me'; banner.textContent = v.table && !legalSets(v.hand, v.table).length ? `Nothing can beat ${v.table.count === 1 ? 'this' : `this set of ${v.table.count}`}: you have to pass` : v.table ? `Beat ${v.table.count === 1 ? 'the' : `the ${v.table.count}`} ${RANK_LABEL[v.table.cards[0].rank]} with a higher ${v.table.count === 1 ? 'card' : `set of ${v.table.count}`}, or pass` : 'You lead: play any card, or a pair, three or four of a kind'; }
    else { banner.className = 'banner'; banner.textContent = `${nm(v.turn)} is thinking…`; }
    (playBtn as HTMLButtonElement).textContent = gv ? `Give ${selected.length}/${gv.count}` : selected.length > 1 ? `Play ${selected.length} cards` : 'Play';
    playBtn.toggleAttribute('disabled', gv ? selected.length !== gv.count : !(myTurn && selected.length > 0));
    passBtn.toggleAttribute('disabled', !(myTurn && canPass(v))); passBtn.style.display = v.phase === 'play' ? '' : 'none'; playBtn.style.visibility = v.phase === 'ended' ? 'hidden' : '';
    if (v.phase === 'ended' && !endShown) { endShown = true; endTimer = window.setTimeout(showEnd, settings().reduceMotion ? 100 : 900); }
  }

  function showEnd(): void {
    const v = ctl.view(); if (!v) return; const mine = ctl.me; const place = v.out.indexOf(mine); const over = v.matchWinners !== null; const tt = titles(v.n);
    mutateStats((s) => { s.president ??= { rounds: 0, firsts: 0, matchesWon: 0 }; s.president.rounds++; if (place === 0) s.president.firsts++; if (over && v.matchWinners!.includes(mine)) s.president.matchesWon++; });
    if (over ? v.matchWinners!.includes(mine) : place === 0) { sfx.win(); sfx.cheer(); celebrate(root); } else sfx.cheerOther();
    const ov = h('div', { class: 'overlay endpanel' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, `Round ${v.round} of ${v.rounds}`),
      h('h2', {}, over ? (v.matchWinners!.includes(mine) ? (v.matchWinners!.length > 1 ? 'You share the win!' : 'You win the match!') : `${v.matchWinners!.map(nm).join(' & ')} win${v.matchWinners!.length > 1 ? '' : 's'} the match`) : place === 0 ? 'You are the President!' : `You finish as ${tt[place]}`),
      h('table', {}, h('tr', {}, h('td', {}, 'Place'), h('td', {}, 'Player'), h('td', {}, 'Round'), h('td', {}, 'Total')),
        ...v.out.map((p, i) => h('tr', {}, h('td', {}, tt[i]), h('td', {}, nm(p)), h('td', {}, `+${v.roundPts![p]}`), h('td', {}, String(v.scores[p]))))),
      ctl.isHost ? null : h('p', { class: 'muted' }, 'Waiting for the host to start the next round…'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'),
        ctl.isHost ? h('button', { class: 'btn primary', onclick: () => { ov.remove(); ctl.next(); } }, over ? 'New match' : 'Next round') : null)));
    root.append(ov);
  }

  layerEl.addEventListener('pointerdown', (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id; const v = ctl.view();
    if (!v || !id) return; const card = v.hand.find((c) => c.id === id); if (!card) return;
    const gv = v.phase === 'exchange' ? v.gives.find((x) => x.from === ctl.me) : undefined;
    if (gv) { selected = selected.includes(id) ? selected.filter((x) => x !== id) : selected.length < gv.count ? [...selected, id] : selected; sfx.select(); render(); return; }
    if (v.phase !== 'play' || v.turn !== ctl.me) return;
    if (selected.includes(id)) { selected = selected.filter((x) => x !== id); sfx.select(); render(); return; }
    const sameRank = selected.length && prank(v.hand.find((c) => c.id === selected[0])!) === prank(card);
    const cap = v.table ? v.table.count : 4;
    selected = sameRank && selected.length < cap ? [...selected, id] : [id]; sfx.select(); render();
  });

  preloadCrowd(); const off = ctl.onChange(onTable); const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); prev = ctl.view(); render(); });
  void label;
  (window as unknown as { __bcDebug: Record<string, unknown> }).__bcDebug = { ...((window as unknown as { __bcDebug?: Record<string, unknown> }).__bcDebug ?? {}), presidentView: () => ctl.view(), presidentAct: (a: PAction) => ctl.act(a), presidentState: () => (ctl.host as unknown as { state: unknown } | null)?.state };
  return { el: root, destroy() { window.clearTimeout(endTimer); ro.disconnect(); off(); ctl.destroy(); jester.destroy(); env.destroy(); } };
}
