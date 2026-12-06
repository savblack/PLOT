-- Stage D: "Also as" links between a book and the movies or shows made from
-- it. catalog-search works each answer out once (Wikidata says what is based
-- on what; TMDB or Open Library then confirms each title) and keeps it here,
-- so opening a title again costs nothing. An empty list is an answer too:
-- "nothing is based on this" is stored like any other.
--
-- Additive: one new table. Nothing existing is touched, and only
-- catalog-search reads or writes it, which is still off.
--
--   subject     what the links are for: 'openlibrary:OL27482W' (a book's Open
--               Library work id) or 'tmdb:movie:1362' / 'tmdb:tv:1399'
--   links       what to show. For a book: movies and shows, each with TMDB's
--               own id, title, year and poster. For a movie or show: books,
--               each with its media_items id, title, year, cover and authors.
--   fetched_at  when it was worked out; catalog-search asks again after 30 days

create table if not exists public.media_also_as (
  subject    text not null
             check (subject ~ '^(openlibrary:OL[0-9]{1,12}W|tmdb:(movie|tv):[0-9]{1,9})$'),
  links      jsonb not null default '[]'::jsonb
             check (jsonb_typeof(links) = 'array'),
  fetched_at timestamptz not null default now(),
  -- Written at table level so scripts/check-db-write-paths.mjs can see the key
  -- catalog-search upserts on before this migration has run.
  primary key (subject)
);

-- Service role only: RLS on with no policy, and no table privileges. The apps
-- get links through catalog-search, which checks the caller's allowance.
alter table public.media_also_as enable row level security;
revoke all on public.media_also_as from public, anon, authenticated;
