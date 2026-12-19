// Deck registry. A deck = a manifest + assets. Game logic only ever asks for faceUrl(deck, cardId)/backUrl.
// Adding a deck = dropping a folder in public/decks/<id>/ and listing it in public/decks/index.json. No code changes.
import { ALL_FACE_IDS } from '../core/cards';
import { PROCEDURAL_BACKS, backSvg, faceSvg, svgUri } from './procedural';

export interface DeckManifest {
  id: string;
  name: string;
  tagline: string;
  version: string;
  /** "procedural" decks are drawn in code; "images" decks load files listed in `faces`/`backs`. */
  kind: 'procedural' | 'images';
  status: 'placeholder' | 'final';
  faces?: Record<string, string>; // cardId (1S…13C, JK1, JK2) → path relative to the deck folder
  backs: { id: string; name: string; file?: string }[];
  defaultBack: string;
  suggestedEnvironment?: string;
  /** corner radius of the artwork as a fraction of card width (default 0.075) */
  cornerRadius?: number;
  /** 'small' = the art's own corner index is too small to read on overlapped phone cards */
  indexSize?: 'small' | 'normal';
}

export const PROCEDURAL_DECK: DeckManifest = {
  id: 'christmas-placeholder',
  name: 'Belgica Ivory',
  tagline: 'Code-drawn, extra readable, always available offline',
  version: '0.1.0',
  kind: 'procedural',
  status: 'final',
  backs: PROCEDURAL_BACKS.map((b) => ({ id: b.id, name: b.name })),
  defaultBack: 'midnight-gold',
  suggestedEnvironment: 'chalet'
};

const decks = new Map<string, DeckManifest>([[PROCEDURAL_DECK.id, PROCEDURAL_DECK]]);
const uriCache = new Map<string, string>();

/** Decks still installed (old saves and online tables can use them) but not offered in the picker. */
export const HIDDEN_DECKS = new Set(['christmas-placeholder', 'christmas-v1', 'christmas-jumbo', 'jumbo-4c']);
export const DEFAULT_DECK = { deck: 'jumbo-2c', back: 'belgica-ornate' }; // Belgica Jumbo Classic with the Belgian-flag ornate back

export function listDecks(): DeckManifest[] {
  return [...decks.values()];
}
/** What the Decks screen offers. */
export function listPickableDecks(): DeckManifest[] {
  return listDecks().filter((d) => !HIDDEN_DECKS.has(d.id));
}
export function getDeck(id: string): DeckManifest {
  return decks.get(id) ?? PROCEDURAL_DECK;
}

/** Discover installed image decks. Failures are silent: the placeholder deck always works offline. */
export async function loadInstalledDecks(base = import.meta.env.BASE_URL): Promise<void> {
  try {
    const fresh = `?t=${Date.now()}`;
    const res = await fetch(`${base}decks/index.json${fresh}`, { cache: 'no-store' });
    if (!res.ok) return;
    const ids: string[] = await res.json();
    for (const id of ids) {
      try {
        const m = (await (await fetch(`${base}decks/${id}/manifest.json${fresh}`, { cache: 'no-store' })).json()) as DeckManifest;
        const problems = validateManifest(m);
        if (problems.length) console.warn(`[decks] ${id} skipped:`, problems);
        else decks.set(m.id, m);
      } catch (e) {
        console.warn('[decks] failed to load', id, e);
      }
    }
  } catch {
    /* offline or no installed decks */
  }
}

export function validateManifest(m: DeckManifest): string[] {
  const p: string[] = [];
  if (!m.id || !m.name) p.push('missing id/name');
  if (m.kind === 'images') {
    const missing = ALL_FACE_IDS.filter((id) => !m.faces?.[id]);
    if (missing.length) p.push(`missing faces: ${missing.slice(0, 6).join(', ')}${missing.length > 6 ? '…' : ''}`);
  }
  if (!m.backs?.length) p.push('no card backs');
  return p;
}

export function faceUrl(deckId: string, cardId: string): string {
  const d = getDeck(deckId);
  if (d.kind === 'images' && d.faces?.[cardId]) return `${import.meta.env.BASE_URL}decks/${d.id}/${d.faces[cardId]}`;
  const key = `f:${cardId}`;
  let u = uriCache.get(key);
  if (!u) uriCache.set(key, (u = svgUri(faceSvg(cardId))));
  return u;
}

const preloaded = new Set<string>();
/** Decode every face and back in the background so dealing never shows a card popping in. */
export function preloadDeck(deckId: string): void {
  const d = getDeck(deckId);
  if (d.kind !== 'images' || preloaded.has(d.id)) return;
  preloaded.add(d.id);
  const urls = [...ALL_FACE_IDS.map((id) => faceUrl(d.id, id)), ...d.backs.map((b) => backUrl(d.id, b.id))];
  let i = 0;
  const next = (): void => {
    const batch = urls.slice(i, i + 6);
    i += 6;
    if (!batch.length) return;
    Promise.all(batch.map((u) => { const im = new Image(); im.src = u; return im.decode().catch(() => undefined); })).then(next);
  };
  next();
}

export function backFx(deckId: string, backId: string): string {
  const d = getDeck(deckId);
  const b = d.backs.find((x) => x.id === backId) ?? d.backs.find((x) => x.id === d.defaultBack) ?? d.backs[0];
  return (b as { fx?: string }).fx ?? '';
}

export function backUrl(deckId: string, backId: string): string {
  const d = getDeck(deckId);
  const b = d.backs.find((x) => x.id === backId) ?? d.backs.find((x) => x.id === d.defaultBack) ?? d.backs[0];
  if (d.kind === 'images' && b.file) return `${import.meta.env.BASE_URL}decks/${d.id}/${b.file}`;
  const key = `b:${b.id}`;
  let u = uriCache.get(key);
  if (!u) uriCache.set(key, (u = svgUri(backSvg(b.id))));
  return u;
}
