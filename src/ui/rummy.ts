// Rummy table UI. Talks to a Controller, so the same screen serves a hosted table (you + AI/family)
// and a remote seat. It only ever renders the RummyView it is given: it cannot see other hands.
import { ev, setMode, shareLink, shareResult } from '../core/analytics';
import { Card, SUITS } from '../core/cards';
import { PERSONALITIES } from '../games/rummy/ai';
import { RummyAction, RummyView, canLayOff, classify, layOffOrder } from '../games/rummy/engine';
import { Claim, GameChoice, HostSnapshot, JoinStatus, LobbySeat, StartCheck, TableClient, TableHost } from '../net/table';
import { MemoryHub, newRoomCode } from '../net/transport';
import { RelayStatus, clientLink, hostLinks, onlineAvailable } from '../net/connect';
import { FAN_DROP, fanAt } from './fan';
import { preloadCrowd, sfx } from './audio';
import { Screen, h } from './dom';
import { Environment } from './env';
import { Jester, celebrate } from './fx';
import { ruleBox } from './rulebox';
import { exitButton, gameTitle, musicButton, rulesButton } from './exit';
import { Nav } from './nav';
import { friendsPanel } from './menus';
import { presence } from '../net/presence';
import { onSettings, ownLook, setLookOverride, settings } from './settings';
import { listDecks, preloadDeck } from '../decks/registry';
import { SpriteLayer } from './sprites';
import { mutateStats } from './stats';

const SAVE = 'bc.rummy.v1';

interface Controller {
  isHost: boolean;
  view(): RummyView | null;
  act(a: RummyAction): string | null;
  onChange(fn: () => void): () => void;
  names(): string[];
  personalities(): (string | undefined)[];
  nextRound(): void;
  lobby(): { room: string; seats: LobbySeat[]; canStart: boolean; game: GameChoice | null; fill?: boolean } | null;
  chooseGame?(g: GameChoice, target: number): void;
  setFill?(on: boolean): void;
  /** host: may the table start now, and who is waiting to take over a quiet player's seat */
  startCheck?(): StartCheck;
  claims?(): Claim[];
  removeSeat?(i: number): void;
  approveClaim?(clientId: string): void;
  denyClaim?(clientId: string): void;
  /** guest: the state of our own join (confirmed by the host) and the actions that go with it */
  join?(): { status: JoinStatus; reason: string };
  retry?(): void;
  leave?(): void;
  start(): void;
  destroy(): void;
}

class LocalController implements Controller {
  isHost = true;
  private token: string;
  constructor(private host: TableHost, private room: string) {
    this.token = host.seatLocalHuman(host.seats[0]?.name === 'Open seat' ? 'You' : host.seats[0].name, 0).token;
  }
  view = () => this.host.viewForSeat(0);
  act(a: RummyAction): string | null {
    const v = this.view();
    return v ? this.host.actLocal(0, this.token, a, v.version) : 'No game';
  }
  onChange = (fn: () => void) => this.host.onChange(fn);
  names = () => this.host.seats.map((s) => s.name);
  personalities = () => this.host.seats.map((s) => s.personality);
  nextRound = () => this.host.newRound();
  lobby() {
    return this.host.state ? null : { room: this.room, seats: this.host.lobby(), canStart: true, game: this.host.game, fill: this.host.fillComputers };
  }
  chooseGame = (g: GameChoice, target: number) => this.host.setGame(g, target);
  setFill = (on: boolean) => this.host.setFill(on);
  startCheck = () => this.host.startCheck();
  claims = () => this.host.claims;
  removeSeat = (i: number) => this.host.removeSeat(i);
  approveClaim = (id: string) => this.host.approveClaim(id);
  denyClaim = (id: string) => this.host.denyClaim(id);
  start = () => this.host.start();
  destroy = () => this.host.close();
}

class RemoteController implements Controller {
  isHost = false;
  constructor(private client: TableClient, private room: string) {}
  view = () => this.client.view;
  act(a: RummyAction): string | null {
    this.client.lastError = '';
    this.client.act(a);
    return null;
  }
  onChange = (fn: () => void) => this.client.onChange(fn);
  names = () => this.client.lobby.map((s) => s.name);
  personalities = () => this.client.lobby.map((s) => s.personality);
  nextRound = () => this.client.nextRound();
  lobby() {
    return this.client.started && this.client.view && this.client.hasSeat ? null : { room: this.room, seats: this.client.lobby, canStart: false, game: this.client.game };
  }
  join = () => ({ status: this.client.status, reason: this.client.rejectReason });
  retry = () => this.client.retry();
  leave = () => this.client.leave();
  start = () => undefined;
  // leaving the lobby screen releases the seat; going Back out of a running game keeps it, so the player can come back (✕ leaves for good)
  destroy = () => { if (!this.client.view) this.client.leave(); this.client.close(); };
}

export interface RummyParams {
  mode?: 'local' | 'remote';
  players?: number;
  opponents?: string[];
  target?: number;
  share?: boolean;
  /** presence ids to invite as soon as the table is open */
  invite?: string[];
  resume?: boolean;
  room?: string;
  name?: string;
  /** set when the guest arrived through an in-app invitation (analytics only) */
  inviteId?: string;
  inviteSession?: string;
}

/** games that can be played online with family (more are added as they get multiplayer) */
const MP_GAMES = [
  { id: 'rummy-100', name: 'Rummy', detail: 'first to 100', target: 100 },
  { id: 'rummy-500', name: 'Rummy 500', detail: 'first to 500', target: 500 },
  { id: 'hearts', name: 'Hearts', detail: '4 players · first to 100', target: 100, seats: 4 },
  { id: 'rush', name: 'UNO', detail: '2–4 players · first to 100', target: 100 },
  { id: 'cribbage', name: 'Cribbage', detail: '2–4 players · first to 121', target: 121 },
  { id: 'spades', name: 'Spades', detail: '4 players · first to 500', target: 500, seats: 4 },
  { id: 'belote', name: 'Belote', detail: '4 players · first to 501', target: 501, seats: 4 },
  { id: 'canasta', name: 'Canasta', detail: '2 or 4 players · first to 5,000', target: 5000 },
  { id: 'president', name: 'President', detail: '3–7 players · 5 rounds', target: 5 }
];
/** games that leave this lobby for their own table screen */
const HANDOFF_ROUTE: Record<string, 'hearts' | 'rush' | 'canasta' | 'president' | 'cribbage' | 'spades' | 'belote'> = { belote: 'belote', hearts: 'hearts', rush: 'rush', canasta: 'canasta', president: 'president', cribbage: 'cribbage', spades: 'spades' };

export function hasSavedRummy(): boolean {
  try {
    const raw = localStorage.getItem(SAVE);
    if (!raw) return false;
    const s = JSON.parse(raw) as HostSnapshot;
    return !!s.state && s.state.phase !== 'ended';
  } catch {
    return false;
  }
}

