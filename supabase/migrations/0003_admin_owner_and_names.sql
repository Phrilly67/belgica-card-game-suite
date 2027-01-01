-- Phil's own devices ("Phil star") are kept out of every total and shown in a separate "My activity" section; report per player name.
alter table belgica.devices add column if not exists is_owner boolean not null default false;

create or replace function public.bc_track(p_device uuid, p_name text, p_version text, p_platform text, p_events jsonb)
returns void language plpgsql security definer set search_path = belgica, public as $$
declare e jsonb; k text; g text; s int; n int := 0; opened boolean := false; started int := 0; secs bigint := 0; nm text := left(nullif(trim(p_name), ''), 20);
begin
  if p_device is null then return; end if;
  insert into belgica.devices(device_id, name, app_version, platform, is_owner)
    values (p_device, nm, left(p_version, 16), left(p_platform, 24), lower(coalesce(nm, '')) = 'phil star')
    on conflict (device_id) do update set last_seen = now(),
      name = coalesce(nm, belgica.devices.name),
      app_version = coalesce(left(p_version, 16), belgica.devices.app_version),
      platform = coalesce(left(p_platform, 24), belgica.devices.platform),
      is_owner = belgica.devices.is_owner or lower(coalesce(nm, '')) = 'phil star';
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
        'sessions', coalesce(sum(sessions), 0), 'games', coalesce(sum(games), 0), 'minutes', coalesce(sum(active_secs) / 60, 0)) from belgica.devices where not is_owner),
    'days', (select coalesce(jsonb_agg(d order by d.day), '[]') from (
        select (e.created_at at time zone 'Europe/Brussels')::date as day, count(distinct e.device_id) as players,
               count(*) filter (where e.kind = 'game_start') as games, coalesce(sum((e.detail->>'secs')::int) filter (where e.kind = 'active'), 0) / 60 as minutes
        from belgica.events e join belgica.devices v using (device_id) where not v.is_owner and e.created_at > now() - interval '14 days' group by 1) d),
    'games', (select coalesce(jsonb_agg(x order by x.starts desc), '[]') from (
        select coalesce(e.game, '?') as game, count(*) filter (where e.kind = 'game_start') as starts, count(*) filter (where e.kind = 'game_end') as finished,
               count(distinct e.device_id) as players, coalesce(sum((e.detail->>'secs')::int) filter (where e.kind = 'active'), 0) / 60 as minutes
        from belgica.events e join belgica.devices v using (device_id) where not v.is_owner and e.game is not null group by 1) x),
    'by_name', (select coalesce(jsonb_agg(p order by p.last_seen desc), '[]') from (
        select coalesce(d.name, 'Anonymous') as name, count(*) as devices, min(d.first_seen) as first_seen, max(d.last_seen) as last_seen,
               sum(d.sessions) as sessions, sum(d.games) as games, sum(d.active_secs) / 60 as minutes,
               (select e.game from belgica.events e join belgica.devices v using (device_id) where coalesce(v.name, 'Anonymous') = coalesce(d.name, 'Anonymous') and e.kind = 'game_start' and e.game is not null group by e.game order by count(*) desc limit 1) as favourite
        from belgica.devices d where not d.is_owner group by coalesce(d.name, 'Anonymous') limit 300) p),
    'players', (select coalesce(jsonb_agg(p order by p.last_seen desc), '[]') from (
        select device_id, name, first_seen, last_seen, app_version as version, platform, sessions, games, active_secs / 60 as minutes from belgica.devices where not is_owner order by last_seen desc limit 300) p),
    'recent', (select coalesce(jsonb_agg(ev order by ev.created_at desc), '[]') from (
        select e.created_at, coalesce(d.name, 'Player') as name, e.kind, e.game, e.detail->>'result' as result
        from belgica.events e join belgica.devices d using (device_id) where e.kind <> 'active' and not d.is_owner order by e.created_at desc limit 60) ev),
    'owner', jsonb_build_object(
      'devices', (select coalesce(jsonb_agg(p order by p.last_seen desc), '[]') from (
        select device_id, name, first_seen, last_seen, app_version as version, platform, sessions, games, active_secs / 60 as minutes from belgica.devices where is_owner) p),
      'recent', (select coalesce(jsonb_agg(ev order by ev.created_at desc), '[]') from (
        select e.created_at, coalesce(d.name, 'Player') as name, e.kind, e.game, e.detail->>'result' as result, d.platform
        from belgica.events e join belgica.devices d using (device_id) where e.kind <> 'active' and d.is_owner order by e.created_at desc limit 40) ev))
  ) into r;
  return r;
end $$;
