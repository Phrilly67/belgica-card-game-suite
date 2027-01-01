// Welcome, game selection, Rummy setup, join, deck gallery, settings and statistics screens.
import { shareLink, shareResult } from '../core/analytics';
import { AI_NAME_MAX, DEFAULT_AI_NAMES, aiName, setAiName } from '../core/ainames';
import { PERSONALITIES } from '../games/rummy/ai';
import { backUrl, faceUrl, getDeck, listPickableDecks, preloadDeck } from '../decks/registry';
import { Screen, h } from './dom';
import { Environment, listEnvironments } from './env';
import { Nav } from './nav';
import { hasSavedGin } from './gin';
import { hasSavedSol } from './solitaire';
import { hasSavedHearts } from './hearts';
import { hasSavedPresident } from './president';
import { hasSavedCanasta } from './canasta';
import { hasSavedCribbage } from './cribbage';
import { hasSavedSpades } from './spades';
import { hasSavedBelote } from './belote';
import { hasSavedTrumps } from './trumps';
import { RULES } from './rules';
import { hasSavedBridge } from './bridge';
import { hasSavedRush } from './rush';
import { hasSavedShithead } from './shithead';
import { hasSavedRummy } from './rummy';
import { Settings, onSettings, settings, update } from './settings';
import { getStats } from './stats';
import { sfx } from './audio';
import { Friend, presence } from '../net/presence';
import { onlineAvailable } from '../net/connect';
import { validateRoomCode } from '../net/invites';

const shell = (cls = ''): { root: HTMLElement; env: Environment } => {
  const root = h('section', { class: `screen ${cls}` });
  return { root, env: new Environment(root) };
};
const header = (nav: Nav, title: string, back: Parameters<Nav['go']>[0] = 'games'): HTMLElement =>
  h('div', { class: 'topbar' },
    h('button', { class: 'btn icon', 'aria-label': 'Back', onclick: () => nav.go(back) }, '←'),
    h('div', { class: 'grow' }, h('h2', { class: 'title', style: 'text-align:center' }, title)),
    h('div', { style: 'width:44px' }));

const fanIds = ['1S', '13H', '12D', '11C', 'JK1'];
const fan = (deck: string): HTMLElement =>
  h('div', { class: 'hero-fan' }, ...fanIds.map((id, i) => {
    const c = h('div', { class: 'hc', style: `transform:rotate(${(i - 2) * 14}deg);animation-delay:${i * -0.9}s;background-image:url("${faceUrl(deck, id)}");border-radius:${Math.round(86 * (getDeck(deck).cornerRadius ?? 0.09))}px` });
    return c;
  }));

/** Invite someone to the app itself (not a table): share sheet, else copy the link. */
async function inviteFriends(note: HTMLElement): Promise<void> {
  const share = shareLink(`${location.origin}${location.pathname}`, ('share' in navigator) ? 'native' : 'copy');
  const url = share.url;
  const text = 'Come and play cards with me on Belgica Cards — Klondike, Rummy, Hearts, Bridge and more.';
  try { if (navigator.share) { await navigator.share({ title: 'Belgica Cards', text, url }); shareResult(share.ref, 'ok'); return; } } catch (e) { shareResult(share.ref, (e as Error)?.name === 'AbortError' ? 'cancel' : 'error'); return; }
  try { await navigator.clipboard.writeText(`${text}\n${url}`); shareResult(share.ref, 'ok', 'copy'); note.textContent = 'Invite copied — paste it into WhatsApp, Messages or email.'; }
  catch { shareResult(share.ref, 'error', 'copy'); note.textContent = `Send them this link: ${url}`; }
}

