#!/usr/bin/env node
// Import an artwork package (zip or folder) as a Belgica deck.
//   node scripts/import-deck.mjs <zip|folder> <deck-id> "<Deck name>"
// Copies images into public/decks/<deck-id>/, maps file names to card ids (1S…13C, JK1, JK2, backs),
// writes manifest.json and registers the deck in public/decks/index.json. Reports anything it could not map.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const RANKS = { a: 1, ace: 1, 1: 1, j: 11, jack: 11, boer: 11, valet: 11, q: 12, queen: 12, vrouw: 12, dame: 12, k: 13, king: 13, heer: 13, koning: 13, roi: 13 };
for (let i = 2; i <= 10; i++) RANKS[i] = i;
const SUITS = { s: 'S', spade: 'S', spades: 'S', schoppen: 'S', pique: 'S', piques: 'S', h: 'H', heart: 'H', hearts: 'H', harten: 'H', coeur: 'H', coeurs: 'H',
  d: 'D', diamond: 'D', diamonds: 'D', ruiten: 'D', carreau: 'D', carreaux: 'D', c: 'C', club: 'C', clubs: 'C', klaveren: 'C', trefle: 'C', trefles: 'C' };

export function mapName(file) {
  const base = path.basename(file).replace(/\.(png|jpe?g|webp|svg)$/i, '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/back|rug|achterkant|dos/.test(base)) return { kind: 'back' };
  const jk = base.match(/joker[^0-9]*([12])?/);
  if (jk) return { kind: 'face', id: `JK${jk[1] ?? '?'}` };
  const toks = base.split(/[^a-z0-9]+/).filter(Boolean).flatMap((t) => {
    const m = t.match(/^(10|[2-9]|[ajqk1])([shdc])$/) ?? t.match(/^([shdc])(10|[2-9]|[ajqk1])$/);
    return m ? (/^[shdc]$/.test(m[1]) ? [m[2], m[1]] : [m[1], m[2]]) : [t];
  });
  let rank, suit;
  for (const t of toks) {
    if (rank === undefined && t in RANKS && !(t in SUITS && rank !== undefined)) { if (!(t in SUITS) || toks.length > 2) { rank = RANKS[t]; continue; } }
    if (suit === undefined && t in SUITS) suit = SUITS[t];
    else if (rank === undefined && t in RANKS) rank = RANKS[t];
  }
  return rank && suit ? { kind: 'face', id: `${rank}${suit}` } : { kind: 'unknown' };
}

function main() {
  const [src, id, name] = process.argv.slice(2);
  if (!src || !id) { console.error('usage: import-deck.mjs <zip|folder> <deck-id> "<name>"'); process.exit(1); }
  let dir = src;
  if (src.endsWith('.zip')) { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'deck-')); execFileSync('unzip', ['-q', src, '-d', dir]); }
  const files = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory() && !e.name.startsWith('__MACOSX')) walk(p); else if (/\.(png|jpe?g|webp|svg)$/i.test(e.name)) files.push(p);
  });
  walk(dir);
  const out = path.join('public', 'decks', id);
  fs.mkdirSync(path.join(out, 'faces'), { recursive: true });
  const faces = {}, backs = [], unknown = [];
  let jokers = 0;
  for (const f of files.sort()) {
    const m = mapName(f);
    const ext = path.extname(f).toLowerCase();
    if (m.kind === 'face') {
      let cid = m.id === 'JK?' ? `JK${++jokers}` : m.id;
      if (faces[cid]) { unknown.push(`${f} (duplicate of ${cid})`); continue; }
      fs.copyFileSync(f, path.join(out, 'faces', cid + ext)); faces[cid] = `faces/${cid}${ext}`;
    } else if (m.kind === 'back') {
      const bid = `back-${backs.length + 1}`; fs.copyFileSync(f, path.join(out, bid + ext));
      backs.push({ id: bid, name: path.basename(f, ext).replace(/[_-]+/g, ' '), file: bid + ext });
    } else unknown.push(f);
  }
  const manifest = { id, name: name ?? id, tagline: 'Original artwork by Ada', version: '1.0.0', kind: 'images', status: 'final', faces, backs, defaultBack: backs[0]?.id ?? '' };
  fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const idxPath = path.join('public', 'decks', 'index.json');
  const idx = fs.existsSync(idxPath) ? JSON.parse(fs.readFileSync(idxPath, 'utf8')) : [];
  if (!idx.includes(id)) idx.push(id);
  fs.writeFileSync(idxPath, JSON.stringify(idx, null, 2));
  const need = [...['S','H','D','C'].flatMap((s) => Array.from({ length: 13 }, (_, i) => `${i + 1}${s}`)), 'JK1', 'JK2'];
  const missing = need.filter((x) => !faces[x]);
  console.log(`faces mapped: ${Object.keys(faces).length}/54, backs: ${backs.length}`);
  if (missing.length) console.log('MISSING:', missing.join(' '));
  if (unknown.length) console.log('UNMAPPED FILES:\n  ' + unknown.join('\n  '));
  process.exit(missing.length || !backs.length ? 2 : 0);
}
if (import.meta.url === `file://${process.argv[1]}`) main();
