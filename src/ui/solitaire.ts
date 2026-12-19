// FreeCell and Spider tables. Tap a card (or run) to pick it up, tap where it should go; tap it again to send it to the best place.
import { SUITS, SUIT_SYMBOL, randomSeed } from '../core/cards';
import * as FC from '../games/freecell/engine';
import * as SP from '../games/spider/engine';
import { preloadCrowd, sfx } from './audio';
import { Screen, clamp, h } from './dom';
import { Environment } from './env';
import { Jester, QUIPS, celebrate } from './fx';
import { exitButton, gameTitle, rulesButton } from './exit';
import { Nav } from './nav';
import { settings } from './settings';
import { SpriteLayer } from './sprites';
import { mutateStats } from './stats';

export interface SolParams { game: 'freecell' | 'spider'; resume?: boolean; suits?: 1 | 2 | 4 }
const KEY = (g: string): string => `bc.${g}.v1`;
export function hasSavedSol(g: 'freecell' | 'spider'): boolean {
  try { return !!localStorage.getItem(KEY(g)); } catch { return false; }
}

type Info = { k: 'col' | 'cell' | 'found' | 'stock'; i: number; idx: number };

export function mountSolitaire(nav: Nav, params: SolParams): Screen {
  const kind = params.game;
  const root = h('section', { class: 'screen' });
  const env = new Environment(root, true);
  const jester = new Jester(root);
  const layerEl = h('div', { class: 'layer' });
  const board = h('div', { class: 'board' }, layerEl);
  const layer = new SpriteLayer(layerEl);
  const info1 = h('span', {}), info2 = h('span', {});
  const undoBtn = h('button', { class: 'btn', onclick: () => undo() }, '↶ Undo');
  const hintBtn = h('button', { class: 'btn', onclick: () => showHint() }, '✦ Hint');
  const cancelBtn = h('button', { class: 'btn', onclick: () => cancel() }, '✕ Cancel');
  const finishBtn = h('button', { class: 'btn primary', style: 'display:none', onclick: () => autoFinish() }, '✓ Finish');
  root.append(
    h('div', { class: 'topbar' },
      h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'),
      h('div', { class: 'grow' }, gameTitle((kind === 'freecell' ? 'FreeCell' : 'Spider')), h('div', { class: 'stats' }, info1, info2)),
      h('button', { class: 'btn', onclick: () => confirmNew() }, 'New'), rulesButton(kind), exitButton(nav, KEY(kind))),
    board,
    h('div', { class: 'toolbar' }, cancelBtn, undoBtn, hintBtn, finishBtn));

  let fc: FC.FState = FC.newGame(1);
  let sp: SP.SState = SP.newGame(1, 1);
  let hist: unknown[] = [];
  let over = false;
  let started = false;
  let auto = 0;
  let L = { cw: 50, ch: 70, m: 6, gap: 4, x0: 0, topY: 6, tabY: 90, H: 500, W: 360 };
  const info = new Map<string, Info>();
  let slots: HTMLElement[] = [];
  let sel: { k: 'col' | 'cell'; i: number; idx: number } | null = null;
  const colX = (i: number): number => L.x0 + i * (L.cw + L.gap);
  const nCols = kind === 'freecell' ? 8 : 10;

  const save = (): void => { try { localStorage.setItem(KEY(kind), JSON.stringify({ state: kind === 'freecell' ? fc : sp, hist: hist.slice(-40), started })); } catch { /* ignore */ } };
  function load(): boolean {
    try {
      const o = JSON.parse(localStorage.getItem(KEY(kind)) ?? 'null');
      if (!o) return false;
      if (kind === 'freecell') fc = o.state; else sp = o.state;
      hist = o.hist ?? []; started = !!o.started;
      return true;
    } catch { return false; }
  }
  function fresh(suits?: 1 | 2 | 4): void {
    over = false; started = false; hist = []; sel = null; layer.clear();
    if (kind === 'freecell') fc = FC.newGame(randomSeed()); else sp = SP.newGame(randomSeed(), suits ?? sp.suits);
    save(); render(true);
    jester.pick(QUIPS.start);
  }

  function computeLayout(): void {
    const W = board.clientWidth, H = board.clientHeight;
    const m = Math.max(4, Math.round(W * 0.012)), gap = Math.max(2, Math.round(W * (kind === 'spider' ? 0.006 : 0.008)));
    let cw = Math.min(110, Math.floor((W - 2 * m - (nCols - 1) * gap) / nCols));
    let ch = Math.round(cw * 1.4);
    const cap = kind === 'spider' ? 0.17 : 0.2;
    if (ch > H * cap) { ch = Math.floor(H * cap); cw = Math.floor(ch / 1.4); }
    const x0 = Math.round((W - (nCols * cw + (nCols - 1) * gap)) / 2);
    const topY = Math.round(m * 0.9);
    L = { cw, ch, m, gap, x0, topY, tabY: topY + ch + Math.round(gap * 3), H, W };
    layer.setSize(cw, ch);
    slots.forEach((s) => s.remove()); slots = [];
    const mk = (x: number, y: number, cls = '', txt = '', data = ''): void => {
      const el = h('div', { class: `slot ${cls}`, 'data-slot': data }, txt);
      el.style.transform = `translate3d(${x}px,${y}px,0)`; el.style.zIndex = '0';
      layerEl.prepend(el); slots.push(el);
    };
    if (kind === 'freecell') {
      for (let i = 0; i < 4; i++) mk(colX(i), L.topY, '', '', `cell${i}`);
      SUITS.forEach((s, i) => mk(colX(4 + i), L.topY, `suit-${s}`, SUIT_SYMBOL[s], `found${i}`));
    } else mk(colX(9), L.topY, 'recycle', '', 'stock');
    for (let i = 0; i < nCols; i++) mk(colX(i), L.tabY, '', '', `col${i}`);
  }

  let dealing = false; // a Spider stock deal: stagger the ten cards across the columns
  function render(deal = false): void {
    if (!L.W) computeLayout();
    info.clear();
    const keep = new Set<string>();
    const origin = kind === 'freecell' ? { x: colX(3), y: L.topY } : { x: colX(9), y: L.topY };
    const put = (id: string, x: number, y: number, z: number, up: boolean, inf: Info, delay = 0, flat = false, face = id): void => {
      keep.add(id); info.set(id, inf);
      layer.place(id, { x, y, z, up, delay, from: deal ? { x: origin.x, y: origin.y, up: false } : undefined }, face);
      layer.el(id)?.classList.toggle('flat', flat);
    };
    let order = 0;
    if (kind === 'freecell') {
      fc.cells.forEach((c, i) => c && put(c.id, colX(i), L.topY, 5, true, { k: 'cell', i, idx: 0 }));
      fc.found.forEach((f, i) => f.forEach((c, j) => put(c.id, colX(4 + i), L.topY, 10 + j, true, { k: 'found', i, idx: j }, 0, j < f.length - 1)));
      const room = L.H - L.m - L.tabY - L.ch;
      fc.cols.forEach((col, i) => {
        const off = col.length > 1 ? Math.min(L.ch * 0.56, room / (col.length - 1)) : 0;
        col.forEach((c, j) => put(c.id, colX(i), L.tabY + j * off, 20 + j, true, { k: 'col', i, idx: j }, deal ? order++ * 28 : 0));
      });
    } else {
      sp.stock.forEach((c, i) => {
        const g = Math.floor((sp.stock.length - 1 - i) / 10);
        put(c.uid, colX(9 - g), L.topY, 2 + i, false, { k: 'stock', i: 0, idx: i }, 0, true, c.id);
      });
      const room = L.H - L.m - L.tabY - L.ch;
      sp.cols.forEach((col, i) => {
        const nd = col.filter((c) => !c.up).length, nu = col.length - nd;
        let dOff = L.ch * 0.16, uOff = L.ch * 0.5;
        const natural = nd * dOff + Math.max(0, nu - 1) * uOff;
        if (natural > room) { const f = clamp(room / natural, 0.35, 1); dOff *= f; uOff *= f; }
        let y = L.tabY;
        col.forEach((c, j) => { put(c.uid, colX(i), y, 20 + j, c.up, { k: 'col', i, idx: j }, deal ? order++ * 14 : dealing ? i * 80 : 0, false, c.id); y += c.up ? uOff : dOff; });
      });
    }
    layer.prune(keep);
    // selection highlight
    layerEl.querySelectorAll('.card.sel').forEach((e) => e.classList.remove('sel'));
    if (sel) selectedIds().forEach((id) => layer.el(id)?.classList.add('sel'));
    if (kind === 'spider') slots[0]?.classList.toggle('recycle', false);
    updateUI();
  }

  function selectedIds(): string[] {
    if (!sel) return [];
    if (kind === 'freecell') { if (sel.k === 'cell') return fc.cells[sel.i] ? [fc.cells[sel.i]!.id] : []; return fc.cols[sel.i].slice(sel.idx).map((c) => c.id); }
    return sp.cols[sel.i].slice(sel.idx).map((c) => c.uid);
  }

  function updateUI(): void {
    if (kind === 'freecell') { info1.textContent = `Moves ${fc.moves}`; info2.textContent = `Home ${fc.found.reduce((a, f) => a + f.length, 0)}/52`; }
    else { info1.textContent = `Score ${sp.score}`; info2.textContent = `Runs ${sp.done}/8 · deals ${sp.stock.length / 10}`; }
    (undoBtn as HTMLButtonElement).disabled = !hist.length || over;
    finishBtn.style.visibility = !over && kind === 'freecell' && FC.canAutoFinish(fc) && !FC.isWon(fc) ? '' : 'hidden';
  }

  function commit(next: FC.FState | SP.SState): void {
    hist.push(kind === 'freecell' ? JSON.parse(JSON.stringify(fc)) : JSON.parse(JSON.stringify(sp)));
    if (hist.length > 120) hist.shift();
    if (kind === 'freecell') fc = next as FC.FState; else sp = next as SP.SState;
    sel = null;
    if (!started) { started = true; mutateStats((s) => { const k = (s[kind] ??= { played: 0, won: 0 }); k.played++; }); }
    render(); save();
    if (kind === 'freecell') runAuto();
    if (kind === 'freecell' ? FC.isWon(fc) : SP.isWon(sp)) return win();
    window.setTimeout(checkStuck, 400);
  }
  function checkStuck(): void {
    if (over) return;
    const stuck = kind === 'freecell' ? !FC.legalMoves(fc).length : SP.hint(sp) === null;
    if (stuck) jester.pick(QUIPS.stuck, true);
  }

  function runAuto(): void {
    window.clearTimeout(auto);
    const m = FC.nextAuto(fc);
    if (!m || over) return;
    auto = window.setTimeout(() => {
      const r = FC.apply(fc, m);
      if (!r.ok) return;
      sfx.place();
      fc = r.state; render(); save();
      if (FC.isWon(fc)) return win();
      runAuto();
    }, settings().reduceMotion ? 60 : 260);
  }
  function autoFinish(): void {
    const step = (): void => {
      if (over) return;
      const m = FC.nextAuto(fc) ?? FC.hint(fc);
      if (!m) return;
      const r = FC.apply(fc, m); if (!r.ok) return;
      fc = r.state; sfx.place(); render();
      if (FC.isWon(fc)) { save(); return win(); }
      window.setTimeout(step, settings().reduceMotion ? 30 : 140);
    };
    step();
  }

  function undo(): void {
    if (over || !hist.length) return;
    window.clearTimeout(auto);
    const prev = hist.pop();
    if (kind === 'freecell') fc = prev as FC.FState; else sp = prev as SP.SState;
    sel = null; sfx.select(); render(); save();
  }

  function fail(msg: string): void { sfx.error(); flash(msg); }
  function flash(msg: string): void {
    info2.textContent = msg;
    window.setTimeout(updateUI, 1800);
  }

  // ---------- moves ----------
  function tryFC(to: { k: 'col' | 'cell' | 'found'; i: number }): boolean {
    if (!sel) return false;
    const count = sel.k === 'cell' ? 1 : fc.cols[sel.i].length - sel.idx;
    const r = FC.apply(fc, { from: { k: sel.k, i: sel.i }, to, count });
    if (!r.ok) { fail(r.error); return false; }
    to.k === 'found' ? sfx.place() : sfx.slide();
    commit(r.state);
    return true;
  }
  function trySP(to: number): boolean {
    if (!sel) return false;
    const r = SP.move(sp, sel.i, sel.idx, to);
    if (!r.ok) { fail(r.error); return false; }
    sfx.slide();
    if (r.completed) { window.setTimeout(() => sfx.win(), 250); jester.pick(QUIPS.nice, true); }
    commit(r.state);
    return true;
  }
  function dealSpider(): void {
    const r = SP.deal(sp);
    if (!r.ok) return fail(r.error);
    sfx.deal(); dealing = true; commit(r.state); dealing = false;
  }
  /** second tap on the same selection: send it to the best place */
  function autoSend(): void {
    if (!sel) return;
    if (kind === 'freecell') {
      const cs = FC.cardsAt(fc, { k: sel.k, i: sel.i }, sel.k === 'cell' ? 1 : fc.cols[sel.i].length - sel.idx);
      if (!cs) return;
      if (cs.length === 1) { const fi = FC.foundIndex(fc, cs[0]); if (fi >= 0 && tryFC({ k: 'found', i: fi })) return; }
      for (let i = 0; i < 8; i++) if (!(sel.k === 'col' && sel.i === i) && fc.cols[i].length && FC.apply(fc, { from: { k: sel.k, i: sel.i }, to: { k: 'col', i }, count: cs.length }).ok) { tryFC({ k: 'col', i }); return; }
      const cell = fc.cells.findIndex((c) => !c);
      if (cs.length === 1 && sel.k === 'col' && cell >= 0) { tryFC({ k: 'cell', i: cell }); return; }
      const e = fc.cols.findIndex((c) => !c.length);
      if (e >= 0 && tryFC({ k: 'col', i: e })) return;
      fail('Nowhere to go with that');
    } else {
      const lead = sp.cols[sel.i][sel.idx];
      const cands = sp.cols.map((c, i) => ({ c, i })).filter(({ c, i }) => i !== sel!.i && SP.canDrop(c, lead));
      cands.sort((a, b) => Number(b.c.length > 0 && b.c[b.c.length - 1].suit === lead.suit) - Number(a.c.length > 0 && a.c[a.c.length - 1].suit === lead.suit) || Number(b.c.length > 0) - Number(a.c.length > 0));
      if (!cands.length) return fail('Nowhere to go with that');
      trySP(cands[0].i);
    }
  }

  // ---------- hints ----------
  function showHint(): void {
    if (over) return;
    const marks: HTMLElement[] = [];
    if (kind === 'freecell') {
      const m = FC.hint(fc);
      if (!m) return jester.say('No moves left. A fresh deal, perhaps?', true);
      sel = m.from.k === 'found' ? null : { k: m.from.k, i: m.from.i, idx: m.from.k === 'col' ? fc.cols[m.from.i].length - m.count : 0 };
      render();
      const slot = slots.find((s) => s.dataset.slot === (m.to.k === 'col' ? (fc.cols[m.to.i].length ? '' : `col${m.to.i}`) : `${m.to.k}${m.to.i}`));
      const top = m.to.k === 'col' && fc.cols[m.to.i].length ? layer.el(fc.cols[m.to.i][fc.cols[m.to.i].length - 1].id) : null;
      if (slot) marks.push(slot); if (top) marks.push(top);
    } else {
      const m = SP.hint(sp);
      if (!m) return jester.say('No moves left. A fresh deal, perhaps?', true);
      if ('deal' in m) { const top = sp.stock[sp.stock.length - 1]; const el = top ? layer.el(top.uid) : null; if (el) marks.push(el); }
      else {
        sel = { k: 'col', i: m.from, idx: m.idx }; render();
        const dst = sp.cols[m.to];
        const el = dst.length ? layer.el(dst[dst.length - 1].uid) : slots.find((s) => s.dataset.slot === `col${m.to}`);
        if (el) marks.push(el);
      }
    }
    sfx.select();
    marks.forEach((el) => el.classList.add(el.classList.contains('slot') ? 'hl' : 'hint'));
    window.setTimeout(() => marks.forEach((el) => el.classList.remove('hl', 'hint')), 1900);
  }

  // ---------- input ----------
  layerEl.addEventListener('pointerdown', (e) => {
    if (over) return;
    const t = e.target as HTMLElement;
    const cardEl = t.closest<HTMLElement>('.card');
    const slotEl = t.closest<HTMLElement>('.slot');
    const inf = cardEl?.dataset.id ? info.get(cardEl.dataset.id) : undefined;
    const slot = slotEl?.dataset.slot ?? '';
    if (kind === 'spider' && (inf?.k === 'stock' || slot === 'stock')) return dealSpider();
    // find the target location
    let target: { k: 'col' | 'cell' | 'found'; i: number } | null = null;
    if (inf && inf.k !== 'stock') target = { k: inf.k, i: inf.i };
    else if (slot) { const mm = /^(col|cell|found)(\d+)$/.exec(slot); if (mm) target = { k: mm[1] as 'col', i: Number(mm[2]) }; }
    if (!target) { sel = null; return render(); }
    const pickable = (k: 'col' | 'cell', i: number, idx: number): boolean => {
      if (kind === 'freecell') return k === 'cell' ? !!fc.cells[i] : !!FC.cardsAt(fc, { k, i }, fc.cols[i].length - idx);
      return SP.runStart(sp.cols[i], idx);
    };
    // tapping the current selection again: auto-send
    if (sel && inf && inf.k === sel.k && inf.i === sel.i && (sel.k === 'cell' || inf.idx >= sel.idx)) return autoSend();
    if (sel) {
      const ok = kind === 'freecell' ? tryFC(target) : target.k === 'col' ? trySP(target.i) : false;
      if (ok) return;
      sel = null;
    }
    if (inf && (inf.k === 'col' || inf.k === 'cell') && pickable(inf.k, inf.i, inf.idx)) { sel = { k: inf.k, i: inf.i, idx: inf.idx }; sfx.select(); }
    else if (inf && inf.k === 'col') fail(kind === 'freecell' ? 'Not a run you can lift' : 'Only a run of one suit, in order');
    render();
  });

  function win(): void {
    over = true; window.clearTimeout(auto);
    sfx.win(); sfx.cheer(); celebrate(root);
    mutateStats((s) => { const k = (s[kind] ??= { played: 0, won: 0 }); k.won++; });
    try { localStorage.removeItem(KEY(kind)); } catch { /* ignore */ }
    jester.pick(QUIPS.win, true);
    window.setTimeout(() => {
      const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
        h('div', { class: 'eyebrow' }, kind === 'freecell' ? 'FreeCell' : 'Spider'), h('h2', {}, 'Magnifique!'),
        h('p', { class: 'muted' }, kind === 'freecell' ? `Solved in ${fc.moves} moves.` : `Cleared with a score of ${sp.score}.`),
        h('p', { class: 'ask' }, 'Play another round?'),
      h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'),
          h('button', { class: 'btn primary', onclick: () => { ov.remove(); fresh(); } }, 'Yes, play again'))));
      root.append(ov);
    }, settings().reduceMotion ? 200 : 1400);
  }

  /** Cancel: drops a card selection if there is one, otherwise offers to cancel (abandon) the whole game. */
  function cancel(): void {
    if (sel) { sel = null; sfx.select(); render(); return; }
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
      h('h2', {}, 'Cancel this game?'),
      h('p', { class: 'muted' }, started && !over ? 'Your progress in this game will be discarded.' : 'Leave this table and go back to the games.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => ov.remove() }, 'Keep playing'),
        h('button', { class: 'btn primary', onclick: () => { ov.remove(); try { localStorage.removeItem(KEY(kind)); } catch { /* ignore */ } nav.go('games'); } }, 'Cancel game'))));
    root.append(ov);
  }

  function confirmNew(): void {
    const mkSuit = (n: 1 | 2 | 4, label: string): HTMLElement => h('button', { class: 'btn', onclick: () => { ov.remove(); fresh(n); } }, label);
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
      h('h2', {}, 'New deal'),
      h('p', { class: 'muted' }, started && !over ? 'Your current game will be abandoned.' : kind === 'spider' ? 'How many suits?' : 'Shuffle a fresh deal?'),
      h('div', { class: 'row' }, ...(kind === 'spider'
        ? [mkSuit(1, '1 suit · easy'), mkSuit(2, '2 suits'), mkSuit(4, '4 suits · hard')]
        : [h('button', { class: 'btn primary', onclick: () => { ov.remove(); fresh(); } }, 'New deal')])),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Keep playing'))));
    root.append(ov);
  }

  preloadCrowd();
  const ro = new ResizeObserver(() => { if (!board.clientWidth) return; computeLayout(); render(); });
  requestAnimationFrame(() => {
    computeLayout(); ro.observe(board);
    if (params.resume && load()) render(); else { if (kind === 'spider') sp = SP.newGame(randomSeed(), params.suits ?? 1); else fc = FC.newGame(randomSeed()); started = false; save(); render(true); }
  });
  (window as unknown as { __bcDebug: unknown }).__bcDebug = { fc: () => fc, sp: () => sp, win: () => { if (kind === 'freecell') { fc.found = SUITS.map((s) => Array.from({ length: 13 }, (_, i) => ({ id: `${i + 1}${s}`, suit: s, rank: i + 1 }))); fc.cols = fc.cols.map(() => []); render(); win(); } } };
  return { el: root, destroy() { window.clearTimeout(auto); ro.disconnect(); jester.destroy(); env.destroy(); } };
}
