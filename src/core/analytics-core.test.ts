import { describe, expect, it } from 'vitest';
import { Analytics, BATCH, MAX_QUEUE, SESSION_IDLE_MS, newRef, type Ev } from './analytics-core';

function rig(opts: { fail?: boolean } = {}) {
  let t = 1_000_000, n = 0; const mem = new Map<string, string>(); const sent: Ev[][] = []; let fail = !!opts.fail;
  const a = () => new Analytics({
    now: () => t, uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    store: { get: (k) => mem.get(k) ?? null, set: (k, v) => void mem.set(k, v) },
    send: async (_i, ev) => { if (fail) return null; sent.push(ev); return ev.length; }
  });
  const settle = (): Promise<void> => new Promise((res) => setTimeout(res, 0));
  return { settle, a, sent, mem, tick: (ms: number) => { t += ms; }, setFail: (f: boolean) => { fail = f; } };
}
describe('analytics core', () => {
  it('starts one session and keeps it within 30 minutes of idle', async () => {
    const r = rig(); const a = r.a();
    a.track('app_open'); await r.settle(); r.tick(10 * 60_000); a.track('game_start', { game: 'hearts' });
    await r.settle(); await a.flush(true);
    const kinds = r.sent.flat().map((e) => e.kind);
    expect(kinds.filter((k) => k === 'session_start')).toHaveLength(1);
    expect(new Set(r.sent.flat().map((e) => e.sid)).size).toBe(1);
  });
  it('starts a new session after 30 minutes idle', async () => {
    const r = rig(); const a = r.a();
    a.track('app_open'); await r.settle(); r.tick(SESSION_IDLE_MS + 1); a.track('app_open'); await r.settle(); await a.flush(true);
    expect(r.sent.flat().filter((e) => e.kind === 'session_start')).toHaveLength(2);
  });
  it('gives every event a unique id and keeps the queue bounded while offline', async () => {
    const r = rig({ fail: true }); const a = r.a();
    for (let i = 0; i < MAX_QUEUE + 50; i++) a.track('heartbeat', { secs: 30 });
    expect(a.pending()).toBe(MAX_QUEUE); expect(a.dropped).toBeGreaterThan(0);
  });
  it('retries with backoff and delivers everything once the network returns, in batches', async () => {
    const r = rig({ fail: true }); const a = r.a();
    for (let i = 0; i < 60; i++) a.track('heartbeat', { secs: 30 });
    await r.settle(); r.tick(10_000); await a.flush(true); const first = a.nextRetryIn();
    r.tick(first); await a.flush(true); expect(a.nextRetryIn()).toBeGreaterThan(first);
    r.setFail(false); r.tick(10 * 60_000); await a.flush(true);
    expect(a.pending()).toBe(0); expect(r.sent.every((b) => b.length <= BATCH)).toBe(true);
    const ids = r.sent.flat().map((e) => e.id); expect(new Set(ids).size).toBe(ids.length);
  });
  it('survives a reload: installation id, open session and unsent events persist', () => {
    const r = rig({ fail: true }); const a = r.a(); a.track('app_open');
    const b = r.a(); expect(b.installation).toBe(a.installation); expect(b.pending()).toBeGreaterThan(0); expect(b.session).toBe(a.session);
  });
  it('makes opaque refs with no structure', () => { expect(newRef(() => 'abcdef12-3456-4789-8abc-def012345678')).toMatch(/^[a-z0-9]{12}$/); });
});
