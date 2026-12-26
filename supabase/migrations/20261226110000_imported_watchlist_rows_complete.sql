-- An imported watchlist title is saved like one saved in the app.
--
-- import_saved_list (a watchlist from a file) and finish_tracking_page (a
-- watchlist from a connected account's import job) were written when their
-- titles went to a list no screen showed. Since 20261226100000 they go to the
-- real watchlist, and two things they never did now show:
--
--   1. A title the person has already watched was put on the watchlist.
--      It is now left off. It still counts as dealt with (its provenance row
--      is written first), so it is reported as a duplicate, not as added.
--   2. The row had no release date and no genres, so it matched no genre
--      filter and the daily release-alert job asked TMDB about it every day.
--      Both are now taken from the title summary when the sender put them
--      there. A file import does (packages/core/importLists.js). The account
--      import job does not yet (traktWatchlistRecord in
--      supabase/functions/_shared/trackingPolicy.ts), so its rows gain only
--      the watched check. A summary without them saves as before. Neither is trusted: the date must look like
--      YYYY-MM-DD and each genre must be a short whole number above zero.
--
-- As in 20261226100000 the functions are not retyped. Each is rebuilt from
-- the body that is live when this runs, with its one watchlist insert
-- swapped, so nothing a later migration added can be lost (the whole-body
-- trap in docs/ops/migrations.md). It stops, changing nothing, unless each
-- body holds that insert exactly once. The `on conflict(list_id,tmdb_id) do
-- nothing returning id into inserted_id` that follows the insert is not
-- touched, so a title already on the list still keeps its row.
--
-- redefines: import_saved_list (watchlist insert only; body taken from the live function)
-- redefines: finish_tracking_page (watchlist insert only; body taken from the live function)
do $$
declare
  fn regprocedure;
  def text;
  found integer;
  old_insert constant text :=
    'insert into public\.list_items\(list_id,user_id,tmdb_id,media_type,title,poster_path\)\s+'
    || 'values\(destination,(owner|job\.user_id),\(summary->>''tmdb_id''\)::integer,summary->>''media_type'',summary->>''title'',summary->>''poster_path''\)';
  -- \1 is the account the function is saving for (owner, or job.user_id).
  new_insert constant text :=
    'insert into public.list_items(list_id,user_id,tmdb_id,media_type,title,poster_path,release_date,genre_ids)
        select destination,\1,(summary->>''tmdb_id'')::integer,summary->>''media_type'',summary->>''title'',summary->>''poster_path'',
          case when summary->>''release_date'' ~ ''^[0-9]{4}-[0-9]{2}-[0-9]{2}$'' then summary->>''release_date'' end,
          coalesce((select array_agg(g.value::integer order by g.ordinality) from jsonb_array_elements_text(
            case when jsonb_typeof(summary->''genre_ids'') = ''array'' then summary->''genre_ids'' else ''[]''::jsonb end)
            with ordinality as g(value, ordinality)
            where g.value ~ ''^[1-9][0-9]{0,5}$''), ''{}''::integer[])
        where not exists(select 1 from public.history h where h.user_id = \1
          and h.tmdb_id = (summary->>''tmdb_id'')::integer and h.media_type = summary->>''media_type'')';
begin
  foreach fn in array array[
    'public.import_saved_list(jsonb,jsonb)'::regprocedure,
    'public.finish_tracking_page(uuid,uuid,jsonb,jsonb,boolean,integer)'::regprocedure
  ] loop
    def := pg_get_functiondef(fn);
    select count(*) into found from regexp_matches(def, old_insert, 'g');
    if found <> 1 or (length(def) - length(replace(def, 'insert into public.list_items(', ''))) / length('insert into public.list_items(') <> 1 then
      raise exception '% does not hold the one watchlist insert this migration expects. Read the live body before changing this migration.', fn;
    end if;
    execute regexp_replace(def, old_insert, new_insert);
    def := pg_get_functiondef(fn);
    if def !~ 'poster_path,release_date,genre_ids\)' or def !~ 'from public\.history h where h\.user_id = (owner|job\.user_id)' then
      raise exception '% was not changed as expected', fn;
    end if;
  end loop;
end $$;
