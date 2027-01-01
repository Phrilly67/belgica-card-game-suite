-- Rollback of 0003 ({S}/{P}). Deletes ALL v2 analytics and account profile rows of that namespace. Nothing else is touched.
drop function if exists public.{P}_ingest(uuid, text, text, text, jsonb), public.{P}_forget(uuid), public.{P}_link_installation(uuid), public.{P}_admin_is(),
  public.{P}_admin_overview(timestamptz, timestamptz, text), public.{P}_admin_events(timestamptz, timestamptz, text, int, int), public.{P}_admin_players(timestamptz, timestamptz),
  public.{P}_me_stats(), public.{P}_me_profile(), public.{P}_me_set(boolean, text), public.{P}_me_erase_analytics(), public.{P}_purge(int);
drop schema if exists {S} cascade;