export function mountHome(nav: Nav): Screen {
  const { root, env } = shell('home');
  const inviteNote = h('p', { class: 'note', style: 'margin-top:6px;min-height:1.2em' });
  const friendsBox = onlineAvailable() ? friendsPanel(nav) : null;
  root.append(h('div', { class: 'center' },
    fan(settings().deck),
    h('div', { class: 'eyebrow' }, 'The family card table'),
    h('h1', { class: 'logo', style: 'font-size:clamp(38px,11vw,64px);line-height:1' }, 'Belgica'),
    h('div', { class: 'eyebrow', style: 'letter-spacing:.7em;margin-top:-6px' }, 'Cards'),
    h('div', { class: 'stack', style: 'margin-top:18px' },
      h('button', { class: 'btn primary big', onclick: () => { sfx.deal(); nav.go('games'); } }, 'Play'),
      h('button', { class: 'btn', onclick: () => nav.go('decks') }, 'Decks & atmosphere'),
      h('button', { class: 'btn ghost', onclick: () => nav.go('settings') }, 'Settings')),
    friendsBox ? null : h('p', { class: 'note', style: 'margin-top:10px' }, 'Klondike · Rummy · Gin · Hearts · Spider · FreeCell · Bridge · UNO'),
    friendsBox ? h('div', { class: 'homefriends' }, friendsBox.el) : null,
    h('div', { class: 'stack', style: 'margin-top:12px' },
      h('button', { class: 'btn invite-friends', onclick: () => void inviteFriends(inviteNote) }, '👋 Share Belgica Cards')),
    inviteNote));
  return { el: root, destroy: () => { friendsBox?.destroy(); env.destroy(); } };
}

/** Live "Friends online" card: who has the app open right now, with Join on anyone hosting an open table. */
export function friendsPanel(nav: Nav, opts: { room?: () => string | undefined; onInvite?: (id: string) => void; seatedNames?: () => string[] } = {}): { el: HTMLElement; destroy: () => void } {
  const box = h('div', { class: 'friends' });
  const invited = new Set<string>();
  const myName = (): string => settings().playerName.trim() || 'Guest';
  const draw = (list: Friend[]): void => {
    const others = list.filter((f) => !f.me);
    const me = list.find((f) => f.me);
    const row = (f: Friend): HTMLElement => {
      let action: HTMLElement;
      const room = opts.room?.();
      if (opts.room) {
        // inside a table lobby: one tap sends them an invitation
        const send = (): void => { presence.invite(f.id, room!); invited.add(f.id); opts.onInvite?.(f.id); draw(presence.friends()); };
        const cur = room ? presence.book.latest(f.id, room) : undefined;
        const seated = !!opts.seatedNames?.().some((n) => n === f.name);
        // what we say is only what we know: "delivered" needs the other app's acknowledgement, "joined" needs the host's roster
        const label = !room ? 'online' : seated ? 'Joined ✓' : !cur ? '' : ({ sending: 'Sending…', delivered: 'Delivered', accepted: 'Accepted: joining…', declined: 'Declined', failed: 'Could not reach them', expired: 'Expired', cancelled: '' } as Record<string, string>)[cur.state];
        const again = cur && ['declined', 'failed', 'expired', 'cancelled'].includes(cur.state);
        action = !room ? h('span', { class: 'muted' }, 'online')
          : seated ? h('span', { class: 'muted' }, label)
          : !cur ? h('button', { class: 'btn small primary', onclick: send }, '+ Add to game')
          : h('span', { class: 'invstate' }, h('span', { class: `muted inv-${cur.state}` }, label), again ? h('button', { class: 'btn small', onclick: send }, 'Invite again') : cur.state === 'delivered' || cur.state === 'accepted' ? h('button', { class: 'btn small ghost', onclick: send }, 'Resend') : null);
      } else if (f.room) {
        action = h('button', { class: 'btn primary small', onclick: () => nav.go('rummy', { mode: 'remote', room: f.room, name: myName() }) }, 'Join their game');
      } else {
        // games screen: start a family table and invite them in one tap
        action = h('button', { class: 'btn primary small', onclick: () => nav.go('rummy', { mode: 'local', players: 4, target: 100, share: true, opponents: ['', '', ''], invite: [f.id] }) }, 'Play together');
      }
      return h('div', { class: 'seatrow' }, h('span', {}, h('i', { class: 'dot' }), f.name, f.name === myName() ? h('small', { class: 'muted' }, ' · your other device') : null, f.room && opts.room === undefined ? h('small', { class: 'muted' }, ' · hosting') : null), action);
    };
    if (!settings().familyCode.trim()) {
      const inp = h('input', { class: 'codeinput', style: 'font-size:18px;width:170px;letter-spacing:0', maxlength: '24', placeholder: 'family code', 'aria-label': 'Family code' }) as HTMLInputElement;
      box.replaceChildren(
        h('div', { class: 'friendshead' }, h('b', {}, 'Family online')),
        h('p', { class: 'muted' }, 'Pick one secret family code and use it on every family phone. It only lets family see each other online: it is not a table code.'),
        h('div', { class: 'row' }, inp, h('button', { class: 'btn primary small', onclick: () => { if (inp.value.trim().length >= 4) update({ familyCode: inp.value.trim() }); else inp.placeholder = 'at least 4 characters'; } }, 'Save')));
      return;
    }
    box.replaceChildren(
      h('div', { class: 'friendshead' }, h('span', { class: 'dot' }), h('b', {}, `Family online${others.length ? ` · ${others.length}` : ''}`)),
      !settings().showOnline ? h('p', { class: 'muted' }, 'You are hidden. Turn on “Show me online” in Settings to see and be seen.')
        : !others.length ? h('p', { class: 'muted' }, me ? 'Nobody else is online right now. When a family member opens the game they appear here automatically.' : 'Connecting…')
        : h('div', {}, ...others.map(row)));
  };
  draw(presence.friends());
  const off = presence.subscribe(draw);
  const offSet = onSettings(() => draw(presence.friends()));
  const offBook = presence.book.onChange(() => draw(presence.friends()));
  return { el: box, destroy: () => { off(); offSet(); offBook(); } };
}

