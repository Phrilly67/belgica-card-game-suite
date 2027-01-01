-- Editable music playlist (admin adds/deletes tracks; game reads the list). Additive; touches nothing existing.
create table if not exists belgica.playlist (
  id bigint generated always as identity primary key,
  title text not null check (length(title) between 1 and 80),
  url text not null check (url ~ '^(https://|music/)'),
  built_in boolean not null default false,
  created_at timestamptz not null default now()
);
alter table belgica.playlist enable row level security;
insert into belgica.playlist (title, url, built_in)
select v.t, 'music/mix/' || v.f || '.m4a', true from (values
  ('Cool jazz','cool-jazz'),('Sneaky bass','sneaky-bass'),('Dark ambient','dark-ambient'),('Lounge chill','lounge-chill'),('Chill hop','chill-hop')) v(t,f)
where not exists (select 1 from belgica.playlist);

create or replace function public.bc_playlist() returns jsonb language sql stable security definer set search_path = belgica, public as
$$ select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', title, 'url', url, 'built_in', built_in) order by id), '[]'::jsonb) from belgica.playlist $$;
create or replace function public.bc_playlist_add(p_title text, p_url text) returns bigint language plpgsql security definer set search_path = belgica, public as
$$ declare v bigint; begin
  if not public.bc_admin_is() then raise exception 'not admin' using errcode = '42501'; end if;
  insert into belgica.playlist (title, url) values (left(trim(p_title), 80), trim(p_url)) returning id into v; return v; end $$;
create or replace function public.bc_playlist_delete(p_id bigint) returns void language plpgsql security definer set search_path = belgica, public as
$$ begin
  if not public.bc_admin_is() then raise exception 'not admin' using errcode = '42501'; end if;
  delete from belgica.playlist where id = p_id; end $$;
revoke all on function public.bc_playlist_add(text,text), public.bc_playlist_delete(bigint) from public, anon;
grant execute on function public.bc_playlist() to anon, authenticated;
grant execute on function public.bc_playlist_add(text,text), public.bc_playlist_delete(bigint) to authenticated;

-- Storage bucket for uploaded tracks: public read, only admins may upload/delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('bc-music', 'bc-music', true, 15728640, array['audio/mp4','audio/x-m4a','audio/m4a','audio/mpeg','audio/aac'])
on conflict (id) do nothing;
create policy bc_music_insert on storage.objects for insert to authenticated with check (bucket_id = 'bc-music' and public.bc_admin_is());
create policy bc_music_delete on storage.objects for delete to authenticated using (bucket_id = 'bc-music' and public.bc_admin_is());
