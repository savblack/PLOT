-- An imported watchlist goes on the list the apps show.
--
-- import_saved_list (a watchlist from a file) and finish_tracking_page (a
-- watchlist from a connected account's import job) saved titles to a `lists`
-- row named '__watchlist__'. No screen reads that list: the watchlist in the
-- apps is the row named 'My List' (getOrCreateMyListId in
-- packages/core/userMedia.js). An imported watchlist therefore never appeared.
-- The edge functions had the same mistake and are fixed in the same change
-- (supabase/functions/_shared/myList.ts).
--
-- Only the list's name changes. Both functions already add without touching a
-- row that is there (`on conflict ... do nothing`), so a title the person
-- saved by hand keeps its row. `lists.is_public` defaults to false, as the
-- apps create it.
--
-- The functions are not retyped here. Each is rebuilt from the body that is
-- live at the moment this runs, with the name swapped, so nothing a later
-- migration added to either can be lost (the whole-body trap in
-- docs/ops/migrations.md). It stops, changing nothing, unless each body names
-- the old list exactly twice: once to create it and once to read it back.
--
-- redefines: import_saved_list (list name only; body taken from the live function)
-- redefines: finish_tracking_page (list name only; body taken from the live function)
--
-- Rows already in a '__watchlist__' list are left where they are. Production
-- had one such list with no titles in it on 2026-12-26.
do $$
declare
  fn regprocedure;
  def text;
  found integer;
begin
  foreach fn in array array[
    'public.import_saved_list(jsonb,jsonb)'::regprocedure,
    'public.finish_tracking_page(uuid,uuid,jsonb,jsonb,boolean,integer)'::regprocedure
  ] loop
    def := pg_get_functiondef(fn);
    found := (length(def) - length(replace(def, '''__watchlist__''', ''))) / length('''__watchlist__''');
    if found <> 2 then
      raise exception '% names the old list % times, expected 2. Read the live body before changing this migration.', fn, found;
    end if;
    execute replace(def, '''__watchlist__''', '''My List''');
    if pg_get_functiondef(fn) like '%\_\_watchlist\_\_%' then
      raise exception '% still names the old list', fn;
    end if;
  end loop;
end $$;
