-- The watchlist's row in `lists` is named what people see: 'Watchlist'.
--
-- The apps have always shown this list as "Watchlist", but its row was named
-- 'My List' (owner decision 28 Dec 2026: no reason for the two to differ).
-- This renames the rows and the six functions that find the list by name.
--
-- Order matters. The code that reads either name (WATCHLIST_NAMES in
-- packages/core/userMedia.js and supabase/functions/_shared/myList.ts) must be
-- deployed BEFORE this runs: code that knows only 'My List' would not find a
-- renamed list. Tested on Staging on 28 Dec 2026: with the row renamed, the
-- older web code showed an empty watchlist and created a second 'My List'.
--
-- Code that still creates the list as 'My List' can run after this: the
-- edge functions and the web app deploy a few minutes after a migration, and a
-- browser tab keeps the code it loaded until it is refreshed. The trigger at
-- the end is for that. A row written as 'My List' is saved as 'Watchlist':
--   * someone with no list yet (a new account) gets a correctly named one,
--     and the caller is handed its id as usual;
--   * someone who already has a watchlist gets the ordinary unique-key
--     conflict, never a second list. Code that reads either name then finds
--     the watchlist. Code from before that (it reads only 'My List') shows
--     "could not load" until the page is refreshed, which is better than
--     saving titles to a second list nobody can see.
--
-- 1. The functions. They are not retyped here. Each is rebuilt from the body
--    that is live at the moment this runs, with the name swapped, so nothing
--    a later migration added can be lost (the whole-body trap in
--    docs/ops/migrations.md; same method as 20261226100000). It stops,
--    changing nothing, unless each body names the old list as many times as
--    it did on production and Staging on 28 Dec 2026, and unless these six
--    are the only functions in `public` that name it.
--
-- redefines: watchlist_keys (list name only; body taken from the live function)
-- redefines: watch_together_titles (list name only; body taken from the live function)
-- redefines: get_watch_together_session (list name only; body taken from the live function)
-- redefines: brevo_watchlist_snapshot (list name only; body taken from the live function)
-- redefines: import_saved_list (list name only; body taken from the live function)
-- redefines: finish_tracking_page (list name only; body taken from the live function)
do $$
declare
  fns constant text[] := array[
    'public.watchlist_keys(uuid)',
    'public.watch_together_titles(uuid[])',
    'public.get_watch_together_session(uuid)',
    'public.brevo_watchlist_snapshot(uuid)',
    'public.import_saved_list(jsonb,jsonb)',
    'public.finish_tracking_page(uuid,uuid,jsonb,jsonb,boolean,integer)'
  ];
  expected constant integer[] := array[1, 1, 1, 1, 2, 2];
  fn regprocedure;
  def text;
  found integer;
  stray text;
begin
  for i in 1 .. array_length(fns, 1) loop
    fn := fns[i]::regprocedure;
    def := pg_get_functiondef(fn);
    found := (length(def) - length(replace(def, '''My List''', ''))) / length('''My List''');
    if found <> expected[i] then
      raise exception '% names the old list % times, expected %. Read the live body before changing this migration.', fn, found, expected[i];
    end if;
    execute replace(def, '''My List''', '''Watchlist''');
    if pg_get_functiondef(fn) like '%My List%' then
      raise exception '% still names the old list', fn;
    end if;
  end loop;

  select string_agg(p.oid::regprocedure::text, ', ') into stray
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prokind in ('f', 'p') and p.prosrc like '%My List%';
  if stray is not null then
    raise exception 'These functions still name the old list and are not handled here: %', stray;
  end if;
end $$;

-- 2. The rows. `lists` is unique on (user_id, name), so a person who somehow
--    has both names keeps both and stops this migration: that needs a look,
--    not a guess about which list is theirs. Production had 128 'My List'
--    rows and no 'Watchlist' row on 28 Dec 2026.
do $$
declare
  doubled integer;
begin
  select count(*) into doubled
    from public.lists old_name
    join public.lists new_name on new_name.user_id = old_name.user_id and new_name.name = 'Watchlist'
   where old_name.name = 'My List';
  if doubled > 0 then
    raise exception '% people have both a ''My List'' and a ''Watchlist'' row. Nothing was renamed.', doubled;
  end if;
end $$;

update public.lists set name = 'Watchlist' where name = 'My List';

-- 3. The old name cannot come back (see the note about older code above).
--    Created after the check in step 1, which would otherwise count this
--    function as one that still names the old list.
create function public.lists_keep_watchlist_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.name = 'My List' then
    new.name := 'Watchlist';
  end if;
  return new;
end $$;

revoke all on function public.lists_keep_watchlist_name() from public, anon, authenticated;

create trigger lists_keep_watchlist_name
  before insert or update of name on public.lists
  for each row execute function public.lists_keep_watchlist_name();
