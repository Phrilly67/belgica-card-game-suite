// Procedural fallback deck: "Belgica Christmas (placeholder)". Pure SVG strings, no external assets.
// This is NOT Ada's artwork. It exists so the game is fully playable while the real deck is imported
// through the same manifest interface (see docs/DECKS.md).
import { Card, RANK_LABEL, Suit, isRed } from '../core/cards';

const W = 250;
const H = 350;
const RED = '#a3202c';
const INK = '#17202f';
const GOLD = '#b8923a';
const GOLD_LIGHT = '#e6cd8a';

const SUIT_PATHS: Record<Suit, string> = {
  H: '<path d="M50 94C8 62 0 42 0 26C0 10 13 0 26 0C37 0 46 6 50 16C54 6 63 0 74 0C87 0 100 10 100 26C100 42 92 62 50 94Z"/>',
  D: '<path d="M50 0C60 24 74 38 92 50C74 62 60 76 50 100C40 76 26 62 8 50C26 38 40 24 50 0Z"/>',
  S: '<path d="M50 0C88 32 100 50 100 66C100 82 87 92 74 92C65 92 57 88 52 80C53 91 57 97 66 102L34 102C43 97 47 91 48 80C43 88 35 92 26 92C13 92 0 82 0 66C0 50 12 32 50 0Z"/>',
  C: '<circle cx="50" cy="27" r="25"/><circle cx="25" cy="66" r="25"/><circle cx="75" cy="66" r="25"/><path d="M50 40L60 102L40 102Z"/>'
};

const SERIF = "Didot,'Bodoni 72','Times New Roman',Times,serif";
const color = (s: Suit): string => (isRed(s) ? RED : INK);

function suitAt(s: Suit, x: number, y: number, size: number, flip = false): string {
  const k = size / 100;
  const t = flip
    ? `translate(${x} ${y}) rotate(180) scale(${k}) translate(-50 -50)`
    : `translate(${x} ${y}) scale(${k}) translate(-50 -50)`;
  return `<g transform="${t}" fill="${color(s)}">${SUIT_PATHS[s]}</g>`;
}

const holly = (x: number, y: number, rot: number): string =>
  `<g transform="translate(${x} ${y}) rotate(${rot})" opacity=".9">
    <path d="M0 0C-6-10-18-10-22-2C-16 0-14 8-8 6C-4 10 2 8 0 0Z" fill="#245c3f"/>
    <path d="M0 0C8-9 20-7 22 2C16 3 15 10 8 7C4 11-2 8 0 0Z" fill="#2f7650"/>
    <circle cx="-2" cy="2" r="4" fill="#b3202a"/><circle cx="4" cy="4" r="3.4" fill="#c42a38"/><circle cx="-4" cy="8" r="3" fill="#a3202c"/>
  </g>`;

const PIP_LAYOUT: Record<number, [number, number][]> = {
  2: [[125, 84], [125, 266]],
  3: [[125, 84], [125, 175], [125, 266]],
  4: [[88, 84], [162, 84], [88, 266], [162, 266]],
  5: [[88, 84], [162, 84], [125, 175], [88, 266], [162, 266]],
  6: [[88, 84], [162, 84], [88, 175], [162, 175], [88, 266], [162, 266]],
  7: [[88, 84], [162, 84], [125, 130], [88, 175], [162, 175], [88, 266], [162, 266]],
  8: [[88, 84], [162, 84], [125, 130], [88, 175], [162, 175], [125, 220], [88, 266], [162, 266]],
  9: [[88, 84], [162, 84], [88, 143], [162, 143], [125, 175], [88, 207], [162, 207], [88, 266], [162, 266]],
  10: [[88, 84], [162, 84], [125, 113], [88, 143], [162, 143], [88, 207], [162, 207], [125, 237], [88, 266], [162, 266]]
};

const crown = (cx: number, cy: number, s: number): string =>
  `<g transform="translate(${cx} ${cy}) scale(${s})" fill="${GOLD}" stroke="#7a5d1c" stroke-width="1.2">
    <path d="M-30 14L-34-14L-16 2L0-20L16 2L34-14L30 14Z"/><rect x="-30" y="14" width="60" height="8" rx="2"/>
    <circle cx="-34" cy="-16" r="4" fill="${GOLD_LIGHT}"/><circle cx="0" cy="-23" r="4.5" fill="${GOLD_LIGHT}"/><circle cx="34" cy="-16" r="4" fill="${GOLD_LIGHT}"/>
  </g>`;

