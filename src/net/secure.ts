// End-to-end privacy for a shared relay channel. A public Realtime channel delivers every message to every
// subscriber, so anything private (seat tokens, your hand) is encrypted for exactly one recipient:
//   each peer makes an ephemeral ECDH P-256 key pair, announces the public half ("_key"), and derives an
//   AES-GCM key per peer. Lobby chatter (names, seat list) is public by design; everything else is sealed.
// The wrapper is transparent: TableHost / TableClient keep talking plain Msg objects.
import { Channel, Msg, newId } from './transport';

type Wire = Msg & { sid: string; esid?: string };
interface Peer { pub: CryptoKey; key?: CryptoKey; host: boolean }

const PUBLIC_KINDS = new Set(['lobby', '_key', 'closed']); // 'closed' carries no secrets: it only says the table is gone (guests accept it only from the host they were seated by)
const b64 = (u: Uint8Array): string => btoa(String.fromCharCode(...u));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const subtle = (): SubtleCrypto => globalThis.crypto.subtle;

export class SecureChannel implements Channel {
  private sid = newId(12);
  private pair: Promise<CryptoKeyPair>;
  private pubRaw: Promise<string>;
  private peers = new Map<string, Peer>(); // by peer sid
  private idToSid = new Map<string, string>(); // table-level id (hostId / clientId) -> sid
  private fns = new Set<(m: Msg) => void>();
  private outQ: Promise<void> = Promise.resolve();
  private inQ: Promise<void> = Promise.resolve();
  private waiting: Msg[] = []; // client -> host messages waiting for the host's key
  private off: () => void;
  private beat: ReturnType<typeof setInterval>;

  constructor(private inner: Channel, private isHost: boolean) {
    this.pair = subtle().generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
    this.pubRaw = this.pair.then((p) => subtle().exportKey('raw', p.publicKey)).then((r) => b64(new Uint8Array(r)));
    this.off = inner.subscribe((w) => { this.inQ = this.inQ.then(() => this.receive(w as Wire)).catch(() => undefined); });
    void this.announce();
    // a dropped key message would otherwise leave this phone unable to talk to the table: repeat it (tiny, public)
    this.beat = setInterval(() => void this.announce(), 4000);
  }

  private async announce(): Promise<void> {
    const pub = await this.pubRaw;
    this.inner.post({ room: '', from: this.sid, to: '*', kind: '_key', data: { pub, host: this.isHost }, sid: this.sid } as Wire);
  }

  private async peerKey(sid: string): Promise<CryptoKey | null> {
    const p = this.peers.get(sid);
    if (!p) return null;
    if (!p.key) {
      p.key = await subtle().deriveKey({ name: 'ECDH', public: p.pub }, (await this.pair).privateKey,
        { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    }
    return p.key;
  }

  private async receive(w: Wire): Promise<void> {
    if (!w || w.sid === this.sid) return;
    if (w.kind === '_key') {
      const d = w.data as { pub: string; host: boolean };
      const isNew = !this.peers.has(w.sid);
      if (!isNew) return; // a repeat of a key we already hold
      const pub = await subtle().importKey('raw', unb64(d.pub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      this.peers.set(w.sid, { pub, host: !!d.host });
      if (isNew) {
        void this.announce(); // let the newcomer learn our key too
        this.flushWaiting();
      }
      return;
    }
    if (w.from && w.sid) this.idToSid.set(w.from, w.sid);
    let data = w.data;
    if (!PUBLIC_KINDS.has(w.kind)) {
      if (w.esid !== this.sid) return; // sealed for someone else
      const key = await this.peerKey(w.sid);
      if (!key) return;
      const e = w.data as { iv: string; ct: string };
      try {
        const clear = await subtle().decrypt({ name: 'AES-GCM', iv: unb64(e.iv) }, key, unb64(e.ct));
        data = JSON.parse(new TextDecoder().decode(clear));
      } catch {
        return; // forged or corrupt: drop
      }
    }
    const { sid: _s, esid: _e, ...m } = w;
    this.fns.forEach((f) => f({ ...m, data }));
  }

  private hostSid(): string | null {
    let last: string | null = null; // the newest host wins: a host that reloaded has a new key
    for (const [sid, p] of this.peers) if (p.host) last = sid;
    return last;
  }

  private flushWaiting(): void {
    const q = this.waiting;
    if (!q.length || !this.hostSid()) return;
    this.waiting = [];
    q.forEach((m) => this.post(m));
  }

  post(m: Msg): void {
    if (PUBLIC_KINDS.has(m.kind)) {
      this.inner.post({ ...m, sid: this.sid } as Wire);
      return;
    }
    // who is this for? host replies address a table id; clients address '*' meaning "the host"
    const target = m.to === '*' ? (this.isHost ? null : this.hostSid()) : this.idToSid.get(m.to) ?? null;
    if (!target) {
      if (!this.isHost && m.to === '*') this.waiting.push(m); // host key not seen yet
      return;
    }
    this.outQ = this.outQ.then(async () => {
      const key = await this.peerKey(target);
      if (!key) return;
      const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
      const ct = await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(m.data)));
      this.inner.post({ ...m, data: { iv: b64(iv), ct: b64(new Uint8Array(ct)) }, sid: this.sid, esid: target } as Wire);
    }).catch(() => undefined);
  }

  subscribe(fn: (m: Msg) => void): () => void {
    this.fns.add(fn);
    return () => this.fns.delete(fn);
  }

  close(): void {
    clearInterval(this.beat);
    this.off();
    this.fns.clear();
    this.inner.close();
  }
}
