# Marketing copy worker

This is the production copy contract for Plot marketing. The weekly runner
is the **Grok CLI** on this Mac when `grok` is on `PATH`
(`marketing-weekly-batch.yml` runs `--copy-runner=grok`). The job uses the
login already stored for this user and does not set an API key. If `grok` is
missing, the workflow falls back to Claude and says so in the log. Codex
remains available. Generation starts at 5:30am Monday Australia/Sydney. Every
post is still dated 9:00am America/New_York. This contract is model-agnostic;
nothing here depends on which CLI is executing it. A validator pass is not the
bar. The copy has to be true, and better than a week that invented reviews,
announced the wrong day, or called a classic a hidden gem.

## Job

1. Pull pending briefs:
   ```bash
   node marketing/copy/pull.mjs
   ```
2. For each entry in `marketing/copy/jobs/manifest.json`, read the brief and
   write one JSON answer to `marketing/copy/jobs/<post_id>.copy.json`.
3. Save the validated answers:
   ```bash
   node marketing/copy/save.mjs
   ```
4. Stop. The next pipeline step renders the cards and publishes. Nobody reviews your copy first, so the checks in step 3 are the only gate.

## What to write

- Social copy for `x`, `instagram`, and `threads`
- `hashtags`
- `alt_text`
- `page_title`
- `page_body`
- `sources`
- `cta_variant`

## Rules

- Plot's primary market is the United States. Social copy, What's On articles,
  card text, alt text, and anything else this job writes are for a US reader:
  US release dates, US streaming services, US references, and US date order
  ("Friday, June 19"). American spelling throughout (color, favorite, theater,
  organize, program, -ize verbs). Do not localize for Australia or the UK, and
  do not name a platform from the payload's UK or AU lists.
- Legal pages are out of scope here. This job does not edit terms, privacy, or
  other legal copy, and those pages are not a spelling model for posts.
- Follow `marketing/copy/WHATSON_GUIDELINES.md` for website-article sourcing,
  structure and post-type guidance.
- Use only the facts supplied in the brief for social copy.
- Every social caption that mentions a trailer or teaser must include the exact
  official YouTube trailer link from the brief's "Trailer link" section. If the
  brief says none is known, do not mention a trailer. Follow the trailer section
  in `marketing/VOICE.md`, including `cta_variant: none`.
- The website article can use the brief's research pack plus live web research.
- Always paraphrase in Plot's voice.
- Never quote reviews verbatim.
- Never copy Wikipedia or synopsis text.
- List every outside source you actually used in `sources`.
- Do not edit any file other than the required `.copy.json` outputs.

## Validator constraints

- `x`: max 280 characters, no URLs except the brief's official YouTube trailer link on trailer-related posts, no hashtags
- `threads`: no URLs except the brief's official YouTube trailer link on trailer-related posts, no hashtags
- `instagram`: no URLs except that same trailer link ("at theplot.tv" in the CTA is fine)
- A caption that mentions a trailer without a known official link is rejected; drop the mention
- `hashtags`: 3 to 5 items, no `#` prefix
- `cta_variant`: one of `track_it`, `whats_on_tonight`, `none`

`page_title` and `page_body` are additionally checked by
`supabase/functions/_shared/articleRules.js`, which rejects em and en dashes,
quoted passages and quoted titles, reception narration ("critics have…",
"according to", "reportedly"), exposed research ("could not verify"), banned
filler and trivia asides, audience scores, British spelling, a TMDB mention, more
than two rating citations, a ratings sentence as the closer, and a Title Case
post-type label at the front of the headline. A `now_streaming`, `watch_tonight`
or `hidden_gem` post is additionally rejected if the body never says where to
watch.

The social captions (`x`, `instagram`, `threads`) and `alt_text` are checked too, for em and
en dashes, British spelling, narrated research, audience scores, and calling a
rental "streaming" when the post's `home_kind` says it is rent or buy, and for
calling a rental platform a "store" or "storefront". People rent in the app they
already have: name the platforms, or say "on digital".

The validator also misses things it cannot see. These are yours:

- Social captions, hashtags, and alt text use only the brief's social-facts JSON. Research-pack names, dates, and platforms stay out of them. A director hashtag is allowed. A cast hashtag is allowed only when that person's name is in the JSON.
- Do not invent reception. No "reviews have", "early buzz", "critics noted", "best in years", or what audiences think. A null ratings block, or a film that is not out, means there is no score and no consensus.
- US dates win. If TMDB's primary date and the US theatrical date disagree, write the US date. Say "today" only when that US date is the publish day. A false hook in the brief is a lead to check, not a sentence to repeat.
- A trending X caption names number one and every other title on the chart. Do not invent why a title moved.
- Name the US services in the payload, including fuboTV and MGM+. Do not add "video on demand" only so the where-to-watch check will pass.
- A hidden gem that won three or more Oscars, or that a US reader already knows as a classic, is the wrong slot. Do not call it a discovery.
- At most three people in a paragraph, and at most three in one sentence. No spoilers. Do not hang the piece on an awards-night anecdote.
- Do not show the research. No "could not confirm", and no claim you did not load a page for: a first trailer, a director who stepped aside, a cancellation, a budget figure.

A person's name and a film title are the same shape to a regex, and only you know what the reader will already have seen.

## Environment

- repo checkout with dependencies installed
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `TMDB_API_KEY`
- `OMDB_API_KEY`
- Grok CLI on this Mac, already signed in (`~/.grok/auth.json`). The workflow does not set an API key.
- Claude Code CLI or Codex CLI only when `grok` is not on PATH for that run

## Updating these rules

This file is maintained by hand. An automated Sunday learning loop used to
rewrite it from the previous week's shipped copy. That loop has been removed
(the workflow, the admin-desk chip, and the `learn:*` commands). Tone now comes
only from this file, `VOICE.md`, `WHATSON_GUIDELINES.md`, and
`supabase/functions/_shared/articleRules.js`. A replacement eval loop is planned
and not built, so a rule here only changes when a person changes it.
