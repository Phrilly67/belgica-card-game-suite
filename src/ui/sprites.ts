// SpriteLayer: one persistent DOM element per card, positioned only with transform (GPU-composited).
// Moving a card = changing its target transform; CSS transitions do the tweening, so a state change
// animates with no per-frame JavaScript. This is the core of the "smooth on iPhone" strategy.
import { RANK_LABEL, SUIT_SYMBOL, Suit } from '../core/cards';
import { backFx, backUrl, faceUrl, getDeck } from '../decks/registry';
import { h } from './dom';
import { settings } from './settings';

export interface Place {
  x: number;
  y: number;
  z: number;
  up: boolean;
  scale?: number;
  rot?: number;
  /** spawn the sprite here first (instantly), then animate to x/y */
  from?: { x: number; y: number; up?: boolean };
  /** follow the pointer: no transition */
  instant?: boolean;
  /** stagger (ms) before this move starts, used for dealing */
  delay?: number;
}

interface Entry {
  x?: number;
  y?: number;
  landTimer?: number;
  el: HTMLDivElement;
  flip: HTMLDivElement;
  faceEl: HTMLDivElement;
  backEl: HTMLDivElement;
  cardId: string;
}

export class SpriteLayer {
  private map = new Map<string, Entry>();
  cw = 60;
  ch = 84;
  deck = settings().deck;
  back = settings().back;

  constructor(readonly root: HTMLElement) {
    this.applyDeckStyle();
  }

  private applyDeckStyle(): void {
    const d = getDeck(this.deck);
    this.root.classList.toggle('deck-img', d.kind === 'images');
    this.root.style.setProperty('--radius', String(d.cornerRadius ?? 0.075));
  }

  setSize(cw: number, ch: number): void {
    this.cw = cw;
    this.ch = ch;
    this.root.style.setProperty('--cw', `${cw}px`);
    this.root.style.setProperty('--ch', `${ch}px`);
  }

  setSkin(deck: string, back: string): void {
    this.deck = deck;
    this.back = back;
    this.applyDeckStyle();
    for (const e of this.map.values()) this.skin(e);
  }

  private skin(e: Entry): void {
    if (e.cardId) e.faceEl.style.backgroundImage = `url("${faceUrl(this.deck, e.cardId)}")`;
    // readable index tab for artwork whose own corner index is too small on a phone
    const big = settings().bigIndex && getDeck(this.deck).indexSize === 'small' && /^\d+[SHDC]$/.test(e.cardId);
    if (big) {
      const suit = e.cardId.slice(-1) as Suit;
      e.faceEl.dataset.r = RANK_LABEL[parseInt(e.cardId, 10)];
      e.faceEl.dataset.s = SUIT_SYMBOL[suit];
      e.faceEl.classList.toggle('red', suit === 'H' || suit === 'D');
    } else {
      delete e.faceEl.dataset.r;
      delete e.faceEl.dataset.s;
    }
    e.backEl.style.backgroundImage = `url("${backUrl(this.deck, this.back)}")`;
    e.backEl.classList.toggle('sparkle', backFx(this.deck, this.back) === 'sparkle');
  }

  has(id: string): boolean {
    return this.map.has(id);
  }
  el(id: string): HTMLDivElement | undefined {
    return this.map.get(id)?.el;
  }

  /** `cardId` is the face to show; pass '' for a card whose face is unknown (stock, opponents). */
  ensure(id: string, cardId = id): Entry {
    let e = this.map.get(id);
    if (!e) {
      const faceEl = h('div', { class: 'face' });
      const backEl = h('div', { class: 'back' });
      const flip = h('div', { class: 'flip' }, backEl, faceEl);
      const el = h('div', { class: 'card instant', 'data-id': id }, flip);
      e = { el, flip, faceEl, backEl, cardId };
      this.skin(e);
      this.root.append(el);
      this.map.set(id, e);
    } else if (cardId && e.cardId !== cardId) {
      e.cardId = cardId;
      this.skin(e);
    }
    return e;
  }

  place(id: string, p: Place, cardId = id): void {
    const e = this.ensure(id, cardId);
    const el = e.el;
    // a brand-new sprite appears exactly where it belongs instead of gliding in from the corner
    if (!el.style.transform && !p.from) p = { ...p, from: { x: p.x, y: p.y, up: p.up } };
    const set = (x: number, y: number, rot: number, scale: number) => {
      el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) rotate(${rot}deg) scale(${scale})`;
    };
    const reduce = settings().reduceMotion;
    const fromX = p.from ? p.from.x : e.x;
    const fromY = p.from ? p.from.y : e.y;
    if (p.from) {
      el.classList.add('instant');
      e.flip.classList.toggle('up', p.from.up ?? false);
      set(p.from.x, p.from.y, 0, p.scale ?? 1);
      void el.offsetWidth; // commit the starting frame
    }
    if (p.instant) el.classList.add('instant');
    else if (el.classList.contains('instant')) {
      void el.offsetWidth;
      el.classList.remove('instant');
    }
    el.style.transitionDelay = p.delay && !reduce ? `${p.delay}ms` : '0ms';
    e.flip.style.transitionDelay = el.style.transitionDelay;
    // Graceful glide: duration grows with distance (ease-in-out curve lives in CSS);
    // a travelling card flies above everything and only settles into its pile's stacking order on landing.
    const dist = fromX === undefined || fromY === undefined ? 0 : Math.hypot(p.x - fromX, p.y - fromY);
    clearTimeout(e.landTimer);
    if (!p.instant && !reduce && dist > 2) {
      const nudge = dist < 90 && p.up !== false; // small slides (e.g. lifting a selected card in a fan) keep their stacking place
      const ms = Math.round(Math.min(720, 340 + dist * 0.55));
      el.style.transitionDuration = `${ms}ms`;
      e.flip.style.transitionDuration = `${Math.max(380, Math.round(ms * 0.9))}ms`;
      if (nudge) el.style.zIndex = String(p.z);
      else {
        el.style.zIndex = String(20000 + p.z);
        e.landTimer = window.setTimeout(() => { el.style.zIndex = String(p.z); }, ms + (p.delay ?? 0) + 30);
      }
    } else {
      el.style.transitionDuration = '';
      e.flip.style.transitionDuration = '';
      el.style.zIndex = String(p.z);
    }
    e.x = p.x;
    e.y = p.y;
    set(p.x, p.y, p.rot ?? 0, p.scale ?? 1);
    e.flip.classList.toggle('up', p.up);
  }

  remove(id: string): void {
    const e = this.map.get(id);
    if (!e) return;
    e.el.remove();
    this.map.delete(id);
  }

  prune(keep: Set<string>): void {
    for (const id of [...this.map.keys()]) if (!keep.has(id)) this.remove(id);
  }

  clear(): void {
    this.prune(new Set());
  }

  ids(): string[] {
    return [...this.map.keys()];
  }
}
