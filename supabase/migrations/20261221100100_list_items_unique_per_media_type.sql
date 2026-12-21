-- A custom list can hold a movie and a show that share a TMDB number.
--
-- TMDB numbers movies and shows separately, so movie 1234 and show 1234 are
-- unrelated titles. user_custom_list_items was unique on (list_id, tmdb_id), so
-- a list could hold only one of them. This is STEP 1 of two (expand, then
-- contract, docs/ops/migrations.md):
--
--   1. This migration adds the key that includes media_type and moves every SQL
--      writer onto it. It deliberately does NOT drop the old key.
--   2. A later migration drops user_custom_list_items_list_id_tmdb_id_key, once
--      no installed client still upserts with on_conflict=list_id,tmdb_id.
--      PostgREST needs a unique index on exactly the on_conflict columns, so the
--      moment the old key goes, every client that still sends it fails with
--      42P10 on every add. iPhone builds lag main (1.9.0 is in review), and
--      they ship the same packages/core as the web app.
--
-- Until step 2 the old key still refuses a same-number, other-type add. The
-- client already surfaces that as a failed add (the same result as before), so
-- nothing gets worse in between.
--
-- Cheap: the table holds a few thousand rows at most. The new key can never
-- fail to build, because every existing row is already unique on the stricter
-- (list_id, tmdb_id). Rerunnable.
--
-- redefines: add_shared_list_item (on conflict target removed: any unique violation is a skip, so it keeps working through both steps)
-- redefines: create_shared_list (on conflict target removed, same reason)
-- redefines: import_saved_list (custom branch only: on conflict target removed, same reason; the watchlist branch on list_items is untouched)

set local lock_timeout = '5s';

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.user_custom_list_items'::regclass
       and conname = 'user_custom_list_items_list_media_tmdb_key'
  ) then
    alter table public.user_custom_list_items
      add constraint user_custom_list_items_list_media_tmdb_key
      unique (list_id, media_type, tmdb_id);
  end if;
end $$;

-- The writers below used `on conflict (list_id, tmdb_id) do nothing`. That
-- target only resolves while the old key exists. With no target, a duplicate
-- (of either key) is skipped exactly as before, and it still resolves after
-- step 2. Bodies are the live ones (checked against Staging), changed only on
-- the conflict line.

create or replace function public.add_shared_list_item(p_list uuid, p_tmdb_id integer, p_media_type text, p_title text, p_poster_path text DEFAULT NULL::text, p_genre_ids integer[] DEFAULT '{}'::integer[])
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_owner uuid;
begin
  if not private.can_edit_shared_list(p_list) or p_media_type not in ('movie', 'tv') then
    raise exception 'not_allowed';
  end if;
  select user_id into v_owner from public.user_custom_lists where id = p_list;
  insert into public.user_custom_list_items (list_id, user_id, tmdb_id, media_type, title, poster_path, genre_ids, added_by)
    values (p_list, v_owner, p_tmdb_id, p_media_type, coalesce(p_title, ''), p_poster_path, coalesce(p_genre_ids, '{}'), auth.uid())
    on conflict do nothing;
end;
$function$;

create or replace function public.create_shared_list(p_name text, p_members uuid[], p_seed_partner uuid DEFAULT NULL::uuid)
 returns uuid
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_id uuid;
  v_member uuid;
begin
  if auth.uid() is null or coalesce(array_length(p_members, 1), 0) = 0 then raise exception 'not_allowed'; end if;
  if not public.is_premium() then raise exception 'premium_required'; end if;
  if nullif(trim(p_name), '') is null then raise exception 'not_allowed'; end if;
  foreach v_member in array p_members loop
    if not public.is_watch_together_partner(v_member) then raise exception 'not_allowed'; end if;
  end loop;
  if p_seed_partner is not null and not (p_seed_partner = any (p_members)) then raise exception 'not_allowed'; end if;

  insert into public.user_custom_lists (user_id, name) values (auth.uid(), trim(p_name)) returning id into v_id;

  insert into public.user_custom_list_members (list_id, user_id, added_by)
    select v_id, m, auth.uid() from unnest(p_members) m
    on conflict do nothing;

  if p_seed_partner is not null then
    insert into public.user_custom_list_items (list_id, user_id, tmdb_id, media_type, title, poster_path, genre_ids, added_by)
      select v_id, auth.uid(), t.tmdb_id, t.media_type, coalesce(t.title, ''), t.poster_path, coalesce(t.genre_ids, '{}'), auth.uid()
        from public.watch_together_titles(array[p_seed_partner]) t
       where t.media_type in ('movie', 'tv')
      on conflict do nothing;
  end if;

  insert into public.notifications (user_id, type, actor_id)
    select m, 'watch_together_list', auth.uid() from unnest(p_members) m;
  return v_id;
