-- Iolo wants only the amount raised so far, with no fundraising target.
alter table public.settings drop column if exists target;
