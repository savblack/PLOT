-- A saved title must go into a watchlist the writer owns.
--
-- The write policies on list_items (20261013120000) checked only that the new
-- row's user_id is the caller. list_id was free: the one foreign key,
-- list_items_list_id_fkey, proves the list exists, not whose it is. Any
-- signed-in account could therefore insert a row carrying its own user_id and
-- somebody else's list_id. The owner cannot delete that row (delete is bound
-- to user_id), their own save of the same title hits the unique key and reads
-- as "already saved", and watchlist_keys() (20260927100000) joins through
-- lists.user_id, so the planted title counts as the owner's pick in Watch
-- Together. user_custom_list_items got this binding in 20260918030000;
-- list_items never did.
--
-- This is a policy, not a composite foreign key, on purpose. A foreign key is
-- validated against every row already in the table, so one mismatched row
-- would fail the migration on production, and nobody has counted them yet. A
-- policy governs new writes only and cannot fail on existing data. To count
-- what is already there (read-only):
--
--   select count(*) from public.list_items i
--   join public.lists l on l.id = i.list_id
--   where l.user_id <> i.user_id;
--
-- The subquery reads lists as the caller. "Users manage own lists" lets an
-- account see its own lists, which is the only row this needs. Writers that
-- bypass row security (the import worker's service role, the import_*_as
-- definer functions) are unaffected, as before.
--
-- Update gets the same check so a row cannot be moved into another person's
-- list after it is created. `using` is unchanged.

alter policy "Users can create own list items" on public.list_items
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.lists l
      where l.id = list_items.list_id
        and l.user_id = (select auth.uid())
    )
  );

alter policy "Users can update own list items" on public.list_items
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.lists l
      where l.id = list_items.list_id
        and l.user_id = (select auth.uid())
    )
  );
