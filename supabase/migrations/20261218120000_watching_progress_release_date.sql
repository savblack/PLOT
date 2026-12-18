-- watching_progress.release_date: the day a show in progress first aired.
--
-- history and list_items carry a release date; this table never did, so a
-- show in progress had no year. The one-page Library (Figma "Proposal /
-- Library + Profile · Option 1") filters every shelf by decade, and without
-- a year every show in progress fell out of the filter.
--
-- Nothing is backfilled here. The client fills the column in for the rows it
-- loads, one show at a time, from the details it already reads from TMDB
-- (packages/core/useWatching.js, fillReleaseDates), and never sends it when a
-- show is started, so a build from before this column keeps working. A bulk
-- update here would have read and rewritten every pointer row at once on a
-- database that ran out of disk IO on 2026-11-10 (20261110120000), with no
-- source for the dates in the database anyway.
--
-- The trigger: a row written with nothing changed but release_date keeps its
-- updated_at. Watching is ordered by that time (packages/core/watchingOrder.js),
-- and filling in a date is not watching, so it must not move a show to the
-- front. Without this, every account's shows would reorder once, in the order
-- the fill happened to reach them.
--
-- redefines: update_watching_progress_updated_at (adds lines only: the
-- release_date block. Body otherwise identical to 20261111160000, the latest
-- definition; no ON CONFLICT in it).

-- Fail fast rather than queue behind a long reader, as 20261111160000 does: a
-- waiting ACCESS EXCLUSIVE lock would block every read of Watching until it
-- is granted. A nullable column with no default rewrites nothing. A failed
-- apply can simply be re-run.
set local lock_timeout = '5s';

alter table public.watching_progress add column release_date date;

comment on column public.watching_progress.release_date is
  'The show''s first air date, from TMDB. Filled in by the client for rows it loads; null until then, and for a show TMDB has no date for.';

create or replace function public.update_watching_progress_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.last_activity_at > now() then
    new.last_activity_at = now();
  end if;
  if new.last_activity_at is distinct from old.last_activity_at
     and new.updated_at is not distinct from old.updated_at
     and to_jsonb(new) - 'last_activity_at' = to_jsonb(old) - 'last_activity_at' then
    return new;
  end if;
  if new.release_date is distinct from old.release_date
     and new.updated_at is not distinct from old.updated_at
     and to_jsonb(new) - 'release_date' = to_jsonb(old) - 'release_date' then
    return new;
  end if;
  if new.updated_at is not distinct from old.updated_at
     or new.updated_at is null
     or new.updated_at > now() then
    new.updated_at = now();
  end if;
  return new;
end;
$$;