const frame = (inner: string): string => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
<defs>
  <linearGradient id="p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#f1e6cc"/></linearGradient>
  <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD_LIGHT}"/><stop offset=".5" stop-color="${GOLD}"/><stop offset="1" stop-color="#8d6c22"/></linearGradient>
</defs>
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="16" fill="url(#p)" stroke="#cdbb8e" stroke-width="2"/>
<rect x="9" y="9" width="${W - 18}" height="${H - 18}" rx="11" fill="none" stroke="url(#g)" stroke-width="2.6"/>
<rect x="14.5" y="14.5" width="${W - 29}" height="${H - 29}" rx="8" fill="none" stroke="${GOLD}" stroke-width=".8" opacity=".7"/>
${inner}
</svg>`;

function index(rank: string, suit: Suit): string {
  const fs = rank === '10' ? 50 : 58;
  const one = `<text x="33" y="62" text-anchor="middle" font-family="${SERIF}" font-weight="700" font-size="${fs}" fill="${color(suit)}">${rank}</text>${suitAt(suit, 33, 94, 30)}`;
  return `${one}<g transform="rotate(180 ${W / 2} ${H / 2})">${one}</g>`;
}

function faceCard(card: Card): string {
  const label = RANK_LABEL[card.rank];
  const c = color(card.suit);
  // one half of the court-card medallion; the second half is the same drawing rotated 180°
  const half = `
    ${crown(125, 104, card.rank === 13 ? 0.82 : card.rank === 12 ? 0.7 : 0.58)}
    <text x="125" y="162" text-anchor="middle" font-family="${SERIF}" font-weight="700" font-size="58" fill="${c}">${label}</text>
    ${holly(84, 128, -35)}`;
  const body = `
  <g>
    <path d="M68 298V122C68 82 95 62 125 62C155 62 182 82 182 122V298Z" fill="#fbf3de" stroke="url(#g)" stroke-width="3"/>
    <path d="M77 290V124C77 90 100 72 125 72C150 72 173 90 173 124V290Z" fill="none" stroke="${GOLD}" stroke-width=".9" opacity=".8"/>
    ${half}
    <g transform="rotate(180 125 180)">${half}</g>
    <line x1="68" y1="180" x2="182" y2="180" stroke="${GOLD}" stroke-width="1" opacity=".7"/>
    <circle cx="125" cy="180" r="21" fill="#fbf3de" stroke="url(#g)" stroke-width="2.2"/>
    ${suitAt(card.suit, 125, 180, 24)}
  </g>`;
  return frame(body + index(label, card.suit));
}

function aceCard(card: Card): string {
  const body = `
  <circle cx="125" cy="175" r="78" fill="none" stroke="url(#g)" stroke-width="2.4"/>
  <circle cx="125" cy="175" r="68" fill="none" stroke="${GOLD}" stroke-width=".8" stroke-dasharray="2 5"/>
  ${suitAt(card.suit, 125, 175, 104)}
  ${holly(70, 262, -20)}${holly(180, 88, 160)}`;
  return frame(body + index('A', card.suit));
}

function pipCard(card: Card): string {
  const pips = PIP_LAYOUT[card.rank].map(([x, y]) => suitAt(card.suit, x, y, 44, y > 175)).join('');
  return frame(pips + index(RANK_LABEL[card.rank], card.suit));
}

export function jokerFace(n: 1 | 2): string {
  const a = n === 1 ? RED : '#1f4e8c';
  const b = n === 1 ? '#245c3f' : RED;
  return frame(`
  <g transform="translate(125 168)">
    <path d="M-62 36C-70-30-50-72-24-80C-18-52-8-40 0-34C8-40 18-52 24-80C50-72 70-30 62 36C40 54-40 54-62 36Z" fill="${a}" stroke="#14213d" stroke-width="2.5"/>
    <path d="M-24-80C-10-40 10-40 24-80C10-60-10-60-24-80Z" fill="${b}" opacity=".9"/>
    <circle cx="-26" cy="-84" r="9" fill="${GOLD_LIGHT}" stroke="${GOLD}" stroke-width="2"/><circle cx="26" cy="-84" r="9" fill="${GOLD_LIGHT}" stroke="${GOLD}" stroke-width="2"/>
    <circle cx="-64" cy="40" r="9" fill="${GOLD_LIGHT}" stroke="${GOLD}" stroke-width="2"/><circle cx="64" cy="40" r="9" fill="${GOLD_LIGHT}" stroke="${GOLD}" stroke-width="2"/>
    <circle cx="0" cy="46" r="34" fill="#fff6e2" stroke="#14213d" stroke-width="2.5"/>
    <circle cx="-12" cy="40" r="4" fill="#14213d"/><circle cx="12" cy="40" r="4" fill="#14213d"/>
    <path d="M-14 56C-6 66 6 66 14 56" fill="none" stroke="${RED}" stroke-width="3.5" stroke-linecap="round"/>
  </g>
  ${holly(60, 292, -20)}${holly(190, 60, 160)}
  <text x="33" y="170" text-anchor="middle" transform="rotate(-90 33 170)" font-family="Times New Roman,Times,serif" font-weight="700" font-size="22" letter-spacing="4" fill="${a}">JOKER</text>
  <text x="217" y="180" text-anchor="middle" transform="rotate(90 217 180)" font-family="Times New Roman,Times,serif" font-weight="700" font-size="22" letter-spacing="4" fill="${a}">JOKER</text>`);
}

export function faceSvg(id: string): string {
  if (id === 'JK1') return jokerFace(1);
  if (id === 'JK2') return jokerFace(2);
  const suit = id.slice(-1) as Suit;
  const rank = parseInt(id.slice(0, -1), 10);
  const card: Card = { id, suit, rank };
  if (rank === 1) return aceCard(card);
  if (rank >= 11) return faceCard(card);
  return pipCard(card);
}

export interface BackStyle {
  id: string;
  name: string;
  base: string;
  base2: string;
  accent: string;
}
export const PROCEDURAL_BACKS: BackStyle[] = [
  { id: 'midnight-gold', name: 'Midnight & Gold', base: '#0d1736', base2: '#1d2f66', accent: GOLD_LIGHT },
  { id: 'evergreen-ruby', name: 'Evergreen & Ruby', base: '#0e3324', base2: '#1b5a3f', accent: '#e8c9c9' }
];

export function backSvg(styleId: string): string {
  const b = PROCEDURAL_BACKS.find((x) => x.id === styleId) ?? PROCEDURAL_BACKS[0];
  const flake = (s: number) => {
    let d = '';
    for (let i = 0; i < 6; i++) d += `<g transform="rotate(${i * 60})"><path d="M0 0V-${s}M0-${s * 0.55}L-${s * 0.2}-${s * 0.8}M0-${s * 0.55}L${s * 0.2}-${s * 0.8}" stroke="${b.accent}" stroke-width="2.6" stroke-linecap="round" fill="none"/></g>`;
    return d;
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
<defs>
  <radialGradient id="bg" cx=".5" cy=".42" r=".8"><stop offset="0" stop-color="${b.base2}"/><stop offset="1" stop-color="${b.base}"/></radialGradient>
  <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${GOLD_LIGHT}"/><stop offset=".5" stop-color="${GOLD}"/><stop offset="1" stop-color="#8d6c22"/></linearGradient>
  <pattern id="lat" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <path d="M0 0H26M0 0V26" stroke="${GOLD}" stroke-width=".9" opacity=".45"/><circle cx="13" cy="13" r="1.6" fill="${GOLD_LIGHT}" opacity=".55"/>
  </pattern>
</defs>
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="16" fill="#f3ead2" stroke="#cdbb8e" stroke-width="2"/>
<rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="9" fill="url(#bg)"/>
<rect x="10" y="10" width="${W - 20}" height="${H - 20}" rx="9" fill="url(#lat)"/>
<rect x="16" y="16" width="${W - 32}" height="${H - 32}" rx="6" fill="none" stroke="url(#g)" stroke-width="2.4"/>
<rect x="22" y="22" width="${W - 44}" height="${H - 44}" rx="4" fill="none" stroke="${GOLD}" stroke-width=".8" opacity=".8"/>
<g transform="translate(125 175)">
  <circle r="64" fill="${b.base}" stroke="url(#g)" stroke-width="3.2"/>
  <circle r="55" fill="none" stroke="${GOLD}" stroke-width=".9" stroke-dasharray="1.5 4.5"/>
  ${flake(46)}
  <circle r="9" fill="url(#g)"/>
  <text y="-72" text-anchor="middle" font-family="${SERIF}" font-weight="700" font-size="15" letter-spacing="5" fill="${b.accent}" transform="translate(0 0)"></text>
</g>
<text x="125" y="52" text-anchor="middle" font-family="${SERIF}" font-weight="700" font-size="15" letter-spacing="6" fill="${b.accent}">BELGICA</text>
<text x="125" y="311" text-anchor="middle" font-family="${SERIF}" font-weight="700" font-size="15" letter-spacing="6" fill="${b.accent}" transform="rotate(180 125 306)">BELGICA</text>
</svg>`;
}

export const svgUri = (svg: string): string => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
