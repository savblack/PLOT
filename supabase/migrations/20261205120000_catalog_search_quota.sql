-- Stage D/E: admission control for the catalog-search edge function, so one
-- account (or a burst across accounts) cannot spend Plot's allowance with
-- Open Library and IGDB. Same shape as admit_critic_score_request
-- (20260918030000), keyed on the signed-in user instead of an address because
-- catalog-search only answers signed-in users.
--
-- Additive: one new table and one new function. Nothing existing is touched,
-- and the function is called only by catalog-search, which is still off.
--
-- Three windows, all counted in one transaction:
--   per user  40 requests a minute, so one account (or one large import) can
--             never take the whole shared allowance below; bookImport.js
--             paces itself under this
--   per user  600 requests an hour (a 2,000-book import is about 100 lookups
--             of 20 ISBNs each, plus one request per book with no ISBN)
--   everyone  120 requests a minute (Open Library asks for at most 3 a second
--             from an identified client, IGDB allows 4)

create table if not exists public.catalog_search_quota (
  bucket        text primary key check (char_length(bucket) between 1 and 64),
  request_count integer not null default 0 check (request_count >= 0),
  window_start  timestamptz not null default now()
);

-- Service role only: RLS on with no policy, and no table privileges.
alter table public.catalog_search_quota enable row level security;
revoke all on public.catalog_search_quota from public, anon, authenticated;

create or replace function public.admit_catalog_search_request(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_global_count integer;
  v_global_start timestamptz;
  v_user_count integer;
  v_burst_count integer;
begin
  if p_user_id is null then
    raise exception 'Invalid catalog-search caller' using errcode = '22023';
  end if;

  insert into public.catalog_search_quota (bucket, request_count, window_start)
  values ('global', 0, now())
  on conflict (bucket) do nothing;

  select request_count, window_start
    into v_global_count, v_global_start
  from public.catalog_search_quota
  where bucket = 'global'
  for update;

  if now() - v_global_start >= interval '1 minute' then
    v_global_count := 0;
    v_global_start := now();
    update public.catalog_search_quota
      set request_count = 0, window_start = v_global_start
      where bucket = 'global';
  end if;

  -- Do not count against the caller once the shared budget is spent.
  if v_global_count >= 120 then
    return false;
  end if;

  -- The caller's own minute, checked before their hour so a burst that is
  -- refused does not also use up the hour.
  insert into public.catalog_search_quota (bucket, request_count, window_start)
  values ('burst:' || p_user_id::text, 1, now())
  on conflict (bucket) do update
    set request_count = case
          when now() - catalog_search_quota.window_start >= interval '1 minute'
            then 1
          else least(catalog_search_quota.request_count + 1, 41)
        end,
        window_start = case
          when now() - catalog_search_quota.window_start >= interval '1 minute'
            then now()
          else catalog_search_quota.window_start
        end
  returning request_count into v_burst_count;

  if v_burst_count > 40 then
    return false;
  end if;

  insert into public.catalog_search_quota (bucket, request_count, window_start)
  values ('user:' || p_user_id::text, 1, now())
  on conflict (bucket) do update
    set request_count = case
          when now() - catalog_search_quota.window_start >= interval '1 hour'
            then 1
          else least(catalog_search_quota.request_count + 1, 601)
        end,
        window_start = case
          when now() - catalog_search_quota.window_start >= interval '1 hour'
            then now()
          else catalog_search_quota.window_start
        end
  returning request_count into v_user_count;

  if v_user_count > 600 then
    return false;
  end if;

  update public.catalog_search_quota
    set request_count = v_global_count + 1
    where bucket = 'global';

  -- Two rows per account that searched in the last day; older rows go.
  delete from public.catalog_search_quota
    where bucket <> 'global' and window_start < now() - interval '1 day';

  return true;
end;
$$;

revoke all on function public.admit_catalog_search_request(uuid)
  from public, anon, authenticated;
grant execute on function public.admit_catalog_search_request(uuid)
  to service_role;
