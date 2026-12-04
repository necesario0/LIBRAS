-- Allow multiple Announcements to run on overlapping dates and show past
-- Announcements in the Member Home carousel.
--
-- Drops the one-at-a-time exclusion constraint from 20261119120000_announcements.sql
-- and adds an index for the Home carousel query (running first, then recent past).

alter table public.announcements
  drop constraint if exists announcements_one_at_a_time;

create index if not exists announcements_starts_ends_idx
  on public.announcements (starts_at desc, ends_at desc);

comment on table public.announcements is 'Notices to every Member as a poster image; multiple may run at once and past ones stay in the Home carousel until deleted. Written by the API only, for Librarians.';
