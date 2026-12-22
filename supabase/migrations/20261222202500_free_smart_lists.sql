-- Both list kinds share enforce_custom_list_creation_cap. Keep private rules and fixed list kinds.
create or replace function public.validate_smart_list()
returns trigger
language plpgsql volatile security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and (old.rules is null) <> (new.rules is null) then
    raise exception using errcode = 'P0001', message = 'smart_list_kind_fixed';
  end if;
  if new.rules is null then
    return new;
  end if;
  if jsonb_typeof(new.rules) <> 'object' or pg_column_size(new.rules) > 4096 then
    raise exception using errcode = 'P0001', message = 'smart_list_rules_invalid';
  end if;
  if new.visibility <> 'private' or new.is_public then
    raise exception using errcode = 'P0001', message = 'smart_list_private_only';
  end if;
  return new;
end;
$$;
