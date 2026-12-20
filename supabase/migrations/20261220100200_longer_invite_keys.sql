-- New share keys are 32 characters, not 12.
--
-- new_watch_together_link_key() makes the secret in a collaborative-list invite
-- link (my_list_invite, reset_list_invite) and in a Watch Together link
-- (my_watch_together_link, reset_watch_together_link). It returned the first 12
-- hex characters of a random UUID: 48 bits, short for a secret that grants
-- access when you hold it. It now returns all 32 hex characters of a random
-- UUID, which is 122 random bits from the database's secure random source
-- (gen_random_uuid(), the same source as before; it needs no extension).
--
-- Generation only. Keys that people already shared are stored as 12 characters
-- and keep working: every lookup (list_invite_preview, list_invite_peek,
-- accept_list_invite and the Watch Together equivalents) compares the stored
-- key with `=` and has no length check, and the key columns are plain text with
-- only a unique constraint. A key is replaced only when its owner presses reset.
--
-- Whole-body replacement: this is the live body (checked on Staging) with only
-- the substr(..., 1, 12) removed. Language, volatility, search_path and the
-- revoked execute grants (kept by create or replace) are unchanged.

create or replace function public.new_watch_together_link_key()
returns text language sql volatile set search_path = public as $$
  select replace(gen_random_uuid()::text, '-', '')
$$;