export function mountGames(nav: Nav): Screen {
  const { root, env } = shell();
  const saved = (k: string): boolean => { try { return !!localStorage.getItem(k); } catch { return false; } };
  const showRules = (key: string): void => {
    const r = RULES[key];
    const ov = h('div', { class: 'overlay', onclick: (e: Event) => { if (e.target === ov) ov.remove(); } }, h('div', { class: 'panel rules' },
      h('h2', {}, r.title), h('p', { class: 'goal' }, r.goal), h('ul', {}, ...r.points.map((p) => h('li', {}, p))),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => ov.remove() }, 'Got it'))));
    root.append(ov);
  };
  const live = (title: string, blurb: string, tag: string, go: () => void, rules?: string) =>
    h('div', { class: 'tilewrap' },
      h('button', { class: 'tile', onclick: go }, h('span', { class: 'badge live' }, tag), h('h3', {}, title), h('div', { class: 'muted' }, blurb)),
      rules ? h('button', { class: 'infobtn', 'aria-label': `Rules of ${title}`, onclick: () => showRules(rules) }, 'i') : null);
  const klSaved = saved('bc.klondike.v1');
  const friends = onlineAvailable() ? friendsPanel(nav) : null;
  root.append(
    header(nav, 'Choose a game', 'home'),
    h('div', { class: 'scroll', style: 'flex:1' },
      friends ? h('div', { class: 'stack', style: 'margin:0 auto 12px' }, h('button', { class: 'btn invite-friends big', onclick: () => nav.go('rummy', { mode: 'local', players: 4, target: 100, share: true, opponents: ['', '', ''] }) }, '👪 Play online with family')) : null,
      friends ? friends.el : null,
      h('div', { class: 'grid' },
        live('Klondike', klSaved ? 'Your game is waiting.' : 'Classic solitaire. Draw 1 or 3.', klSaved ? 'Continue' : 'Play', () => nav.go('klondike'), 'klondike'),
        live('Rummy', 'Rummy for 2–4 (play to 500 if you like) or 7-card Gin Rummy for two. Play the computer, or family on their phones.', 'Play', () => nav.go('rummy-setup'), 'rummy'),
        hasSavedGin() ? live('Resume Gin Rummy', 'Pick up your unfinished hand.', 'Continue', () => nav.go('gin', { resume: true }), 'rummy') : null,
        hasSavedRummy() ? live('Resume Rummy', 'Pick up your unfinished round.', 'Continue', () => nav.go('rummy', { resume: true }), 'rummy') : null,
        live('Hearts', hasSavedHearts() ? 'Your game is waiting.' : 'Dodge the hearts and the Queen of spades. You and three computer players.', hasSavedHearts() ? 'Continue' : 'Play', () => nav.go('hearts', { resume: hasSavedHearts() }), 'hearts'),
        live('Trumps', hasSavedTrumps() ? 'Your match is waiting.' : 'You and North against West and East. The caller names the trump suit; can\'t follow suit? Trump in!', hasSavedTrumps() ? 'Continue' : 'Play', () => nav.go('trumps', { resume: hasSavedTrumps() }), 'trumps'),
        live('Spider', hasSavedSol('spider') ? 'Your game is waiting.' : 'Build eight runs from King to Ace. One, two or four suits.', hasSavedSol('spider') ? 'Continue' : 'Play', () => nav.go('spider', { resume: hasSavedSol('spider') }), 'spider'),
        live('FreeCell', hasSavedSol('freecell') ? 'Your game is waiting.' : 'Every deal can be won. Four free cells, no luck needed.', hasSavedSol('freecell') ? 'Continue' : 'Play', () => nav.go('freecell', { resume: hasSavedSol('freecell') }), 'freecell'),
        live('Contract Bridge', hasSavedBridge() ? 'Your board is waiting.' : 'Bid and play with North against West and East.', hasSavedBridge() ? 'Continue' : 'Play', () => nav.go('bridge', { resume: hasSavedBridge() }), 'bridge'),
        live('Shithead', hasSavedShithead() ? 'Your game is waiting.' : 'Three cards down, three up, three in hand. Get rid of them all — the last one left is the Shithead. 2–4 players.', hasSavedShithead() ? 'Continue' : 'Play', () => nav.go('shithead', { resume: hasSavedShithead() }), 'shithead'),
        live('Cribbage', hasSavedCribbage() ? 'Your match is waiting.' : 'Discard to the crib, peg to 31, count fifteen-two: the classic race to 121.', hasSavedCribbage() ? 'Continue' : 'Play', () => hasSavedCribbage() ? nav.go('cribbage', { resume: true }) : nav.go('cribbage-setup'), 'cribbage'),
        live('Spades', hasSavedSpades() ? 'Your match is waiting.' : 'Bid your tricks with your partner; spades are trump. First side to 500.', hasSavedSpades() ? 'Continue' : 'Play', () => hasSavedSpades() ? nav.go('spades', { resume: true }) : nav.go('spades-setup'), 'spades'),
        live('Belote', hasSavedBelote() ? 'Your match is waiting.' : 'Take the turned-up card as trump, win the tricks with your partner, and shout Belote! First side to 501.', hasSavedBelote() ? 'Continue' : 'Play', () => hasSavedBelote() ? nav.go('belote', { resume: true }) : nav.go('belote-setup'), 'belote'),
        live('Canasta', hasSavedCanasta() ? 'Your match is waiting.' : 'The classic meld game with partners: build canastas, freeze the pile, race to 5,000.', hasSavedCanasta() ? 'Continue' : 'Play', () => hasSavedCanasta() ? nav.go('canasta', { resume: true }) : nav.go('canasta-setup'), 'canasta'),
        live('President', hasSavedPresident() ? 'Your match is waiting.' : 'Climb from Jester to President: get rid of your cards first. 3 to 7 players.', hasSavedPresident() ? 'Continue' : 'Play', () => hasSavedPresident() ? nav.go('president', { resume: true }) : nav.go('president-setup'), 'president'),
        live('UNO', hasSavedRush() ? 'Your match is waiting.' : 'Our own suit-matching game for 2–4. Down to one card? Call Uno! within 5 seconds or draw 2.', hasSavedRush() ? 'Continue' : 'Play', () => nav.go('rush', { resume: hasSavedRush() }), 'rush')),
      h('div', { class: 'stack', style: 'margin:0 auto 24px' },
        h('button', { class: 'btn', onclick: () => nav.go('join') }, 'Join a family table'),
        h('div', { style: 'display:flex;gap:10px' },
          h('button', { class: 'btn', style: 'flex:1', onclick: () => nav.go('stats') }, 'Statistics'),
          h('button', { class: 'btn', style: 'flex:1', onclick: () => nav.go('decks') }, 'Decks')))));
  return { el: root, destroy: () => { friends?.destroy(); env.destroy(); } };
}

