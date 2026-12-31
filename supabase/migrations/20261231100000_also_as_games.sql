-- "Also as" for games (and, later, anime and manga). media_also_as keeps each
-- worked-out answer ("the games made from this book") so a title is looked up
-- once. Two additive changes, and no row is rewritten:
--
-- 1. `version` says what an answer holds. Answers stored so far know only
--    books, movies and shows, and get 1. catalog-search writes 2 once it also
--    looks for games, and works out again any answer below that, or a title
--    looked up last week would show no game for a month.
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

alter table public.media_also_as
  drop constraint if exists media_also_as_subject_check;

alter table public.media_also_as
  add constraint media_also_as_subject_check
  check (subject ~ '^(openlibrary:OL[0-9]{1,12}W|tmdb:(movie|tv):[0-9]{1,9}|igdb:[0-9]{1,12}|anilist:(anime|manga):[0-9]{1,12})$');
