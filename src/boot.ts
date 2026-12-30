// Keeps the player's choices (deck, card back, scene, names, stats, saved games) safe: every "bc.*" localStorage key is mirrored into
// IndexedDB, asks the browser not to evict our storage, and restores the mirror if localStorage was wiped (e.g. by iOS clearing site data).
const DB = 'bc-mirror', STORE = 'kv', SNAP = 'snapshot';
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbGet(): Promise<Record<string, string> | null> {
  const db = await open();
  return new Promise((res) => { const q = db.transaction(STORE).objectStore(STORE).get(SNAP); q.onsuccess = () => res((q.result as Record<string, string>) ?? null); q.onerror = () => res(null); });
}
async function idbPut(v: Record<string, string>): Promise<void> {
  const db = await open();
  await new Promise<void>((res) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(v, SNAP); t.oncomplete = () => res(); t.onerror = () => res(); });
}
function collect(): Record<string, string> {
  const o: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith('bc.')) o[k] = localStorage.getItem(k) ?? ''; }
  return o;
}

async function start(): Promise<void> {
  try {
    if (!localStorage.getItem('bc.settings.v5')) {
      const snap = await Promise.race([idbGet(), new Promise<null>((r) => setTimeout(() => r(null), 1500))]);
      if (snap) for (const [k, v] of Object.entries(snap)) { try { if (localStorage.getItem(k) === null) localStorage.setItem(k, v); } catch { /* full */ } }
    }
  } catch { /* no IndexedDB: carry on */ }
  try { void navigator.storage?.persist?.(); } catch { /* ignore */ }
  let timer = 0;
  const save = (): void => { window.clearTimeout(timer); timer = window.setTimeout(() => { try { void idbPut(collect()); } catch { /* ignore */ } }, 400); };
  const orig = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k: string, v: string): void { orig.call(this, k, v); if (this === localStorage && k.startsWith('bc.')) save(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  save();
  await import('./main');
}
void start();