export function mountRummySetup(nav: Nav): Screen {
  const { root, env } = shell();
  let players = 3;
  let target = 100;
  let share = false;
  let variant: 'rummy' | 'gin' = 'rummy';
  let ginOpp = 'tante-martine';
  const opp: string[] = ['oom-gaston', 'madame-eloise', 'tante-martine'];
  const body = h('div', { class: 'page scroll' });
  const seg = (vals: number[], cur: number, set: (n: number) => void, fmt = (n: number) => String(n)) =>
    h('div', { class: 'seg' }, ...vals.map((v) => h('button', { class: v === cur ? 'on' : '', onclick: () => { set(v); draw(); } }, fmt(v))));
  const draw = (): void => {
    const variantRow = h('div', { class: 'field' }, h('div', {}, 'Game', h('small', {}, variant === 'gin' ? 'Two players, 7 cards each. Match all 7 into melds, lay them down in one go and discard.' : 'Melds, runs and lay-offs for 2–4 players.')),
      h('div', { class: 'seg' }, ...(['rummy', 'gin'] as const).map((k) => h('button', { class: k === variant ? 'on' : '', onclick: () => { variant = k; draw(); } }, k === 'rummy' ? 'Rummy' : 'Gin Rummy'))));
    if (variant === 'gin') {
      body.replaceChildren(variantRow,
        h('div', { class: 'field' }, h('div', {}, 'Play to', h('small', {}, 'First to reach this score wins the match')), seg([50, 100, 200, 500], target, (n) => (target = n))),
        h('div', { class: 'seatrow' }, h('div', {}, h('div', {}, 'Opponent'), h('div', { class: 'muted' }, PERSONALITIES.find((p) => p.id === ginOpp)?.blurb ?? '')),
          h('select', { onchange: (e: Event) => { ginOpp = (e.target as HTMLSelectElement).value; draw(); } },
            ...PERSONALITIES.map((p) => h('option', { value: p.id, selected: ginOpp === p.id }, `${p.name} · ${p.level}`)))),
        h('div', { class: 'stack', style: 'margin:22px auto 0' }, h('button', { class: 'btn primary big', onclick: () => nav.go('gin', { opp: ginOpp, target }) }, 'Deal the cards')));
      return;
    }
    body.replaceChildren(
      variantRow,
      h('div', { class: 'field' }, h('div', {}, 'Players'), seg([2, 3, 4], players, (n) => (players = n))),
      h('div', { class: 'field' }, h('div', {}, 'Play to', h('small', {}, 'First to reach this score wins the match')), seg([50, 100, 200, 500], target, (n) => (target = n))),
      ...Array.from({ length: players - 1 }, (_, i) =>
        h('div', { class: 'seatrow' },
          h('div', {}, h('div', {}, `Seat ${i + 2}`), h('div', { class: 'muted' }, share && opp[i] === 'open' ? 'A family member joins' : PERSONALITIES.find((p) => p.id === opp[i])?.blurb ?? '')),
          (() => {
            const sel = h('select', { onchange: (e: Event) => { opp[i] = (e.target as HTMLSelectElement).value; draw(); } },
              ...(share ? [h('option', { value: 'open', selected: opp[i] === 'open' }, 'Open seat (human)')] : []),
              ...PERSONALITIES.map((p) => h('option', { value: p.id, selected: opp[i] === p.id }, `${p.name} · ${p.level}`)));
            return sel;
          })())),
      h('div', { class: 'field' }, h('div', {}, 'Play with family on their phones', h('small', {}, 'Seats stay open for people to join with a code. Empty seats are filled by the computer.')),
        h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: share, onchange: (e: Event) => { share = (e.target as HTMLInputElement).checked; if (!share) opp.forEach((o, i) => { if (o === 'open') opp[i] = 'oom-gaston'; }); else opp.forEach((_, i) => { opp[i] = 'open'; }); draw(); } }), h('i'))),
      h('div', { class: 'stack', style: 'margin:22px auto 0' },
        h('button', { class: 'btn primary big', onclick: () => nav.go('rummy', { mode: 'local', players, target, share, opponents: opp.slice(0, players - 1).map((o) => (o === 'open' ? '' : o)) }) }, share ? 'Open the table' : 'Deal the cards')));
  };
  draw();
  root.append(header(nav, 'Rummy'), body);
  return { el: root, destroy: () => env.destroy() };
}

