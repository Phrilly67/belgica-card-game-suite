// UNO table: you against 1-3 computer players. Match the suit or the rank; call Uno! within 5 seconds of reaching one card.
import { aiNames } from '../core/ainames';
import { Card, RANK_LABEL, SUIT_SYMBOL, Suit } from '../core/cards';
import { RAction, RState, RView, SUIT_NAMES, canPlay, isJoker, UNO_SECONDS, matchWinner, playable } from '../games/rush/engine';
import { GameClient, GameHost } from '../net/gtable';
import { rushAdapter } from '../net/rushgame';
import type { HostSetup } from '../net/htable';
import { listDecks, preloadDeck } from '../decks/registry';
import { preloadCrowd, sfx } from './audio';
import { FAN_DROP, fanAt } from './fan';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { ruleBox } from './rulebox';
import { exitButton, gameTitle, musicButton, rulesButton } from './exit';
import { Nav } from './nav';
import { onSettings, ownLook, setLookOverride, settings } from './settings';
import { SpriteLayer } from './sprites';
import { OPP_FAN, drawFan } from './oppfan';
import { mutateStats } from './stats';

const SAVE = 'bc.rush.v1';
export interface RushParams {
  resume?: boolean; players?: number;
  /** family table: the seats and open channels of the lobby (host), or this seat's detached client link (guest) */
  online?: { host?: HostSetup; guest?: ConstructorParameters<typeof GameClient>[0] };
}
export const hasSavedRush = (): boolean => { try { const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null'); return !!o && matchWinner(o.state) === null; } catch { return false; } };
const matchOver = (v: RView): number | null => { const m = Math.max(...v.scores); return m >= v.target ? v.scores.indexOf(m) : null; };
export const COLOUR_HEX: Record<Suit, string> = { S: '#2b2f3a', H: '#c62828', D: '#d06a00', C: '#15803d' };
const AI_NAMES = aiNames();
interface Ctl { me: number; isHost: boolean; view(): RView | null; names(): string[]; error(): string; act(a: RAction): string | null; next(): void; onChange(fn: () => void): () => void; destroy(): void }

export function mountRush(nav: Nav, params: RushParams = {}): Screen {
  aiNames().forEach((n, i) => { AI_NAMES[i] = n; });
  const root = h('section', { class: 'screen' });
  const env = new Environment(root, true);
  const jester = new Jester(root);
  let host: GameHost<RState, RView, RAction> | null = null;
  let ctl: Ctl | null = null;
  let offSettings = (): void => undefined;
  const mountHost = (h2: GameHost<RState, RView, RAction>): void => {
    host = h2;
    h2.aiDelay = settings().lowPower ? 480 : settings().reduceMotion ? 420 : 950;
    ctl = { me: 0, isHost: true, view: () => h2.viewForSeat(0), names: () => h2.names(), error: () => '',
      act: (a) => h2.act(0, h2.token, a), next: () => h2.nextRound(), onChange: (fn) => h2.onChange(fn), destroy: () => h2.close() };
    if (!params.online) h2.onChange(() => { try { const s = h2.state; if (s && matchWinner(s) === null) localStorage.setItem(SAVE, JSON.stringify({ state: s })); else localStorage.removeItem(SAVE); } catch { /* ignore */ } });
    else { h2.look = ownLook(); offSettings = onSettings(() => h2.setLook(ownLook())); }
    if (!h2.state) h2.begin();
  };
  if (params.online?.guest) {
    const c = new GameClient<RView, RAction>(params.online.guest);
    c.onChange(() => { const lk = c.look; if (lk && listDecks().some((d) => d.id === lk.deck)) { preloadDeck(lk.deck); setLookOverride(lk); } });
    ctl = { me: c.seat, isHost: false, view: () => c.view, names: () => c.names, error: () => c.lastError, act: (a) => { c.act(a); return null; }, next: () => undefined, onChange: (fn) => c.onChange(fn), destroy: () => { setLookOverride(null); c.close(); } };
    Object.defineProperty(ctl, 'me', { get: () => c.seat });
  } else if (params.online?.host) {
    mountHost(new GameHost(rushAdapter(params.online.host.seats.length), params.online.host, AI_NAMES));
  } else if (params.resume) {
    try {
      const o = JSON.parse(localStorage.getItem(SAVE) ?? 'null');
      if (o?.state) { o.state.pending = 0; mountHost(GameHost.solo(rushAdapter(o.state.n), AI_NAMES, 'You', o.state.target, o.state as RState)); }
    } catch { ctl = null; }
  }
  const view = (): RView | null => ctl?.view() ?? null;
  const me = (): number => ctl?.me ?? 0;
  const nm = (p: number): string => (p === me() ? 'You' : ctl?.names()[p] || `Seat ${p + 1}`);

  const oppEl = h('div', { class: 'opps' });
  const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' });
  const board = h('div', { class: 'board' }, layerEl);
  const layer = new SpriteLayer(layerEl);
  const info = h('span', {});
  const dot = h('div', { class: 'rushtop' });
  board.append(dot);
  const drawBtn = h('button', { class: 'btn', onclick: () => doDraw() }, 'Draw');
  const passBtn = h('button', { class: 'btn', onclick: () => go({ t: 'pass' }) }, 'Pass');
  const belBtn = h('button', { class: 'btn primary unobtn', onclick: () => { const v = view(); if (v && v.owes === me()) { sfx.select(); go({ t: 'uno' }); } } }, 'UNO!');
  const playBtn = h('button', { class: 'btn primary', onclick: () => tapPlay() }, 'Play');
  root.append(h('div', { class: 'topbar' }, h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'), h('div', { class: 'grow' }, gameTitle('UNO'), h('div', { class: 'stats' }, info)), musicButton(), rulesButton('rush'), exitButton(nav, params.online ? 'bc.rush.online' : SAVE, params.online?.guest ? 'guest' : params.online?.host ? 'host' : 'solo')),
    oppEl, banner, board, h('div', { class: 'toolbar' }, drawBtn, passBtn, belBtn, playBtn));

  let L = { cw: 60, ch: 84, m: 8, W: 360, H: 500 };
  let selected = '';
  let owesKey = '';
  let owesTick = 0;
  let lastRound = -1, endShown = false;
  let lastMsg = '', prevLast = '', shownErr = '';
  const pile = { draw: { x: 0, y: 0 }, disc: { x: 0, y: 0 } };

  function layout(): void {
    const W = board.clientWidth, H = board.clientHeight;
    const cw = Math.round(Math.max(46, Math.min(92, W * 0.2, (H * 0.22) / 1.4)));
    L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H };
    layer.setSize(L.cw, L.ch);
  }
  const say = (msg: string, err = false): void => { if (err) { sfx.error(); ruleBox(root, msg); } banner.className = 'banner'; banner.textContent = msg; if (err) window.setTimeout(render, 2000); };

  /** every move goes through the controller: the host applies it, a guest asks the host */
  function go(a: RAction): boolean {
    if (!ctl) return false;
    const err = ctl.act(a);
    if (err) { say(err, true); return false; }
    selected = '';
    if (a.t === 'draw') sfx.slide(); else if (a.t === 'play') sfx.place();
    return true;
  }
  /** the table changed (my move, a computer's, another phone's): rule notices, then redraw */
  function onTable(): void {
    const v = view();
    if (!v) return;
    if (v.last && v.last !== prevLast && v.round === lastRound) {
      lastMsg = v.last;
      const m = /· (.*)$/.exec(v.last)?.[1] ?? '';
      if (/forgot to call Uno/.test(v.last)) { sfx.boo(); ruleBox(root, v.last.replace(/^.*(?=\S+ forgot)/, ''), 'Penalty'); }
      else if (/draws 2 and misses|skip|reverse|SUIT STORM/.test(m)) ruleBox(root, m.replace(/^SUIT STORM/, 'Suit Storm'), 'Special card');
    }
    prevLast = v.last;
    const err = ctl?.error();
    if (err && err !== shownErr) { shownErr = err; say(err, true); } else if (!err) shownErr = '';
    render();
  }
  const doDraw = (): void => { const v = view(); if (v && v.turn === me() && v.phase === 'play') go({ t: 'draw' }); };
  function tapPlay(): void {
    const v = view();
    if (!selected || !v) return;
    const c = v.hand.find((x) => x.id === selected);
    if (!c) return;
    if (!canPlay(v, c)) return say(`Needs ${SUIT_NAMES[v.colour]} or a ${RANK_LABEL[v.top.rank] || 'Joker'}`, true);
    if (isJoker(c) || c.rank === 1) return pickColour(c);
    go({ t: 'play', id: c.id });
  }
  function pickColour(c: Card): void {
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' }, h('h2', {}, isJoker(c) ? 'Suit Storm!' : 'Pick a suit'),
      h('p', { class: 'muted' }, isJoker(c) ? 'Name the suit; everyone else draws a card.' : 'Name the suit that comes next.'),
      h('div', { class: 'colourpick' }, ...(['S', 'H', 'D', 'C'] as Suit[]).map((s) =>
        h('button', { style: `background:${COLOUR_HEX[s]}`, 'aria-label': SUIT_NAMES[s], onclick: () => { ov.remove(); go({ t: 'play', id: c.id, colour: s }); } }, SUIT_SYMBOL[s]))),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => ov.remove() }, 'Cancel'))));
    root.append(ov);
  }

  /** the host applies the penalty when the five seconds run out; this only shows the countdown to the player who owes the call */
  function watchUno(v: RView): void {
    const key = v.owes === null || v.phase !== 'play' ? '' : `${v.round}:${v.owes}`;
    if (key !== owesKey) {
      owesKey = key; window.clearInterval(owesTick);
      if (key && v.owes === me()) {
        const t0 = Date.now(), set = (): void => { belBtn.textContent = `UNO! ${Math.max(0, UNO_SECONDS - Math.floor((Date.now() - t0) / 1000))}`; };
        set(); owesTick = window.setInterval(set, 250);
      }
    }
    belBtn.style.visibility = v.owes === me() && v.phase === 'play' ? '' : 'hidden';
  }

  function render(): void {
    const v = view();
    if (!v) return;
    if (!L.W) layout();
    const fresh = v.phase === 'play' && v.round !== lastRound;
    if (fresh) { lastRound = v.round; prevLast = v.last; endShown = false; selected = ''; layer.clear(); lastMsg = ''; }
    const { cw, ch, m, W, H } = L;
    const others = Array.from({ length: v.n - 1 }, (_, i) => (me() + 1 + i) % v.n);
    info.textContent = `Round ${v.round} · to ${v.target} · you ${v.scores[me()]}${others.map((p) => ` · ${nm(p).split(' ')[0]} ${v.scores[p]}`).join('')}`;
    oppEl.replaceChildren(...others.map((p) => h('div', { class: `opp${v.turn === p && v.phase === 'play' ? ' turn' : ''}` }, h('b', {}, nm(p)), h('span', {}, `${v.counts[p]} card${v.counts[p] === 1 ? '' : 's'}${v.counts[p] === 1 ? ' · UNO!' : ''}`))));
    const keep = new Set<string>();
    const put = (id: string, x: number, y: number, z: number, up: boolean, ex: { rot?: number; from?: { x: number; y: number; up?: boolean }; face?: string; delay?: number } = {}): void => { keep.add(id); layer.place(id, { x, y, z, up, rot: ex.rot, from: ex.from, delay: ex.delay }, ex.face ?? id); };
    const pilesY = Math.round(Math.max(Math.round(4 + ch * OPP_FAN + m + 4), (H - ch * 2.1 - m) * 0.42));
    pile.draw = { x: Math.round(W / 2 - cw - cw * 0.14), y: pilesY };
    pile.disc = { x: Math.round(W / 2 + cw * 0.14), y: pilesY };
    for (let i = 0; i < Math.min(3, v.drawCount); i++) put(`draw-${i}`, pile.draw.x - i * 1.5, pile.draw.y - i * 1.5, 1 + i, false, { face: '' });
    v.discard.forEach((c, i, a) => put(c.id, pile.disc.x + (i - a.length + 1) * 0.8, pile.disc.y, 1 + i, true,
      { from: !layer.has(c.id) && !fresh ? { x: Math.round(W / 2 - cw / 2), y: -ch, up: false } : undefined }));
    // hand
    const n = v.hand.length, step = n > 1 ? Math.min(cw * 0.7, (W - 2 * m - cw * 1.35) / (n - 1)) : 0;
    const x0 = Math.round((W - (cw + step * (n - 1))) / 2), handY = H - ch - m * 0.5 - ch * FAN_DROP, lift = ch * 0.3;
    const ok = v.turn === me() && v.phase === 'play' ? new Set(playable(v).map((c) => c.id)) : null;
    v.hand.forEach((c, i) => {
      const sel = selected === c.id, fp = fanAt(i, n, ch);
      put(c.id, x0 + i * step, handY + fp.dy - (sel ? lift : 0), 100 + i, true, { rot: fp.rot, from: !layer.has(c.id) ? { x: pile.draw.x, y: pile.draw.y, up: false } : undefined, delay: fresh ? i * 45 : 0 });
      const el = layer.el(c.id); el?.classList.toggle('sel', sel); el?.classList.toggle('dim', !!ok && !ok.has(c.id));
    });
    // the other players' hands, face down, under their names
    const lr = layerEl.getBoundingClientRect();
    for (let k = 0; k < others.length; k++) {
      const p = others[k];
      const chip = oppEl.children[k] as HTMLElement | undefined, r = chip?.getBoundingClientRect();
      const cx = r ? r.left - lr.left + r.width / 2 : W / 2, span = Math.max(r?.width ?? 90, 90);
      drawFan(layer, keep, `opp-${k}`, v.counts[p], { cx, cy: 4 + (ch * OPP_FAN) / 2, axis: 'h', side: 'top', maxSpan: span }, { W, H, cw, ch, m }, { x: pile.draw.x, y: pile.draw.y });
    }
    layer.prune(keep);
    dot.style.top = `${pilesY + ch + 6}px`;
    dot.innerHTML = `<span class="colourdot" style="background:${COLOUR_HEX[v.colour]}"></span>${SUIT_SYMBOL[v.colour]} ${SUIT_NAMES[v.colour]}`;

    const mine = v.turn === me() && v.phase === 'play';
    if (v.phase === 'ended') { banner.className = 'banner'; banner.textContent = lastMsg; }
    else if (mine) { banner.className = 'banner me'; banner.textContent = v.drewThis ? 'Play it, or pass' : lastMsg ? `${lastMsg} · your turn` : 'Your turn'; }
    else { banner.className = 'banner'; banner.textContent = lastMsg || `${nm(v.turn)} is thinking…`; }
    drawBtn.toggleAttribute('disabled', !mine || v.drewThis);
    drawBtn.textContent = 'Draw';
    passBtn.style.visibility = mine && v.drewThis ? '' : 'hidden';
    watchUno(v);
    playBtn.toggleAttribute('disabled', !(mine && selected));
    if (v.phase === 'ended' && !endShown) { endShown = true; window.setTimeout(showEnd, settings().reduceMotion ? 100 : 900); }
  }

  function showEnd(): void {
    const v = view();
    if (!v || !ctl) return;
    const mw = matchOver(v), won = v.winner === me(), w = v.winner ?? 0;
    mutateStats((x) => { x.rush ??= { rounds: 0, roundsWon: 0, matchesWon: 0 }; x.rush.rounds++; if (won) x.rush.roundsWon++; if (mw === me()) x.rush.matchesWon++; });
    if (won) { sfx.win(); sfx.cheer(); celebrate(root); } else { sfx.boo(); sfx.cheerOther(); }
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, `Round ${v.round}`),
      h('h2', {}, mw !== null ? (mw === me() ? 'You win the match!' : `${nm(mw)} wins the match`) : won ? 'You are out!' : `${nm(w)} is out`),
      h('p', { class: 'muted' }, `${won ? 'You score' : nm(w) + ' scores'} ${v.roundPts} from the cards left in hand.`),
      h('table', {}, h('tr', {}, h('td', {}, 'Player'), h('td', {}, 'Total')), ...v.scores.map((x, p) => h('tr', {}, h('td', {}, nm(p)), h('td', {}, String(x))))),
      ctl.isHost ? h('p', { class: 'ask' }, 'Play another round?') : h('p', { class: 'muted' }, 'Waiting for the host to start the next round…'),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'),
        ctl.isHost ? h('button', { class: 'btn primary', onclick: () => { ov.remove(); ctl!.next(); } }, mw !== null ? 'Yes, new match' : 'Yes, next round') : null)));
    root.append(ov);
  }

  layerEl.addEventListener('pointerdown', (e) => {
    const v = view();
    if (!v) return;
    const id = (e.target as HTMLElement).closest<HTMLElement>('.card')?.dataset.id;
    if (v.turn !== me() || v.phase !== 'play' || !id) return;
    if (id.startsWith('draw-')) return doDraw();
    if (!v.hand.some((c) => c.id === id)) return;
    if (selected === id) return tapPlay();
    selected = id; sfx.select(); render();
  });

  function start(n: number): void { mountHost(GameHost.solo(rushAdapter(n), AI_NAMES, 'You', 100)); ctl!.onChange(onTable); lastRound = -1; render(); }
  if (!ctl) {
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, 'UNO'), h('h2', {}, 'How many players?'),
      h('p', { class: 'muted' }, 'Match the suit or the rank. A = wild · 7 = draw 2 · J = skip · Q = reverse · Joker = Suit Storm. Down to one card? Press UNO! within 5 seconds or draw 2.'),
      h('div', { class: 'row' }, ...[2, 3, 4].map((n) => h('button', { class: 'btn primary', onclick: () => { ov.remove(); start(n); } }, `${n} players`))),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost', onclick: () => nav.go('games') }, 'Back'))));
    root.append(ov);
    if (params.players) { ov.remove(); start(params.players); }
  } else ctl.onChange(onTable);

  preloadCrowd();
  const ro = new ResizeObserver(() => { if (!board.clientWidth) return; layout(); render(); });
  requestAnimationFrame(() => { layout(); ro.observe(board); render(); });
  (window as unknown as { __bcDebug: unknown }).__bcDebug = { rush: () => host?.state, rushAct: (a: RAction) => ctl?.act(a), rushView: () => view(), rushStart: start };
  return { el: root, destroy() { window.clearInterval(owesTick); offSettings(); ctl?.destroy(); ro.disconnect(); jester.destroy(); env.destroy(); } };
}
