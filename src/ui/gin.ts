// Gin Rummy table (you vs a computer opponent). Hand is shown grouped: best melds first, deadwood after,
// with a live deadwood count so "can I knock?" is never a guess. Same sprite layer / glide as Rummy.
import { Card, RANK_LABEL, SUIT_SYMBOL, isRed } from '../core/cards';
import { PERSONALITIES } from '../games/rummy/ai';
import {
  GinAction, GinState, GinView, KNOCK_MAX, analyze, applyAction, chooseAction, deadwoodOf, newHand, nextHand, viewFor
} from '../games/gin/engine';
import { randomSeed } from '../core/cards';
import { preloadCrowd, sfx } from './audio';
import { FAN_DROP, fanAt } from './fan';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { ruleBox } from './rulebox';
import { exitButton, gameTitle, musicButton, rulesButton } from './exit';
import { Nav } from './nav';
import { settings } from './settings';
import { SpriteLayer } from './sprites';
import { mutateStats } from './stats';

const SAVE = 'bc.gin.v1';
interface Saved { state: GinState; opp: string }
export interface GinParams { opp?: string; target?: number; resume?: boolean }

export function hasSavedGin(): boolean {
  try { const s = JSON.parse(localStorage.getItem(SAVE) ?? 'null') as Saved | null; return !!s && s.state.phase !== 'ended'; } catch { return false; }
}

