begin;
create schema if not exists transport_private;
revoke all on schema transport_private from public, anon;
grant usage on schema transport_private to authenticated;
-- Account identity and password hashes remain in Supabase Auth.
create table if not exists public.transport_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) <= 80),
  created_at timestamptz not null default now()
);
alter table public.transport_profiles enable row level security;
revoke all on public.transport_profiles from public, anon, authenticated;
grant select on public.transport_profiles to authenticated;
create policy profile_read_own on public.transport_profiles for select to authenticated
using ((select auth.uid()) = user_id);

create table if not exists transport_private.admin_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  contact_phone text,
  granted_at timestamptz not null default now()
);
alter table transport_private.admin_profiles enable row level security;
revoke all on transport_private.admin_profiles from public, anon, authenticated;

create table if not exists public.transport_saved_trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  origin text not null check (char_length(origin) between 1 and 250),
  destination text not null check (char_length(destination) between 1 and 250),
  created_at timestamptz not null default now(),
  unique (user_id, origin, destination)
);
alter table public.transport_saved_trips enable row level security;
revoke all on public.transport_saved_trips from public, anon, authenticated;
grant select,insert,delete on public.transport_saved_trips to authenticated;
create policy saved_read_own on public.transport_saved_trips for select to authenticated using ((select auth.uid()) = user_id);
create policy saved_insert_own on public.transport_saved_trips for insert to authenticated with check ((select auth.uid()) = user_id);
create policy saved_delete_own on public.transport_saved_trips for delete to authenticated using ((select auth.uid()) = user_id);

create or replace function transport_private.sync_profile()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.transport_profiles (user_id, display_name)
  values (new.id, left(coalesce(nullif(new.raw_user_meta_data->>'name',''), nullif(new.raw_user_meta_data->>'full_name',''), 'Traveler'),80))
  on conflict (user_id) do update set display_name=excluded.display_name;
  return new;
end;
$$;
revoke all on function transport_private.sync_profile() from public, anon, authenticated;
create trigger transport_sync_profile after insert or update of raw_user_meta_data on auth.users
for each row execute function transport_private.sync_profile();
insert into public.transport_profiles (user_id,display_name)
select id,left(coalesce(nullif(raw_user_meta_data->>'name',''),nullif(raw_user_meta_data->>'full_name',''),'Traveler'),80) from auth.users
on conflict (user_id) do nothing;

create or replace function transport_private.is_admin()
returns boolean language sql security definer set search_path='' as $$
  select auth.uid() is not null and exists (select 1 from transport_private.admin_profiles where user_id=auth.uid());
$$;
create or replace function public.transport_is_admin()
returns boolean language sql security invoker set search_path='' as $$
  select transport_private.is_admin();
$$;
revoke all on function transport_private.is_admin(),public.transport_is_admin() from public,anon;
grant execute on function transport_private.is_admin(),public.transport_is_admin() to authenticated;

create table if not exists transport_private.activity (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen timestamptz not null
);
alter table transport_private.activity enable row level security;
create index if not exists transport_activity_last_seen on transport_private.activity(last_seen);
revoke all on transport_private.activity from public, anon, authenticated;

create or replace function transport_private.touch_activity()
returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  insert into transport_private.activity values (auth.uid(), now())
  on conflict (user_id) do update set last_seen=excluded.last_seen;
end;
$$;
create or replace function public.touch_transport_activity()
returns void language sql security invoker set search_path='' as $$
  select transport_private.touch_activity();
$$;
create or replace function transport_private.admin_counts()
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not transport_private.is_admin() then raise insufficient_privilege; end if;
  return jsonb_build_object(
    'registered',(select count(*) from auth.users),
    'active',(select count(*) from transport_private.activity where last_seen >= now()-interval '5 minutes'),
    'monthly',(select count(*) from transport_private.activity where last_seen >= now()-interval '30 days')
  );
end;
$$;
create or replace function public.transport_admin_counts()
returns jsonb language sql security invoker set search_path='' as $$
  select transport_private.admin_counts();
$$;
revoke all on function transport_private.touch_activity(),public.touch_transport_activity(),transport_private.admin_counts(),public.transport_admin_counts() from public,anon;
grant execute on function transport_private.touch_activity(),public.touch_transport_activity(),transport_private.admin_counts(),public.transport_admin_counts() to authenticated;
commit;
