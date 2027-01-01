-- "Also as" for games (and, later, anime and manga). media_also_as keeps each
-- worked-out answer ("the games made from this book") so a title is looked up
-- once. Two additive changes, and no row is rewritten:
--
-- 1. `version` says what an answer holds. Answers stored so far know only
--    books, movies and shows, and get 1. catalog-search writes 2 once it also
--    looks for games. An answer below that is worked out again after a day
--    rather than a month, or a title looked up last week would show no game
--    for weeks. One worked out while the games source was down also gets 1.
--
-- 2. `subject` may also name a game ('igdb:1942', IGDB's own number for it)
--    or an AniList title ('anilist:anime:30', 'anilist:manga:30'; AniList
--    numbers the two separately). Every subject allowed before still is, so
--    the function deployed now keeps working while this is applied. Nothing
--    writes an AniList subject yet: it is allowed here so that step needs no
--    second change to this table.
--
-- Only catalog-search (service role) reads or writes this table.

alter table public.media_also_as
  add column if not exists version smallint not null default 1;

-- The old rule was written without a name, so it is found by what it checks
-- rather than by the name Postgres is expected to have given it. Leaving it
-- behind would refuse every game answer.
do $$
declare
  old_rule record;
begin
  for old_rule in
    select conname from pg_constraint
     where conrelid = 'public.media_also_as'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) like '%subject ~%'
  loop
    execute format('alter table public.media_also_as drop constraint %I', old_rule.conname);
  end loop;
end $$;

alter table public.media_also_as
  add constraint media_also_as_subject_check
  check (subject ~ '^(openlibrary:OL[0-9]{1,12}W|tmdb:(movie|tv):[0-9]{1,9}|igdb:[0-9]{1,12}|anilist:(anime|manga):[0-9]{1,12})$');
