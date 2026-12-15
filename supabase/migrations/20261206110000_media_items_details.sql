-- Stage D/E: room for what a title page shows that search results do not
-- carry. A book's description comes from its Open Library work record, and a
-- game's "time to beat" from IGDB; catalog-search fetches each once, the
-- first time somebody opens the item, and stores it here.
--
-- Additive only: three nullable columns on tables nothing reads yet.
--   media_items.details_fetched_at  when that one-off fetch last succeeded.
--     Without it a book that simply has no description would be fetched
--     again on every open.
--   media_game.time_to_beat_extras_min / _complete_min  the other two of
--     IGDB's three figures (main story is already time_to_beat_main_min).
--
-- Both tables are tiny and new; lock_timeout makes this fail fast rather
-- than queue. If it fails it rolls back and changes nothing.

set lock_timeout = '5s';

alter table public.media_items
  add column if not exists details_fetched_at timestamptz;

alter table public.media_game
  add column if not exists time_to_beat_extras_min integer,
  add column if not exists time_to_beat_complete_min integer;
