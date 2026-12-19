import { afterEach, describe, expect, it, vi } from 'vitest';
import { Channel, MemoryHub, Msg } from './transport';
import { TableClient, TableHost } from './table';

/** a phone on a bad connection: the first `n` messages it sends are lost */
const lossy = (ch: Channel, n: number): Channel => { let left = n; return { post: (m: Msg) => { if (left-- > 0) return; ch.post(m); }, subscribe: (f) => ch.subscribe(f), close: () => ch.close() }; };

describe('flaky connections', () => {
  afterEach(() => vi.useRealTimers());

  it('a guest whose first join messages are lost still gets a seat', async () => {
    vi.useFakeTimers();
    const hub = new MemoryHub();
    const host = new TableHost('LOSS', 3);
    host.addChannel(hub.create());
    const c = new TableClient('LOSS', lossy(hub.create(), 2));
    c.join('Lianie');
    await vi.advanceTimersByTimeAsync(10000);
    expect(c.seat).toBeGreaterThanOrEqual(0);
    expect(host.humans()).toBe(1);
    c.close(); host.close();
  });

  it('a guest asking again after a lost welcome keeps the same seat (no second seat)', async () => {
    vi.useFakeTimers();
    const hub = new MemoryHub();
    const host = new TableHost('LOSS', 3);
    host.addChannel(hub.create());
    const c = new TableClient('LOSS', hub.create());
    c.join('Lianie');
    await vi.advanceTimersByTimeAsync(50);
    const seat = c.seat;
    c.seat = -1; c.token = ''; // pretend the welcome never arrived
    c.join('Lianie');
    await vi.advanceTimersByTimeAsync(50);
    expect(c.seat).toBe(seat);
    expect(host.humans()).toBe(1);
    c.close(); host.close();
  });

  it('"Only us" drops empty seats and tells each guest its new seat', async () => {
    const hub = new MemoryHub();
    const host = new TableHost('ONLY', 4);
    host.seatLocalHuman('Phil', 0);
    host.addChannel(hub.create());
    const c = new TableClient('ONLY', hub.create());
    c.join('Lianie');
    await new Promise((r) => setTimeout(r, 20));
    host.fillComputers = false;
    host.start(1);
    await new Promise((r) => setTimeout(r, 20));
    expect(host.seats).toHaveLength(2);
    expect(host.seats.every((s) => s.kind === 'human')).toBe(true);
    expect(c.view?.players).toBe(2);
    expect(c.view?.me).toBe(c.seat);
    c.close(); host.close();
  });

  it('"Only us" refuses to start alone', () => {
    const host = new TableHost('ALON', 3);
    host.seatLocalHuman('Phil', 0);
    host.fillComputers = false;
    host.start(1);
    expect(host.state).toBeNull();
    host.close();
  });
});
