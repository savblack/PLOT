-- The 14 days of everything, and when the question may be answered
-- ("one type is free", 20261206150000; Savannah, 5 and 6 Dec 2026).
--
-- Every account gets 14 days of everything. After that the person is asked to
-- go Premium or pick the one thing they keep tracking for free.
--
-- Additive, and OFF: nothing changes for anyone until a start is written.
--   * free_type_rule: one row at most, holding the moment the rule starts.
--     No row (today) means the rule is off: nobody has a trial end, nobody is
--     asked, and choose_free_type() refuses. Service role only.
--   * my_free_plan(): what the apps read to decide what to show. Answers the
--     signed-in person's own choice, the moment their 14 days end, whether
--     they are over yet (by the database's clock, not the phone's), and
--     whether they are Premium by the same is_premium() the save rules use,
--     so nobody Premium is asked because an app's own copy was out of date.
--     An account that already existed when the rule starts gets a fresh 14
--     days from that start, so nobody meets the question on day one.
--   * choose_free_type(): cannot be used before the person's 14 days are
--     over (free_type_too_early), so a bug in an app that showed the question
--     early cannot commit anybody. And the choice can now be changed, once
--     every 30 days. It was permanent in 20261206150000.
--
-- Turning it on is one row, written by hand when books and games are live:
--   insert into public.free_type_rule (starts_at) values (now());
--
-- Not here, on purpose: an account whose 14 days are over and who has not
-- answered is NOT limited by the database. The apps ask the question; an
-- iPhone build from before the question existed could not ask it, and would
-- only see every save refused.

create table if not exists public.free_type_rule (
  id        boolean not null default true check (id),
  starts_at timestamptz not null,
  primary key (id)
);

alter table public.free_type_rule enable row level security;

-- No policy: the service role and migrations only.
revoke all on public.free_type_rule from public, anon, authenticated;

create or replace function public.my_free_plan()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'free_type', (select f.free_type from public.account_free_type f where f.user_id = u.id),
    'premium', public.is_premium(u.id),
    -- When the choice may next be changed (30 days after it was made), and
    -- whether that moment has come, by this clock.
    'can_change_at', (select f.chosen_at + interval '30 days' from public.account_free_type f where f.user_id = u.id),
    -- Never while the rule is off: choose_free_type() would refuse it.
    'can_change', coalesce((
      select f.chosen_at + interval '30 days' <= now() and exists (select 1 from public.free_type_rule)
      from public.account_free_type f where f.user_id = u.id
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

-- Whole body of 20261206150000's choose_free_type, with two differences:
--   * the free_type_too_early refusal after the argument checks;
--   * a different choice is no longer refused for ever. It is accepted once
--     the current one is 30 days old (Savannah, 13 Dec 2026: a person can
--     change what they keep, but not hop between them), and refused with the
--     same free_type_already_chosen before that. Nothing is removed by a
--     change: what they leave becomes read-only, what they move to opens.
-- It answers true when this call made or changed the choice.
create or replace function public.choose_free_type(p_type text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_type text;
  v_made integer;
  v_ends timestamptz;
  v_chosen timestamptz;
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '28000';
  end if;
  if p_type is null or p_type not in ('screen', 'books', 'games') then
    raise exception 'invalid_free_type' using errcode = '22023';
  end if;

  -- Not before the 14 days are over, and not at all while the rule is off.
  select greatest(u.created_at, r.starts_at) + interval '14 days' into v_ends
  from auth.users u, public.free_type_rule r
  where u.id = v_user;
  if v_ends is null or v_ends > now() then
    raise exception 'free_type_too_early' using errcode = 'P0001';
  end if;

  insert into public.account_free_type (user_id, free_type)
  values (v_user, p_type)
  on conflict (user_id) do nothing;
  get diagnostics v_made = row_count;

  select free_type, chosen_at into v_type, v_chosen
  from public.account_free_type where user_id = v_user;
  if v_type is distinct from p_type then
    if v_chosen > now() - interval '30 days' then
      raise exception 'free_type_already_chosen' using errcode = 'P0001';
    end if;
    -- Only if nobody changed it in the meantime (another tab, the other app).
    update public.account_free_type
    set free_type = p_type, chosen_at = now()
    where user_id = v_user and chosen_at = v_chosen;
    get diagnostics v_made = row_count;
    if v_made = 0 then
      raise exception 'free_type_already_chosen' using errcode = 'P0001';
    end if;
  end if;
  return v_made = 1;
end;
$$;

revoke all on function public.choose_free_type(text) from public, anon;
grant execute on function public.choose_free_type(text) to authenticated;
