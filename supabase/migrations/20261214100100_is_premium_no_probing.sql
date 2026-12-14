-- Stop one account asking whether another account pays.
--
-- is_premium(p_user) is executable by `authenticated` (20261012130000), so
-- POST /rest/v1/rpc/is_premium {"p_user": "<anyone>"} answered with any
-- account's live billing state, private profiles included.
--
-- Revoking execute is not available: row-level-security policies and the
-- Premium gates call is_premium() while running as `authenticated`, and both
-- apps call rpc('is_premium') with no argument (packages/core/billing.js),
-- including iPhone builds already installed. A separate zero-argument
-- overload would make every existing is_premium() call ambiguous.
--
-- So the function keeps its signature and grants, and refuses one shape only:
-- a direct RPC call (PostgREST sets request.path to the route it is serving)
-- that names somebody else, from a caller that is not the service role. That
-- call now answers false. Everything else is untouched:
--   * no argument, or the caller's own id: as before;
--   * the service role (trakt-sync, media-sync, calendar-feed): as before;
--   * calls nested inside a policy, a trigger or another function
--     (list_host_is_premium and the Premium gates): request.path is that
--     outer route, or unset under cron, so they are as before.
--
-- The CASE is deliberate. It guarantees auth.uid() and auth.role() are only
-- evaluated on a real PostgREST request. Cron and pooled backends can carry
-- an empty request.jwt.claims, which those helpers fail to parse (see
-- 20260913100000), and today's body never evaluates them when p_user is set.
--
-- Known limit: this closes the REST route. A caller reaching the function by
-- another transport would have a different request.path. Nothing in the repo
-- exposes one today.
--
-- Body copied from 20260924030000, the newest definition. The only change is
-- the added `and case … end`.
-- redefines: is_premium (adds a guard against probing another account; no ON CONFLICT involved)
create or replace function public.is_premium(p_user uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.billing_customers
    where user_id = coalesce(p_user, auth.uid())
      and subscription_status in ('active', 'trialing', 'past_due')
      and current_period_end > now() - interval '3 days'
      and (subscription_status <> 'past_due' or past_due_since > now() - interval '3 days')
      and case
        when p_user is null then true
        when coalesce(current_setting('request.path', true), '') not like '%/rpc/is_premium' then true
        else coalesce(p_user = auth.uid(), false)
          or coalesce(auth.role() = 'service_role', false)
      end
  );
$$;
