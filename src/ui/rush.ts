// UNO table: you against 1-3 computer players. Match the colour or the rank; call Uno! within 5 seconds of reaching one card.
import { Card, RANK_LABEL, SUIT_SYMBOL, Suit, randomSeed } from '../core/cards';
import { PERSONALITIES } from '../games/rummy/ai';
import { RAction, RState, RView, SUIT_NAMES, applyAction, canPlay, chooseAction, describe, isJoker, UNO_SECONDS, matchWinner, newRound, nextRound, playable, viewFor } from '../games/rush/engine';
import { preloadCrowd, sfx } from './audio';
import { FAN_DROP, fanAt } from './fan';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { ruleBox } from './rulebox';
import { exitButton, gameTitle, rulesButton } from './exit';
import { Nav } from './nav';
import { settings } from './settings';
import { SpriteLayer } from './sprites';
import { OPP_FAN, drawFan } from './oppfan';
import { mutateStats } from './stats';

const SAVE = 'bc.rush.v1';
export interface RushParams { resume?: boolean; players?: number }
export const hasSavedRush = (): boolean => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return !!o && matchWinner(o.state) === null; } catch { return false; } };
export const COLOUR_HEX: Record<Suit, string> = { S: '#2b2f3a', H: '#c62828', D: '#d06a00', C: '#15803d' };
const NAMES = ['You', 'Tante Martine', 'Oom Gaston', 'Juf Annelies'];
const LEVEL: Array<'easy' | 'normal' | 'hard'> = ['normal', 'easy', 'normal', 'hard'];

