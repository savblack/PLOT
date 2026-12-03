-- Editor-written summaries are private until explicitly approved.
create table public.title_editor_summaries (
  media_type text not null check (media_type in ('movie', 'tv')),
  tmdb_id integer not null check (tmdb_id > 0),
  summary text not null check (char_length(summary) between 200 and 600 and summary !~ '[<>]'),
  word_count integer not null check (word_count between 40 and 70),
  status text not null default 'draft' check (status in ('draft', 'approved')),
  approved_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (media_type, tmdb_id),
  check ((status = 'approved') = (approved_at is not null))
);
alter table public.title_editor_summaries enable row level security;
create policy "title_editor_summaries is server-only" on public.title_editor_summaries for select using (false);
revoke all on public.title_editor_summaries from public, anon, authenticated;

create table public.title_editor_summaries_log (
  id bigint generated always as identity primary key,
  run_id text,
  media_type text not null,
  tmdb_id integer not null,
  action text not null check (action in ('insert', 'update', 'approve', 'unapprove', 'delete')),
  old_summary text,
  new_summary text,
  old_status text,
  new_status text,
  at timestamptz not null default now(),
  source text
);
alter table public.title_editor_summaries_log enable row level security;
create policy "title_editor_summaries_log is server-only" on public.title_editor_summaries_log for select using (false);
revoke all on public.title_editor_summaries_log from public, anon, authenticated;

create function public.log_title_editor_summary_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.title_editor_summaries;
  v_new public.title_editor_summaries;
  v_action text;
begin
  if tg_op <> 'INSERT' then v_old := old; end if;
  if tg_op <> 'DELETE' then v_new := new; end if;
  v_action := case
    when tg_op = 'INSERT' then 'insert'
    when tg_op = 'DELETE' then 'delete'
    when old.status = 'draft' and new.status = 'approved' then 'approve'
    when old.status = 'approved' and new.status = 'draft' then 'unapprove'
    else 'update' end;
  insert into public.title_editor_summaries_log
    (run_id, media_type, tmdb_id, action, old_summary, new_summary, old_status, new_status, source)
  values (nullif(current_setting('plot.summary_run_id', true), ''),
    coalesce(v_new.media_type, v_old.media_type), coalesce(v_new.tmdb_id, v_old.tmdb_id),
    v_action, v_old.summary, v_new.summary, v_old.status, v_new.status,
    coalesce(nullif(current_setting('plot.summary_source', true), ''), 'direct'));
  return coalesce(new, old);
end;
$$;
revoke all on function public.log_title_editor_summary_change() from public, anon, authenticated;
create trigger title_editor_summary_change_log after insert or update or delete on public.title_editor_summaries
for each row execute function public.log_title_editor_summary_change();

create function public.import_title_editor_summaries(p_rows jsonb, p_status text, p_run_id text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb;
  v_summary text;
  v_count integer := 0;
  v_words integer;
begin
  if auth.role() <> 'service_role' then raise exception 'service role required'; end if;
  if jsonb_typeof(p_rows) <> 'array' or p_status not in ('draft', 'approved') or nullif(p_run_id, '') is null then
    raise exception 'invalid import arguments';
  end if;
  perform set_config('plot.summary_run_id', p_run_id, true);
  perform set_config('plot.summary_source', 'seed import', true);
  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_summary := v_row->>'summary';
    v_words := cardinality(regexp_split_to_array(trim(v_summary), '[[:space:]]+'));
    if v_row->>'media_type' not in ('movie', 'tv')
      or (v_row->>'tmdb_id') !~ '^[1-9][0-9]*$'
      or char_length(v_summary) not between 200 and 600
      or v_summary ~ '[<>]' or v_words not between 40 and 70 then
      raise exception 'invalid summary row';
    end if;
    insert into public.title_editor_summaries (media_type, tmdb_id, summary, word_count, status, approved_at, updated_at)
    values (v_row->>'media_type', (v_row->>'tmdb_id')::integer, v_summary, v_words, p_status,
      case when p_status = 'approved' then now() else null end, now())
    on conflict (media_type, tmdb_id) do update set
      summary = excluded.summary, word_count = excluded.word_count, status = excluded.status,
      approved_at = excluded.approved_at, updated_at = now();
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.import_title_editor_summaries(jsonb, text, text) from public, anon, authenticated;
grant execute on function public.import_title_editor_summaries(jsonb, text, text) to service_role;

create function public.get_title_editor_summary(p_media_type text, p_tmdb_id integer)
returns text language sql stable security definer set search_path = '' as $$
  select s.summary from public.title_editor_summaries s
  join public.title_keep_list k on k.media_type = s.media_type and k.tmdb_id = s.tmdb_id
  where s.media_type = p_media_type and s.tmdb_id = p_tmdb_id
    and s.status = 'approved' and k.removed_at is null and not k.is_adult;
$$;
revoke all on function public.get_title_editor_summary(text, integer) from public, anon, authenticated;
grant execute on function public.get_title_editor_summary(text, integer) to service_role;
