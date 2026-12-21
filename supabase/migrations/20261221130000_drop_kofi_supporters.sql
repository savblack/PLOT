-- Delete the Ko-fi supporter tracking: the kofi_supporters table and the
-- record_kofi_tip function that wrote to it.
--
-- Savannah, 21 Dec 2026: delete it. Checked on production the same day:
-- kofi_supporters has 0 rows and no profile has is_supporter set, so no data is
-- lost. record_kofi_tip(jsonb) is the only function that names the table; no
-- view, trigger, foreign key or cron job does. The supabase/functions/kofi-webhook
-- code that called it is deleted in the same change.
--
-- profiles.is_supporter and profiles.last_kofi_tip_at stay. Installed iPhone
-- builds still select them, the public profile functions and public_profiles
-- return is_supporter, and the protect_premium_flag triggers guard them. Dropping
-- those needs its own expand-then-contract change once old builds have aged out.

-- contracts: kofi_supporters (empty; nothing reads it once kofi-webhook is gone)
-- contracts: record_kofi_tip (its only caller, kofi-webhook, is deleted)

drop function if exists public.record_kofi_tip(jsonb);
drop table if exists public.kofi_supporters;
