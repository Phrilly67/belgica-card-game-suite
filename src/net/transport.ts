// Transport abstraction. Games and the table host never know how messages travel.
// Implementations: MemoryHub (tests + same-page loopback), BroadcastChannelTransport (tabs on one device).
// Planned: SupabaseRealtimeTransport (cross-device) — see docs/MULTIPLAYER.md. NOT built yet.

export interface Msg {
  room: string;
  from: string; // sender clientId
  to: string; // recipient clientId, or '*' for everyone
  kind: string;
  data: unknown;
}

export interface Channel {
  post(m: Msg): void;
  subscribe(fn: (m: Msg) => void): () => void;
  close(): void;
}

/** In-process hub. Every channel created from it hears the others (not itself), asynchronously. */
export class MemoryHub {
  private subs = new Set<{ owner: object; fn: (m: Msg) => void }>();
  create(): Channel {
    const owner = {};
    const hub = this;
    return {
      post(m) {
        const copy = JSON.parse(JSON.stringify(m)) as Msg; // enforce serialisable messages like a real network
        queueMicrotask(() => {
          for (const s of hub.subs) if (s.owner !== owner) s.fn(copy);
        });
      },
      subscribe(fn) {
        const entry = { owner, fn };
        hub.subs.add(entry);
        return () => hub.subs.delete(entry);
      },
      close() {
        for (const s of [...hub.subs]) if (s.owner === owner) hub.subs.delete(s);
      }
    };
  }
}

/** Same-origin tabs on one device. Great for demos and testing seats side by side; not cross-device. */
export class BroadcastChannelTransport implements Channel {
  private bc: BroadcastChannel | null = null;
  private fns = new Set<(m: Msg) => void>();
  /** false when the browser/frame forbids BroadcastChannel (e.g. a sandboxed preview frame) */
  readonly available: boolean;
  constructor(room: string) {
    try {
      this.bc = new BroadcastChannel(`belgica-cards:${room}`);
      this.bc.onmessage = (e) => this.fns.forEach((f) => f(e.data as Msg));
    } catch {
      this.bc = null;
    }
    this.available = !!this.bc;
  }
  post(m: Msg): void {
    try {
      this.bc?.postMessage(m);
    } catch {
      /* channel closed */
    }
  }
  subscribe(fn: (m: Msg) => void): () => void {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }
  close(): void {
    this.bc?.close();
    this.fns.clear();
  }
}

export function newId(len = 16): string {
  const b = new Uint8Array(len);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('').slice(0, len);
}

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I confusion
export function newRoomCode(): string {
  const b = new Uint8Array(4);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => ROOM_ALPHABET[x % ROOM_ALPHABET.length]).join('');
}
