// Belgica Cards admin v2 (admin2.html): date ranges, funnels, player accounts, event CSV. Reads the {NS}_admin_* functions.
// NS ("bca" production, "bcs" staging) is fixed at build time through VITE_BC_NS.
import { makeCollapsible } from './collapse';
const URL_ = import.meta.env.VITE_SUPABASE_URL as string;
const KEY = import.meta.env.VITE_SUPABASE_KEY as string;
const NS = (import.meta.env.VITE_BC_NS as string | undefined) || 'bca';
const SKEY = `bc.admin2.session.${NS}`;
const app = document.getElementById('app')!;
interface Session { access_token: string; refresh_token: string }
type Row = Record<string, unknown>;
const el = (tag: string, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElement => {
  const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e;
};
const load = (): Session | null => { try { return JSON.parse(localStorage.getItem(SKEY) ?? 'null'); } catch { return null; } };
const save = (s: Session | null): void => { if (s) localStorage.setItem(SKEY, JSON.stringify(s)); else localStorage.removeItem(SKEY); };
const num = (n: unknown): string => Number(n ?? 0).toLocaleString('en-GB');
const d1 = (n: unknown): string => Number(n ?? 0).toFixed(1);
const mins = (m: unknown): string => { const x = Number(m ?? 0); return x >= 120 ? `${d1(x / 60)} h` : `${d1(x)} min`; };
const pct = (a: unknown, b: unknown): string => Number(b) > 0 ? `${d1(100 * Number(a) / Number(b))}%` : '–';
const when = (iso: unknown): string => { const d = new Date(String(iso)); return isNaN(+d) ? '' : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); };
const ago = (iso: unknown): string => { if (!iso) return ''; const s = (Date.now() - +new Date(String(iso))) / 1000; return s < 90 ? 'now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`; };

async function auth(path: string, body: unknown, query = ''): Promise<{ ok: boolean; data: Row }> {
  const r = await fetch(`${URL_}/auth/v1/${path}${query}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY }, body: JSON.stringify(body) });
  return { ok: r.ok, data: (await r.json().catch(() => ({}))) as Row };
}
async function rpc(name: string, s: Session, args: Row = {}): Promise<{ status: number; data: unknown }> {
  const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: KEY, Authorization: `Bearer ${s.access_token}` }, body: JSON.stringify(args) });
  return { status: r.status, data: await r.json().catch(() => null) };
}
/** Calls an rpc, refreshing the session once if it expired. */
async function call(name: string, args: Row): Promise<{ status: number; data: unknown }> {
  let s = load(); if (!s) return { status: 401, data: null };
  let r = await rpc(name, s, args);
  if (r.status === 401) {
    const t = await auth('token', { refresh_token: s.refresh_token }, '?grant_type=refresh_token');
    if (t.ok && t.data.access_token) { s = { access_token: String(t.data.access_token), refresh_token: String(t.data.refresh_token) }; save(s); r = await rpc(name, s, args); }
  }
  return r;
}

function loginView(note = ''): void {
  const email = el('input', { type: 'email', placeholder: 'Admin email', autocomplete: 'email' }) as HTMLInputElement;
  const msg = el('div', { class: 'msg' }, note);
  const btn = el('button', {}, 'Send sign-in code');
  const code = el('input', { inputmode: 'numeric', placeholder: 'Code from the email', autocomplete: 'one-time-code', style: 'display:none' }) as HTMLInputElement;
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
    code.style.display = go.style.display = ''; btn.textContent = 'Send a new code';
  };
  go.onclick = async (): Promise<void> => {
    msg.className = 'msg'; msg.textContent = 'Checking…';
    const r = await auth('verify', { type: 'email', email: email.value.trim(), token: code.value.trim() });
    if (!r.ok || !r.data.access_token) { msg.className = 'msg err'; msg.textContent = 'That code did not work.'; return; }
    save({ access_token: String(r.data.access_token), refresh_token: String(r.data.refresh_token) }); try { localStorage.setItem('bc.owner', '1'); } catch { /* ignore */ } void boot();
  };
  app.replaceChildren(el('div', { class: 'login' }, el('h1', {}, 'Belgica Cards · Admin v2'), email, pw, pgo, el('div', { class: 'msg' }, 'or get a code by email:'), btn, code, go, msg));
}

function table(cols: [string, string, boolean?][], rows: Row[], fmt: Record<string, (v: unknown, r: Row) => string> = {}): HTMLElement {
  return el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ...cols.map(([, h, n]) => el('th', n ? { class: 'n' } : {}, h)))),
    el('tbody', {}, ...rows.map((r) => el('tr', {}, ...cols.map(([k, , n]) => el('td', n ? { class: 'n' } : {}, (fmt[k] ?? ((v: unknown) => String(v ?? '')))(r[k], r))))))));
}
const tile = (v: string, l: string): HTMLElement => el('div', { class: 'tile' }, el('b', {}, v), el('span', {}, l));
const csvCell = (v: unknown): string => { const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
function download(name: string, rows: Row[]): void {
  if (!rows.length) return;
  const cols = Object.keys(rows[0]);
  const text = [cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\n');
  const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv' })), download: name }); document.body.append(a); a.click(); a.remove();
}

const RANGES: [string, number][] = [['Last 24 hours', 1], ['Last 7 days', 7], ['Last 30 days', 30], ['Last 90 days', 90]];
let rangeDays = 7, envSel = 'all';

async function boot(): Promise<void> {
  if (!load()) return loginView();
  const to = new Date(), from = new Date(+to - rangeDays * 86400000);
  const args = { p_from: from.toISOString(), p_to: to.toISOString() };
  const [ov, pl] = await Promise.all([call(`${NS}_admin_overview`, { ...args, p_env: envSel }), call(`${NS}_admin_players`, args)]);
  if (ov.status === 401) { save(null); return loginView('Session expired, sign in again.'); }
  if (ov.status === 403 || (ov.data as Row | null)?.code === '42501') { save(null); return loginView('This account is not an admin of Belgica Cards.'); }
  if (ov.status !== 200) return loginView(`The server could not load the data (error ${ov.status}). Try again in a minute.`);
  try { localStorage.setItem('bc.owner', '1'); } catch { /* ignore */ } dash(ov.data as Row, (pl.status === 200 ? pl.data : []) as Row[], from, to); makeCollapsible(app, "bc.admin2.fold2");
}

function dash(d: Row, players: Row[], from: Date, to: Date): void {
  const t = d.totals as Row, days = d.days as Row[], games = d.games as Row[], inv = d.invite_funnel as Row, sh = d.share_funnel as Row, mp = d.multiplayer as Row;
  const platforms = d.platforms as Row[], builds = d.builds as Row[], decks = d.decks as Row[];
  const sel = el('select', {}, ...RANGES.map(([l, n]) => { const o = el('option', { value: String(n) }, l) as HTMLOptionElement; o.selected = n === rangeDays; return o; })) as HTMLSelectElement;
  sel.onchange = (): void => { rangeDays = Number(sel.value); void boot(); };
  const env = el('select', {}, ...[['all', 'All builds'], ['production', 'Production'], ['preview', 'Previews']].map(([v, l]) => { const o = el('option', { value: v }, l) as HTMLOptionElement; o.selected = v === envSel; return o; })) as HTMLSelectElement;
  env.onchange = (): void => { envSel = env.value; void boot(); };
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
  const csvEv = el('button', { class: 'ghost' }, 'Events CSV'); csvEv.onclick = async (): Promise<void> => {
    const r = await call(`${NS}_admin_events`, { p_from: from.toISOString(), p_to: to.toISOString(), p_limit: 1000, p_offset: 0 });
    if (r.status === 200) download(`events-${NS}.csv`, r.data as Row[]);
  };
  const csvPl = el('button', { class: 'ghost' }, 'Players CSV'); csvPl.onclick = (): void => download(`players-${NS}.csv`, players);
  const max = Math.max(1, ...days.map((x) => Number(x.installations)));
  const bars = el('div', { class: 'bars' }, ...days.map((x) => { const b = el('div', { class: 'bar', title: `${x.day}: ${x.installations} devices, ${x.games} games, ${d1(x.minutes)} min`, style: `height:${(Number(x.installations) / max) * 100}%` }); if (days.length <= 16) b.append(el('i', {}, String(x.day).slice(8))); return b; }));
  const kv = (o: Row): string => Object.entries(o).map(([k, v]) => `${k}: ${v}`).join(', ') || '–';
  app.replaceChildren(
    el('header', {}, el('h1', {}, 'Belgica Cards · Admin v2'), el('div', {}, el('a', { href: 'https://claude.ai/share/e4854039-3333-47a5-8c26-ce3280a08a70', target: '_blank', rel: 'noopener', class: 'ghost' }, 'Chat ↗'), ' ', setpw, ' ', ref, ' ', out)),
    el('main', {},
      el('div', { class: 'bar-row' }, sel, env, csvEv, csvPl, el('span', { class: 'msg' }, `${NS} · ${when(from)} – ${when(to)} · ${num(t.currently_active)} online now`)),
      el('div', { class: 'grid' }, tile(num(t.installations), 'Devices active'), tile(num(t.new_installations), 'New devices'), tile(num(t.returning), 'Returning'),
        tile(num(t.signed_in_players), 'Signed-in players'), tile(num(t.sessions), 'Sessions'), tile(num(t.games_started), 'Games started'),
        tile(`${num(t.games_completed)} (${pct(t.games_completed, t.games_started)})`, 'Completed'), tile(mins(t.minutes), 'Time played')),
      el('h2', {}, 'Active devices per day'), bars,
      el('div', { style: 'height:22px' }),
      el('h2', {}, 'Games'), table([['game', 'Game'], ['starts', 'Started', true], ['solo', 'Solo', true], ['online', 'Online', true], ['completed', 'Done', true], ['exited', 'Exited', true], ['inactive', 'Idle', true], ['minutes', 'Time', true]], games, { minutes: mins }),
      el('h2', {}, 'Invitations'),
      el('div', { class: 'grid' }, tile(num(inv.attempted), 'Sent'), tile(`${num(inv.delivered)} (${pct(inv.delivered, inv.attempted)})`, 'Delivered'), tile(`${num(inv.accepted)} (${pct(inv.accepted, inv.attempted)})`, 'Accepted'),
        tile(num(inv.declined), 'Declined'), tile(`${num(inv.joined)} (${pct(inv.joined, inv.attempted)})`, 'Joined'), tile(`${num(inv.game_started)} (${pct(inv.game_started, inv.attempted)})`, 'Game started'),
        tile(num(inv.pending), 'Pending'), tile(`${num(inv.failed)} / ${num(inv.expired)}`, 'Failed / expired')),
      el('p', { class: 'msg' }, `Median time to join: ${inv.join_latency_median_ms == null ? '–' : d1(Number(inv.join_latency_median_ms) / 1000) + ' s'} · 90th percentile: ${inv.join_latency_p90_ms == null ? '–' : d1(Number(inv.join_latency_p90_ms) / 1000) + ' s'} · Failure reasons: ${kv(inv.failure_categories as Row)}`),
      el('h2', {}, 'Sharing'),
      el('p', { class: 'msg' }, `Attempts ${num(sh.attempts)} (${kv(sh.by_channel as Row)}) · sent ${num(sh.ok)} · cancelled ${num(sh.cancelled)} · errors ${num(sh.errors)} · links opened ${num(sh.links_opened_distinct)} · played after opening ${num(sh.play_after_open)}`),
      el('h2', {}, 'Online tables'),
      el('p', { class: 'msg' }, `Created ${num(mp.tables_created)} · started ${num(mp.tables_started)} · ended ${num(mp.tables_ended)} · joins ${num(mp.participations)} · reconnects ${num(mp.reconnects)} (${num(mp.reconnect_installations)} devices)`),
      el('h2', {}, 'Player accounts'),
      players.length ? table([['display_name', 'Player'], ['username', 'Username'], ['online', 'Online'], ['last_active', 'Last active'], ['sessions', 'Sessions', true], ['started', 'Games', true], ['wins', 'W', true], ['losses', 'L', true], ['minutes', 'Time', true], ['invites_created', 'Invited', true], ['invites_accepted', 'Accepted', true], ['favourite_game', 'Favourite'], ['devices', 'Devices', true]], players,
        { online: (v) => (v ? '● online' : ''), last_active: (v) => ago(v), minutes: mins }) : el('p', { class: 'msg' }, 'No player accounts yet.'),
      el('h2', {}, 'Devices and builds'),
      el('p', { class: 'msg' }, `Platforms: ${platforms.map((p) => `${p.platform} ${p.n}`).join(', ') || '–'} · Builds: ${builds.map((p) => `${p.build} ${p.n}`).join(', ') || '–'} · Decks: ${decks.map((p) => `${p.deck} ${p.n}`).join(', ') || '–'}`),
      el('p', { class: 'msg' }, `Updated ${when(d.generated)}. Your own devices are not counted separately here; use the Preview / Production filter to separate test builds.`)));
}
void boot();
