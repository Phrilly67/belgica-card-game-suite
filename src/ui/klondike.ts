// Klondike Solitaire table.
import { SUITS, SUIT_SYMBOL, randomSeed } from '../core/cards';
import {
  KState, KlondikeGame, LegalMove, Loc, bestTapMove, canAutoComplete, hint, isWon, legalMoves, nextAutoMove, pickUp
} from '../games/klondike/engine';
import { preloadCrowd, sfx } from './audio';
import { Screen, clamp, fmtTime, h } from './dom';
import { Environment } from './env';
import { Jester, QUIPS, celebrate } from './fx';
import { exitButton, gameTitle, rulesButton } from './exit';
import { Nav } from './nav';
import { onSettings, settings, update } from './settings';
import { SpriteLayer } from './sprites';
import { getStats, mutateStats } from './stats';

const SAVE = 'bc.klondike.v1';
type Where = { loc: Loc | { k: 'stock' }; idx: number; len: number };

export function mountKlondike(nav: Nav): Screen {
  const root = h('section', { class: 'screen' });
  const env = new Environment(root, true);
  const scoreEl = h('b', {}, '0');
  const movesEl = h('b', {}, '0');
  const timeEl = h('b', {}, '0:00');
  const layerEl = h('div', { class: 'layer' });
  const board = h('div', { class: 'board' }, layerEl);
  const undoBtn = h('button', { class: 'btn', onclick: () => undo() }, '↶ Undo');
  const hintBtn = h('button', { class: 'btn', onclick: () => showHint() }, '✦ Hint');
  const cancelBtn = h('button', { class: 'btn', onclick: () => cancelGame() }, '✕ Cancel');
  const autoBtn = h('button', { class: 'btn primary', style: 'display:none', onclick: () => autoFinish() }, '✓ Finish');
  const drawSeg = h('div', { class: 'seg' });
  const jester = new Jester(root);
  const layer = new SpriteLayer(layerEl);

  root.append(
    h('div', { class: 'topbar' },
      h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'),
      h('div', { class: 'grow' }, gameTitle('Klondike'), h('div', { class: 'stats' }, h('span', {}, 'Score ', scoreEl), h('span', {}, 'Moves ', movesEl), h('span', {}, timeEl))),
      h('button', { class: 'btn', onclick: () => confirmNew() }, 'New'),
      rulesButton('klondike'), exitButton(nav, SAVE)
    ),
    board,
    h('div', { class: 'toolbar' }, cancelBtn, undoBtn, hintBtn, autoBtn, drawSeg)
  );

  // ---------- state ----------
  let game: KlondikeGame;
  let elapsed = 0;
  let started = false;
  let over = false;
  let timer = 0;
  const info = new Map<string, Where>();
  const pos = new Map<string, { x: number; y: number }>();
  let L = { cw: 50, ch: 70, m: 6, gap: 4, x0: 0, topY: 6, tabY: 90, H: 500, colBottom: [] as number[], uOff: 20 };
  const colX = (i: number): number => L.x0 + i * (L.cw + L.gap);
  let slots: HTMLElement[] = []; // [stock, f0..f3, t0..t6]

  function saveGame(): void {
    try {
      localStorage.setItem(SAVE, JSON.stringify({ state: game.state, elapsed, started }));
    } catch { /* storage full or private mode */ }
  }
  function loadGame(): boolean {
    try {
      const raw = localStorage.getItem(SAVE);
      if (!raw) return false;
      const d = JSON.parse(raw) as { state: KState; elapsed: number; started: boolean };
      if (!d.state?.tableau || d.state.tableau.length !== 7 || isWon(d.state)) return false;
      game = KlondikeGame.restore(d.state);
      elapsed = d.elapsed || 0;
      started = !!d.started;
      return true;
    } catch {
      return false;
    }
  }

  // ---------- layout & rendering ----------
  function computeLayout(): void {
    const W = board.clientWidth;
    const H = board.clientHeight;
    const m = Math.max(4, Math.round(W * 0.012));
    const gap = Math.max(2, Math.round(W * 0.008));
    let cw = Math.min(124, Math.floor((W - 2 * m - 6 * gap) / 7));
    let ch = Math.round(cw * 1.4);
    if (ch > H * 0.27) {
      ch = Math.floor(H * 0.27);
      cw = Math.floor(ch / 1.4);
    }
    const x0 = Math.round((W - (7 * cw + 6 * gap)) / 2);
    const topY = Math.round(m * 0.9);
    L = { cw, ch, m, gap, x0, topY, tabY: topY + ch + Math.round(gap * 2.4), H, colBottom: [], uOff: ch * 0.3 };
    layer.setSize(cw, ch);
    buildSlots();
  }

  function buildSlots(): void {
    slots.forEach((s) => s.remove());
    slots = [];
    const mk = (x: number, y: number, cls = '', txt = '', data = ''): HTMLElement => {
      const el = h('div', { class: `slot ${cls}`, 'data-slot': data }, txt);
      el.style.transform = `translate3d(${x}px,${y}px,0)`;
      el.style.zIndex = '0';
      layerEl.prepend(el);
      slots.push(el);
      return el;
    };
    mk(colX(0), L.topY, 'recycle', '', 'stock');
    mk(colX(1), L.topY, '', '', 'waste');
    SUITS.forEach((s, i) => mk(colX(3 + i), L.topY, `suit-${s}`, SUIT_SYMBOL[s], `found${i}`));
    for (let i = 0; i < 7; i++) mk(colX(i), L.tabY, '', '', `tab${i}`);
  }

  function render(deal = false): void {
    const s = game.state;
    info.clear();
    pos.clear();
    const keep = new Set<string>();
    const stockXY = { x: colX(0), y: L.topY };
    const put = (id: string, x: number, y: number, z: number, up: boolean, w: Where, delay = 0, flat = false): void => {
      keep.add(id);
      info.set(id, w);
      pos.set(id, { x, y });
      layer.place(id, { x, y, z, up, delay, from: deal ? { x: stockXY.x, y: stockXY.y, up: false } : undefined });
      layer.el(id)?.classList.toggle('flat', flat); // buried cards draw no shadow: no halo, cheaper paint
    };
    s.stock.forEach((c, i) => put(c.id, stockXY.x, stockXY.y, 1 + i, false, { loc: { k: 'stock' }, idx: i, len: s.stock.length }, 0, i < s.stock.length - 2));
    const n = s.waste.length;
    const vis = s.drawCount === 3 ? 3 : 1;
    s.waste.forEach((c, i) => {
      const f = Math.max(0, i - (n - vis));
      put(c.id, colX(1) + f * L.cw * 0.26, L.topY, 100 + i, true, { loc: { k: 'waste' }, idx: i, len: n }, 0, i < n - vis);
    });
    s.foundations.forEach((f, fi) =>
      f.forEach((c, j) => put(c.id, colX(3 + fi), L.topY, 200 + j, true, { loc: { k: 'found', i: fi }, idx: j, len: f.length }, 0, j < f.length - 1))
    );
    // tableau fan, compressed to fit
    let order = 0;
    s.tableau.forEach((pile, col) => {
      const d = pile.filter((t) => !t.up).length;
      const u = pile.length - d;
      let dOff = L.ch * 0.2;
      let uOff = L.ch * 0.56; // show most of each card's artwork when there is room
      const natural = d * dOff + Math.max(0, u - 1) * uOff + L.ch;
      const room = L.H - L.m - L.tabY;
      if (natural > room) {
        const f = clamp((room - L.ch) / (natural - L.ch), 0.6, 1);
        dOff *= f;
        uOff *= f;
      }
      let y = L.tabY;
      pile.forEach((t, j) => {
        put(t.c.id, colX(col), y, 300 + j, t.up, { loc: { k: 'tab', i: col }, idx: j, len: pile.length }, deal ? (order++) * 38 : 0);
        L.colBottom[col] = y + L.ch;
        y += t.up ? uOff : dOff;
      });
      if (!pile.length) L.colBottom[col] = L.tabY + L.ch;
      L.uOff = uOff;
    });
    layer.prune(keep);
    slots[0].classList.toggle('recycle', s.stock.length === 0 && s.waste.length > 0);
    updateUI();
  }

  function updateUI(): void {
    const s = game.state;
    scoreEl.textContent = String(s.score);
    movesEl.textContent = String(s.moves);
    timeEl.textContent = fmtTime(elapsed);
    (undoBtn as HTMLButtonElement).disabled = !game.canUndo || over;
    autoBtn.style.visibility = canAutoComplete(s) ? '' : 'hidden';
    drawSeg.replaceChildren(
      ...([1, 3] as const).map((n) =>
        h('button', { class: s.drawCount === n ? 'on' : '', onclick: () => { if (s.drawCount === n) return; update({ drawCount: n }); confirmNew(); } }, `Draw ${n}`)
      )
    );
  }

  // ---------- game flow ----------
  function startTimer(): void {
    if (timer || over) return;
    timer = window.setInterval(() => {
      if (document.hidden) return;
      elapsed++;
      timeEl.textContent = fmtTime(elapsed);
      if (elapsed % 10 === 0) saveGame();
    }, 1000);
  }
  function stopTimer(): void {
    clearInterval(timer);
    timer = 0;
  }

  function newDeal(): void {
    stopTimer();
    game = new KlondikeGame(randomSeed(), settings().drawCount);
    elapsed = 0;
    started = false;
    over = false;
    layer.clear();
    computeLayout();
    requestAnimationFrame(() => {
      render(true);
      for (let i = 0; i < 7 && !settings().reduceMotion; i++) setTimeout(() => sfx.deal(), i * 120);
    });
    saveGame();
    jester.pick(QUIPS.start);
  }

  let cancelled = false;
  function cancelGame(): void {
    const ov = h('div', { class: 'overlay' },
      h('div', { class: 'panel' },
        h('h2', {}, 'Cancel this game?'),
        h('p', { class: 'muted' }, started && !over ? 'Your progress in this game will be discarded.' : 'Leave this table and go back to the games.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => ov.remove() }, 'Keep playing'),
          h('button', { class: 'btn primary', onclick: () => { ov.remove(); cancelled = true; try { localStorage.removeItem(SAVE); } catch { /* ignore */ } nav.go('games'); } }, 'Cancel game'))));
    root.append(ov);
  }

  function confirmNew(force = false): void {
    if (force || !started || over) return newDeal();
    const ov = h('div', { class: 'overlay' },
      h('div', { class: 'panel' },
        h('h2', {}, 'New deal?'),
        h('p', { class: 'muted' }, 'Your current game will be abandoned.'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => ov.remove() }, 'Keep playing'),
          h('button', { class: 'btn primary', onclick: () => { ov.remove(); newDeal(); } }, 'New deal'))));
    root.append(ov);
  }

  function afterMove(): void {
    if (!started) {
      started = true;
      mutateStats((st) => st.klondike.played++);
    }
    startTimer();
    render();
    saveGame();
    if (isWon(game.state)) return win();
    if (!canAutoComplete(game.state) && hint(game.state) === null) jester.pick(QUIPS.stuck, true);
  }

  function doMove(m: LegalMove): boolean {
    const r = game.do({ t: 'move', ...m });
    if (!r.ok) {
      sfx.error();
      return false;
    }
    m.to.k === 'found' ? sfx.place() : sfx.slide();
    afterMove();
    if (m.to.k === 'found' && game.state.foundations[m.to.i].length === 13) jester.pick(QUIPS.nice, true);
    return true;
  }

  function draw(): void {
    const r = game.do({ t: 'draw' });
    if (!r.ok) return sfx.error();
    sfx.slide();
    afterMove();
  }

  function undo(): void {
    if (over || !game.undo()) return;
    sfx.select();
    render();
    saveGame();
  }

  function autoFinish(): void {
    const step = (): void => {
      const m = nextAutoMove(game.state);
      if (!m || over) return;
      doMove(m);
      if (!over) setTimeout(step, settings().reduceMotion ? 30 : 170);
    };
    step();
  }

  function win(): void {
    over = true;
    stopTimer();
    sfx.win();
    sfx.cheer();
    celebrate(root);
    const st = game.state;
    mutateStats((s) => {
      s.klondike.won++;
      if (st.score > s.klondike.bestScore) s.klondike.bestScore = st.score;
      if (!s.klondike.bestTime || elapsed < s.klondike.bestTime) s.klondike.bestTime = elapsed;
    });
    try {
      localStorage.removeItem(SAVE);
    } catch { /* ignore */ }
    jester.pick(QUIPS.win, true);
    const stats = getStats().klondike;
    setTimeout(() => {
      const ov = h('div', { class: 'overlay' },
        h('div', { class: 'panel' },
          h('div', { class: 'eyebrow' }, 'Klondike'),
          h('h2', {}, 'Magnifique!'),
          h('table', {},
            h('tr', {}, h('td', {}, 'Score'), h('td', {}, String(st.score))),
            h('tr', {}, h('td', {}, 'Moves'), h('td', {}, String(st.moves))),
            h('tr', {}, h('td', {}, 'Time'), h('td', {}, fmtTime(elapsed))),
            h('tr', {}, h('td', {}, 'Games won'), h('td', {}, `${stats.won} of ${stats.played}`))),
          h('p', { class: 'ask' }, 'Play another round?'),
      h('div', { class: 'row' },
            h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'),
            h('button', { class: 'btn primary', onclick: () => { ov.remove(); newDeal(); } }, 'Yes, play again'))));
      root.append(ov);
    }, settings().reduceMotion ? 200 : 1500);
  }

  // ---------- hints ----------
  function showHint(): void {
    if (over) return;
    const hnt = hint(game.state);
    const marked: HTMLElement[] = [];
    if (!hnt) {
      sfx.error();
      jester.pick(QUIPS.stuck, true);
      return;
    }
    if ('draw' in hnt) {
      const top = game.state.stock[game.state.stock.length - 1];
      const el = top ? layer.el(top.id) : slots[0];
      if (el) marked.push(el);
    } else {
      const cards = pickUp(game.state, hnt.from, hnt.count) ?? [];
      cards.forEach((c) => {
        const el = layer.el(c.id);
        if (el) marked.push(el);
      });
      if (hnt.to.k === 'found') marked.push(slots[2 + hnt.to.i]);
      else if (hnt.to.k === 'tab') {
        const pile = game.state.tableau[hnt.to.i];
        const top = pile[pile.length - 1];
        const el = top ? layer.el(top.c.id) : slots[6 + hnt.to.i];
        if (el) marked.push(el);
      }
    }
    sfx.select();
    marked.forEach((el) => el.classList.add(el.classList.contains('slot') ? 'hl' : 'hint'));
    setTimeout(() => marked.forEach((el) => el.classList.remove('hl', 'hint')), 1900);
  }

  // ---------- input ----------
  interface Drag { ids: string[]; from: Loc; count: number; sx: number; sy: number; offX: number; offY: number; moved: boolean; pid: number; rel: { dx: number; dy: number }[] }
  let drag: Drag | null = null;
  const local = (e: PointerEvent): { x: number; y: number } => {
    const r = layerEl.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  layerEl.addEventListener('pointerdown', (e) => {
    if (over || drag) return;
    const slot = (e.target as HTMLElement).closest<HTMLElement>('[data-slot="stock"]');
    const cardEl = (e.target as HTMLElement).closest<HTMLElement>('.card');
    if (!cardEl) {
      if (slot) draw();
      return;
    }
    const id = cardEl.dataset.id!;
    const w = info.get(id);
    if (!w) return;
    if (w.loc.k === 'stock') return draw();
    let count = 1;
    if (w.loc.k === 'tab') count = w.len - w.idx;
    else if (w.idx !== w.len - 1) return;
    const from = w.loc as Loc;
    const cards = pickUp(game.state, from, count);
    if (!cards) {
      cardEl.classList.add('shake');
      setTimeout(() => cardEl.classList.remove('shake'), 300);
      sfx.error();
      return;
    }
    const p = local(e);
    const lead = pos.get(id)!;
    drag = {
      ids: cards.map((c) => c.id), from, count, sx: p.x, sy: p.y, offX: p.x - lead.x, offY: p.y - lead.y, moved: false, pid: e.pointerId,
      rel: cards.map((c) => ({ dx: pos.get(c.id)!.x - lead.x, dy: pos.get(c.id)!.y - lead.y }))
    };
    layerEl.setPointerCapture(e.pointerId);
  });

  layerEl.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const p = local(e);
    if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) < 7) return;
    if (!drag.moved) {
      drag.moved = true;
      drag.ids.forEach((id) => layer.el(id)?.classList.add('drag'));
    }
    drag.ids.forEach((id, i) => {
      const r = drag!.rel[i];
      layer.place(id, { x: p.x - drag!.offX + r.dx, y: p.y - drag!.offY + r.dy, z: 10000 + i, up: true, instant: true });
    });
  });

  const end = (e: PointerEvent, cancel = false): void => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    drag = null;
    d.ids.forEach((id) => layer.el(id)?.classList.remove('drag'));
    if (cancel) return render();
    if (!d.moved) {
      // tap: take the best move for this card/run
      const m = bestTapMove(game.state, d.from, d.count);
      if (m && doMove(m)) return;
      const el = layer.el(d.ids[0]);
      el?.classList.add('shake');
      setTimeout(() => el?.classList.remove('shake'), 300);
      sfx.error();
      return render();
    }
    // drop: choose the legal target with the most overlap
    const p = local(e);
    const lx = p.x - d.offX;
    const ly = p.y - d.offY;
    let best: { m: LegalMove; score: number } | null = null;
    const cands = legalMoves(game.state).filter(
      (m) => m.count === d.count && m.from.k === d.from.k && (m.from as { i?: number }).i === (d.from as { i?: number }).i
    );
    for (const m of cands) {
      if (m.to.k === 'waste') continue;
      const tx = m.to.k === 'found' ? colX(3 + m.to.i) : colX(m.to.i);
      const ty = m.to.k === 'found' ? L.topY : L.tabY;
      const th = m.to.k === 'found' ? L.ch : Math.max(L.ch, (L.colBottom[m.to.i] ?? L.tabY + L.ch) - L.tabY);
      const ox = Math.max(0, Math.min(lx + L.cw, tx + L.cw) - Math.max(lx, tx));
      const oy = Math.max(0, Math.min(ly + L.ch, ty + th) - Math.max(ly, ty));
      const score = ox * oy;
      if (score > L.cw * L.ch * 0.12 && (!best || score > best.score)) best = { m, score };
    }
    if (best && doMove(best.m)) return;
    render(); // snap back
  };
  layerEl.addEventListener('pointerup', (e) => end(e));
  layerEl.addEventListener('pointercancel', (e) => end(e, true));

  // ---------- lifecycle ----------
  const ro = new ResizeObserver(() => {
    if (!board.clientWidth) return;
    computeLayout();
    if (game) render();
  });
  const offSettings = onSettings((s) => {
    layer.setSkin(s.deck, s.back);
    document.documentElement.classList.toggle('reduce', s.reduceMotion);
  });
  const onVis = (): void => {
    if (document.hidden) saveGame();
  };
  document.addEventListener('visibilitychange', onVis);

  (window as unknown as { __bcDebug: unknown }).__bcDebug = { klondike: () => game.state, legal: () => legalMoves(game.state) };
  requestAnimationFrame(() => {
    computeLayout();
    if (loadGame()) {
      render();
      if (started) startTimer();
    } else newDeal();
    ro.observe(board);
  });

  preloadCrowd();
  return {
    el: root,
    destroy() {
      if (!cancelled) saveGame();
      stopTimer();
      ro.disconnect();
      offSettings();
      document.removeEventListener('visibilitychange', onVis);
      jester.destroy();
      env.destroy();
    }
  };
}
