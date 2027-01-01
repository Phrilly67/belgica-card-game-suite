// Belgica Cards admin dashboard (admin.html). Sign in with an emailed code (Supabase Auth); only users listed in belgica.admins can read data.
import { makeCollapsible } from './collapse';
const URL_ = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_KEY as string;
const SKEY = 'bc.admin.session.v1';
const app = document.getElementById('app')!;

interface Session { access_token: string; refresh_token: string }
const el = (tag: string, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElement => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
const load = (): Session | null => { try { return JSON.parse(localStorage.getItem(SKEY) ?? 'null'); } catch { return null; } };
const save = (s: Session | null): void => { if (s) localStorage.setItem(SKEY, JSON.stringify(s)); else localStorage.removeItem(SKEY); };

async function auth(path: string, body: unknown, query = ''): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  const r = await fetch(`${URL_}/auth/v1/${path}${query}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify(body) });
  return { ok: r.ok, data: (await r.json().catch(() => ({}))) as Record<string, unknown> };
}
async function rpc(name: string, s: Session): Promise<{ status: number; data: unknown }> {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${s.access_token}` }, body: '{}' });
  return { status: r.status, data: await r.json().catch(() => null) };
}

function loginView(note = ''): void {
  const email = el('input', { type: 'email', placeholder: 'Admin email', autocomplete: 'email' }) as HTMLInputElement;
  const msg = el('div', { class: 'msg' }, note);
  const btn = el('button', {}, 'Send sign-in code');
  const code = el('input', { inputmode: 'numeric', placeholder: '6-digit code', autocomplete: 'one-time-code', style: 'display:none' }) as HTMLInputElement;
  const go = el('button', { style: 'display:none' }, 'Sign in');
  const pw = el('input', { type: 'password', placeholder: 'Password (if you set one)', autocomplete: 'current-password' }) as HTMLInputElement;
  const pgo = el('button', { class: 'ghost' }, 'Sign in with password');
  pgo.onclick = async (): Promise<void> => {
    msg.className = 'msg'; msg.textContent = 'Checking…';
    const r = await auth('token', { email: email.value.trim(), password: pw.value }, '?grant_type=password');
    if (!r.ok || !r.data.access_token) { msg.className = 'msg err'; msg.textContent = 'Wrong email or password. Use the emailed code instead.'; return; }
    save({ access_token: String(r.data.access_token), refresh_token: String(r.data.refresh_token) }); try { localStorage.setItem('bc.owner', '1'); } catch { /* ignore */ } void boot();
  };
  btn.onclick = async (): Promise<void> => {
    msg.className = 'msg'; msg.textContent = 'Sending…';
    const r = await auth('otp', { email: email.value.trim(), create_user: false });
    if (!r.ok) { msg.className = 'msg err'; msg.textContent = 'Could not send a code for that address.'; return; }
    msg.textContent = 'Code sent (can take a minute; check Junk). Enter it below.';
    code.style.display = go.style.display = '';
    btn.textContent = 'Send a new code';
  };
  go.onclick = async (): Promise<void> => {
    msg.className = 'msg'; msg.textContent = 'Checking…';
    const r = await auth('verify', { type: 'email', email: email.value.trim(), token: code.value.trim() });
    if (!r.ok || !r.data.access_token) { msg.className = 'msg err'; msg.textContent = 'That code did not work.'; return; }
    save({ access_token: String(r.data.access_token), refresh_token: String(r.data.refresh_token) });
    void boot();
  };
  app.replaceChildren(el('div', { class: 'login' }, el('h1', {}, 'Belgica Cards · Admin'), email, pw, pgo, el('div', { class: 'msg' }, 'or get a code by email:'), btn, code, go, msg));
}

