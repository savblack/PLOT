-- No 7-day card trial on top of the 14 days of everything (Savannah, 13 Dec
-- 2026). Once "one type is free" is on (a row in free_type_rule,
-- 20261213100000), every account has had 14 days of everything, and that is
-- the trial. Checkout stops asking Stripe for trial days from then
-- (supabase/functions/_shared/checkout.ts reads free_type_rule itself).
--
-- This is the other half: the apps decide whether a button may say "Start
-- free trial" from get_my_billing_status() (trialEligible in
-- packages/core/billing.js). It gains one field, cardTrial: true while the
-- rule is off (today, so nothing changes for anyone), false once it is on.
-- An app from before this field ignores it, promises the trial, and is
-- refused by checkout with the trial_unavailable answer it already handles.
--
-- Whole body of 20261012064738's get_my_billing_status (checked against the
-- live definition on 13 Dec 2026), plus the cardTrial line. Nothing else
-- differs.
create or replace function public.get_my_billing_status()
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'isPremium', public.is_premium(),
    'canManage', exists(
      select 1 from public.billing_customers
      where user_id = auth.uid()
        and left(stripe_customer_id, 4) = 'cus_'
        and stripe_subscription_id is not null
    ),
    'status', (select subscription_status from public.billing_customers where user_id=auth.uid()),
    'cancelAtPeriodEnd', coalesce((select cancel_at_period_end from public.billing_customers where user_id=auth.uid()),false),
    'periodEnd', (select current_period_end from public.billing_customers where user_id=auth.uid()),
    'cardTrial', not exists(select 1 from public.free_type_rule)
  );
$$;
