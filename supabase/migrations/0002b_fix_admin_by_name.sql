-- Fix: bc_admin_overview failed with 42803 (ungrouped column d.name), so the admin page showed 'not an admin'.
CREATE OR REPLACE FUNCTION public.bc_admin_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'belgica', 'public'
AS $function$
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
        select d.nm as name, count(*) as devices, min(d.first_seen) as first_seen, max(d.last_seen) as last_seen,
               sum(d.sessions) as sessions, sum(d.games) as games, sum(d.active_secs) / 60 as minutes,
               (select e.game from belgica.events e join belgica.devices v using (device_id) where coalesce(v.name, 'Anonymous') = d.nm and e.kind = 'game_start' and e.game is not null group by e.game order by count(*) desc limit 1) as favourite
        from (select coalesce(name, 'Anonymous') as nm, * from belgica.devices where not is_owner) d group by d.nm limit 300) p),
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
end $function$;