export function mountJoin(nav: Nav, prefill = '', error = ''): Screen {
  const { root, env } = shell();
  const code = h('input', { class: 'codeinput', maxlength: '8', placeholder: 'CODE', value: prefill, autocapitalize: 'characters', autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', 'aria-label': 'Table code' }) as HTMLInputElement;
  const name = h('input', { class: 'codeinput', style: 'font-size:18px;letter-spacing:.05em;width:220px', placeholder: 'Your name', value: settings().playerName, maxlength: '20', 'aria-label': 'Your name' }) as HTMLInputElement;
  const msg = h('p', { class: 'note', style: 'min-height:1.4em;color:#ffb4a8' }, error);
  // a link can open this screen before the player has registered: the name field fills itself once they have
  let nameTouched = false;
  name.addEventListener('input', () => { nameTouched = true; });
  const offSettings = onSettings((s) => { if (!nameTouched && s.playerName) name.value = s.playerName; });
  const go = (): void => {
    const v = validateRoomCode(code.value);
    if (!v.ok) { msg.textContent = v.reason; sfx.error(); return; }
    const n = (name.value || settings().playerName).trim().replace(/\s+/g, ' ');
    if (n.length < 2 || /^(guest|host|you)$/i.test(n)) { msg.textContent = 'Type your name first (at least 2 letters).'; sfx.error(); return; }
    nav.go('rummy', { mode: 'remote', room: v.code, name: n });
  };
  code.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  root.append(header(nav, 'Join a table'), h('div', { class: 'center' },
    h('p', { class: 'muted' }, 'Enter the four-character table code from the host’s screen.'), code, name, msg,
    h('button', { class: 'btn primary big', onclick: go }, 'Join'),
    h('p', { class: 'note' }, 'This is the table code, shown on the host’s table screen or in their invite link. It is not the family code from Settings: that one only lets family see each other online.')));
  return { el: root, destroy: () => { offSettings(); env.destroy(); } };
}

export function mountDecks(nav: Nav): Screen {
  const { root, env } = shell();
  const body = h('div', { class: 'page scroll' });
  const draw = (): void => {
    const s = settings();
    const d = getDeck(s.deck);
    body.replaceChildren(
      h('div', { class: 'deckview' }, ...fanIds.map((id) => h('div', { class: 'dc', style: `background-image:url("${faceUrl(d.id, id)}")` }))),
      h('div', { style: 'text-align:center' },
        h('h3', { style: 'font:700 22px var(--serif);color:var(--gold);margin:0' }, d.name),
        h('div', { class: 'muted' }, d.tagline), h('div', { style: 'margin-top:8px' }, ...(d.status === 'placeholder' ? [h('span', { class: 'pill-warn' }, 'Placeholder art')] : []))),
      h('div', { class: 'eyebrow', style: 'margin-top:20px;text-align:left' }, 'Card back'),
      h('div', { class: 'swatches' }, ...d.backs.map((b) => h('div', { class: `swatch${s.back === b.id ? ' on' : ''}`, title: b.name, style: `background-image:url("${backUrl(d.id, b.id)}")`, onclick: () => { update({ back: b.id }); } }))),
      ...(listPickableDecks().length > 1 ? [h('div', { class: 'eyebrow', style: 'margin-top:20px;text-align:left' }, 'Collections')] : []),
      ...(listPickableDecks().length > 1 ? listPickableDecks().map((x) => h('button', { class: `btn ${x.id === s.deck ? 'primary' : ''}`, style: 'margin:6px 6px 0 0', onclick: () => { preloadDeck(x.id); update({ deck: x.id, back: x.defaultBack }); } }, x.name)) : []),
      h('div', { class: 'eyebrow', style: 'margin-top:24px;text-align:left' }, 'Atmosphere'),
      ...listEnvironments().map((e) => h('button', { class: `tile envtile${s.env === e.id ? ' on' : ''}`, onclick: () => update({ env: e.id }) },
        ...(e.thumb ? [h('img', { src: e.thumb, alt: '', loading: 'lazy' })] : []),
        h('div', {}, h('h3', {}, e.name), h('div', { class: 'muted' }, e.blurb)))),
      h('p', { class: 'note', style: 'margin:18px auto' }, 'More collections (Belgian Royal, Flemish Renaissance, Bruges, Art Nouveau, Arctic, Fantasy, Classic) plug in as asset folders — no game code changes.'));
  };
  draw();
  const off = onSettings(draw);
  root.append(header(nav, 'Decks & atmosphere', 'home'), body);
  return { el: root, destroy: () => { off(); env.destroy(); } };
}

export function mountSettings(nav: Nav): Screen {
  const { root, env } = shell();
  const body = h('div', { class: 'page scroll' });
  const sw = (label: string, hint: string, key: 'reduceMotion' | 'lowPower' | 'jester' | 'bigIndex' | 'showOnline') =>
    h('div', { class: 'field' }, h('div', {}, label, h('small', {}, hint)),
      h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: settings()[key], onchange: (e: Event) => update({ [key]: (e.target as HTMLInputElement).checked } as Partial<Settings>) }), h('i')));
  const vol = (label: string, key: 'vSfx' | 'vAmbient' | 'vMusic' | 'vCelebration') =>
    h('div', { class: 'field' }, h('div', {}, label),
      h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(settings()[key]), oninput: (e: Event) => update({ [key]: Number((e.target as HTMLInputElement).value) } as Partial<Settings>), onchange: () => sfx.place() }));
  body.append(
    h('div', { class: 'eyebrow', style: 'text-align:left;margin:6px 0' }, 'Motion & performance'),
    sw('Reduce motion', 'Shorter card moves, no confetti, still backdrops', 'reduceMotion'),
    sw('Low-power mode', 'No ambient animation, lighter shadows (older phones)', 'lowPower'),
    sw('Christmas jester', 'Occasional comments from a friendly fool', 'jester'),
    sw('Large corner index', 'Bigger rank & suit on illustrated decks, for small screens', 'bigIndex'),
    h('div', { class: 'eyebrow', style: 'text-align:left;margin:20px 0 6px' }, 'Computer players'),
    h('p', { class: 'note', style: 'margin:0 0 8px' }, 'Rename the players you play against. Leave a name empty to go back to the original. New games use the new names.'),
    ...DEFAULT_AI_NAMES.map((def, i) => h('div', { class: 'field' }, h('div', {}, `Computer player ${i + 1}`, h('small', {}, `Originally ${def}`)),
      h('input', { class: 'codeinput', style: 'font-size:18px;letter-spacing:.05em;width:170px', maxlength: String(AI_NAME_MAX), placeholder: def, value: aiName(i) === def ? '' : aiName(i), onchange: (e: Event) => setAiName(i, (e.target as HTMLInputElement).value) }))),
    h('div', { class: 'eyebrow', style: 'text-align:left;margin:20px 0 6px' }, 'Family & friends'),
    h('div', { class: 'field' }, h('div', {}, 'Your name', h('small', {}, 'Shown in Friends online and at tables')),
      h('input', { class: 'codeinput', style: 'font-size:18px;letter-spacing:.05em;width:170px', maxlength: '20', placeholder: 'Guest', value: settings().playerName, onchange: (e: Event) => update({ playerName: (e.target as HTMLInputElement).value.trim() }) })),
    h('div', { class: 'field' }, h('div', {}, 'Family code', h('small', {}, 'Same secret code on every family phone. Without it you are not listed and see nobody')),
      h('input', { class: 'codeinput', style: 'font-size:18px;width:170px', maxlength: '24', placeholder: 'not set', value: settings().familyCode, onchange: (e: Event) => update({ familyCode: (e.target as HTMLInputElement).value.trim() }) })),
    sw('Show me online', 'Appear in other people’s Friends online list while the app is open', 'showOnline'),
    h('div', { class: 'eyebrow', style: 'text-align:left;margin:20px 0 6px' }, 'Volume'),
    vol('Card sounds', 'vSfx'), vol('Ambience (coming)', 'vAmbient'), vol('Music', 'vMusic'), vol('Celebrations', 'vCelebration'),
    h('p', { class: 'note', style: 'margin:18px 0' }, 'Card sounds are synthesised in the app. Recorded shuffles, ambience and music will use the same four volume channels.'));
  root.append(header(nav, 'Settings', 'home'), body);
  return { el: root, destroy: () => env.destroy() };
}

