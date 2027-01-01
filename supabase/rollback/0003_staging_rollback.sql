-- Rollback of 0003 (belgica_stg/bcs). Deletes ALL v2 analytics and account profile rows of that namespace. Nothing else is touched.
drop function if exists public.bcs_ingest(uuid, text, text, text, jsonb), public.bcs_forget(uuid), public.bcs_link_installation(uuid), public.bcs_admin_is(),
  public.bcs_admin_overview(timestamptz, timestamptz, text), public.bcs_admin_events(timestamptz, timestamptz, text, int, int), public.bcs_admin_players(timestamptz, timestamptz),
  public.bcs_me_stats(), public.bcs_me_profile(), public.bcs_me_set(boolean, text), public.bcs_me_erase_analytics(), public.bcs_purge(int);
drop schema if exists belgica_stg cascade;
