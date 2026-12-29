-- Screen the name of a list when it is created or renamed.
--
-- The community guidelines name list names among the things other people can
-- see (a public list, a list shared by link, a list other people are members
-- of), and 20261228140000 screened everything on that list except these.
--
-- Same matcher and same refusal as profiles: SQLSTATE 'PLT01', which the apps
-- already turn into words (isScreenedTextError in @plot/core/profileFields.js).
-- The scope is 'all', the narrow one used for bios: a list called "Films about
-- Nazis" or "Torture porn" is an ordinary list on a film app.
--
-- Every list is checked, not only public ones. A private list can be made
-- public, shared by link or given members later, and checking only at that
-- moment would mean a second rule on every path that widens who can see it.
--
-- As with profiles: only a name that is being set or changed is checked, so no
-- existing list is touched and every other save on a list still works; and a
-- write with no signed-in person behind it (the service role, the import
-- worker, scripts) is not checked.

create or replace function public.screen_custom_list_name()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  if (tg_op = 'INSERT' or new.name is distinct from old.name)
     and private.screened_text_category(new.name, 'all') is not null then
    raise exception 'list_name_not_allowed'
      using errcode = 'PLT01', detail = 'list_name',
            hint = 'This text is not allowed in a Plot list name.';
  end if;
  return new;
end;
$$;

revoke all on function public.screen_custom_list_name() from public, anon, authenticated;

drop trigger if exists trg_screen_custom_list_name on public.user_custom_lists;
create trigger trg_screen_custom_list_name
  before insert or update of name on public.user_custom_lists
  for each row execute function public.screen_custom_list_name();
