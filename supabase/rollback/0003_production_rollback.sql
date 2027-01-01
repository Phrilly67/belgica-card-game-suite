-- Rollback of 0003 (belgica_v2/bca). Deletes ALL v2 analytics and account profile rows of that namespace. Nothing else is touched.
drop function if exists public.bca_ingest(uuid, text, text, text, jsonb), public.bca_forget(uuid), public.bca_link_installation(uuid), public.bca_admin_is(),
  public.bca_admin_overview(timestamptz, timestamptz, text), public.bca_admin_events(timestamptz, timestamptz, text, int, int), public.bca_admin_players(timestamptz, timestamptz),
  public.bca_me_stats(), public.bca_me_profile(), public.bca_me_set(boolean, text), public.bca_me_erase_analytics(), public.bca_purge(int);
drop schema if exists belgica_v2 cascade;
