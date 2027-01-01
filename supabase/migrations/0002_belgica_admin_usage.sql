-- Belgica Cards — usage tracking + admin dashboard. Applied to the existing mahjong-belgica project (Phil approved, 1 Jan 2027).
-- Tables live in their own schema "belgica" (not exposed through the API); the only doors are the bc_* functions below.
-- Players (anonymous device id + chosen name) can only WRITE usage events; only users listed in belgica.admins can READ.
create schema if not exists belgica;

create table if not exists belgica.devices (
  device_id uuid primary key,
  name text,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  app_version text,
  platform text,
  sessions int not null default 0,
  games int not null default 0,
  active_secs bigint not null default 0
);
create table if not exists belgica.events (
  id bigint generated always as identity primary key,
  device_id uuid not null references belgica.devices(device_id) on delete cascade,
  kind text not null,
  game text,
  detail jsonb,
  created_at timestamptz not null default now()
);
create index if not exists events_created_idx on belgica.events (created_at desc);
create index if not exists events_device_idx on belgica.events (device_id, created_at desc);
create table if not exists belgica.admins (user_id uuid primary key references auth.users on delete cascade, note text);
alter table belgica.devices enable row level security;
alter table belgica.events enable row level security;
alter table belgica.admins enable row level security;
revoke all on schema belgica from anon, authenticated;
revoke all on all tables in schema belgica from anon, authenticated;

create or replace function public.bc_track(p_device uuid, p_name text, p_version text, p_platform text, p_events jsonb)
returns void language plpgsql security definer set search_path = belgica, public as $$
declare e jsonb; k text; g text; s int; n int := 0; opened boolean := false; started int := 0; secs bigint := 0;
begin
  if p_device is null then return; end if;
  insert into belgica.devices(device_id, name, app_version, platform)
    values (p_device, left(nullif(trim(p_name), ''), 20), left(p_version, 16), left(p_platform, 24))
    on conflict (device_id) do update set last_seen = now(),
      name = coalesce(left(nullif(trim(p_name), ''), 20), belgica.devices.name),
      app_version = coalesce(left(p_version, 16), belgica.devices.app_version),
      platform = coalesce(left(p_platform, 24), belgica.devices.platform);
  if jsonb_typeof(p_events) <> 'array' then return; end if;
  for e in select * from jsonb_array_elements(p_events) loop
    n := n + 1; exit when n > 20;
    k := left(e->>'kind', 24);
    if k not in ('open', 'game_start', 'game_end', 'active') then continue; end if;
    g := left(e->>'game', 24);
    s := least(greatest(coalesce((e->>'secs')::int, 0), 0), 900);
    insert into belgica.events(device_id, kind, game, detail) values (p_device, k, g, jsonb_build_object('secs', s, 'result', left(e->>'result', 12)));
    if k = 'open' then opened := true; end if;
    if k = 'game_start' then started := started + 1; end if;
    if k = 'active' then secs := secs + s; end if;
  end loop;
  update belgica.devices set sessions = sessions + (case when opened then 1 else 0 end), games = games + started, active_secs = active_secs + secs where device_id = p_device;
end $$;

create or replace function public.bc_admin_is() returns boolean language sql security definer set search_path = belgica, public as $$
  select exists (select 1 from belgica.admins where user_id = auth.uid());
$$;

create or replace function public.bc_admin_overview() returns jsonb language plpgsql security definer set search_path = belgica, public as $$
declare r jsonb;
begin
  if not public.bc_admin_is() then raise exception 'not allowed' using errcode = '42501'; end if;
  select jsonb_build_object(
    'generated', now(),
    'totals', (select jsonb_build_object(
        'players', count(*), 'active_24h', count(*) filter (where last_seen > now() - interval '24 hours'),
        'active_7d', count(*) filter (where last_seen > now() - interval '7 days'),
        'new_7d', count(*) filter (where first_seen > now() - interval '7 days'),
        'sessions', coalesce(sum(sessions), 0), 'games', coalesce(sum(games), 0), 'minutes', coalesce(sum(active_secs) / 60, 0)) from belgica.devices),
    'days', (select coalesce(jsonb_agg(d order by d.day), '[]') from (
        select (created_at at time zone 'Europe/Brussels')::date as day, count(distinct device_id) as players,
               count(*) filter (where kind = 'game_start') as games, coalesce(sum((detail->>'secs')::int) filter (where kind = 'active'), 0) / 60 as minutes
        from belgica.events where created_at > now() - interval '14 days' group by 1) d),
    'games', (select coalesce(jsonb_agg(x order by x.starts desc), '[]') from (
        select coalesce(game, '?') as game, count(*) filter (where kind = 'game_start') as starts, count(*) filter (where kind = 'game_end') as finished,
               count(distinct device_id) as players, coalesce(sum((detail->>'secs')::int) filter (where kind = 'active'), 0) / 60 as minutes
        from belgica.events where game is not null group by 1) x),
    'players', (select coalesce(jsonb_agg(p order by p.last_seen desc), '[]') from (
        select device_id, name, first_seen, last_seen, app_version as version, platform, sessions, games, active_secs / 60 as minutes from belgica.devices order by last_seen desc limit 300) p),
    'recent', (select coalesce(jsonb_agg(ev order by ev.created_at desc), '[]') from (
        select e.created_at, coalesce(d.name, 'Player') as name, e.kind, e.game, e.detail->>'result' as result
        from belgica.events e join belgica.devices d using (device_id) where e.kind <> 'active' order by e.created_at desc limit 60) ev)
  ) into r;
  return r;
end $$;

revoke all on function public.bc_track(uuid, text, text, text, jsonb), public.bc_admin_is(), public.bc_admin_overview() from public;
grant execute on function public.bc_track(uuid, text, text, text, jsonb) to anon, authenticated;
grant execute on function public.bc_admin_is(), public.bc_admin_overview() to authenticated;

insert into belgica.admins(user_id, note) values ('84d41051-a292-41e8-8f2c-e8b5b657ec70', 'Philip Goedkoop') on conflict do nothing;
