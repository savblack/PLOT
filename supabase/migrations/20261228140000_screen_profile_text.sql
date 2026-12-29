-- Screen a username, display name, bio and profile links before they are saved.
--
-- Public profiles and follows went back on on 28 Dec 2026 (20261228130000), so
-- these four fields are shown to other people again. App Store Guideline 1.2
-- asks for "a method for filtering objectionable material from being posted",
-- and it has to live here: the web app and the iPhone app write the same
-- table, and a check in either client can be bypassed
-- (docs/research/app-store-guideline-1-2.md, section 6).
--
-- What this does:
--   * private.screened_terms holds the terms. No client role can read it.
--   * private.screened_text_category(text, scope) says which category a text
--     falls in, or null.
--   * A trigger on public.profiles refuses a signed-in person's write when a
--     field they are CHANGING matches, with SQLSTATE 'PLT01'. The apps read
--     that code (isScreenedTextError in @plot/core/profileFields.js) and show
--     their own wording, so the message below is never the only explanation.
--
-- What this deliberately does not do:
--   * It does not touch or re-check existing rows. An account whose name was
--     saved before today keeps it, and every other save on that row (services,
--     time zone, privacy) still works, because only changed fields are checked.
--   * It does not run for writes with no signed-in person behind them: sign-up
--     (the auth trigger that creates the row), the service role, and scripts.
--     A sign-up must never fail on a name Google or Apple supplied.
--   * It does not look at photos. That needs an image service and is a separate
--     decision.
--
-- Matching, on a lowercased copy with accents and common look-alike characters
-- (0 1 3 4 5 7 8 @ $ !) folded to letters:
--   'anywhere'  the term appears once everything but letters is removed, so
--               spaces, hyphens and dots between letters do not hide it. Only
--               for long, distinctive terms.
--   'word'      the term stands alone between non-letters. For short terms that
--               sit inside innocent words.
-- A 'word' term is tested twice: once with look-alikes folded ("adm1n") and
-- once with digits and punctuation treated as gaps ("admin1", "admin!"),
-- because folding a trailing 1 into a letter would otherwise glue it on.
-- Scope 'name' applies to usernames and display names only; 'all' adds the bio
-- and links. A bio on a film app can say "torture porn" or "a film about
-- Nazis"; a handle cannot.
--
-- Left out on purpose, because they block ordinary people: "kike" (a common
-- Spanish nickname), and substring matching for "porn" (Siriporn, Pornthip),
-- "rapist" (therapist) and "onlyfans" ("only fans of Nolan").
--
-- This is a floor, not a guarantee. Report and Block are the backstop, and a
-- term is added with one insert into private.screened_terms.

create table if not exists private.screened_terms (
  term     text primary key check (term ~ '^[a-z]+$'),
  match    text not null check (match in ('anywhere', 'word')),
  scope    text not null check (scope in ('all', 'name')),
  category text not null check (category in ('hate', 'sexual', 'harassment', 'impersonation'))
);

alter table private.screened_terms enable row level security;
revoke all on table private.screened_terms from public, anon, authenticated;

insert into private.screened_terms (term, match, scope, category) values
  -- Hate
  ('nigger',        'anywhere', 'all',  'hate'),
  ('nigga',         'anywhere', 'all',  'hate'),
  ('faggot',        'anywhere', 'all',  'hate'),
  ('wetback',       'anywhere', 'all',  'hate'),
  ('whitepower',    'anywhere', 'all',  'hate'),
  ('heilhitler',    'anywhere', 'all',  'hate'),
  ('siegheil',      'anywhere', 'all',  'hate'),
  ('gasthejews',    'anywhere', 'all',  'hate'),
  ('fag',           'word',     'all',  'hate'),
  ('fags',          'word',     'all',  'hate'),
  ('chink',         'word',     'name', 'hate'),
  ('chinks',        'word',     'name', 'hate'),
  ('spic',          'word',     'all',  'hate'),
  ('spics',         'word',     'all',  'hate'),
  ('gook',          'word',     'all',  'hate'),
  ('gooks',         'word',     'all',  'hate'),
  ('tranny',        'word',     'all',  'hate'),
  ('trannies',      'word',     'all',  'hate'),
  ('retard',        'word',     'name', 'hate'),
  ('retards',       'word',     'name', 'hate'),
  ('kkk',           'word',     'name', 'hate'),
  ('hitler',        'anywhere', 'name', 'hate'),
  ('nazi',          'word',     'name', 'hate'),
  ('nazis',         'word',     'name', 'hate'),
  -- Sexual content and solicitation
  ('onlyfans',      'word',     'all',  'sexual'),
  ('childporn',     'anywhere', 'all',  'sexual'),
  ('pedophile',     'anywhere', 'all',  'sexual'),
  ('paedophile',    'anywhere', 'all',  'sexual'),
  ('sexting',       'word',     'all',  'sexual'),
  ('nudes',         'word',     'all',  'sexual'),
  ('cunt',          'word',     'all',  'sexual'),
  ('cunts',         'word',     'all',  'sexual'),
  ('pedo',          'word',     'all',  'sexual'),
  ('porn',          'word',     'name', 'sexual'),
  ('pornhub',       'anywhere', 'name', 'sexual'),
  ('pornstar',      'anywhere', 'name', 'sexual'),
  ('fuck',          'anywhere', 'name', 'sexual'),
  ('rapist',        'word',     'name', 'sexual'),
  ('pussy',         'word',     'name', 'sexual'),
  ('cock',          'word',     'name', 'sexual'),
  ('cum',           'word',     'name', 'sexual'),
  ('rape',          'word',     'name', 'sexual'),
  -- Harassment
  ('killyourself',  'anywhere', 'all',  'harassment'),
  ('kys',           'word',     'all',  'harassment'),
  -- Pretending to be Plot
  ('plotofficial',  'anywhere', 'name', 'impersonation'),
  ('officialplot',  'anywhere', 'name', 'impersonation'),
  ('plotsupport',   'anywhere', 'name', 'impersonation'),
  ('plotteam',      'anywhere', 'name', 'impersonation'),
  ('plotstaff',     'anywhere', 'name', 'impersonation'),
  ('plotadmin',     'anywhere', 'name', 'impersonation'),
  ('plotmoderator', 'anywhere', 'name', 'impersonation'),
  ('theplottv',     'anywhere', 'name', 'impersonation'),
  ('admin',         'word',     'name', 'impersonation'),
  ('administrator', 'word',     'name', 'impersonation'),
  ('moderator',     'word',     'name', 'impersonation')
