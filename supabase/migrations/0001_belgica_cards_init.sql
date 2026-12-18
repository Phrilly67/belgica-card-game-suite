-- Belgica Cards — initial schema. STATUS: NOT APPLIED. Requires Philip's approval and a dedicated
-- Supabase project (recommended) so Belgica Mahjong and The Shopping Game are untouched.
-- Design: the authoritative game state lives server-side (table_state, readable only by service role);
-- each seat reads only its own redacted view (seat_views), enforced by RLS. Realtime carries
-- "something changed" pings on private channels; clients then read their own view row.

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 20),
  created_at timestamptz default now()
);

create table public.tables (
  id uuid primary key default gen_random_uuid(),
  room_code text unique not null check (room_code ~ '^[A-HJ-NP-Z2-9]{4}$'),
  game text not null check (game in ('rummy','rummy500','hearts','bridge','colour-match')),
  host uuid not null references public.profiles(id),
  seats int not null check (seats between 2 and 4),
  status text not null default 'lobby' check (status in ('lobby','playing','finished','abandoned')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table public.table_seats (
  table_id uuid references public.tables on delete cascade,
  seat int not null,
  kind text not null check (kind in ('human','ai','open')),
  player uuid references public.profiles(id),
  ai_personality text,
  primary key (table_id, seat)
);

-- full hidden state: never exposed to clients
create table public.table_state (
  table_id uuid primary key references public.tables on delete cascade,
  version int not null default 0,
  state jsonb not null
);

-- per-seat redacted view (output of viewFor())
create table public.seat_views (
  table_id uuid references public.tables on delete cascade,
  seat int not null,
  version int not null,
  view jsonb not null,
  primary key (table_id, seat)
);

-- append-only action log: replay, dispute resolution, "resume unfinished game"
create table public.table_actions (
  id bigint generated always as identity primary key,
  table_id uuid references public.tables on delete cascade,
  seat int not null,
  expected_version int not null,
  action jsonb not null,
  accepted boolean not null,
  created_at timestamptz default now(),
  unique (table_id, expected_version, accepted) -- one accepted action per version: no duplicate moves
);

alter table public.profiles enable row level security;
alter table public.tables enable row level security;
alter table public.table_seats enable row level security;
alter table public.table_state enable row level security;   -- no policies: service role only
alter table public.seat_views enable row level security;
alter table public.table_actions enable row level security;

create policy "own profile" on public.profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy "seated players see their table" on public.tables for select
  using (exists (select 1 from public.table_seats s where s.table_id = id and s.player = auth.uid()) or host = auth.uid());
create policy "seated players see seats" on public.table_seats for select
  using (exists (select 1 from public.table_seats s where s.table_id = table_seats.table_id and s.player = auth.uid()));
create policy "only your own hand" on public.seat_views for select
  using (exists (select 1 from public.table_seats s where s.table_id = seat_views.table_id and s.seat = seat_views.seat and s.player = auth.uid()));
-- Actions are submitted through the edge function `table-act`, which validates with the shared rules
-- engine (same TypeScript as the client) and writes state, views and log in one transaction.
