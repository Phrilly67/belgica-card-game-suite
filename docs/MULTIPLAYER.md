# Multiplayer & connectivity

## What works today (M1)
- **Host-authoritative table** (`TableHost`): one device holds the state, applies every action through the rules
  engine, and sends each seat only `viewFor(seat)`. Seat tokens, version numbers (duplicate/stale protection),
  turn validation, reconnection by token, snapshot/resume.
- Transports: in-memory (tests) and **BroadcastChannel** — tabs in the same browser on one device. Used for the
  family-table demo and automated tests (2, 3, 4 humans; humans + AI).

## Phone-to-phone play (0.6.0)
Philip chose to reuse the existing `mahjong-belgica` Supabase project (no new cost, no tables touched).
- `src/net/realtime.ts`: `RealtimeTransport` — one Supabase Realtime **Broadcast** channel per room code
  (`belgica-cards:<CODE>`). No database tables, no edge functions. realtime-js is loaded lazily.
- `src/net/secure.ts`: `SecureChannel` — every peer makes an ephemeral ECDH P-256 key pair; all non-lobby
  messages (join, seat token, actions, each seat's view) are sealed with AES-GCM for exactly one recipient, so
  other phones on the same public channel cannot read your hand or steal your seat token. Tested with an
  eavesdropper on the wire (`src/net/secure.test.ts`).
- `src/net/connect.ts`: picks relay (online) or same-device tabs.
- The **host's phone is the referee** (as before). It must keep the table screen open; the app requests a screen
  wake-lock and clients re-join automatically after iOS suspends them (`visibilitychange` / reconnect).
- Config: `VITE_SUPABASE_URL` and `VITE_SUPABASE_KEY` (the *publishable* key, safe in client code) — set in Vercel
  and in a git-ignored `.env.local` for local builds. See `env.example`.
- Room codes are 4 letters; anyone with the code can take an *open* seat before the deal. After the deal only a
  seat's own token can rejoin it.
- Not yet verified over the real service: the build sandbox cannot reach Supabase, so the relay is covered by a
  simulated-relay test and needs a real 4-iPhone test.

## Alternatives considered (earlier plan)
| Option | Verdict |
|---|---|
| **Supabase Realtime + Edge Function authority** | **Recommended for M2.** Works on any network, survives a phone locking, enables resume and leaderboards. The rules engine (plain TypeScript) runs unchanged inside the edge function. |
| Host phone as authority over Realtime broadcast | Fastest to build, but the game dies if the host phone sleeps (iOS suspends PWAs aggressively). Useful as a fallback only. |
| WebRTC peer-to-peer on the same Wi-Fi | Possible later for lower latency; still needs a signalling server (Supabase can do it). |
| **Bluetooth in the PWA** | **Not possible on iPhone.** Safari/WebKit does not implement Web Bluetooth and Apple has said it is not considering it; every iOS browser uses WebKit. Even on Android, Web Bluetooth can only act as a central, not as a peripheral, so phones cannot connect to each other. |
| Native wrapper (Capacitor) + Apple MultipeerConnectivity / Google Nearby | The real answer for offline "no-internet" tables (Bluetooth + peer Wi-Fi). Future phase; the web app stays the same codebase. |

## Security model for online play
- Full state only on the server (`table_state`, no RLS policies → service role only).
- Each player reads only their own `seat_views` row (RLS on `auth.uid()`).
- Realtime messages carry no cards — just "version N is ready".
- Actions go to an edge function that checks seat, token/JWT, turn and `expected_version`, then writes state,
  all views and the action log in one transaction (unique constraint stops double-submits).
- Guests use Supabase anonymous sign-in, so "play without registering" keeps working.

