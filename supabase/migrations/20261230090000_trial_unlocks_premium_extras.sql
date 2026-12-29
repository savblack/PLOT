-- Every Premium feature is on during an account's 14 days (Savannah, 25 Dec
-- 2026: "yes, everything should unlock"). The apps already open themes and
-- the app icon for the 14 days through @plot/core/freeType.js premiumExtrasOn;
-- this gives the database the same answer, so the server stops refusing what
-- the apps now offer: lists past the free five, following actors and
-- directors (and their alerts), custom artwork, the live calendar feed and
-- the smart lists weekly roll-up.
--
-- One rule, mirrored from premiumExtrasOn: Premium, or inside the 14 days.
-- "Inside the 14 days" is exactly how my_free_plan() counts them: the
-- free-type rule is on, the window has started (NEW: see below), the account
-- has not picked (choose_free_type() refuses a pick before the days end, so a
-- pick means they are over), and free_trial_over() says not yet. With the
-- rule off nobody is in a trial, as in the apps (no trial_ends_at, no trial).
--
-- WHO IS IN THE 14 DAYS (Savannah, 26 Dec 2026): every account gets one
-- window, from greatest(created_at, 1 Jan 2027 00:00 UTC), for 14 days.
-- Every account that exists now, and anyone who signs up before 1 Jan, gets
-- 1 Jan to 15 Jan; a sign-up after 1 Jan gets 14 days from signing up. Done
-- by moving free_type_rule.starts_at from 18 Dec 2026 08:27 UTC to 1 Jan 2027,
-- because every rule already counts the 14 days as
-- greatest(created_at, starts_at) + 14 days: free_trial_over(),
-- can_user_track_type(), enforce_screen_tracking(), choose_free_type(),
-- my_free_plan(), search_allowance() and record_search_request(). So the
-- free plan's first limit (pick one, or keep Movies and TV) moves from 1 Jan
-- to 15 Jan for existing accounts, and the day-15 question with it.
--
-- Before 1 Jan nothing changes for anyone:
--   * media: whether the rule is on is the row's existence, never its date
--     (checkout.ts, get_my_billing_status, my_free_plan's can_change), and
--     "inside the 14 days" (free_trial_over false) already means every media.
--     Every account is inside its 14 days today (they end 1 Jan), so access
--     stays exactly as it is, and simply runs to 15 Jan.
--   * Premium's extras stay locked for free accounts: premium_extras_on()
--     also requires the window to have started (now() past
--     greatest(created_at, starts_at)), and my_free_plan() gains
--     trial_started / trial_starts_at so the apps ask the same thing.
--
-- This must merge before 1 Jan 2027 00:00 UTC. After that, the old rule has
-- ended existing accounts' 14 days and some may have picked; moving the start
-- then would not give them a window (a pick ends it).
--
-- Written on 26 Dec as 20261226100000 and renamed to 20261230090000 on 30 Dec
-- so it sorts after every migration already on main and production (one of
-- them, 20261226100000_imported_watchlist_goes_to_my_list, took the same
-- version). No migration merged in between redefines a function or policy
-- this file redefines; each body below was rechecked against them.
--
-- After the 14 days, without Premium, nothing is deleted or rewritten. Each
-- gate simply answers as it did before for a free account:
--   * lists: every list stays, and stays editable; only a new one past five
--     is refused (can_create_custom_list, the cap trigger, import_saved_list);
--     every account, Premium included, now stops at 1000 lists (NEW, in the
--     cap trigger: "unlimited" must not be a way to fill the database);
--   * follows and season alerts: the rows stay; new ones are refused, and the
--     alert sweeps skip the account (premium_extras_user_ids);
--   * artwork: the rows stay; new ones and changes are refused, and the apps
--     stop drawing them; deleting stays allowed (that policy is untouched);
--   * the calendar link keeps answering, with an empty calendar
--     (calendar-feed), as a lapsed member's does today.
-- Taking out Premium brings each back as it was.
--
-- Expand only. New: premium_extras_on(uuid), premium_extras_user_ids(uuid[]).
-- is_premium() and premium_user_ids() are unchanged and still used: billing,
-- the badge, the free plan and the hidden features (watch together, taste
-- overlap, collaborative lists, automatic tracking) keep asking them.
--
-- Whole-body redefinitions (docs/ops/migrations.md), each from the body live
-- on Staging on 26 Dec 2026 (pg_get_functiondef), with one change marked NEW:
--   * can_create_custom_list from 20260916140000, its only definition;
--   * enforce_custom_list_creation_cap from 20260916180000, its only definition
--     (also gains the 1000-list ceiling);
--   * import_saved_list from 20261221100100, its newest.
-- Policies are changed with ALTER POLICY, which keeps their role and command;
-- only WITH CHECK is restated, from the live text with is_premium() swapped.
--
-- Undo: restore the three bodies above and my_free_plan from 20261221110000,
-- alter the four policies back to is_premium(), and set starts_at back to
-- 2026-12-18 08:27:13+00. The two new functions can stay; nothing else calls them.

-- NEW: the database's premiumExtrasOn.
create or replace function public.premium_extras_on(p_user uuid default null)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    -- Asked straight over the API about someone else, answer false, as
    -- is_premium() does (20261214100100): one account must not learn
    -- another's plan. Inside other functions and policies it answers.
    -- The same nested CASE as is_premium(), not an AND chain: CASE fixes the
    -- order, so auth.uid() and auth.role() are only read on the API route,
    -- where the claims are set. Elsewhere (a trigger, a cron job, a service
    -- call with empty claims) they would fail to parse (20260913100000).
    when case
      when p_user is null then true
      when coalesce(current_setting('request.path', true), '') !~ '(/rpc/premium_extras_on|/rpc/graphql|/rpc/resolve)$' then true
      else coalesce(p_user = auth.uid(), false)
        or coalesce(auth.role() = 'service_role', false)
    end then
      public.is_premium(p_user)
      or (
        coalesce(p_user, auth.uid()) is not null
        -- The rule is on and this account's window has started: not before
        -- greatest(created_at, starts_at). Before it, locked, as for any free
        -- account; media access is a separate rule and is not narrowed by this.
        and exists (
          select 1
          from public.free_type_rule r
          join auth.users u on u.id = coalesce(p_user, auth.uid())
          where greatest(u.created_at, r.starts_at) <= now()
        )
        and not exists (
          select 1 from public.account_free_type f
          where f.user_id = coalesce(p_user, auth.uid())
        )
        and not public.free_trial_over(coalesce(p_user, auth.uid()))
      )
    else false
  end;
$$;

revoke all on function public.premium_extras_on(uuid) from public, anon;
grant execute on function public.premium_extras_on(uuid) to authenticated, service_role;

-- NEW: premium_user_ids() for Premium's extras, for the alert sweeps
-- (premium-alerts, people-feed-refresh, smart-list-digest). Server only.
create or replace function public.premium_extras_user_ids(p_users uuid[])
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select distinct u from unnest(p_users) as u where public.premium_extras_on(u)
$$;

revoke all on function public.premium_extras_user_ids(uuid[]) from public, anon, authenticated;
grant execute on function public.premium_extras_user_ids(uuid[]) to service_role;

-- redefines: can_create_custom_list (Premium's extras, not only Premium, lift the cap; no ON CONFLICT involved)
create or replace function public.can_create_custom_list()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  -- NEW: premium_extras_on() in place of is_premium().
  select public.premium_extras_on()
      or (select count(*) from public.user_custom_lists where user_id = auth.uid()) < 5;
$$;

-- redefines: enforce_custom_list_creation_cap (Premium's extras lift the cap, under a new 1000-list ceiling; no ON CONFLICT involved)
create or replace function public.enforce_custom_list_creation_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
-- NEW: the count is read once, for the free cap and the ceiling.
declare v_count bigint;
begin
  -- RLS still handles identity/ownership. Do not expose another owner's count.
  if auth.uid() is null or new.user_id is distinct from auth.uid() then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 9175));
  -- NEW: the count, read once.
  select count(*) into v_count from public.user_custom_lists where user_id = new.user_id;
  -- NEW: premium_extras_on() in place of is_premium().
  if not public.premium_extras_on()
     and v_count >= 5 then
    raise exception using errcode = 'P0001', message = 'custom_list_limit_reached';
  end if;
  -- NEW: a ceiling for every account, Premium and the 14 days alike, so
  -- "unlimited lists" cannot be used to fill the database. Lists already over
  -- it are kept; only a new one is refused. Its own message, so the apps do
  -- not offer Premium for it.
  if v_count >= 1000 then
    raise exception using errcode = 'P0001', message = 'custom_list_ceiling_reached';
  end if;
  return new;
end;
$$;

-- redefines: import_saved_list (Premium's extras lift the five-list stop; ON CONFLICT targets unchanged from 20261221100100)
create or replace function public.import_saved_list(p_list jsonb, p_records jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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
      -- NEW: premium_extras_on(owner) in place of is_premium(owner).
      if not public.premium_extras_on(owner) and (select count(*) from public.user_custom_lists where user_id=owner)>=5 then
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
end $$;

-- Following actors and directors, and the (hidden) season-ready alerts: the
-- live checks from 20261224120000 with premium_extras_on() for is_premium().
alter policy "premium person alerts insertable" on public.person_alerts
  with check (
    (select auth.uid()) = user_id
    and public.premium_extras_on()
    and public.person_alert_count_for_current_user() < 500
  );

alter policy "premium season alerts insertable" on public.season_ready_alerts
  with check (
    (select auth.uid()) = user_id
    and public.premium_extras_on()
    and public.season_ready_alert_count_for_current_user() < 500
  );

-- Custom artwork: the live checks from 20261015100000 / 20261016100000. The
-- update policy's USING (own rows) is unchanged, so a lapsed account can
-- still see and delete its choices.
alter policy "own artwork insertable" on public.user_artwork
  with check (
    (select auth.uid()) = user_id
    and public.premium_extras_on()
  );

alter policy "own artwork updatable" on public.user_artwork
  with check (
    (select auth.uid()) = user_id
    and public.premium_extras_on()
  );

-- THE WINDOW: 1 Jan 2027 00:00 UTC for everyone who exists by then. One row
-- (the table's key is `id boolean`). With no row (the rule off) this changes
-- nothing. Undo: set it back to 2026-12-18 08:27:13.
update public.free_type_rule set starts_at = timestamptz '2027-01-01 00:00:00+00';

-- redefines: my_free_plan (adds trial_starts_at and trial_started; no ON CONFLICT involved)
-- Body from 20261221110000, its newest, as live on Staging on 26 Dec 2026.
create or replace function public.my_free_plan()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    -- NEW: the Screen default for an account that existed before the rule, so
    -- the apps never ask it the question. The row, when there is one, wins.
    -- Only once the 14 days are over: the apps read a set free_type as "this
    -- is all they keep" and would lock books, games and anime during the 14 days.
    'free_type', coalesce(
      (select f.free_type from public.account_free_type f where f.user_id = u.id),
      (
        select public.free_type_default(u.id)
        from public.free_type_rule r
        where greatest(u.created_at, r.starts_at) + interval '14 days' <= now()
      )
    ),
    'premium', public.is_premium(u.id),
    -- NEW (20261221110000): whether the account has answered, by a row of its own. A
    -- default is not an answer, so the apps can ask the question once.
    'picked', exists (select 1 from public.account_free_type f where f.user_id = u.id),
    -- When the choice may next be changed (30 days after it was made), and
    -- whether that moment has come, by this clock. NEW: with no pick, the
    -- Screen default may be changed once the 14 days are over.
    'can_change_at', coalesce(
      (select f.chosen_at + interval '30 days' from public.account_free_type f where f.user_id = u.id),
      case when public.free_type_default(u.id) is not null
        then (select greatest(u.created_at, r.starts_at) + interval '14 days' from public.free_type_rule r)
      end
    ),
    -- Never while the rule is off: choose_free_type() would refuse it.
    'can_change', coalesce(
      (
        select f.chosen_at + interval '30 days' <= now() and exists (select 1 from public.free_type_rule)
        from public.account_free_type f where f.user_id = u.id
      ),
      -- NEW: no pick yet, so no 30-day wait; only the 14 days.
      public.free_type_default(u.id) is not null and coalesce((
        select greatest(u.created_at, r.starts_at) + interval '14 days' <= now()
        from public.free_type_rule r
      ), false),
      false
    ),
    -- NEW (20261230090000): when this account's 14 days begin, and whether
    -- they have, by this clock. Premium's extras open only once they have
    -- (premium_extras_on, @plot/core/freeType.js premiumExtrasOn); media
    -- access does not wait for it.
    'trial_starts_at', (
      select greatest(u.created_at, r.starts_at)
      from public.free_type_rule r
    ),
    'trial_started', coalesce((
      select greatest(u.created_at, r.starts_at) <= now()
      from public.free_type_rule r
    ), false),
    'trial_ends_at', (
      select greatest(u.created_at, r.starts_at) + interval '14 days'
      from public.free_type_rule r
    ),
    -- Judged here, by this clock: a phone whose own clock is wrong must not
    -- ask early (every answer would be refused) or late.
    'trial_ended', coalesce((
      select greatest(u.created_at, r.starts_at) + interval '14 days' <= now()
      from public.free_type_rule r
    ), false)
  )
  from auth.users u
  where u.id = auth.uid();
$$;

revoke all on function public.my_free_plan() from public, anon;
grant execute on function public.my_free_plan() to authenticated;