const num = (n: unknown): string => Number(n ?? 0).toLocaleString('en-GB');
const mins = (m: unknown): string => { const x = Number(m ?? 0); return x >= 120 ? `${(x / 60).toFixed(1)} h` : `${x.toFixed(1)} min`; };
const when = (iso: unknown): string => { const d = new Date(String(iso)); return isNaN(+d) ? '' : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); };
const ago = (iso: unknown): string => { const s = (Date.now() - +new Date(String(iso))) / 1000; return s < 90 ? 'now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`; };

type Row = Record<string, unknown>;
function table(cols: [string, string, boolean?][], rows: Row[], fmt: Record<string, (v: unknown, r: Row) => string> = {}): HTMLElement {
  const t = el('table', {}, el('thead', {}, el('tr', {}, ...cols.map(([, h, n]) => el('th', n ? { class: 'n' } : {}, h)))),
    el('tbody', {}, ...rows.map((r) => el('tr', {}, ...cols.map(([k, , n]) => el('td', n ? { class: 'n' } : {}, (fmt[k] ?? String)(r[k], r) ?? ''))))));
  return el('div', { class: 'scroll' }, t);
}


interface Track { id: number; title: string; url: string; built_in: boolean }
const BUCKET = 'bc-music';
async function call(name: string, body: unknown): Promise<Response> {
  const s = load()!;
  return fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${s.access_token}` }, body: JSON.stringify(body) });
}
function playlistSection(tracks: Track[]): HTMLElement {
  const box = el('div', {});
  const msg = el('div', { class: 'msg' }, tracks.length ? '' : 'No tracks yet.');
  const list = el('div', { class: 'scroll' });
  const render = (): void => {
    list.replaceChildren(el('table', {}, el('tbody', {}, ...tracks.map((t) => {
      const play = el('button', { class: 'ghost' }, 'Play'); let a: HTMLAudioElement | null = null;
      play.onclick = (): void => { if (a) { a.pause(); a = null; play.textContent = 'Play'; return; } a = new Audio(new URL(t.url, location.origin + '/').href); void a.play(); play.textContent = 'Stop'; a.onended = (): void => { a = null; play.textContent = 'Play'; }; };
      const del = el('button', { class: 'ghost' }, 'Delete');
      del.onclick = async (): Promise<void> => {
        if (!window.confirm(`Delete "${t.title}" from the playlist?`)) return;
        a?.pause();
        const r = await call('bc_playlist_delete', { p_id: t.id });
        if (!r.ok) { msg.className = 'msg err'; msg.textContent = 'Could not delete.'; return; }
        const mark = `/storage/v1/object/public/${BUCKET}/`; const i = t.url.indexOf(mark);
        if (i >= 0) { const s = load()!; await fetch(`${URL_}/storage/v1/object/${BUCKET}/${t.url.slice(i + mark.length)}`, { method: 'DELETE', headers: { apikey: KEY, Authorization: `Bearer ${s.access_token}` } }).catch(() => undefined); }
        tracks.splice(tracks.indexOf(t), 1); msg.className = 'msg'; msg.textContent = 'Deleted. Phones pick up the change next time the game opens.'; render();
      };
      return el('tr', {}, el('td', {}, t.title + (t.built_in ? ' (built-in)' : '')), el('td', {}, play), el('td', {}, del));
    }))));
  };
  render();
  const title = el('input', { placeholder: 'Track name' }) as HTMLInputElement;
  const file = el('input', { type: 'file', accept: 'audio/mp4,audio/x-m4a,audio/mpeg,.m4a,.mp3,.aac' }) as HTMLInputElement;
  const add = el('button', {}, 'Add track');
  add.onclick = async (): Promise<void> => {
    const f = file.files?.[0]; const name = title.value.trim() || f?.name.replace(/\.[^.]+$/, '') || '';
    if (!f || !name) { msg.className = 'msg err'; msg.textContent = 'Choose an audio file (m4a or mp3, max 15 MB).'; return; }
    msg.className = 'msg'; msg.textContent = 'Uploading…'; add.setAttribute('disabled', '');
    try {
      const s = load()!; const path = `${Date.now()}-${f.name.replace(/[^A-Za-z0-9._-]/g, '_')}`;
      const up = await fetch(`${URL_}/storage/v1/object/${BUCKET}/${path}`, { method: 'POST', headers: { apikey: KEY, Authorization: `Bearer ${s.access_token}`, 'Content-Type': f.type || 'audio/mp4' }, body: f });
      if (!up.ok) throw new Error('upload');
      const url = `${URL_}/storage/v1/object/public/${BUCKET}/${path}`;
      const r = await call('bc_playlist_add', { p_title: name, p_url: url });
      if (!r.ok) throw new Error('add');
      tracks.push({ id: Number(await r.json()), title: name, url, built_in: false });
      title.value = ''; file.value = ''; msg.textContent = 'Added. Phones pick it up next time the game opens.'; render();
    } catch { msg.className = 'msg err'; msg.textContent = 'Could not add the track (file too big or not audio?).'; }
    add.removeAttribute('disabled');
  };
  box.append(list, el('div', { class: 'row' }, title, file, add), msg);
  return box;
}

function dash(d: Row, tracks: Track[]): void {
  const t = d.totals as Row, days = d.days as Row[], games = d.games as Row[], players = d.players as Row[], recent = d.recent as Row[], byName = (d.by_name ?? []) as Row[], owner = (d.owner ?? { devices: [], recent: [] }) as { devices: Row[]; recent: Row[] };
  const tile = (v: string, l: string): HTMLElement => el('div', { class: 'tile' }, el('b', {}, v), el('span', {}, l));
  const max = Math.max(1, ...days.map((x) => Number(x.players)));
  const bars = el('div', { class: 'bars' }, ...days.map((x) => { const b = el('div', { class: 'bar', title: `${x.day}: ${x.players} players, ${x.games} games, ${Number(x.minutes).toFixed(1)} min`, style: `height:${(Number(x.players) / max) * 100}%` }, el('i', {}, String(x.day).slice(8))); return b; }));
  const out = el('button', { class: 'ghost' }, 'Sign out'); out.onclick = (): void => { save(null); loginView(); };
  const setpw = el('button', { class: 'ghost' }, 'Set password'); setpw.onclick = async (): Promise<void> => {
    const a = window.prompt('Choose a password (at least 10 characters):'); if (!a) return;
    if (a.length < 10) { window.alert('Too short: use at least 10 characters.'); return; }
    const b = window.prompt('Type it again to confirm:'); if (a !== b) { window.alert('The two passwords differ. Nothing was changed.'); return; }
    const sess = load(); if (!sess) return;
    const r = await fetch(`${URL_}/auth/v1/user`, { method: 'PUT', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${sess.access_token}` }, body: JSON.stringify({ password: a }) });
    window.alert(r.ok ? 'Password saved. You can now sign in with email and password.' : 'The password could not be saved (it may be too weak). Try a longer one.');
  };
  const ref = el('button', { class: 'ghost' }, 'Refresh'); ref.onclick = (): void => { ref.textContent = 'Refreshing…'; ref.setAttribute('disabled', ''); void boot(); };
  app.replaceChildren(
    el('header', {}, el('h1', {}, 'Belgica Cards · Admin'), el('div', {}, el('a', { href: 'https://claude.ai/share/e4854039-3333-47a5-8c26-ce3280a08a70', target: '_blank', rel: 'noopener', class: 'ghost' }, 'Chat ↗'), ' ', setpw, ' ', ref, ' ', out)),
    el('main', {},
      el('div', { class: 'grid' }, tile(num(t.players), 'Players (devices)'), tile(num(t.active_24h), 'Active 24 h'), tile(num(t.active_7d), 'Active 7 days'), tile(num(t.new_7d), 'New this week'),
        tile(num(t.sessions), 'Sessions'), tile(num(t.games), 'Games started'), tile(mins(t.minutes), 'Time played')),
      el('h2', {}, 'Active players per day (14 days)'), bars,
      el('h2', {}, 'Games'), table([['game', 'Game'], ['starts', 'Started', true], ['finished', 'Finished', true], ['players', 'Players', true], ['minutes', 'Time', true]], games, { minutes: mins }),
      el('h2', {}, 'Activity by player name'), table([['name', 'Name'], ['last_seen', 'Last seen'], ['devices', 'Devices', true], ['sessions', 'Sessions', true], ['games', 'Games', true], ['minutes', 'Time', true], ['favourite', 'Favourite game'], ['first_seen', 'First seen']], byName,
        { last_seen: (v) => ago(v), first_seen: (v) => when(v), minutes: mins, favourite: (v) => String(v ?? '') }),
      el('h2', {}, 'Players (devices)'), table([['name', 'Name'], ['last_seen', 'Last seen'], ['sessions', 'Sessions', true], ['games', 'Games', true], ['minutes', 'Time', true], ['platform', 'Device'], ['version', 'Version'], ['first_seen', 'First seen']], players,
        { name: (v) => String(v || 'Anonymous'), last_seen: (v) => ago(v), first_seen: (v) => when(v), minutes: mins }),
      el('h2', {}, 'Recent activity'), table([['created_at', 'When'], ['name', 'Player'], ['kind', 'Event'], ['game', 'Game']], recent,
        { created_at: (v) => when(v), kind: (v) => ({ open: 'opened the app', game_start: 'started a game', game_end: 'finished a round/game' } as Record<string, string>)[String(v)] ?? String(v), game: (v) => String(v ?? '') }),
      el('h2', {}, 'Music playlist'), playlistSection(tracks),
      el('h2', {}, 'My activity (Philstar, not counted above)'),
      owner.devices.length ? table([['platform', 'Device'], ['last_seen', 'Last seen'], ['sessions', 'Sessions', true], ['games', 'Games', true], ['minutes', 'Time', true], ['version', 'Version']], owner.devices, { last_seen: (v) => ago(v), minutes: mins }) : el('p', { class: 'msg' }, 'No activity from your own devices yet.'),
      table([['created_at', 'When'], ['platform', 'Device'], ['kind', 'Event'], ['game', 'Game']], owner.recent, { created_at: (v) => when(v), kind: (v) => ({ open: 'opened the app', game_start: 'started a game', game_end: 'finished a round/game' } as Record<string, string>)[String(v)] ?? String(v), game: (v) => String(v ?? '') })
    ));
}

async function boot(): Promise<void> {
  let s = load();
  if (!s) return loginView();
  let r = await rpc('bc_admin_overview', s);
  if (r.status === 401) {
    const t = await auth('token', { refresh_token: s.refresh_token }, '?grant_type=refresh_token');
    if (t.ok && t.data.access_token) { s = { access_token: String(t.data.access_token), refresh_token: String(t.data.refresh_token) }; save(s); r = await rpc('bc_admin_overview', s); }
  }
  if (r.status === 401) { save(null); return loginView('Session expired, sign in again.'); }
  if (r.status === 403 || r.status === 404) { save(null); return loginView('This account is not an admin of Belgica Cards.'); }
  if (r.status !== 200) return loginView(`The server could not load the data (error ${r.status}). Try again in a minute.`);
  try { localStorage.setItem('bc.owner', '1'); } catch { /* ignore */ } const pl = await call('bc_playlist', {}).then((x) => x.json()).catch(() => []); dash(r.data as Row, Array.isArray(pl) ? (pl as Track[]) : []); makeCollapsible(app);
}
void boot();