export function mountStats(nav: Nav): Screen {
  const { root, env } = shell();
  const s = getStats();
  const row = (a: string, b: string) => h('div', { class: 'field' }, h('div', {}, a), h('b', {}, b));
  const t = (n: number) => (n ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : '–');
  root.append(header(nav, 'Statistics'), h('div', { class: 'page scroll' },
    h('div', { class: 'eyebrow', style: 'text-align:left' }, 'Klondike'),
    row('Games started', String(s.klondike.played)), row('Games won', String(s.klondike.won)), row('Best score', String(s.klondike.bestScore || '–')), row('Fastest win', t(s.klondike.bestTime)),
    h('div', { class: 'eyebrow', style: 'text-align:left;margin-top:20px' }, 'Rummy'),
    row('Rounds played', String(s.rummy.rounds)), row('Rounds won', String(s.rummy.roundsWon)), row('Matches won', String(s.rummy.matchesWon)),
    ...(s.gin ? [h('div', { class: 'eyebrow', style: 'text-align:left;margin-top:20px' }, 'Gin Rummy'), row('Hands won', `${s.gin.handsWon} of ${s.gin.hands}`), row('Matches won', String(s.gin.matchesWon))] : []),
    ...(s.trumps ? [h('div', { class: 'eyebrow', style: 'text-align:left;margin-top:20px' }, 'Trumps'), row('Rounds played', String(s.trumps.rounds)), row('Matches won', String(s.trumps.matchesWon))] : []),
    ...(s.hearts ? [h('div', { class: 'eyebrow', style: 'text-align:left;margin-top:20px' }, 'Hearts'), row('Rounds played', String(s.hearts.rounds)), row('Matches won', String(s.hearts.matchesWon))] : []),
    ...(s.freecell ? [h('div', { class: 'eyebrow', style: 'text-align:left;margin-top:20px' }, 'FreeCell'), row('Games won', `${s.freecell.won} of ${s.freecell.played}`)] : []),
    ...(s.spider ? [h('div', { class: 'eyebrow', style: 'text-align:left;margin-top:20px' }, 'Spider'), row('Games won', `${s.spider.won} of ${s.spider.played}`)] : []),
    ...(s.bridge ? [h('div', { class: 'eyebrow', style: 'text-align:left;margin-top:20px' }, 'Contract Bridge'), row('Boards played', String(s.bridge.boards)), row('Contracts made', String(s.bridge.made))] : []),
    ...(s.shithead ? [h('div', { class: 'eyebrow', style: 'text-align:left;margin-top:20px' }, 'Shithead'), row('Games played', String(s.shithead.games)), row('Times the Shithead', String(s.shithead.shithead))] : []),
    ...(s.rush ? [h('div', { class: 'eyebrow', style: 'text-align:left;margin-top:20px' }, 'UNO'), row('Rounds won', `${s.rush.roundsWon} of ${s.rush.rounds}`), row('Matches won', String(s.rush.matchesWon))] : []),
    h('p', { class: 'note', style: 'margin-top:18px' }, 'Stored on this device only. Family leaderboards need accounts (planned).')));
  return { el: root, destroy: () => env.destroy() };
}
