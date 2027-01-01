// Shithead table: you against 1–3 computer players. Cards are dealt one by one with a rustle for each.
import { aiNames } from '../core/ainames';
import { Card, randomSeed } from '../core/cards';
import { chooseAction } from '../games/shithead/ai';
import { SAction, SState, SView, aiSwapAll, applyAction, canPlay, newGame, nextGame, viewFor, zoneOf } from '../games/shithead/engine';
import { preloadCrowd, sfx } from './audio';
import { FAN_DROP, fanAt } from './fan';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { ruleBox } from './rulebox';
import { clearEnded, exitButton, gameTitle, isEnded, musicButton, rulesButton } from './exit';
import { Nav } from './nav';
import { settings } from './settings';
import { SpriteLayer } from './sprites';
import { mutateStats } from './stats';

const SAVE = 'bc.shithead.v1';
export interface ShitheadParams { resume?: boolean; players?: number }
export const hasSavedShithead = (): boolean => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return !!o && o.state.phase !== 'ended'; } catch { return false; } };

export function mountShithead(nav: Nav, params: ShitheadParams = {}): Screen {
  clearEnded(SAVE);
  const names = ['You', ...aiNames()];
  const root = h('section', { class: 'screen' });
  const env = new Environment(root, true);
  const jester = new Jester(root);
  let state: SState | null = null;
  try { const o = params.resume ? JSON.parse(localStorage.getItem(SAVE) ?? 'null') : null; if (o?.state && o.state.phase !== 'ended') state = o.state; } catch { /* fresh game */ }
  const persist = (): void => { try { if (isEnded(SAVE)) return; if (!state || state.phase === 'ended') localStorage.removeItem(SAVE); else localStorage.setItem(SAVE, JSON.stringify({ state })); } catch { /* ignore */ } };

  const oppEl = h('div', { class: 'opps' });
  const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' });
  const board = h('div', { class: 'board' }, layerEl);
  const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const playBtn = h('button', { class: 'btn primary', onclick: () => commit() }, 'Play');
  const pickBtn = h('button', { class: 'btn', onclick: () => pickUp() }, 'Pick up pile');
  root.append(
    h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('Shithead'), h('div', { class: 'stats' }, info)), musicButton(), rulesButton('shithead'), exitButton(nav, SAVE)),
    oppEl, banner, board, h('div', { class: 'toolbar' }, pickBtn, playBtn));

  let L = { cw: 56, ch: 78, m: 8, W: 360, H: 500 };
  let selected: string[] = [];
  let lastRound = -1, endShown = false, dealing = false;
  let timer = 0, dealTimer = 0;
  const sweeping = new Map<string, number>();
  const timers: number[] = [];
  const view = (): SView => viewFor(state!, 0);

  function layout(): void {
    const W = board.clientWidth, H = board.clientHeight;
    const cw = Math.round(Math.max(44, Math.min(72, W * 0.165, (H * 0.17) / 1.4)));
    L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H };
    layer.setSize(L.cw, L.ch);
  }
  const say = (msg: string, err = false): void => { if (err) { sfx.error(); ruleBox(root, msg); } banner.className = 'banner'; banner.textContent = msg; if (err) window.setTimeout(render, 2000); };

  const OS = 0.5; // opponents' table cards are drawn at half size
  const nOpp = (): number => state!.n - 1;
  /** x-centre of a seat's zone: opponents share the top row, you sit at the bottom */
  const seatCx = (seat: number): number => seat === 0 ? L.W / 2 : ((seat - 0.5) / nOpp()) * L.W;
  const stockPos = (): { x: number; y: number } => ({ x: Math.round(L.W / 2 - L.cw * 1.25), y: Math.round(L.H * 0.36) });
  const pilePos = (): { x: number; y: number } => ({ x: Math.round(L.W / 2 + L.cw * 0.15), y: Math.round(L.H * 0.36) });
  const burnPos = (): { x: number; y: number } => ({ x: Math.round(L.W / 2 + L.cw * 1.55), y: Math.round(L.H * 0.36) });
  const oppY = (): number => 6;
  const myTableY = (): number => Math.round(L.H - L.ch * 1.15 - L.ch * 0.8 - L.m * 1.5 - L.ch * 0.28);
  const anchor = (seat: number): { x: number; y: number } => seat === 0 ? { x: L.W / 2 - L.cw / 2, y: L.H } : { x: seatCx(seat) - L.cw / 2, y: oppY() };

  /** Fly cards to a spot and then remove them (a pile being picked up or burned). */
  function sweep(cards: Card[], to: { x: number; y: number }, scale: number): void {
    cards.forEach((c, i) => {
      const id = c.id;
      layer.place(id, { x: to.x - (L.cw * (1 - scale)) / 2, y: to.y - (L.ch * (1 - scale)) / 2, z: 600 + i, up: false, scale, delay: i * 20 }, c.id);
      window.clearTimeout(sweeping.get(id));
      sweeping.set(id, window.setTimeout(() => { sweeping.delete(id); if (!stillShown(id)) layer.remove(id); }, settings().reduceMotion ? 60 : 520 + i * 20));
    });
  }
  const stillShown = (id: string): boolean => !!state && (state.pile.some((c) => c.id === id) || state.hands[0].some((c) => c.id === id) || state.up.some((u) => u.some((c) => c.id === id)));

  function act(seat: number, a: SAction): boolean {
    if (!state || dealing) return false;
    const before = state;
    const r = applyAction(state, seat, a, state.version);
    if (!r.ok) { say(r.error, true); return false; }
    const after = r.state;
    const mover = seat === 0 ? anchor(0) : { x: seatCx(seat) - L.cw / 2, y: oppY() };
    const pileBefore = before.pile;
    const gone = pileBefore.filter((c) => !after.pile.some((x) => x.id === c.id));
    state = after; selected = [];
    if (a.t === 'pickup' || (a.t === 'blind' && after.pile.length === 0 && gone.length)) sfx.slide(); else sfx.place();
    if (gone.length) {
      const picked = after.hands[seat].some((c) => gone.some((g) => g.id === c.id));
      if (picked && seat !== 0) sweep(gone, mover, OS);
      else if (!picked) sweep(gone, burnPos(), 1); // burned: they stay on the table in the burned pile
      if (!picked) { sfx.select(); }
    } else if (a.t === 'blind' && after.hands[seat].length > before.hands[seat].length) {
      // the blind card did not fit: it went into the hand with the pile
    }
    if (after.lastNote && seat !== 0) jester.say(`${names[seat]}: ${after.lastNote}`, false);
    persist(); render();
    return true;
  }
  const pickUp = (): void => { const v = view(); if (v.turn === 0 && v.phase === 'play' && !dealing) act(0, { t: 'pickup' }); };
  function commit(): void {
    const v = view();
    if (v.phase === 'swap' && !dealing) { selected = []; act(0, { t: 'ready' }); return; }
    if (dealing || v.turn !== 0 || v.phase !== 'play' || !selected.length) return;
    act(0, { t: 'play', ids: selected.slice() });
  }

  function scheduleAi(): void {
    window.clearTimeout(timer);
    if (!state || dealing || state.phase !== 'play' || state.turn === 0) return;
    const slow = settings().lowPower ? 420 : settings().reduceMotion ? 380 : 900;
    timer = window.setTimeout(() => { if (state && state.phase === 'play' && state.turn !== 0 && !dealing) act(state.turn, chooseAction(viewFor(state, state.turn))); }, slow);
  }

  function render(): void {
    if (!state) return;
    const v = view();
    if (!L.W) layout();
    const { cw, ch, m, W, H } = L;
    const fresh = v.round !== lastRound;
    if (fresh) {
      lastRound = v.round; endShown = false; selected = []; layer.clear();
      dealing = true;
      timers.forEach(clearTimeout); timers.length = 0;
    }
    info.textContent = `Game ${v.round} · ${v.n} players`;
    const zone = v.hand.length ? 'hand' : v.up[0].length ? 'up' : v.downCounts[0] ? 'down' : null;
    oppEl.replaceChildren(...[...Array(v.n).keys()].slice(1).map((p) => h('div', { class: `opp${v.turn === p && v.phase === 'play' ? ' turn' : ''}` },
      h('b', {}, v.out.includes(p) ? `✓ ${names[p]}` : names[p]), h('span', {}, v.out.includes(p) ? `out (${v.out.indexOf(p) + 1})` : `${v.handCounts[p]} in hand`))));

    const keep = new Set<string>(sweeping.keys());
    // dealing: every card is laid one by one next to the others, with a rustle each
    const order: { key: string; seat: number; kind: 'down' | 'up' | 'hand'; k: number }[] = [];
    for (let k = 0; k < 3; k++) for (let p = 0; p < v.n; p++) order.push({ key: `dn-${p}-${k}`, seat: p, kind: 'down', k });
    for (let k = 0; k < 3; k++) for (let p = 0; p < v.n; p++) order.push({ key: `up-${p}-${k}`, seat: p, kind: 'up', k });
    for (let k = 0; k < 3; k++) for (let p = 0; p < v.n; p++) order.push({ key: `hd-${p}-${k}`, seat: p, kind: 'hand', k });
    const dealIdx = new Map<string, number>(); order.forEach((o, i) => dealIdx.set(o.key, i));
    const gapMs = settings().reduceMotion ? 18 : settings().lowPower ? 45 : 85;
    const delayOf = (key: string): number => (fresh ? 450 + (dealIdx.get(key) ?? 0) * gapMs : 0);
    const put = (id: string, x: number, y: number, z: number, up: boolean, ex: { rot?: number; s?: number; cardId?: string; key?: string; from?: { x: number; y: number; up?: boolean } } = {}): void => {
      keep.add(id);
      const s = ex.s ?? 1;
      const d = ex.key ? delayOf(ex.key) : 0;
      layer.place(id, { x: x - (cw * (1 - s)) / 2, y: y - (ch * (1 - s)) / 2, z, up, rot: ex.rot, scale: s, delay: d, from: ex.from }, ex.cardId ?? id);
      if (fresh && ex.key) timers.push(window.setTimeout(() => sfx.rustle(), d));
    };
    const sp = stockPos(), pp = pilePos();
    const fromStock = fresh ? { x: sp.x, y: sp.y, up: false } : undefined;

    // stock
    for (let i = 0; i < Math.min(4, Math.ceil(v.stockCount / 5)); i++) put(`stock-${i}`, sp.x - i * 1.4, sp.y - i * 1.4, 1 + i, false, { cardId: '' });
    // burned pile: stays on the table, face down, with a count
    layer.root.querySelectorAll('.burncount').forEach((e) => e.remove());
    if (v.burned > 0) {
      const bp = burnPos();
      for (let i = 0; i < Math.min(4, Math.ceil(v.burned / 4)); i++) put(`burn-${i}`, bp.x + i * 1.4, bp.y - i * 1.4, 1 + i, false, { cardId: '' });
      const b = h('div', { class: 'pilecount burncount' }, `Burned ${v.burned}`);
      b.style.left = `${bp.x + cw / 2}px`; b.style.top = `${bp.y + ch + 3}px`;
      layer.root.append(b);
    }
    // discard pile: the last five, slightly scattered so you can see what lies under the top card
    v.pile.slice(-5).forEach((c, i, a) => {
      const k = i - (a.length - 1);
      put(c.id, pp.x + k * 9, pp.y + (i % 2 ? 2 : -2), 10 + i, true, { rot: (i % 3 - 1) * 3, from: !layer.has(c.id) && !fresh ? { ...(state!.turn === 0 && false ? anchor(0) : anchor(prevMover(v))), up: false } : undefined });
    });

    // table cards of every player (face-down row, face-up row on top of it)
    for (let p = 0; p < v.n; p++) {
      const s = p === 0 ? 0.8 : OS;
      const gap = cw * s * 1.12;
      const cx = seatCx(p);
      const baseY = p === 0 ? myTableY() : oppY();
      for (let k = 0; k < 3; k++) {
        const x = cx - cw / 2 + (k - 1) * gap;
        if (k < v.downCounts[p]) put(`dn-${p}-${k}`, x, baseY, 20 + k, false, { s, cardId: '', key: `dn-${p}-${k}`, from: fromStock });
        const c = v.up[p][k];
        if (c) put(c.id, x, baseY + ch * s * 0.42, 40 + k, true, { s, key: `up-${p}-${k}`, from: fromStock });
      }
    }
    // opponents' hands: one small back per card laid under their table cards
    for (let p = 1; p < v.n; p++) {
      const cnt = v.handCounts[p];
      const cx = seatCx(p);
      const s = 0.4, st = Math.min(cw * s * 0.45, ((W / nOpp()) * 0.8 - cw * s) / Math.max(1, cnt - 1));
      for (let k = 0; k < cnt; k++) put(`oh-${p}-${k}`, cx - cw / 2 + (k - (cnt - 1) / 2) * st, oppY() + ch * OS * 1.55, 30 + k, false, { s, cardId: '', key: k < 3 ? `hd-${p}-${k}` : undefined, from: k >= 3 || !fresh ? undefined : fromStock });
    }

    // my hand
    const n = v.hand.length, step = n > 1 ? Math.min(cw * 0.7, (W - 2 * m - cw * 1.35) / (n - 1)) : 0;
    const x0 = Math.round((W - (cw + step * (n - 1))) / 2);
    const handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    const legalIds = new Set<string>();
    if (v.phase === 'play' && v.turn === 0 && !dealing) for (const c of zone === 'hand' ? v.hand : zone === 'up' ? v.up[0] : []) if (canPlay(c, v)) legalIds.add(c.id);
    v.hand.forEach((c, i) => {
      const sel = selected.includes(c.id), fp = fanAt(i, n, ch);
      const dealt = fresh && i < 3;
      put(c.id, x0 + i * step, handY + fp.dy - (sel ? lift : 0), 100 + i, true, {
        rot: fp.rot, key: dealt ? `hd-0-${i}` : undefined,
        from: fresh ? fromStock : !layer.has(c.id) ? { x: pp.x, y: pp.y, up: true } : undefined
      });
      const el = layer.el(c.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', !dealing && v.turn === 0 && v.phase === 'play' && zone === 'hand' && !legalIds.has(c.id));
    });
    // face-up / face-down highlighting for my own table cards
    for (const c of v.up[0]) {
      const el = layer.el(c.id);
      el?.classList.toggle('sel', selected.includes(c.id));
      el?.classList.toggle('dim', !dealing && v.turn === 0 && v.phase === 'play' && zone === 'up' && !legalIds.has(c.id));
    }
    for (let k = 0; k < 3; k++) layer.el(`dn-0-${k}`)?.classList.toggle('pulse', v.turn === 0 && v.phase === 'play' && zone === 'down' && !dealing);
    layer.prune(keep);

    if (fresh) {
      // the opponents' hand cards share the same deal sounds: schedule the unlock after the last card lands
      const total = 450 + order.length * gapMs + 600;
      window.clearTimeout(dealTimer);
      dealTimer = window.setTimeout(() => {
        dealing = false;
        if (state && state.phase === 'swap') { state = aiSwapAll(state, [...Array(state.n).keys()].slice(1)); persist(); }
        render();
      }, total);
    }

    // banner & buttons
    const mine = v.turn === 0 && v.phase === 'play' && !dealing;
    if (v.phase === 'ended') { banner.className = 'banner'; banner.textContent = ''; }
    else if (dealing) { banner.className = 'banner'; banner.textContent = 'Dealing…'; }
    else if (v.phase === 'swap') { banner.className = 'banner me'; banner.textContent = v.ready[0] ? 'Waiting for the others…' : 'Swap hand ↔ face-up cards if you like, then press Ready'; }
    else if (mine) {
      banner.className = 'banner me';
      const top = v.pile[v.pile.length - 1];
      banner.textContent = v.opening !== null ? `You open: play your lowest card (${v.opening === 14 ? 'A' : v.opening})`
        : v.mustFollow ? 'After the five: play a 5 or higher'
        : zone === 'down' ? 'Turn a face-down card'
        : !top ? (v.stockCount ? 'Play any card, or tap the deck to turn over its top card' : 'Your play: any card')
        : top.rank === 7 ? 'On a seven: play 7 or lower' : legalIds.size ? 'Your turn: same or higher' : (v.stockCount ? 'Nothing fits: pick up the pile, or tap the deck' : 'Nothing fits: pick up the pile');
    } else { banner.className = 'banner'; banner.textContent = `${names[v.turn]} is thinking…`; }
    const swapping = v.phase === 'swap' && !dealing && !v.ready[0];
    playBtn.textContent = v.phase === 'swap' ? 'Ready' : selected.length > 1 ? `Play ${selected.length} cards` : 'Play';
    playBtn.toggleAttribute('disabled', v.phase === 'swap' ? !swapping : !(mine && selected.length > 0));
    pickBtn.toggleAttribute('disabled', !(mine && v.pile.length > 0 && v.opening === null));
    playBtn.style.display = v.phase === 'ended' ? 'none' : '';
    pickBtn.style.display = v.phase === 'ended' ? 'none' : '';
    if (v.phase === 'ended' && !endShown) { endShown = true; window.setTimeout(showEnd, settings().reduceMotion ? 100 : 900); }
    scheduleAi();
  }
  /** who laid the card on top (for the fly-in): the player who just moved */
  function prevMover(v: SView): number { return (v.turn + v.n - 1) % v.n; }

  function showEnd(): void {
    const v = view();
    const loser = v.shithead;
    mutateStats((s) => { s.shithead ??= { games: 0, shithead: 0 }; s.shithead.games++; if (loser === 0) s.shithead.shithead++; });
    if (loser === 0) { sfx.boo(); sfx.cheerOther(); } else { sfx.win(); sfx.cheer(); celebrate(root); }
    const place = (p: number): string => v.out.includes(p) ? `${v.out.indexOf(p) + 1}.` : '';
    const rows = [...v.out, ...(loser !== null ? [loser] : [])].map((p) => h('tr', {}, h('td', {}, p === loser ? '💩' : place(p)), h('td', {}, p === 0 ? 'You' : names[p]), h('td', {}, p === loser ? 'Shithead' : 'safe')));
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, `Game ${v.round}`),
      h('h2', {}, loser === 0 ? 'You are the Shithead!' : loser === null ? 'Game over' : `${names[loser]} is the Shithead`),
      h('table', {}, ...rows),
      h('p', { class: 'ask' }, 'Play another round?'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'),
        h('button', { class: 'btn primary', onclick: () => { ov.remove(); state = nextGame(state!); persist(); render(); } }, 'Yes, deal again'))));
    root.append(ov);
    try { localStorage.removeItem(SAVE); } catch { /* ignore */ }
  }

  layerEl.addEventListener('pointerdown', (e) => {
    const v = state ? view() : null;
    if (!v || dealing || v.phase === 'ended' || (v.phase === 'play' && v.turn !== 0)) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('.card');
    const id = el?.dataset.id;
    if (!id) return;
    if (id.startsWith('stock-') && v.phase === 'play') {
      if (v.opening !== null || !v.stockCount) return say(v.stockCount ? 'Open with your lowest card first' : 'The deck is empty', true);
      selected = []; sfx.slide(); act(0, { t: 'flip' });
      return;
    }
    if (v.phase === 'swap') {
      if (v.ready[0]) return;
      const inHand = v.hand.some((c) => c.id === id), inUp = v.up[0].some((c) => c.id === id);
      if (!inHand && !inUp) return;
      const cur = selected.find((x) => (inHand ? v.hand : v.up[0]).some((c) => c.id === x));
      selected = selected.filter((x) => x !== cur && x !== id);
      if (cur !== id) selected.push(id);
      const hid = selected.find((x) => v.hand.some((c) => c.id === x)), uid = selected.find((x) => v.up[0].some((c) => c.id === x));
      sfx.select();
      if (hid && uid) { selected = []; act(0, { t: 'swap', handId: hid, upId: uid }); sfx.slide(); } else render();
      return;
    }
    const zone = v.hand.length ? 'hand' : v.up[0].length ? 'up' : v.downCounts[0] ? 'down' : null;
    if (zone === 'down') {
      const m = /^dn-0-(\d)$/.exec(id);
      if (m) { const idx = Number(m[1]); const order = [0, 1, 2].filter((k) => k < v.downCounts[0]); act(0, { t: 'blind', index: Math.max(0, order.indexOf(idx)) }); }
      return;
    }
    const src = zone === 'hand' ? v.hand : v.up[0];
    const c = src.find((x) => x.id === id);
    if (!c) return;
    if (selected.includes(id)) { selected = selected.filter((x) => x !== id); sfx.select(); render(); return; }
    if (v.opening === null && !canPlay(c, v)) return say(v.mustFollow ? 'After a five you need a 5 or higher' : 'That card does not fit: pick another, or pick up the pile', true);
    if (v.opening !== null && !canPlay(c, v)) return say('Open with your lowest card', true);
    const first = src.find((x) => x.id === selected[0]);
    selected = first && first.rank === c.rank ? [...selected, id] : [id];
    sfx.select(); render();
  });

  function begin(n: number): void { state = newGame(randomSeed(), n); persist(); render(); }
  if (!state) {
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, 'Shithead'), h('h2', {}, 'How many players?'),
      h('p', { class: 'muted' }, 'Get rid of all your cards. The last player still holding cards is the Shithead.'),
      h('div', { class: 'row' }, ...[2, 3, 4].map((n) => h('button', { class: 'btn primary', onclick: () => { ov.remove(); begin(n); } }, `${n} players`))),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => nav.go('games') }, 'Back'))));
    root.append(ov);
    if (params.players) { ov.remove(); requestAnimationFrame(() => begin(params.players!)); }
  }

  preloadCrowd();
  void zoneOf;
  const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); render(); });
  (window as unknown as { __bcDebug: unknown }).__bcDebug = { shithead: () => state, shitheadView: () => (state ? view() : null), shitheadAct: (a: SAction) => act(0, a) };
  return { el: root, destroy() { window.clearTimeout(timer); window.clearTimeout(dealTimer); timers.forEach(clearTimeout); sweeping.forEach((t) => clearTimeout(t)); ro.disconnect(); jester.destroy(); env.destroy(); } };
}