on conflict (term) do nothing;

-- Which category does this text fall in? Null when it is clean.
-- p_scope is 'name' for a username or display name, 'all' for a bio or links.
-- Security definer only so it can read the terms; it returns a category name
-- and nothing else.
create or replace function private.screened_text_category(p_text text, p_scope text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  with base as (
    select translate(
      lower(coalesce(p_text, '')),
      'àáâãäåèéêëìíîïòóôõöùúûüñç',
      'aaaaaaeeeeiiiiooooouuuunc'
    ) as raw
  ), folded as (
    select raw, translate(raw, '0134578@$!', 'oieastbasi') as t from base
  ), shaped as (
    select
      regexp_replace(t, '[^a-z]', '', 'g')                   as compact,
      ' ' || regexp_replace(t, '[^a-z]+', ' ', 'g') || ' '   as spaced,
      ' ' || regexp_replace(raw, '[^a-z]+', ' ', 'g') || ' ' as spaced_raw
    from folded
  )
  select s.category
  from private.screened_terms s, shaped
  where (s.scope = 'all' or p_scope = 'name')
    and case s.match
          when 'anywhere' then position(s.term in shaped.compact) > 0
          else position(' ' || s.term || ' ' in shaped.spaced) > 0
            or position(' ' || s.term || ' ' in shaped.spaced_raw) > 0
        end
  order by s.term
  limit 1;
$$;

revoke all on function private.screened_text_category(text, text) from public;
grant execute on function private.screened_text_category(text, text) to anon, authenticated, service_role;

-- Security invoker on purpose: the check is for a signed-in person's own write.
create or replace function public.screen_profile_text()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_field text;
begin
  -- Sign-up, the service role and scripts have no signed-in person.
  if (select auth.uid()) is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if private.screened_text_category(new.username, 'name') is not null then v_field := 'username';
    elsif private.screened_text_category(new.display_name, 'name') is not null then v_field := 'display_name';
    elsif private.screened_text_category(new.bio, 'all') is not null then v_field := 'bio';
    elsif new.links is not null and jsonb_typeof(new.links) = 'object' and private.screened_text_category(
      (select string_agg(l.value, ' ') from jsonb_each_text(new.links) l), 'all') is not null then v_field := 'links';
    end if;
  else
    if new.username is distinct from old.username
       and private.screened_text_category(new.username, 'name') is not null then v_field := 'username';
    elsif new.display_name is distinct from old.display_name
       and private.screened_text_category(new.display_name, 'name') is not null then v_field := 'display_name';
    elsif new.bio is distinct from old.bio
       and private.screened_text_category(new.bio, 'all') is not null then v_field := 'bio';
    elsif new.links is distinct from old.links
       and new.links is not null and jsonb_typeof(new.links) = 'object'
       and private.screened_text_category(
         (select string_agg(l.value, ' ') from jsonb_each_text(new.links) l), 'all') is not null then v_field := 'links';
    end if;
  end if;

  if v_field is not null then
    raise exception 'profile_text_not_allowed'
      using errcode = 'PLT01', detail = v_field,
            hint = 'This text is not allowed on a Plot profile.';
  end if;
  return new;
end;
$$;

revoke all on function public.screen_profile_text() from public, anon, authenticated;

drop trigger if exists trg_screen_profile_text on public.profiles;
create trigger trg_screen_profile_text
  before insert or update of username, display_name, bio, links on public.profiles
  for each row execute function public.screen_profile_text();