export function mountRush(nav: Nav, params: RushParams = {}): Screen {
  const root = h('section', { class: 'screen' });
  const env = new Environment(root, true);
  const jester = new Jester(root);
  let state: RState | null = null;
  if (params.resume) { try { state = JSON.parse(localStorage.getItem(SAVE) ?? 'null')?.state ?? null; if (state) state.pending = 0; } catch { state = null; } }
  const persist = (): void => { try { if (!state || matchWinner(state) !== null) localStorage.removeItem(SAVE); else localStorage.setItem(SAVE, JSON.stringify({ state })); } catch { /* ignore */ } };
  const nm = (p: number): string => NAMES[p];

  const oppEl = h('div', { class: 'opps' });
  const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' });
  const board = h('div', { class: 'board' }, layerEl);
  const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const dot = h('div', { class: 'rushtop' });
  board.append(dot);
  const drawBtn = h('button', { class: 'btn', onclick: () => doDraw() }, 'Draw');
  const passBtn = h('button', { class: 'btn', onclick: () => run({ t: 'pass' }, 0) }, 'Pass');
  const belBtn = h('button', { class: 'btn primary unobtn', onclick: () => { if (state && state.owes === 0) { sfx.select(); run({ t: 'uno' }, 0); } } }, 'UNO!');
  const playBtn = h('button', { class: 'btn primary', onclick: () => tapPlay() }, 'Play');
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('UNO'), h('div', { class: 'stats' }, info)), rulesButton('rush'), exitButton(nav, SAVE)),
    oppEl, banner, board, h('div', { class: 'toolbar' }, drawBtn, passBtn, belBtn, playBtn));

  let L = { cw: 60, ch: 84, m: 8, W: 360, H: 500 };
  let selected = '';
  let owesKey = '';
  let owesTimer = 0, owesTick = 0;
  let lastRound = -1, endShown = false;
  let timer = 0;
  let lastMsg = '';
  const pile = { draw: { x: 0, y: 0 }, disc: { x: 0, y: 0 } };
  const view = (): RView => viewFor(state!, 0);

  function layout(): void {
    const W = board.clientWidth, H = board.clientHeight;
    const cw = Math.round(Math.max(46, Math.min(92, W * 0.2, (H * 0.22) / 1.4)));
    L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H };
    layer.setSize(L.cw, L.ch);
  }
  const say = (msg: string, err = false): void => { if (err) { sfx.error(); ruleBox(root, msg); } banner.className = 'banner'; banner.textContent = msg; if (err) window.setTimeout(render, 2000); };

  function run(a: RAction, seat: number): boolean {
    const r = applyAction(state!, seat, a, nm);
    if (!r.ok) { say(r.error, true); return false; }
    const was = state!;
    state = r.state;
    if (seat === 0) { selected = ''; }
    if (a.t === 'draw') sfx.slide(); else if (a.t === 'play') sfx.place();
    if (state.last && state.last !== was.last) {
      lastMsg = state.last;
      const m = /· (.*)$/.exec(state.last)?.[1] ?? '';
      if (/forgot to call Uno/.test(state.last)) ruleBox(root, state.last.replace(/^.*(?=\S+ forgot)/, ''), 'Penalty');
      else if (/draws 2 and misses|skip|reverse|COLOUR STORM/.test(m)) ruleBox(root, m.replace(/^COLOUR STORM/, 'Colour Storm'), 'Special card');
    }
    persist(); render();
    return true;
  }
  const doDraw = (): void => { if (state && state.turn === 0 && state.phase === 'play') run({ t: 'draw' }, 0); };
  function tapPlay(): void {
    if (!selected || !state) return;
    const c = state.hands[0].find((x) => x.id === selected);
    if (!c) return;
    if (!canPlay(view(), c)) return say(describeNeed(), true);
    if (isJoker(c) || c.rank === 1) return pickColour(c);
    run({ t: 'play', id: c.id }, 0);
  }
  const describeNeed = (): string => (state!.pending ? 'Stack a 7 or draw the cards' : `Needs ${SUIT_NAMES[state!.colour]} or a ${RANK_LABEL[state!.discard[state!.discard.length - 1].rank] || 'Joker'}`);
  function pickColour(c: Card): void {
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' }, h('h2', {}, isJoker(c) ? 'Colour Storm!' : 'Pick a colour'),
      h('p', { class: 'muted' }, isJoker(c) ? 'Name the colour; everyone else draws a card.' : 'Name the colour that comes next.'),
      h('div', { class: 'colourpick' }, ...(['S', 'H', 'D', 'C'] as Suit[]).map((s) =>
        h('button', { style: `background:${COLOUR_HEX[s]}`, 'aria-label': SUIT_NAMES[s], onclick: () => { ov.remove(); run({ t: 'play', id: c.id, colour: s }, 0); } }, SUIT_SYMBOL[s]))),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Cancel'))));
    root.append(ov);
  }

  function scheduleAi(): void {
    window.clearTimeout(timer);
    if (!state || state.phase !== 'play' || state.turn === 0) return;
    const slow = settings().lowPower ? 480 : settings().reduceMotion ? 420 : 950;
    timer = window.setTimeout(() => { if (state && state.phase === 'play' && state.turn !== 0) { const t = state.turn; run(chooseAction(viewFor(state, t), LEVEL[t]), t); } }, slow);
  }

  /** a player down to one card has 5 seconds to call Uno!, otherwise they draw 2 (computers included) */
  function watchUno(v: RView): void {
    const key = v.owes === null || v.phase !== 'play' ? '' : `${state!.round}:${v.owes}:${state!.version}`;
    if (key !== owesKey) {
      owesKey = key; window.clearTimeout(owesTimer); window.clearInterval(owesTick);
      if (key) {
        const seat = v.owes!, t0 = Date.now(), set = (): void => {
          const left = Math.max(0, UNO_SECONDS - Math.floor((Date.now() - t0) / 1000));
          belBtn.textContent = `UNO! ${left}`;
        };
        if (seat === 0) { set(); owesTick = window.setInterval(set, 250); }
        owesTimer = window.setTimeout(() => { if (state && state.owes === seat && state.phase === 'play') { sfx.boo(); run({ t: 'penalty' }, seat); } }, UNO_SECONDS * 1000);
      }
    }
    belBtn.style.visibility = v.owes === 0 && v.phase === 'play' ? '' : 'hidden';
  }

  function render(): void {
    if (!state) return;
    const v = view();
    if (!L.W) layout();
    const fresh = v.phase === 'play' && state.round !== lastRound;
    if (fresh) { lastRound = state.round; endShown = false; selected = ''; layer.clear(); lastMsg = ''; }
    const { cw, ch, m, W, H } = L;
    info.textContent = `Round ${state.round} · to ${state.target} · you ${state.scores[0]}${state.scores.slice(1).map((x, i) => ` · ${nm(i + 1).split(' ')[0]} ${x}`).join('')}`;
    oppEl.replaceChildren(...Array.from({ length: state.n - 1 }, (_, i) => i + 1).map((p) => h('div', { class: `opp${v.turn === p && v.phase === 'play' ? ' turn' : ''}` }, h('b', {}, nm(p)), h('span', {}, `${v.counts[p]} card${v.counts[p] === 1 ? '' : 's'}${v.counts[p] === 1 ? ' · UNO!' : ''}`))));
    const keep = new Set<string>();
    const put = (id: string, x: number, y: number, z: number, up: boolean, ex: { rot?: number; from?: { x: number; y: number; up?: boolean }; face?: string; delay?: number } = {}): void => { keep.add(id); layer.place(id, { x, y, z, up, rot: ex.rot, from: ex.from, delay: ex.delay }, ex.face ?? id); };
    const pilesY = Math.round(Math.max(Math.round(4 + ch * OPP_FAN + m + 4), (H - ch * 2.1 - m) * 0.42));
    pile.draw = { x: Math.round(W / 2 - cw - cw * 0.14), y: pilesY };
    pile.disc = { x: Math.round(W / 2 + cw * 0.14), y: pilesY };
    for (let i = 0; i < Math.min(3, v.drawCount); i++) put(`draw-${i}`, pile.draw.x - i * 1.5, pile.draw.y - i * 1.5, 1 + i, false, { face: '' });
    state.discard.slice(-4).forEach((c, i, a) => put(c.id, pile.disc.x + (i - a.length + 1) * 0.8, pile.disc.y, 1 + i, true,
      { from: !layer.has(c.id) && !fresh ? { x: Math.round(W / 2 - cw / 2), y: -ch, up: false } : undefined }));
    // hand
    const n = v.hand.length, step = n > 1 ? Math.min(cw * 0.7, (W - 2 * m - cw * 1.35) / (n - 1)) : 0;
    const x0 = Math.round((W - (cw + step * (n - 1))) / 2), handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    const ok = v.turn === 0 && v.phase === 'play' ? new Set(playable(v).map((c) => c.id)) : null;
    v.hand.forEach((c, i) => {
      const sel = selected === c.id, fp = fanAt(i, n, ch);
      put(c.id, x0 + i * step, handY + fp.dy - (sel ? lift : 0), 100 + i, true, { rot: fp.rot, from: !layer.has(c.id) ? { x: pile.draw.x, y: pile.draw.y, up: false } : undefined, delay: fresh ? i * 45 : 0 });
      const el = layer.el(c.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', !!ok && !ok.has(c.id));
    });
    // the other players' hands, face down, under their names
    const lr = layerEl.getBoundingClientRect();
    for (let p = 1; p < state.n; p++) {
      const chip = oppEl.children[p - 1] as HTMLElement | undefined, r = chip?.getBoundingClientRect();
      const cx = r ? r.left - lr.left + r.width / 2 : W / 2, span = Math.max(r?.width ?? 90, 90);
      drawFan(layer, keep, `opp-${p}`, v.counts[p], { cx, cy: 4 + (ch * OPP_FAN) / 2, axis: 'h', side: 'top', maxSpan: span }, { W, H, cw, ch, m }, { x: pile.draw.x, y: pile.draw.y });
    }
    layer.prune(keep);
    dot.style.top = `${pilesY + ch + 6}px`;
    dot.innerHTML = `<span class="colourdot" style="background:${COLOUR_HEX[v.colour]}"></span>${SUIT_NAMES[v.colour]}${v.pending ? ` · +${v.pending} pending` : ''}`;

    const mine = v.turn === 0 && v.phase === 'play';
    if (v.phase === 'ended') { banner.className = 'banner'; banner.textContent = lastMsg; }
    else if (mine) { banner.className = 'banner me'; banner.textContent = v.pending ? `Stack a 7, or draw ${v.pending}` : v.drewThis ? 'Play it, or pass' : lastMsg ? `${lastMsg} · your turn` : 'Your turn'; }
    else { banner.className = 'banner'; banner.textContent = lastMsg || `${nm(v.turn)} is thinking…`; }
    drawBtn.toggleAttribute('disabled', !mine || v.drewThis);
    drawBtn.textContent = v.pending ? `Draw ${v.pending}` : 'Draw';
    passBtn.style.visibility = mine && v.drewThis ? '' : 'hidden';
    watchUno(v);
    playBtn.toggleAttribute('disabled', !(mine && selected));
    if (v.phase === 'ended' && !endShown) { endShown = true; window.setTimeout(showEnd, settings().reduceMotion ? 100 : 900); }
    scheduleAi();
  }

  function showEnd(): void {
    const s = state!;
    const mw = matchWinner(s), won = s.winner === 0;
    mutateStats((x) => { x.rush ??= { rounds: 0, roundsWon: 0, matchesWon: 0 }; x.rush.rounds++; if (won) x.rush.roundsWon++; if (mw === 0) x.rush.matchesWon++; });
    if (won) { sfx.win(); sfx.cheer(); celebrate(root); } else { sfx.boo(); sfx.cheerOther(); }
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, `Round ${s.round}`),
      h('h2', {}, mw !== null ? (mw === 0 ? 'You win the match!' : `${nm(mw)} wins the match`) : won ? 'You are out!' : `${nm(s.winner!)} is out`),
      h('p', { class: 'muted' }, `${won ? 'You score' : nm(s.winner!) + ' scores'} ${s.roundPts} from the cards left in hand.`),
      h('table', {}, h('tr', {}, h('td', {}, 'Player'), h('td', {}, 'Total')), ...s.scores.map((x, p) => h('tr', {}, h('td', {}, nm(p)), h('td', {}, String(x))))),
      h('p', { class: 'ask' }, 'Play another round?'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'),
        h('button', { class: 'btn primary', onclick: () => { ov.remove(); state = mw !== null ? newRound(randomSeed(), s.n, 1, [], s.target) : nextRound(s); persist(); render(); } }, mw !== null ? 'Yes, new match' : 'Yes, next round'))));
    root.append(ov);
  }

  layerEl.addEventListener('pointerdown', (e) => {
    if (!state) return;
    const v = view();
    const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id;
    if (v.turn !== 0 || v.phase !== 'play' || !id) return;
    if (id.startsWith('draw-')) return doDraw();
    if (!v.hand.some((c) => c.id === id)) return;
    if (selected === id) return tapPlay();
    selected = id; sfx.select(); render();
  });

  function start(n: number): void {
    state = newRound(randomSeed(), n, 1, [], 100);
    lastRound = -1; persist(); render();
  }
  if (!state) {
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, 'UNO'), h('h2', {}, 'How many players?'),
      h('p', { class: 'muted' }, 'Match the colour or the rank. A = wild · 7 = draw 2 · J = skip · Q = reverse · Joker = Colour Storm. Down to one card? Press UNO! within 5 seconds or draw 2.'),
      h('div', { class: 'row' }, ...[2, 3, 4].map((n) => h('button', { class: 'btn primary', onclick: () => { ov.remove(); start(n); } }, `${n} players`))),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => nav.go('games') }, 'Back'))));
    root.append(ov);
    if (params.players) { ov.remove(); start(params.players); }
  }

  preloadCrowd();
  const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); render(); });
  void PERSONALITIES; void describe;
  (window as unknown as { __bcDebug: unknown }).__bcDebug = { rush: () => state, rushAct: (a: RAction) => run(a, 0), rushStart: start };
  return { el: root, destroy() { window.clearTimeout(timer); window.clearTimeout(owesTimer); window.clearInterval(owesTick); ro.disconnect(); jester.destroy(); env.destroy(); } };
}
