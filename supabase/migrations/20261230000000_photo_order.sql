-- The order photos appear in on a visit. The first one is used as the visit's picture in the list.
alter table public.photos add column if not exists position int not null default 500 check (position between 0 and 9999);
grant select (position) on public.photos to anon;