end;
$function$;

create or replace function public.import_saved_list(p_list jsonb, p_records jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare owner uuid := auth.uid(); destination uuid; prior public.imported_lists;
  item jsonb; summary jsonb; inserted_id uuid; added integer := 0; duplicates integer := 0;
begin
  if owner is null then raise exception 'Sign in first' using errcode='42501'; end if;
  if coalesce(p_list->>'kind','') not in ('custom','watchlist') or coalesce(p_list->>'key','') = '' or
    coalesce(trim(p_list->>'name'),'') = '' or jsonb_typeof(p_records) is distinct from 'array' or jsonb_array_length(p_records)>50 then raise exception 'Invalid list import'; end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text,2));
  if p_list->>'kind'='custom' then
    select * into prior from public.imported_lists where user_id=owner and source_key=p_list->>'key';
    if found then
      destination := prior.list_id;
      if destination is null then return jsonb_build_object('inserted',0,'duplicates',0,'not_imported','deleted_in_plot'); end if;
    else
      if not public.is_premium(owner) and (select count(*) from public.user_custom_lists where user_id=owner)>=5 then
        return jsonb_build_object('inserted',0,'duplicates',0,'not_imported','free_list_limit');
      end if;
      insert into public.user_custom_lists(user_id,name) values(owner,left(trim(p_list->>'name'),200)) returning id into destination;
      insert into public.imported_lists(user_id,source_key,list_id,metadata) values(owner,p_list->>'key',destination,p_list);
    end if;
  else
    insert into public.lists(user_id,name) values(owner,'__watchlist__') on conflict(user_id,name) do nothing;
    select id into destination from public.lists where user_id=owner and name='__watchlist__';
  end if;
  for item in select value from jsonb_array_elements(p_records) loop
    summary := item->'summary';
    if coalesce(item->>'source_key','')='' or coalesce((summary->>'tmdb_id')::integer,0)<=0 or
      coalesce(summary->>'media_type','') not in ('movie','tv') or coalesce(summary->>'title','')='' then raise exception 'Invalid confirmed title'; end if;
    inserted_id := null;
    insert into public.imported_list_entries(user_id,source_key,payload) values(owner,item->>'source_key',item)
      on conflict(user_id,source_key) do nothing returning id into inserted_id;
    if inserted_id is null then duplicates:=duplicates+1; continue; end if;
    inserted_id:=null;
    if p_list->>'kind'='custom' then
      insert into public.user_custom_list_items(list_id,user_id,tmdb_id,media_type,title,poster_path)
        values(destination,owner,(summary->>'tmdb_id')::integer,summary->>'media_type',summary->>'title',summary->>'poster_path')
        on conflict do nothing returning id into inserted_id;
    else
      insert into public.list_items(list_id,user_id,tmdb_id,media_type,title,poster_path)
        values(destination,owner,(summary->>'tmdb_id')::integer,summary->>'media_type',summary->>'title',summary->>'poster_path')
        on conflict(list_id,tmdb_id) do nothing returning id into inserted_id;
    end if;
    if inserted_id is null then duplicates:=duplicates+1; else added:=added+1; end if;
  end loop;
  return jsonb_build_object('inserted',added,'duplicates',duplicates);
end $function$;

-- Removing one title from a shared list. The two-argument function deletes by
-- number, so it would take a movie and a show that share one. This overload
-- names the type; it is a new signature (no default), so the two never
-- collide in PostgREST, and clients still sending two arguments keep working.
create or replace function public.remove_shared_list_item(p_list uuid, p_tmdb_id integer, p_media_type text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not private.can_edit_shared_list(p_list) then raise exception 'not_allowed'; end if;
  delete from public.user_custom_list_items
   where list_id = p_list and tmdb_id = p_tmdb_id and media_type = p_media_type;
end;
$function$;

revoke all on function public.remove_shared_list_item(uuid, integer, text) from public, anon;
grant execute on function public.remove_shared_list_item(uuid, integer, text) to authenticated;