export function mountRummy(nav: Nav, params: RummyParams = {}): Screen {
  const root = h('section', { class: 'screen' });
  const env = new Environment(root, true);
  const jester = new Jester(root);

  // ---------- controller ----------
  let ctl: Controller;
  let hostRef: TableHost | null = null;
  const inviteTimers: number[] = [];
  const relays: { status: RelayStatus; onStatus: (s: RelayStatus) => void }[] = [];
  let rejoin: (() => void) | null = null; // remote seats: ask the host for the current view again
  let room = params.room ?? newRoomCode();
  if (params.mode === 'remote') {
    const link = clientLink(room);
    const client = new TableClient(room, link.channel);
    relays.push(...(link.relay ? [link.relay] : []));
    let token: string | undefined;
    try { token = localStorage.getItem(`bc.seat.${room}`) ?? undefined; } catch { /* ignore */ }
    let wasSeated = false, wasAway = false;
    client.onChange(() => {
      setMode('online');
      if (client.status === 'seated' && !wasSeated) { wasSeated = true; ev('join_confirmed', { invite: params.inviteId, table: params.inviteSession, game: 'rummy' }); }
      if (client.status === 'reconnecting' && !wasAway) { wasAway = true; ev('reconnect', { table: params.inviteSession }); } else if (client.status === 'seated') wasAway = false;
      const lk = client.look; // the host's deck, card back and scene
      if (lk && listDecks().some((d) => d.id === lk.deck)) { preloadDeck(lk.deck); setLookOverride(lk); }
      // only a seat the host confirmed is worth remembering; credentials of a seat that is gone are forgotten
      try {
        if (client.hasSeat && client.token) localStorage.setItem(`bc.seat.${room}`, client.token);
        else if (client.status === 'rejected' || client.status === 'closed' || client.status === 'left') localStorage.removeItem(`bc.seat.${room}`);
      } catch { /* ignore */ }
    });
    let handed = false;
    client.onChange(() => { // the host chose another game: move this seat over to it
      if (!handed && client.started && client.game?.id && HANDOFF_ROUTE[client.game.id] && client.seat >= 0) { handed = true; nav.go(HANDOFF_ROUTE[client.game.id], { online: { guest: client.detach() } }); }
    });
    client.join(params.name || 'Guest', token);
    rejoin = () => client.resync(); // a wake-up or reconnect asks again within the same attempt
    ctl = new RemoteController(client, room);
  } else {
    let snap: HostSnapshot | undefined;
    if (params.resume) {
      try { snap = JSON.parse(localStorage.getItem(SAVE) ?? 'null') ?? undefined; } catch { snap = undefined; }
    }
    if (snap) room = snap.room;
    const n = snap?.seats.length ?? params.players ?? 3;
    const host = new TableHost(room, n, params.target ?? snap?.target ?? 100, snap);
    host.look = ownLook();
    host.needsGame = !!params.share && !snap; // family tables: the host chooses the game first
    if (params.share && !snap) { setMode('online'); ev('table_created', { table: presence.tableKey() }); }
    hostRef = host;
    host.aiDelay = settings().lowPower ? 450 : settings().reduceMotion ? 500 : 900;
    if (!snap) {
      const ops = params.opponents ?? [];
      host.seats[0] = { kind: 'human', name: settings().playerName.trim() || (params.share ? 'Host' : 'You'), connected: true };
      for (let i = 1; i < n; i++) if (!params.share) host.setSeatAi(i, ops[i - 1] ?? PERSONALITIES[1].id);
      else if (ops[i - 1]) host.setSeatAi(i, ops[i - 1]);
    }
    if (params.share) for (const l of hostLinks(room)) { host.addChannel(l.channel); if (l.relay) relays.push(l.relay); }
    if (params.share && params.invite?.length && !snap) inviteTimers.push(window.setTimeout(() => params.invite!.forEach((id) => presence.invite(id, room)), 1500)); // the invitation retries itself until acknowledged
    else host.addChannel(new MemoryHub().create());
    ctl = new LocalController(host, room);
    if (!snap && !params.share) host.start();
    ctl.onChange(() => {
      try { localStorage.setItem(SAVE, JSON.stringify(host.snapshot())); } catch { /* ignore */ }
    });
  }

  // ---------- DOM ----------
  const oppsEl = h('div', { class: 'opps' });
  const banner = h('div', { class: 'banner' });
  const layerEl = h('div', { class: 'layer' });
  const board = h('div', { class: 'board' }, layerEl, oppsEl);
  const sortBtn = h('button', { class: 'btn', onclick: () => sortHand() }, '⇅ Sort');
  const meldBtn = h('button', { class: 'btn primary', onclick: () => doMeld() }, 'Meld');
  const discardBtn = h('button', { class: 'btn', onclick: () => doDiscard() }, 'Discard');
  const roundEl = h('span', {});
  // the screen's name stays neutral until the host has chosen a game
  const titleEl = gameTitle(params.share || params.mode === 'remote' ? 'Family table' : 'Rummy');
  let gameName: string | null = null;
  const layer = new SpriteLayer(layerEl);
  root.append(
    h('div', { class: 'topbar' },
      h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go('games') }, '←'),
      h('div', { class: 'grow' }, titleEl, h('div', { class: 'stats' }, roundEl)),
      musicButton(), rulesButton('rummy'), exitButton(nav, SAVE, () => (params.share ? 'host' : params.mode === 'remote' ? 'guest' : 'solo'), () => ctl.leave?.())
    ),
    banner, board,
    h('div', { class: 'toolbar' }, sortBtn, meldBtn, discardBtn)
  );

  // ---------- local UI state ----------
  let handOrder: string[] = [];
  const selected = new Set<string>();
  let sortMode: 'suit' | 'rank' = 'suit';
  let L = { cw: 64, ch: 90, m: 8, W: 360, H: 500 };
  let lastRound = -1;
  let lastPhase = '';
  let endShown = false;
  let errTimer = 0;
  let hitEls: HTMLElement[] = [];
  const handGeom = { x0: 0, step: 30, y: 0, n: 0 };
  const pileXY = { stock: { x: 0, y: 0 }, discard: { x: 0, y: 0 } };
  const meldRects = new Map<number, { x: number; y: number; w: number; h: number }>();
  /** where a card dragged from a pile was let go: the drawn card starts its glide from there */
  let pendingDraw: { x: number; y: number; up: boolean; index: number } | null = null;

  /** opponents' hands, drawn as small face-down fans under their names: where each fan sits */
  const fanXY = new Map<number, { x: number; y: number }>();
  const chipXY = (seat: number): { x: number; y: number } => {
    const f = fanXY.get(seat);
    if (f) return f;
    const chip = oppsEl.querySelector<HTMLElement>(`[data-seat="${seat}"]`);
    const lr = layerEl.getBoundingClientRect();
    if (!chip) return { x: L.W / 2 - L.cw / 2, y: -L.ch };
    const r = chip.getBoundingClientRect();
    return { x: r.left - lr.left + r.width / 2 - L.cw / 2, y: r.top - lr.top + r.height / 2 - L.ch / 2 };
  };

  function layout(): void {
    const W = board.clientWidth;
    const H = board.clientHeight;
    const cw = Math.round(Math.max(48, Math.min(96, W * 0.2, H * 0.24 / 1.4)));
    L = { cw, ch: Math.round(cw * 1.4), m: Math.max(6, Math.round(W * 0.02)), W, H };
    layer.setSize(L.cw, L.ch);
  }

  function showError(msg: string): void {
    sfx.error(); ruleBox(root, msg);
    banner.className = 'banner';
    banner.textContent = msg;
    clearTimeout(errTimer);
    errTimer = window.setTimeout(render, 2200);
  }

  // ---------- actions ----------
  function act(a: RummyAction): boolean {
    const err = ctl.act(a);
    if (err) {
      showError(err);
      return false;
    }
    return true;
  }
  function doMeld(): void {
    const ids = [...selected];
    if (act({ t: 'meld', ids })) {
      selected.clear();
      sfx.meld();
    }
  }
  function doDiscard(): void {
    const id = [...selected][0];
    if (selected.size !== 1) return;
    if (act({ t: 'discard', id })) {
      selected.clear();
      sfx.place();
    }
  }
  function sortHand(): void {
    const v = ctl.view();
    if (!v) return;
    sortMode = sortMode === 'suit' ? 'rank' : 'suit';
    const key = (c: Card): number => (sortMode === 'suit' ? SUITS.indexOf(c.suit) * 20 + c.rank : c.rank * 10 + SUITS.indexOf(c.suit));
    handOrder = v.hand.slice().sort((a, b) => key(a) - key(b)).map((c) => c.id);
    sfx.slide();
    render();
  }

  // ---------- rendering ----------
  function render(): void {
    const lob = ctl.lobby();
    const v = ctl.view();
    if (lob || !v) return renderLobby(lob);
    root.querySelector('.lobby')?.remove();
    root.classList.remove('inlobby');
    titleEl.textContent = gameName ?? 'Rummy';
    if (!L.W) layout();

    const names = ctl.names();
    const pers = ctl.personalities();
    const me = v.me;
    const fresh = v.round !== lastRound;
    if (fresh) {
      lastRound = v.round;
      endShown = false;
      selected.clear();
      handOrder = [];
      layer.clear();
    }
    roundEl.textContent = `Round ${v.round} · first to ${v.target}`;

    // opponents
    oppsEl.replaceChildren(
      ...names.flatMap((nm, i) =>
        i === me ? [] : [h('div', { class: `opp${v.turn === i && v.phase !== 'ended' ? ' turn' : ''}`, 'data-seat': String(i) },
          h('b', {}, nm), h('span', {}, `${v.handCounts[i]} cards · ${v.scores[i]} pts`), h('div', { class: 'say' }))]
      )
    );

    // hand order: keep what the player arranged, append new cards, drop played ones
    const ids = new Set(v.hand.map((c) => c.id));
    handOrder = handOrder.filter((id) => ids.has(id));
    for (const c of v.hand) {
      if (handOrder.includes(c.id)) continue;
      // a card dragged in from a pile lands where it was dropped in the hand
      if (pendingDraw && !fresh) handOrder.splice(Math.min(pendingDraw.index, handOrder.length), 0, c.id);
      else handOrder.push(c.id);
    }
    for (const id of [...selected]) if (!ids.has(id)) selected.delete(id);
    const byId = new Map(v.hand.map((c) => [c.id, c]));

    const { cw, ch, m, W, H } = L;
    const gap = Math.round(cw * 0.25);
    const lift0 = ch * 0.3;
    const handY0 = H - ch - m * 0.5 - ch * FAN_DROP;
    const FAN = 0.42; // opponents' face-down hands at 42 % size
    // seats around the table: left, top-middle, right (one opponent sits at the top, two on the sides)
    const oppSeats: number[] = [];
    for (let k = 1; k < v.players; k++) oppSeats.push((me + k) % v.players);
    const slotNames = oppSeats.length === 1 ? ['top'] : oppSeats.length === 2 ? ['left', 'right'] : ['left', 'top', 'right'];
    const chipW = oppSeats.length === 1 ? 130 : Math.max(80, Math.min(98, Math.round(W / 2 - cw - gap / 2) - m * 2));
    const chips = oppSeats.map((seat) => oppsEl.querySelector<HTMLElement>(`[data-seat="${seat}"]`)!);
    chips.forEach((c) => { c.style.width = `${chipW}px`; });
    const chipH = Math.max(...chips.map((c) => c.offsetHeight), 44);
    const blockH = Math.round(chipH + 3 + ch * FAN + 4);
    const hasTop = slotNames.includes('top');
    const hasSides = slotNames.some((s) => s !== 'top');
    const rowY = hasTop ? Math.round(2 + blockH + m * 0.5) : 2;
    const fanTops = new Map<number, number>();
    oppSeats.forEach((seat, i) => {
      const slotName = slotNames[i];
      const x = slotName === 'left' ? m : slotName === 'right' ? W - m - chipW : Math.round((W - chipW) / 2);
      const y = slotName === 'top' ? 2 : rowY;
      chips[i].style.left = `${x}px`;
      chips[i].style.top = `${y}px`;
      fanTops.set(seat, y + chipH + 3);
    });
    const baseTop = hasTop && !hasSides ? rowY : hasTop ? rowY : 2;
    const sideBottom = hasSides ? rowY + blockH : 0;
    const pilesY = v.melds.length ? baseTop : Math.max(baseTop, Math.round((handY0 - lift0 - ch) * 0.4));
    pileXY.stock = { x: Math.round(W / 2 - cw - gap / 2), y: pilesY };
    pileXY.discard = { x: Math.round(W / 2 + gap / 2), y: pilesY };
    const lift = ch * 0.3;
    const handY = H - ch - m * 0.5 - ch * FAN_DROP;
    const n = v.hand.length;
    const step = n > 1 ? Math.min(cw * 0.72, (W - 2 * m - cw * 1.35) / (n - 1)) : 0; // 1.35: room for the tilted end cards
    const x0 = Math.round((W - (cw + step * (n - 1))) / 2);
    Object.assign(handGeom, { x0, step, y: handY, n });

    const keep = new Set<string>();
    const myTurn = v.turn === me && v.phase !== 'ended';
    const prev = (v.turn - 1 + v.players) % v.players;
    const put = (id: string, X: number, Y: number, z: number, up: boolean, extra: { s?: number; rot?: number; from?: { x: number; y: number; up?: boolean }; delay?: number; sel?: boolean; cardId?: string } = {}): void => {
      keep.add(id);
      const s = extra.s ?? 1;
      const x = X - (cw * (1 - s)) / 2;
      const y = Y - (ch * (1 - s)) / 2;
      layer.place(id, { x, y, z, up, scale: s, rot: extra.rot, from: extra.from, delay: extra.delay }, extra.cardId ?? id);
      layer.el(id)?.classList.toggle('sel', !!extra.sel);
    };

    // opponents' hands: one face-down card per card they hold (backs only: the faces never reach this device)
    const lr = layerEl.getBoundingClientRect();
    fanXY.clear();
    for (let seat = 0; seat < v.players; seat++) {
      if (seat === me) continue;
      const chip = oppsEl.querySelector<HTMLElement>(`[data-seat="${seat}"]`);
      const r = chip?.getBoundingClientRect();
      const cx = r ? r.left - lr.left + r.width / 2 : W / 2;
      const fanTop = fanTops.get(seat) ?? 4;
      const count = v.handCounts[seat];
      const vw = cw * FAN;
      const span = Math.min(Math.max(r?.width ?? 90, 90) - vw, count * vw * 0.3);
      const stepF = count > 1 ? span / (count - 1) : 0;
      fanXY.set(seat, { x: cx - cw / 2, y: fanTop + (ch * FAN) / 2 - ch / 2 });
      const shown = v.phase === 'ended' ? v.revealed?.[seat] : undefined;
      if (shown && shown.length) {
        // the round is over: this player's leftover cards are laid face up on the table, one by one
        const ss = 0.5, stepR = Math.min(cw * ss * 0.75, (W - 2 * m - cw * ss) / Math.max(1, shown.length - 1));
        const rowW = cw * ss + stepR * (shown.length - 1);
        const rowIdx = [...Array(v.players).keys()].filter((q) => q !== me).indexOf(seat);
        const ry = handY - lift - m - (rowIdx + 1) * (ch * ss + m * 0.6);
        let before = 0;
        for (let q = 0; q < seat; q++) if (q !== me) before += v.revealed?.[q]?.length ?? 0;
        shown.forEach((c, k) => {
          put(`opp-${seat}-${k}`, (W - rowW) / 2 + k * stepR, ry, 500 + k, true, { s: ss, cardId: c.id, delay: (before + k) * 170 });
        });
        for (let k = shown.length; k < count; k++) put(`opp-${seat}-${k}`, cx, fanTop, 40 + k, false, { s: FAN, cardId: '' });
        continue;
      }
      for (let k = 0; k < count; k++) {
        const t = count > 1 ? k / (count - 1) - 0.5 : 0;
        const id = `opp-${seat}-${k}`;
        const isNew = !layer.has(id);
        put(id, cx - vw / 2 + (k - (count - 1) / 2) * stepF, fanTop + Math.abs(t) * 6, 40 + k, false, {
          s: FAN, rot: t * Math.min(26, count * 3), cardId: '',
          // a card that just arrived in an opponent's hand flies in from the draw pile
          from: isNew && !fresh ? { x: pileXY.stock.x, y: pileXY.stock.y, up: false } : undefined
        });
      }
    }

    // stock pile (face-down; contents unknown to the client by design)
    const stockLayers = Math.min(3, v.stockCount);
    for (let i = 0; i < stockLayers; i++) put(`stock-${i}`, pileXY.stock.x - i * 1.5, pileXY.stock.y - i * 1.5, 1 + i, false, { cardId: '' });

    // discard pile: last 4 visible
    const dis = v.discard.slice(-4);
    dis.forEach((c, i) => {
      const fromSeat = v.phase === 'draw' ? prev : -1;
      const from = !layer.has(c.id) && fromSeat >= 0 && fromSeat !== me ? { ...chipXY(fromSeat), up: false } : undefined;
      put(c.id, pileXY.discard.x + (i - (dis.length - 1)) * 3, pileXY.discard.y, 10 + i, true, { from });
    });

    // melds: compact groups under the piles
    const areaTop = Math.max(pilesY + ch, sideBottom) + m * 1.2;
    const areaBottom = handY - lift - m - (v.phase === 'ended' && v.revealed ? (v.players - 1) * (ch * 0.5 + m * 0.6) : 0);
    let s = 0.62;
    let layout2: { id: number; x: number; y: number; w: number; cards: Card[] }[] = [];
    for (; s >= 0.38; s -= 0.04) {
      const cwm = cw * s;
      const stepM = Math.max(cwm * 0.42, 9);
      let x = m;
      let y = areaTop;
      layout2 = [];
      for (const ml of v.melds) {
        const w = cwm + stepM * (ml.cards.length - 1);
        if (x + w > W - m && x > m) { x = m; y += ch * s + m * 0.7; }
        layout2.push({ id: ml.id, x, y, w, cards: ml.cards });
        x += w + m;
      }
      if (y + ch * s <= areaBottom || s <= 0.4) break;
    }
    const cwm = cw * s;
    const stepM = Math.max(cwm * 0.42, 9);
    meldRects.clear();
    layout2.forEach((g) => {
      meldRects.set(g.id, { x: g.x, y: g.y, w: g.w, h: ch * s });
      g.cards.forEach((c, i) => {
        const owner = v.melds.find((mm) => mm.id === g.id)!.owner;
        const actor = owner !== me ? owner : v.turn !== me ? v.turn : -1;
        const from = !layer.has(c.id) && actor >= 0 && actor !== me ? { ...chipXY(actor), up: false } : undefined;
        put(c.id, g.x + i * stepM, g.y, 100 + i, true, { s, from });
      });
    });

    // my hand
    handOrder.forEach((id, i) => {
      const isNew = !layer.has(id);
      let from: { x: number; y: number; up?: boolean } | undefined;
      let delay = 0;
      if (isNew) {
        const src = fresh || lastPhase === '' ? pileXY.stock : v.drawnFromDiscard === id ? pileXY.discard : pileXY.stock;
        from = pendingDraw && !fresh ? { x: pendingDraw.x, y: pendingDraw.y, up: pendingDraw.up } : { ...src, up: false };
        if (fresh) delay = i * 70;
      }
      const sel = selected.has(id);
      const fp = fanAt(i, n, ch);
      put(id, x0 + i * step, handY + fp.dy - (sel ? lift : 0), 1000 + i, true, { from, delay, sel, rot: fp.rot, cardId: byId.get(id)!.id });
    });
    layer.prune(keep);
    pendingDraw = null;
    if (fresh && !settings().reduceMotion) for (let i = 0; i < Math.min(6, n); i++) setTimeout(() => sfx.deal(), i * 90);

    // piles: counters + glow on what you can take
    layerEl.querySelectorAll('.counter, .slot, .meld-hit').forEach((e) => e.remove());
    hitEls = [];
    const slot = (x: number, y: number, label: string, cls = ''): HTMLElement => {
      const e = h('div', { class: `slot ${cls}`, 'data-slot': label });
      e.style.transform = `translate3d(${x}px,${y}px,0)`;
      e.style.zIndex = '0';
      layerEl.prepend(e);
      return e;
    };
    const stockSlot = slot(pileXY.stock.x, pileXY.stock.y, 'stock');
    const discSlot = slot(pileXY.discard.x, pileXY.discard.y, 'discard');
    if (myTurn && v.phase === 'draw') {
      stockSlot.classList.add('hl');
      discSlot.classList.add('hl');
    }
    const counter = (x: number, y: number, t: string): void => {
      const c = h('div', { class: 'counter' }, t);
      c.style.left = `${x}px`;
      c.style.top = `${y}px`;
      c.style.transform = 'none';
      layerEl.append(c);
    };
    counter(pileXY.stock.x + 4, pileXY.stock.y + ch - 21, `${v.stockCount}`);
    counter(pileXY.discard.x + 4 - Math.min(3, v.discard.length - 1) * 3, pileXY.discard.y + ch - 21, `${v.discard.length}`);

    // lay-off targets (glow when exactly one selected card fits)
    const sel = selected.size > 0 && myTurn && v.phase === 'play' ? [...selected].map((id) => byId.get(id)!).filter(Boolean) : [];
    for (const ml of v.melds) {
      const r = meldRects.get(ml.id);
      if (!r) continue;
      const order = sel.length ? layOffOrder(ml, sel) : null;
      const ok = !!order;
      const hit = h('div', { class: `meld-hit${ok ? ' ok' : ''}` });
      Object.assign(hit.style, { left: `${r.x - 3}px`, top: `${r.y - 3}px`, width: `${r.w + 6}px`, height: `${r.h + 6}px`, zIndex: '900' });
      hit.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        if (!myTurn || v.phase !== 'play') return showError(v.turn === v.me ? 'Draw a card first' : 'Wait for your turn');
        if (!order) return showError(sel.length ? 'That card does not fit this meld' : 'Select a card from your hand, then tap a meld to add it');
        let all = true;
        for (const c of order) if (!act({ t: 'layoff', id: c.id, meldId: ml.id })) { all = false; break; }
        selected.clear();
        if (all) sfx.meld();
      });
      layerEl.append(hit);
      hitEls.push(hit);
    }

    // chrome
    const sc = [...selected].map((id) => byId.get(id)!).filter(Boolean);
    meldBtn.toggleAttribute('disabled', !(myTurn && v.phase === 'play' && sc.length >= 3 && !!classify(sc)));
    discardBtn.toggleAttribute('disabled', !(myTurn && v.phase === 'play' && sc.length === 1));
    sortBtn.toggleAttribute('disabled', v.phase === 'ended');
    if (v.phase === 'ended') banner.textContent = '', banner.className = 'banner';
    else if (myTurn) {
      banner.className = 'banner me';
      banner.textContent = v.phase === 'draw' ? 'Your turn — draw a card' : 'Meld or add cards to the table, then discard (or put them all down to go out)';
    } else {
      banner.className = 'banner';
      banner.textContent = `${names[v.turn] ?? 'Opponent'} is thinking…`;
    }

    // opponent personality: occasional quip after a new meld
    if (v.phase === 'play' && lastPhase === 'draw' && v.turn !== me) { /* mid-turn: nothing yet */ }
    if (v.phase === 'draw' && lastPhase === 'play' && prev !== me && Math.random() < 0.22) {
      const p = PERSONALITIES.find((x) => x.id === pers[prev]);
      const line = p?.quips.meld[0];
      const say = oppsEl.querySelector<HTMLElement>(`[data-seat="${prev}"] .say`);
      if (say && line && v.melds.some((mm) => mm.owner === prev)) {
        say.textContent = line;
        say.classList.add('on');
        setTimeout(() => say.classList.remove('on'), 2600);
      }
    }
    lastPhase = v.phase;
    if (v.phase === 'ended' && !endShown) {
      endShown = true;
      const laid = (v.revealed ?? []).reduce((a, h2, q) => a + (q === me ? 0 : h2.length), 0);
      setTimeout(() => showEnd(v, names, pers), settings().reduceMotion ? 100 : 900 + laid * 170 + 700);
    }
  }

  function showEnd(v: RummyView, names: string[], pers: (string | undefined)[]): void {
    const me = v.me;
    const won = v.winner === me;
    mutateStats((s) => {
      s.rummy.rounds++;
      if (won) s.rummy.roundsWon++;
      if (v.matchWinner === me) s.rummy.matchesWon++;
    });
    if (v.winner !== null && !won) { sfx.boo(); sfx.cheerOther(); }
    if (won) {
      sfx.win();
      sfx.cheer();
      celebrate(root);
      jester.say('Rummy! And not a speculoos crumb out of place.', true);
    } else if (v.winner !== null) {
      const p = PERSONALITIES.find((x) => x.id === pers[v.winner!]);
      if (p) jester.say(`${p.name}: “${p.quips.win[0]}”`, true);
    }
    const title = v.winner === null ? 'Stalemate' : v.matchWinner !== null ? `${names[v.matchWinner]} wins the match!` : won ? 'You went out!' : `${names[v.winner]} went out`;
    const rows = names.map((nm, i) => h('tr', {}, h('td', {}, i === me ? `${nm} (you)` : nm), h('td', {}, v.roundPoints[i] ? `+${v.roundPoints[i]}` : ''), h('td', {}, String(v.scores[i]))));
    const ov = h('div', { class: 'overlay' },
      h('div', { class: 'panel' },
        h('div', { class: 'eyebrow' }, `Round ${v.round}`),
        h('h2', {}, title),
        h('table', {}, h('tr', {}, h('td', {}, 'Player'), h('td', {}, 'Round'), h('td', {}, 'Total')), ...rows),
        h('p', { class: 'ask' }, 'Play another round?'),
      h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => nav.go('games') }, 'Close game'),
          ctl.isHost
            ? h('button', { class: 'btn primary', onclick: () => { ov.remove(); ctl.nextRound(); } }, v.matchWinner !== null ? 'Yes, new match' : 'Yes, next round')
            : h('span', { class: 'muted' }, 'Waiting for the host…'))));
    root.append(ov);
    if (ctl.isHost) try { localStorage.removeItem(SAVE); } catch { /* ignore */ }
  }

  const inviteNote = h('p', { class: 'note' });
  const invitedIds = new Set<string>(params.invite ?? []);
  const friendsBox = ctl.isHost && onlineAvailable() ? friendsPanel(nav, { room: () => (params.share ? room : undefined), onInvite: (id) => invitedIds.add(id), seatedNames: () => (ctl.lobby()?.seats ?? []).filter((s) => s.kind === 'human').map((s) => s.name) }) : null;
  async function copyInvite(link: string, code: string, lead = '', ref = shareLink(link, 'copy').ref): Promise<void> {
    link = link.includes('ref=') ? link : `${link}&ref=${ref}`;
    try { await navigator.clipboard.writeText(`Join my Belgica Cards table — code ${code}\n${link}`); shareResult(ref, 'ok', 'copy'); inviteNote.textContent = `${lead}Link and code copied: paste them into WhatsApp, Messages or email.`; }
    catch { shareResult(ref, 'error', 'copy'); inviteNote.textContent = `${lead}Copy this link: ${link}  (or tell them the code: ${code})`; }
  }
  /** Native sharing can only confirm that the share sheet was used; it cannot know whether anyone opened the link. */
  async function invite(link: string, code: string): Promise<void> {
    const text = `Join my Belgica Cards table — code ${code}`;
    if (navigator.share) {
      const sh = shareLink(link, 'native'); link = sh.url;
      try { await navigator.share({ title: 'Belgica Cards', text, url: link }); shareResult(sh.ref, 'ok'); inviteNote.textContent = 'Shared. Whether they open it, I cannot tell from here: watch the list for them to appear.'; return; }
      catch (e) {
        if ((e as Error)?.name === 'AbortError') { shareResult(sh.ref, 'cancel'); inviteNote.textContent = 'Sharing was cancelled.'; return; }
        shareResult(sh.ref, 'error'); await copyInvite(link, code, 'Sharing did not work here. ', sh.ref); return;
      }
    }
    await copyInvite(link, code);
  }

  /** Invitees who were asked and have not taken a seat: starting now would give their seats to the computer. */
  function waitingInvitees(seatNames: string[]): string[] {
    const names = new Map(presence.friends().map((f) => [f.id, f.name]));
    return presence.book.outstanding(room).map((i) => names.get(i.to) ?? 'Someone').filter((n) => !seatNames.includes(n));
  }
  /** the host presses Start: Rummy deals here; another game takes over the seats and channels of this table */
  function startChosen(force = false): void {
    const chk = ctl.startCheck?.();
    if (chk && !chk.ok) { inviteNote.textContent = chk.reason; sfx.error(); renderLobby(ctl.lobby()); return; } // the host enforces this too
    const lob = ctl.lobby();
    const humans = (lob?.seats ?? []).filter((s) => s.kind === 'human').map((s) => s.name);
    const waiting = lob?.fill !== false && !force ? waitingInvitees(humans) : [];
    if (waiting.length) {
      const ov = h('div', { class: 'overlay', style: 'z-index:8000' }, h('div', { class: 'panel' },
        h('h2', {}, 'Not everyone is here yet'),
        h('p', { class: 'muted' }, `${waiting.join(', ')} ${waiting.length === 1 ? 'has' : 'have'} been invited but ${waiting.length === 1 ? 'has' : 'have'} not joined. If you start now, ${waiting.length === 1 ? 'that seat is' : 'those seats are'} played by the computer.`),
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => ov.remove() }, 'Wait for them'),
          h('button', { class: 'btn primary', onclick: () => { ov.remove(); startChosen(true); } }, 'Start with computers'))));
      root.append(ov);
      return;
    }
    const g = lob?.game;
    if (g?.id && HANDOFF_ROUTE[g.id] && hostRef) {
      const handoff = hostRef.handoff(); // null when the table is no longer eligible
      if (!handoff) { inviteNote.textContent = hostRef.startCheck().reason; renderLobby(ctl.lobby()); return; }
      presence.hosting(undefined);
      nav.go(HANDOFF_ROUTE[g.id], { online: { host: handoff } });
      return;
    }
    if (hostRef && !hostRef.startCheck().ok) return;
    presence.hosting(undefined);
    ev('table_started', { table: presence.tableKey(), n: ctl.lobby()?.seats.filter((x) => x.kind === 'human').length });
    ctl.start();
  }

  function guestPanel(seats: LobbySeat[], chosen: GameChoice | null, status: ReturnType<typeof relayStateNote>): HTMLElement {
    const jn = ctl.join?.() ?? { status: 'seated' as JoinStatus, reason: '' };
    const hostName = seats[0]?.name && seats[0].kind === 'human' ? seats[0].name : 'The host';
    const seatRows = seats.map((s) => h('div', { class: 'seatrow' }, h('span', {}, s.name), h('span', { class: 'muted' }, s.kind === 'open' ? 'empty' : s.kind === 'ai' ? 'Computer' : s.reconnecting ? 'reconnecting…' : '✓ joined')));
    const leave = h('button', { class: 'btn', onclick: () => { ctl.leave?.(); nav.go('games'); } }, 'Leave');
    const editCode = h('button', { class: 'btn', onclick: () => { ctl.leave?.(); nav.go('join', { code: room }); } }, 'Edit code');
    const retry = h('button', { class: 'btn primary', onclick: () => { ctl.retry?.(); render(); } }, 'Retry');
    let title: string, body: string; let buttons: HTMLElement[] = [leave]; let showSeats = false;
    switch (jn.status) {
      case 'seated':
        title = 'You are in!';
        body = chosen ? `${hostName} chose ${chosen.name} (${chosen.detail}). Waiting for them to deal.` : `${hostName} is choosing the game…`;
        showSeats = true; break;
      case 'reconnecting':
        title = 'Reconnecting…';
        body = 'Lost touch with the table. Your seat is kept: this reconnects by itself.';
        showSeats = true; break;
      case 'pending':
        title = 'Waiting for the host';
        body = jn.reason || 'The host has to let you in.'; break;
      case 'timeout':
        title = 'No answer from table ' + room;
        body = 'Nobody confirmed a seat. The code may be wrong, or the host has closed the table or has not opened it yet.';
        buttons = [retry, editCode, leave]; break;
      case 'rejected':
        title = 'Could not join';
        body = jn.reason || 'The table did not accept you.';
        buttons = [retry, editCode, leave]; break;
      case 'closed':
        title = 'Table closed';
        body = jn.reason || 'The host closed the table.'; break;
      default:
        title = `Joining table ${room}…`;
        body = 'Waiting for the host to confirm your seat.';
    }
    return h('div', { class: 'overlay lobby guest' }, h('div', { class: 'panel' },
      h('div', { class: 'eyebrow' }, 'Family table'),
      h('h2', { style: 'margin:4px 0 8px' }, title),
      h('p', { class: 'muted' }, body),
      ...(showSeats ? seatRows : []), status,
      h('div', { class: 'row' }, ...buttons)));
  }
  const relayStateNote = (): HTMLElement | null => null;

  function renderLobby(lob: ReturnType<Controller['lobby']>): void {
    root.querySelector('.lobby')?.remove();
    root.classList.add('inlobby');
    if (!L.W) layout();
    // the empty table already shows a deck waiting to be dealt (removed again by the first real render)
    if (L.W) for (let i = 0; i < 6; i++) layer.place(`lobby-${i}`, { x: Math.round(L.W / 2 - L.cw / 2) + i * 1.5, y: Math.round(L.H * 0.2) - i * 1.5, z: 1 + i, up: false, rot: (i - 3) * 2 }, '');
    const seats = lob?.seats ?? [];
    const link = `${location.origin}${location.pathname}?join=${lob?.room ?? room}`;
    const code = lob?.room ?? room;
    const chosen = lob?.game ?? null;
    if (chosen) gameName = chosen.name;
    titleEl.textContent = chosen?.name ?? 'Family table';
    const status = relayState() === 'offline' ? h('p', { class: 'note' }, 'No connection to the table service. Check your internet: this reconnects by itself.')
      : !onlineAvailable() ? h('p', { class: 'note' }, 'Online play is not switched on in this build: only browser tabs on this device can join.')
      : relayState() === 'connecting' ? h('p', { class: 'note' }, 'Connecting…') : null;
    const seatNames = seats.filter((s) => s.kind === 'human').map((s) => s.name);
    const seatRows = seats.map((s, i) => h('div', { class: 'seatrow' }, h('span', {}, s.name),
      s.kind === 'human' && s.reconnecting && i > 0
        ? h('span', {}, h('span', { class: 'muted' }, 'reconnecting… '), h('button', { class: 'btn small', onclick: () => ctl.removeSeat?.(i) }, 'Remove'))
        : h('span', { class: 'muted' }, s.kind === 'open' ? 'empty' : s.kind === 'ai' ? 'Computer' : s.reconnecting ? 'reconnecting…' : '✓ joined')));
    const claims = ctl.claims?.() ?? [];
    const claimRows = claims.map((c) => h('div', { class: 'seatrow' },
      h('span', {}, `${c.name} wants ${seats[c.seat]?.name ?? 'a seat'}’s seat`),
      h('span', {}, h('button', { class: 'btn small primary', onclick: () => ctl.approveClaim?.(c.clientId) }, 'Let in'), h('button', { class: 'btn small', onclick: () => ctl.denyClaim?.(c.clientId) }, 'No'))));
    const fill = lob?.fill !== false;
    const joined = seats.filter((s) => s.kind === 'human' && !s.reconnecting).length;
    const hearts = chosen?.id === 'hearts';
    const chk = ctl.startCheck?.() ?? { ok: true, reason: '' };
    const el = ctl.isHost
      ? h('div', { class: 'overlay lobby' }, h('div', { class: 'panel' },
          h('div', { class: 'eyebrow' }, 'Family table'),
          h('h2', { style: 'margin:4px 0 8px' }, 'Who is playing?'),
          h('p', { class: 'muted' }, '1. Tap “+ Add to game” next to family who are online.  2. When they have joined, choose the game.  3. Tap Start.'),
          ...seatRows, ...claimRows, status,
          friendsBox ? friendsBox.el : null,
          h('h3', { style: 'margin:14px 0 6px;font:700 16px var(--serif);color:var(--gold)' }, 'Choose the game'),
          h('div', { class: 'gamechoice' }, ...MP_GAMES.filter((g) => !('seats' in g) || (seats.length === g.seats && (fill || joined === g.seats))).map((g) => h('button', { class: `gc${chosen?.id === g.id ? ' on' : ''}`, onclick: () => { ctl.chooseGame?.({ id: g.id, name: g.name, detail: g.detail }, g.target); } },
            h('b', {}, g.name), h('span', {}, g.detail)))),
          h('p', { class: 'note' }, 'Only games that can be played online are listed. Everyone sees the game you pick.'),
          h('h3', { style: 'margin:14px 0 6px;font:700 16px var(--serif);color:var(--gold)' }, 'Empty seats'),
          h('div', { class: 'gamechoice' },
            h('button', { class: `gc${fill ? ' on' : ''}`, onclick: () => ctl.setFill?.(true) }, h('b', {}, 'Computer players'), h('span', {}, 'fill the empty seats')),
            h('button', { class: `gc${fill ? '' : ' on'}`, onclick: () => ctl.setFill?.(false) }, h('b', {}, 'Only us'), h('span', {}, 'just the people here'))),
          (() => { const b = h('button', { class: 'btn primary big invitebtn', onclick: () => startChosen() }, !chosen ? 'Choose a game to start' : !chk.ok ? chk.reason : `Start ${chosen.name}`); b.toggleAttribute('disabled', !chosen || !chk.ok); return b; })(),
          h('p', { class: 'note' }, fill ? 'Empty seats are played by the computer.' : 'Only the people who have joined will play.'),
          h('div', { class: 'row' },
            h('button', { class: 'btn small', onclick: () => invite(link, code) }, 'Invite to this table'),
            h('button', { class: 'btn small', onclick: () => { presence.hosting(undefined); nav.go('games'); } }, 'Cancel')),
          inviteNote,
          h('p', { class: 'note' }, `Table code ${code}: the four characters a guest types to join by hand. (The family code in Settings is a different thing.)`)))
      : guestPanel(seats, chosen, status as never);
    root.append(el);
    if (ctl.isHost && params.share) presence.hosting(lob?.room ?? room);
    void joined; void hearts; void seatNames;
  }

  // ---------- input ----------
  interface RDrag { id: string; sx: number; sy: number; offX: number; offY: number; moved: boolean; pid: number; pile?: 'stock' | 'discard' }
  const overHand = (y: number): boolean => y > handGeom.y - L.ch * 0.75;
  const handIndexAt = (x: number): number => Math.max(0, Math.min(handOrder.length, Math.round((x - handGeom.x0) / Math.max(1, handGeom.step))));
  let drag: RDrag | null = null;
  const local = (e: PointerEvent): { x: number; y: number } => {
    const r = layerEl.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  layerEl.addEventListener('pointerdown', (e) => {
    const v = ctl.view();
    if (!v || drag) return;
    const el = (e.target as HTMLElement).closest<HTMLElement>('.card');
    const id = el?.dataset.id;
    const myTurn = v.turn === v.me && v.phase !== 'ended';
    if (!id) {
      const slotEl = (e.target as HTMLElement).closest<HTMLElement>('[data-slot]');
      if (slotEl?.dataset.slot === 'stock' && myTurn && v.phase === 'draw') { if (act({ t: 'drawStock' })) sfx.slide(); }
      return;
    }
    const top = v.discard[v.discard.length - 1];
    const fromStock = id.startsWith('stock-');
    const fromDiscard = !!top && id === top.id && !handOrder.includes(id);
    if (fromStock || fromDiscard) {
      if (!(myTurn && v.phase === 'draw')) return;
      // pick the card up: it follows the finger until it is dropped into the hand
      const topStock = fromStock ? `stock-${Math.min(3, v.stockCount) - 1}` : id;
      const sp = fromStock ? pileXY.stock : pileXY.discard;
      const p = local(e);
      drag = { id: topStock, sx: p.x, sy: p.y, offX: p.x - sp.x, offY: p.y - sp.y, moved: false, pid: e.pointerId, pile: fromStock ? 'stock' : 'discard' };
      layerEl.setPointerCapture(e.pointerId);
      return;
    }
    if (!handOrder.includes(id)) return;
    const p = local(e);
    const i = handOrder.indexOf(id);
    drag = { id, sx: p.x, sy: p.y, offX: p.x - (handGeom.x0 + i * handGeom.step), offY: p.y - handGeom.y, moved: false, pid: e.pointerId };
    layerEl.setPointerCapture(e.pointerId);
  });

  layerEl.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const p = local(e);
    if (!drag.moved && Math.hypot(p.x - drag.sx, p.y - drag.sy) < 8) return;
    if (!drag.moved) {
      drag.moved = true;
      layer.el(drag.id)?.classList.add('drag');
    }
    if (drag.pile) {
      layer.place(drag.id, { x: p.x - drag.offX, y: p.y - drag.offY, z: 5000, up: drag.pile === 'discard', instant: true }, drag.pile === 'stock' ? '' : drag.id);
      layerEl.classList.toggle('hand-drop', overHand(p.y));
      return;
    }
    layer.place(drag.id, { x: p.x - drag.offX, y: p.y - drag.offY, z: 5000, up: true, instant: true });
    // live reorder when dragging within the hand band
    if (p.y > handGeom.y - L.ch * 0.9) {
      const idx = Math.max(0, Math.min(handOrder.length - 1, Math.round((p.x - drag.offX - handGeom.x0) / Math.max(1, handGeom.step))));
      const cur = handOrder.indexOf(drag.id);
      if (idx !== cur) {
        handOrder.splice(cur, 1);
        handOrder.splice(idx, 0, drag.id);
        handOrder.forEach((id, i) => {
          if (id !== drag!.id) layer.place(id, { x: handGeom.x0 + i * handGeom.step, y: handGeom.y + fanAt(i, handGeom.n, L.ch).dy - (selected.has(id) ? L.ch * 0.3 : 0), z: 1000 + i, up: true, rot: fanAt(i, handGeom.n, L.ch).rot });
        });
      }
    }
  });

  const finish = (e: PointerEvent, cancel = false): void => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = drag;
    drag = null;
    layer.el(d.id)?.classList.remove('drag');
    layerEl.classList.remove('hand-drop');
    const v = ctl.view();
    if (cancel || !v) return render();
    if (d.pile) {
      const action: RummyAction = { t: d.pile === 'stock' ? 'drawStock' : 'drawDiscard' };
      if (!d.moved) {
        // a plain tap still draws; the card glides into the hand
        if (act(action)) sfx.slide();
        return;
      }
      const p = local(e);
      if (!overHand(p.y)) return render(); // not dropped on the hand: glide back to the pile
      const x = p.x - d.offX;
      const y = p.y - d.offY;
      pendingDraw = { x, y, up: d.pile === 'discard', index: handIndexAt(x + L.cw / 2) };
      if (d.pile === 'stock') layer.place(d.id, { ...pileXY.stock, z: 3, up: false, instant: true }, ''); // the back returns to the pile, the new card starts at the finger
      if (act(action)) sfx.place();
      else pendingDraw = null;
      return;
    }
    if (!d.moved) {
      if (selected.has(d.id)) selected.delete(d.id);
      else selected.add(d.id);
      sfx.select();
      return render();
    }
    const p = local(e);
    const myTurn = v.turn === v.me && v.phase === 'play';
    // dropped onto the discard pile → discard
    const dp = pileXY.discard;
    if (myTurn && p.x > dp.x - L.cw * 0.4 && p.x < dp.x + L.cw * 1.4 && p.y > dp.y - L.ch * 0.2 && p.y < dp.y + L.ch * 1.3) {
      if (act({ t: 'discard', id: d.id })) { selected.delete(d.id); sfx.place(); return; }
    }
    // dropped onto a meld that accepts it → lay off
    if (myTurn) {
      const card = v.hand.find((c) => c.id === d.id);
      for (const ml of v.melds) {
        const r = meldRects.get(ml.id);
        if (card && r && p.x > r.x - 10 && p.x < r.x + r.w + 10 && p.y > r.y - 10 && p.y < r.y + r.h + 10 && canLayOff(ml, card)) {
          if (act({ t: 'layoff', id: d.id, meldId: ml.id })) { selected.delete(d.id); sfx.meld(); return; }
        }
      }
    }
    render();
  };
  layerEl.addEventListener('pointerup', (e) => finish(e));
  layerEl.addEventListener('pointercancel', (e) => finish(e, true));

  // ---------- lifecycle ----------
  (window as unknown as { __bcDebug: unknown }).__bcDebug = { rummy: () => ctl.view(), rummyAct: (a: RummyAction) => ctl.act(a) };
  const offChange = ctl.onChange(() => render());
  const ro = new ResizeObserver(() => {
    if (!board.clientWidth) return;
    layout();
    render();
  });
  preloadCrowd();
  const offSettings = onSettings((s) => {
    layer.setSkin(s.deck, s.back);
    if (hostRef) { const o = ownLook(); if (JSON.stringify(o) !== JSON.stringify(hostRef.look)) hostRef.setLook(o); }
  });

  // ---------- phone-to-phone upkeep ----------
  let wake: { release(): Promise<void> } | null = null;
  const keepAwake = async (): Promise<void> => {
    try { wake = await (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* not supported */ }
  };
  const onVisible = (): void => {
    if (document.visibilityState !== 'visible') return;
    if (params.share || params.mode === 'remote') void keepAwake(); // iOS drops the lock when the app is backgrounded
    rejoin?.(); // iOS suspends sockets in the background: ask the host for the current view
  };
  if (params.share || params.mode === 'remote') { void keepAwake(); document.addEventListener('visibilitychange', onVisible); }
  let wasOffline = false;
  relays.forEach((r) => { r.onStatus = (st) => { if (st === 'offline') wasOffline = true; else if (st === 'online' && wasOffline) { wasOffline = false; rejoin?.(); } render(); }; });
  const relayState = (): RelayStatus | null => (relays.length ? (relays.some((r) => r.status === 'offline') ? 'offline' : relays.every((r) => r.status === 'online') ? 'online' : 'connecting') : null);

  requestAnimationFrame(() => {
    layout();
    ro.observe(board);
    render();
  });

  return {
    el: root,
    destroy() {
      presence.hosting(undefined);
      inviteTimers.forEach((x) => { window.clearTimeout(x); window.clearInterval(x); });
      setLookOverride(null);
      friendsBox?.destroy();
      offChange();
      offSettings();
      document.removeEventListener('visibilitychange', onVisible);
      void wake?.release();
      ro.disconnect();
      ctl.destroy();
      jester.destroy();
      env.destroy();
    }
  };
}
