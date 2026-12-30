-- RNLI visit tracker. Anyone can read visits that have gone public. Only the owner can change anything.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- One row: the only email that may ever have an account (filled in by hand, never committed).
create table private.owner (
  one boolean primary key default true check (one),
  email text not null,
  user_id uuid unique references auth.users(id) on delete set null
);
alter table private.owner enable row level security;

create function public.is_owner() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from private.owner o where o.user_id = (select auth.uid())) $$;

create function private.check_signup() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.owner o where lower(o.email) = lower(new.email) and o.user_id is null) then
    raise exception 'Sign-ups are closed';
  end if;
  return new;
end $$;
create function private.claim_owner() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update private.owner set user_id = new.id where user_id is null;
  return new;
end $$;
create trigger only_the_owner before insert on auth.users for each row execute function private.check_signup();
create trigger claim_owner after insert on auth.users for each row execute function private.claim_owner();

create table public.visits (
  station_id text primary key check (station_id ~ '^[0-9]{3,6}$'),
  visited_on date,
  note text not null default '' check (char_length(note) <= 1000),
  public_from timestamptz not null default now() + interval '3 hours',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create function private.check_visit() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.visited_on > (now() at time zone 'Europe/London')::date then
    raise exception 'A visit cannot be in the future';
  end if;
  if new.note ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' or new.note ~ '(\+|0)([\s().-]*[0-9]){9,}' then
    raise exception 'Notes cannot contain an email address or phone number';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger check_visit before insert or update on public.visits for each row execute function private.check_visit();

create table public.photos (
  id uuid primary key default gen_random_uuid(),
  station_id text not null references public.visits(station_id) on delete cascade,
  path text not null unique,
  thumb_path text not null unique,
  width int not null check (width between 1 and 2000),
  height int not null check (height between 1 and 2000),
  created_at timestamptz not null default now(),
  check (path like station_id || '/%' and thumb_path like station_id || '/%')
);
create index photos_station on public.photos (station_id);

create table public.settings (
  id int primary key default 1 check (id = 1),
  raised numeric(10,2) not null default 0 check (raised >= 0),
  target numeric(10,2) not null default 0 check (target >= 0),
  raised_on date,
  donate_url text not null check (donate_url ~ '^https://(www\.gofundme\.com|gofund\.me)/')
);

-- Private: possible dates taken from the owner's email and calendar. Never public.
create table public.date_suggestions (
  station_id text primary key,
  suggested_on date,
  reason text not null default ''
);

create function public.is_public(sid text) returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.visits v where v.station_id = sid and v.public_from <= now()) $$;

alter table public.visits enable row level security;
alter table public.photos enable row level security;
alter table public.settings enable row level security;
alter table public.date_suggestions enable row level security;

revoke all on public.visits, public.photos, public.settings, public.date_suggestions from anon, authenticated;
grant usage on schema public to anon, authenticated;
-- public_from and created_at are left out, so visitors cannot see when an entry was made.
grant select (station_id, visited_on, note) on public.visits to anon;
grant select (id, station_id, path, thumb_path, width, height) on public.photos to anon;
grant select on public.settings to anon;
grant select, insert, update, delete on public.visits, public.photos to authenticated;
grant select, update on public.settings to authenticated;
grant select on public.date_suggestions to authenticated;
revoke all on function public.is_owner(), public.is_public(text) from public;
grant execute on function public.is_owner(), public.is_public(text) to anon, authenticated;

create policy "public visits" on public.visits for select to anon using (public_from <= now());
create policy "owner visits" on public.visits for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "public photos" on public.photos for select to anon using (public.is_public(station_id));
create policy "owner photos" on public.photos for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "public settings" on public.settings for select to anon using (true);
create policy "owner settings" on public.settings for all to authenticated using (public.is_owner()) with check (public.is_owner());
create policy "owner suggestions" on public.date_suggestions for select to authenticated using (public.is_owner());

-- Photos: public links, random names, JPEG only. No listing policy for visitors.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 3145728, array['image/jpeg']);
create policy "owner reads photo files" on storage.objects for select to authenticated using (bucket_id = 'photos' and public.is_owner());
create policy "owner adds photo files" on storage.objects for insert to authenticated with check (bucket_id = 'photos' and public.is_owner());
create policy "owner deletes photo files" on storage.objects for delete to authenticated using (bucket_id = 'photos' and public.is_owner());

insert into public.settings (id, raised, target, raised_on, donate_url)
values (1, 419, 600, '2026-09-10', 'https://www.gofundme.com/f/raising-money-for-the-rnli-by-visiting-all-stations');
