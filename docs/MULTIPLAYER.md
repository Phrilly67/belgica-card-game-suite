# Multiplayer & connectivity

## What works today (M1)
- **Host-authoritative table** (`TableHost`): one device holds the state, applies every action through the rules
  engine, and sends each seat only `viewFor(seat)`. Seat tokens, version numbers (duplicate/stale protection),
  turn validation, reconnection by token, snapshot/resume.
- Transports: in-memory (tests) and **BroadcastChannel** — tabs in the same browser on one device. Used for the
  family-table demo and automated tests (2, 3, 4 humans; humans + AI).

## Recommended path to phone-to-phone play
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

## Infrastructure decision needed (Philip)
Existing Supabase projects: `mahjong-belgica` and `The Shopping GAme`. To keep Belgica Cards isolated, create a
**third, dedicated project** `belgica-cards`. On the Free plan an organisation is limited to two active projects,
so this probably means a paid plan or pausing one project — that's a cost decision, so nothing was created.
Alternative with zero cost: a separate `cards` schema inside `mahjong-belgica` (weaker isolation).