export function mountGin(nav: Nav, params: GinParams = {}): Screen {
  const root = h('section', { class: 'screen' });
  const env = new Environment(root, true);
  const jester = new Jester(root);
  const ME = 0, OPP = 1;

  let saved: Saved | null = null;
  if (params.resume) { try { saved = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); } catch { saved = null; } }
  const oppId = saved?.opp ?? params.opp ?? 'oom-gaston';
  const persona = PERSONALITIES.find((p) => p.id === oppId) ?? PERSONALITIES[1];
  let state: GinState = saved?.state ?? newHand(randomSeed(), 1, OPP, [0, 0], params.target ?? 100);
  let aiTimer = 0;

  const oppEl = h('div', { class: 'opps' });
  const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' });
  const board = h('div', { class: 'board' }, layerEl);
  const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const discardBtn = h('button', { class: 'btn', onclick: () => doDiscard() }, 'Discard');
  const knockBtn = h('button', { class: 'btn primary', onclick: () => doKnock() }, 'Go out');
  root.append(
    h('div', { class: 'topbar' },
      h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'),
      h('div', { class: 'grow' }, gameTitle('Gin Rummy'), h('div', { class: 'stats' }, info)), musicButton(), rulesButton('rummy'), exitButton(nav, SAVE)),
    oppEl, banner, board,
    h('div', { class: 'toolbar' }, discardBtn, knockBtn));

  let L = { cw: 64, ch: 90, m: 8, W: 360, H: 500 };
  const selected = { id: '' };
  let handOrder: string[] = [];
  let lastRound = -1;
  let endShown = false;
  let showdown = false;
  let sdTimers: number[] = [];
  const pile = { stock: { x: 0, y: 0 }, discard: { x: 0, y: 0 } };

  const view = (): GinView => viewFor(state, ME);
  const persist = (): void => {
    try {
      if (state.phase === 'ended') localStorage.removeItem(SAVE);
      else localStorage.setItem(SAVE, JSON.stringify({ state, opp: oppId } satisfies Saved));
    } catch { /* ignore */ }
  };

  function layout(): void {
    const W = board.clientWidth, H = board.clientHeight;
    const cw = Math.round(Math.max(48, Math.min(96, W * 0.2, (H * 0.24) / 1.4)));
    L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H };
    layer.setSize(L.cw, L.ch);
  }

  function say(msg: string, err = false): void {
    if (err) { sfx.error(); ruleBox(root, msg); }
    banner.className = 'banner';
    banner.textContent = msg;
    window.setTimeout(render, err ? 2200 : 0);
  }

  /** every state change goes through here, so the human and the computer follow the same rules */
  function run(a: GinAction, seat = ME): boolean {
    const r = applyAction(state, seat, a, state.version);
    if (!r.ok) { say(r.error, true); return false; }
    state = r.state;
    if (seat === ME) selected.id = '';
    persist();
    render();
    return true;
  }
  const doDiscard = (): void => {
    if (!selected.id) return;
    if (run({ t: 'discard', id: selected.id })) sfx.place();
  };
  const doKnock = (): void => {
    if (!selected.id) return say('Pick the card to put down, then Go out', true);
    if (run({ t: 'knock', id: selected.id })) sfx.meld();
  };

  function scheduleAi(): void {
    window.clearTimeout(aiTimer);
    if (state.phase === 'ended' || state.turn !== OPP) return;
    const slow = settings().lowPower ? 450 : settings().reduceMotion ? 500 : 950;
    aiTimer = window.setTimeout(() => {
      if (state.phase === 'ended' || state.turn !== OPP) return;
      run(chooseAction(viewFor(state, OPP), persona.level), OPP);
    }, state.phase === 'draw' ? slow : slow * 0.7);
  }

  function render(): void {
    const v = view();
    if (!L.W) layout();
    const fresh = v.round !== lastRound;
    if (fresh) { lastRound = v.round; endShown = false; showdown = false; sdTimers.forEach(clearTimeout); sdTimers = []; handOrder = []; selected.id = ''; layer.clear(); }
    info.textContent = `Hand ${v.round} · first to ${v.target} · you ${v.scores[ME]} – ${v.scores[OPP]} ${persona.name}`;
    oppEl.replaceChildren(h('div', { class: `opp${v.turn === OPP && v.phase !== 'ended' ? ' turn' : ''}`, 'data-seat': '1' }, h('b', {}, persona.name), h('span', {}, `${v.oppCount} cards`), h('div', { class: 'say' })));

    if (v.phase === 'ended' && v.result && v.result.kind !== 'draw') { if (!showdown) startShowdown(v); return; }
    const { cw, ch, m, W, H } = L;
    const myTurn = v.turn === ME && v.phase !== 'ended';
    // my hand: best melds first (each group tight, a small gap between groups), then deadwood
    const an = analyze(v.hand);
    const groups: Card[][] = [...an.melds, ...(an.deadwood.length ? [an.deadwood] : [])];
    const order = groups.flat();
    handOrder = order.map((c) => c.id);
    const n = order.length;
    const gap = cw * 0.22;
    const nGaps = Math.max(0, groups.length - 1);
    const step = n > 1 ? Math.min(cw * 0.72, (W - 2 * m - cw * 1.35 - nGaps * gap) / (n - 1)) : 0;
    const total = cw + step * (n - 1) + nGaps * gap;
    let x = Math.round((W - total) / 2);
    const handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    const keep = new Set<string>();
    const put = (id: string, X: number, Y: number, z: number, up: boolean, extra: { s?: number; rot?: number; cardId?: string; from?: { x: number; y: number; up?: boolean } } = {}): void => {
      keep.add(id);
      const s = extra.s ?? 1;
      layer.place(id, { x: X - (cw * (1 - s)) / 2, y: Y - (ch * (1 - s)) / 2, z, up, scale: s, rot: extra.rot, from: extra.from }, extra.cardId ?? id);
    };
    const FAN = 0.42, fanTop = 4;
    const pilesY = Math.max(Math.round(fanTop + ch * FAN + m * 0.9), Math.round((handY - lift - ch) * 0.45));
    pile.stock = { x: Math.round(W / 2 - cw - cw * 0.12), y: pilesY };
    pile.discard = { x: Math.round(W / 2 + cw * 0.12), y: pilesY };

    // opponent's hand, backs only
    const vw = cw * FAN, span = Math.min(160, v.oppCount * vw * 0.3), sf = v.oppCount > 1 ? span / (v.oppCount - 1) : 0;
    for (let k = 0; k < v.oppCount; k++) {
      const t = v.oppCount > 1 ? k / (v.oppCount - 1) - 0.5 : 0;
      const id = `opp-${k}`;
      put(id, W / 2 - vw / 2 + (k - (v.oppCount - 1) / 2) * sf, fanTop + Math.abs(t) * 6, 40 + k, false, {
        s: FAN, rot: t * 26, cardId: '', from: !layer.has(id) && !fresh ? { x: pile.stock.x, y: pile.stock.y, up: false } : undefined });
    }
    for (let i = 0; i < Math.min(3, v.stockCount); i++) put(`stock-${i}`, pile.stock.x - i * 1.5, pile.stock.y - i * 1.5, 1 + i, false, { cardId: '' });
    v.discard.slice(-4).forEach((c, i, a) => put(c.id, pile.discard.x + (i - a.length + 1) * 0.6, pile.discard.y, 1 + i, true, { from: !layer.has(c.id) && !fresh && !handOrder.includes(c.id) ? { x: Math.round(W / 2 - cw / 2), y: fanTop, up: false } : undefined }));

    let gi = 0;
    const dealt = !layer.has(handOrder[0] ?? '');
    for (const g of groups) {
      for (const c of g) {
        const sel = selected.id === c.id;
        const from = fresh && dealt ? { x: pile.stock.x, y: pile.stock.y, up: false } : undefined;
        const fp = fanAt(gi, n, ch);
        put(c.id, x, handY + fp.dy - (sel ? lift : 0), 100 + gi, true, { from, rot: fp.rot });
        layer.el(c.id)?.classList.toggle('sel', sel);
        x += step; gi++;
      }
      x += gap;
    }
    layer.prune(keep);

    // state of play
    const dwAfter = selected.id ? deadwoodOf(v.hand.filter((c) => c.id !== selected.id)) : null;
    const dwNow = an.points;
    if (v.phase === 'ended') banner.textContent = '';
    else if (!myTurn) { banner.className = 'banner'; banner.textContent = `${persona.name} is thinking…`; }
    else if (v.phase === 'draw') { banner.className = 'banner me'; banner.textContent = `Your turn · tap the deck or the discard · deadwood ${dwNow}`; }
    else {
      banner.className = 'banner me';
      banner.textContent = dwAfter === null ? `Pick a card to put down · deadwood ${dwNow}` : `After this card: deadwood ${dwAfter}${dwAfter <= KNOCK_MAX ? ' · GIN! you can go out' : ''}`;
    }
    discardBtn.toggleAttribute('disabled', !(myTurn && v.phase === 'play' && selected.id !== '' && selected.id !== v.drawnFromDiscard));
    const canKnock = myTurn && v.phase === 'play' && dwAfter !== null && dwAfter <= KNOCK_MAX && selected.id !== v.drawnFromDiscard;
    knockBtn.toggleAttribute('disabled', !canKnock);
    knockBtn.textContent = 'Go out';

    if (v.phase === 'ended' && !endShown) { endShown = true; window.setTimeout(showEnd, settings().reduceMotion ? 100 : 700); }
    scheduleAi();
  }

  /** The hand is over: both hands are laid on the table, card by card, melds first, the knocker's hand first. */
  function startShowdown(v: GinView): void {
    showdown = true;
    const r = v.result!;
    const { cw, ch, m, W, H } = L;
    window.clearTimeout(aiTimer);
    const rowFor = (seat: number): { c: Card; x: number; y: number }[] => {
      const groups: Card[][] = [...r.melds[seat], ...(r.deadwood[seat].length ? [r.deadwood[seat]] : [])];
      const n = groups.flat().length, gap = cw * 0.3, nGaps = Math.max(0, groups.length - 1);
      const step = n > 1 ? Math.min(cw * 0.62, (W - 2 * m - cw - nGaps * gap) / (n - 1)) : 0;
      let x = Math.round((W - (cw + step * (n - 1) + nGaps * gap)) / 2);
      const y = seat === ME ? Math.round(H - ch * 1.35 - m) : Math.round(ch * 0.45 + m);
      const out: { c: Card; x: number; y: number }[] = [];
      for (const g of groups) { for (const c of g) { out.push({ c, x, y }); x += step; } x += gap; }
      return out;
    };
    const mine = new Set([...r.melds[ME].flat(), ...r.deadwood[ME]].map((c) => c.id));
    layer.prune(mine);
    const order = [r.knocker ?? ME, 1 - (r.knocker ?? ME)];
    const fast = settings().reduceMotion || settings().lowPower;
    const each = fast ? 60 : 260;
    let t = 350, z = 300;
    for (const seat of order) {
      const msg = seat === ME ? 'You show your hand…' : `${persona.name} shows their hand…`;
      sdTimers.push(window.setTimeout(() => { banner.className = 'banner'; banner.textContent = msg; }, t));
      for (const { c, x, y } of rowFor(seat)) {
        const zz = z++;
        sdTimers.push(window.setTimeout(() => {
          layer.place(c.id, { x, y, z: zz, up: true, scale: 1, rot: 0, from: seat === ME ? undefined : { x: Math.round(W / 2 - cw / 2), y: 4, up: false } }, c.id);
          sfx.place();
        }, t));
        t += each;
      }
      t += fast ? 100 : 450;
    }
    sdTimers.push(window.setTimeout(() => { if (!endShown) { endShown = true; showEnd(); } }, t + (fast ? 300 : 1100)));
  }

  const mini = (c: Card): HTMLElement => h('span', { class: `mini${isRed(c.suit) ? ' red' : ''}` }, `${RANK_LABEL[c.rank]}${SUIT_SYMBOL[c.suit]}`);
  function showEnd(): void {
    const v = view(), r = v.result!;
    const won = r.winner === ME;
    mutateStats((s) => { s.gin ??= { hands: 0, handsWon: 0, matchesWon: 0 }; s.gin.hands++; if (won) s.gin.handsWon++; if (v.matchWinner === ME) s.gin.matchesWon++; });
    if (won) { sfx.win(); sfx.cheer(); celebrate(root); }
    else if (r.winner !== null) { sfx.boo(); sfx.cheerOther(); }
    else if (r.winner === OPP) jester.say(`${persona.name}: “${persona.quips.win[0]}”`, true);
    const label: Record<string, string> = { knock: 'knocked', gin: 'went Gin!', bigGin: 'went Big Gin!', undercut: 'was undercut', draw: '' };
    const title = v.matchWinner !== null ? (v.matchWinner === ME ? 'You win the match!' : `${persona.name} wins the match`)
      : r.kind === 'draw' ? 'Nobody wins this hand'
      : r.kind === 'undercut' ? (won ? 'Undercut! You take it' : 'You were undercut')
      : `${r.knocker === ME ? 'You' : persona.name} ${label[r.kind]}`;
    const showHand = (seat: number): HTMLElement => h('div', { class: 'ginhand' },
      h('b', {}, seat === ME ? 'You' : persona.name),
      h('div', { class: 'ginrow' }, ...r.melds[seat].map((g) => h('span', { class: 'gingroup' }, ...g.map(mini))),
        r.deadwood[seat].length ? h('span', { class: 'gingroup dead' }, ...r.deadwood[seat].map(mini)) : null),
      h('small', { class: 'muted' }, `deadwood ${r.deadwood[seat].reduce((a, c) => a + Math.min(c.rank, 10), 0)}`));
    const ov = h('div', { class: 'overlay' },
      h('div', { class: 'panel' },
        h('div', { class: 'eyebrow' }, `Hand ${v.round}`),
        h('h2', {}, title),
        r.kind === 'draw' ? h('p', { class: 'muted' }, 'The deck ran down to two cards.') : h('div', {}, showHand(OPP), showHand(ME)),
        r.winner !== null ? h('p', { class: 'muted' }, `${won ? 'You score' : persona.name + ' scores'} ${r.points}${r.kind === 'undercut' ? ' (includes the 25 undercut bonus)' : r.kind === 'gin' ? ' (includes the 25 gin bonus)' : r.kind === 'bigGin' ? ' (includes the 31 big-gin bonus)' : ''}.`) : null,
        h('table', {}, h('tr', {}, h('td', {}, 'Player'), h('td', {}, 'Total')),
          h('tr', {}, h('td', {}, 'You'), h('td', {}, String(v.scores[ME]))), h('tr', {}, h('td', {}, persona.name), h('td', {}, String(v.scores[OPP])))),
        h('p', { class: 'ask' }, 'Play another round?'),
      h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'),
          h('button', { class: 'btn primary', onclick: () => {
            ov.remove();
            state = v.matchWinner !== null ? newHand(randomSeed(), 1, OPP, [0, 0], state.target) : nextHand(state);
            persist(); render();
          } }, v.matchWinner !== null ? 'Yes, new match' : 'Yes, next hand'))));
    root.append(ov);
  }

  // ---------- input: tap a pile to draw, tap a card to pick it ----------
  layerEl.addEventListener('pointerdown', (e) => {
    const v = view();
    const el = (e.target as HTMLElement).closest<HTMLElement>('.card');
    const id = el?.dataset.id;
    const myTurn = v.turn === ME && v.phase !== 'ended';
    if (!myTurn) return;
    const top = v.discard[v.discard.length - 1];
    if (id?.startsWith('stock-') || (!id && (e.target as HTMLElement).closest('[data-slot="stock"]'))) {
      if (v.phase === 'draw' && run({ t: 'drawStock' })) sfx.slide();
      return;
    }
    if (id && top && id === top.id && !handOrder.includes(id)) {
      if (v.phase === 'draw' && run({ t: 'drawDiscard' })) sfx.slide();
      return;
    }
    if (id && handOrder.includes(id) && v.phase === 'play') {
      selected.id = selected.id === id ? '' : id;
      sfx.select();
      render();
    }
  });

  preloadCrowd();
  const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); render(); });
  (window as unknown as { __bcDebug: unknown }).__bcDebug = { gin: () => state, ginView: view, ginAct: (a: GinAction) => run(a) };
  return { el: root, destroy() { window.clearTimeout(aiTimer); ro.disconnect(); jester.destroy(); env.destroy(); } };
}
