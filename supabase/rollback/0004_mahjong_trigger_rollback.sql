-- Restores public.handle_new_user() exactly as it was before the Belgica Cards exception (1 Jan 2027).
CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare g text; ig text; inv text := upper(coalesce(new.raw_user_meta_data->>'invite', ''));
        rc text := upper(coalesce(new.raw_user_meta_data->>'ref', '')); r record; n int;
begin
  select value #>> '{}' into g from public.app_config where key = 'default_group';
  if g is null or not exists (select 1 from public.groups where id = g) then g := 'friends'; end if;
  if inv <> '' then
    select group_id into ig from public.invites where code = inv;
    if ig is not null and ig <> 'admin' then
      update public.invites set uses = uses + 1 where code = inv;
      insert into public.profiles (id, name, group_id, reviewed)
        values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)), ig, true)
        on conflict (id) do nothing;
    end if;
  end if;
  insert into public.profiles (id, name, group_id) values (new.id, coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)), g)
  on conflict (id) do nothing;
  -- referral reward
  select * into r from public.referrals
    where joined_id is null and (lower(email) = lower(new.email) or (rc <> '' and code = rc))
    order by (lower(email) = lower(new.email)) desc, created_at limit 1;
  if found and r.inviter_id <> new.id then
    select count(*) into n from public.referrals where inviter_id = r.inviter_id and rewarded and joined_at > now() - interval '30 days';
    update public.referrals set joined_id = new.id, joined_at = now(), rewarded = (n < 10) where id = r.id;
    if n < 10 then update public.profiles set bonus_xp = bonus_xp + 250 where id = r.inviter_id; end if;
  end if;
  return new;
end; $function$;
