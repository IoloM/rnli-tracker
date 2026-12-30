-- Private trip plans. Visitors have no access of any kind, and only the owner can read or change them.
create table public.trips (
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 80),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 200000),
  rev int not null default 1,
  updated_at timestamptz not null default now()
);
-- rev goes up on every save, so an old copy on another device can never silently replace a newer one.
create function private.trip_rev() returns trigger language plpgsql set search_path = '' as $$
begin
  new.rev := case when tg_op = 'INSERT' then 1 else old.rev + 1 end;
  new.updated_at := now();
  return new;
end $$;
create trigger trip_rev before insert or update on public.trips for each row execute function private.trip_rev();
alter table public.trips enable row level security;
revoke all on public.trips from anon, authenticated;
grant select, insert, update, delete on public.trips to authenticated;
create policy "owner trips" on public.trips for all to authenticated using (public.is_owner()) with check (public.is_owner());
