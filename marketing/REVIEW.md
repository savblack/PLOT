# What marketing publishes by itself, and how to stop something

Nothing in Plot's marketing waits for a person. Savannah decided this on
2026-12-22: "all marketing to go live without review or approval". This page
says what goes out, what checks it first, and how to pull one thing or pause
everything. Any coding agent can follow it (Claude Code, Codex, and others).

The one exception is the newsletter **email** to subscribers. That still needs
Savannah's yes before a send. See "Newsletter email" below.

## What goes out, and when

| What | Where it appears | When |
| --- | --- | --- |
| Articles | `theplot.tv/whats-on` | On the article's planned day. The Monday batch writes the week ahead. |
| Social posts (X, Instagram, Threads) | Sent by Buffer | On the post's planned US Eastern day, at the hour Buffer picks for that channel. |
| "The Week" letter | `theplot.tv/whats-on`, This week section | Each Monday, as soon as the issue passes its checks. |
| The trending chart | `theplot.tv/whats-on/chart` | Refreshed every Sunday evening Eastern. |

Every Monday morning Sydney time, the weekly report email lists what went out,
with links and numbers, and anything a check dropped
(`docs/ops/gtm-automations.md`, section 13).

## What checks a piece before it goes out

These run by themselves. A piece that fails one is **dropped, not sent to a
person**. The weekly report counts it under "Dropped by a quality check", with
the reason.

- **The copy contract** (`marketing/copy/save.mjs`, rules in
  `supabase/functions/_shared/copySchema.js` and `articleRules.js`): X at most
  280 characters, no links except an official YouTube trailer link, no em
  dashes, no British spelling, no day claim the post's own date contradicts,
  and the article rules. Rejected copy never reaches the database as copy. The
  post stays `planned`, the reason is saved on the row, and it is not published.
  `node marketing/copy/check.mjs` runs the same checks without saving.
- **Branded cards, or nothing** (`marketing/lib/pipelineGate.mjs`): a social
  post is not pushed to Buffer until both card images exist. The pipeline will
  not queue a post on a raw TMDB still. A post whose cards fail to render is
  `failed` and is retried on the next run.
- **Trailer and image guards** (`marketing/publish/guards.mjs`): a caption that
  mentions a trailer must carry the official link, and every image must be one
  of ours.
- **A missed day is skipped.** A post whose time has already passed is never
  sent late.
- **Adult titles** never get an indexable page. See "Adult content" below.
- **"The Week"** has its own checks in `marketing/newsletter/render-issue.mjs`.

An article is published when its row is `approved`. The render step sets that
itself once the copy has passed and the cards exist
(`nextStatus` in `marketing/lib/pipelineGate.mjs`). `marketing-feed` shows a
row that is `approved`, `published` or `partially_published` once
`scheduled_for` has passed.

Rows still at `needs_review` are from before 2026-12-22, when each article
needed approving. They stay unpublished. Nothing writes that status any more.

## Pull one thing

Savannah can ask any agent for these in plain words ("take the Dune article
down"). Agents: run from the repo root on `main` so `.env` is present, never
print a secret, read the row before and after, and add one row to
`marketing_review_events` (`actor: "marketing_week_skill"`, `action`, `post_id`).

- **One social post, not sent yet.** Delete it in Buffer
  (`https://publish.buffer.com`). Buffer holds about the next four days. The
  daily job notices and records it as canceled. To change the words instead,
  edit it in Buffer.
- **One social post, already sent.** Delete it on X, Instagram or Threads
  itself. Nothing here can unsend a post.
- **One article.** Set its row to `vetoed`. It leaves What's On when the page
  cache next refreshes.

  ```bash
  node --env-file=.env -e '
    const u=process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL, k=process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SUPABASE_SERVICE_KEY;
    const h={apikey:k,Authorization:`Bearer ${k}`,"Content-Type":"application/json",Prefer:"return=representation"};
    fetch(`${u}/rest/v1/marketing_posts?slug=eq.<slug>`,{method:"PATCH",headers:h,body:JSON.stringify({status:"vetoed"})}).then(r=>r.json()).then(d=>console.log(d.map(p=>[p.id,p.status])));
  '
  ```

  Vetoing an article does not touch its social posts. Delete those in Buffer.
- **Put an article back.** Set the row to `approved`.
- **Fix a typo in an article.** Read `copy`, change `page_title` or
  `page_body`, and PATCH the whole `copy` object back. Never drop its other
  fields. `page_body` is an array of paragraphs; keep the same number.
- **One issue of "The Week".** `node --env-file=.env marketing/newsletter/publish-issue.mjs <issue> --correct`
  replaces a live issue with a corrected file. To take it down, veto its row
  as above.

## Pause everything

- **Social posts.** Either switch stops new posts entering Buffer:
  - `marketing_settings.publishing_paused = true` (row `id=1`), or
  - the GitHub repository variable `BUFFER_PUSH_ENABLED` set to `0`
    (Settings, Secrets and variables, Actions, Variables).

  Posts already in Buffer still send. Delete those in Buffer, or pause the
  queue in Buffer's own settings.
- **Articles and the week's writing.** Switch off the weekly batch workflow
  (`marketing-weekly-batch.yml`) in GitHub: Actions, pick the workflow, the
  "..." menu, Disable workflow. No new week is written. Articles already written for the coming
  days are still `approved`: veto those rows too if they must not appear.
- **"The Week".** `write-issue.mjs --no-publish` keeps an issue as a file.

To start again, undo the same switch. Nothing needs re-approving.

`BUFFER_PUSH_AS_DRAFT=1` (repository variable) is a softer brake: posts land in
Buffer as drafts and send only when approved there. Unset or `0` means
scheduled, which is the normal state.

**State on 2026-12-22:** `BUFFER_PUSH_ENABLED` is `0` and has been since
2 December, so the pipeline is not pushing social posts into Buffer. Articles
are unaffected. Setting it to `1` (or deleting it) starts the automatic social
posts.

## Newsletter email

"The Week" appears on What's On by itself. The email version to subscribers
does not: it is a Brevo campaign made by hand from the approved issue
(`marketing/newsletter/brevo/README.md`), and it is not sent without Savannah's
yes. `marketing/newsletter/send-digest.mjs` (the older digest) is the same:
`DRY_RUN=1` to preview, and **confirm before a send**, because it emails every
active subscriber.

## Safety

- Confirm before a newsletter send. Do not hold anything else for approval.
- $0 only: never use a paid API for copy (`marketing/copy/AGENT.md`).
- TMDB ids are never guessed or hardcoded.

## Adult content

Adult titles never get indexable pages and never appear in sitemaps. The rule is
**data-driven. Words in a title never flag a page** ("Zack and Miri Make a Porno",
"Naked", "Naked and Afraid" and "Teenage Sex and Death at Camp Miasma" are mainstream
and stay indexable). A title is flagged when, in this order:

1. **TMDB `adult=true`.** Always hides. Not overridable.
2. **Allow list** (`ADULT_ALLOW_ENTRIES`): a human decided it is mainstream. Indexable.
3. **Review list** (`ADULT_REVIEW_ENTRIES`): unsure. Hidden until Savannah decides.
4. **Deny list** (`ADULT_DENY_ENTRIES`): a human judged it adult or explicit. Hidden.
5. **Explicit TMDB keyword** (`ADULT_KEYWORDS`: `hentai`, `animated porn`, `softcore`,
   `pink film`, `ecchi`). TMDB keywords are read at render time. Broad keywords such as
   "erotic thriller", "pornography", "prostitute" and "bdsm" tag many mainstream films
   and are deliberately not used.

All three lists are in `supabase/functions/_shared/adultTitles.js`. Keys are
`movie:<tmdb_id>` or `tv:<tmdb_id>`, each with a comment (title, why, date, who decided).
**Savannah's hand-check decisions go in these lists so they stick.** A title that a
keyword wrongly catches goes on the allow list; a title the rules miss goes on the deny list.

How a title is judged (the 4 Dec 2026 review): TMDB adult flag, genres, TMDB keywords,
US/JP certification (NC-17/X/R18+), overview, and whether it is a mainstream release
(popularity, votes, studio or network). Adult or explicit erotica is hidden. Mainstream
titles with sexual themes or titles stay indexable. Unsure goes on the review list.
Japanese ecchi/hentai anime, erotic films and porn-industry titles lean towards hidden.

What happens to a flagged title:

- The page still renders at 200 (anyone with the URL can see it), but the response
  includes `<meta name="robots" content="noindex,follow">` and an `X-Robots-Tag:
  noindex, follow` header. Search engines will drop the page from their index.
- It is left out of the sitemap: TMDB feed items with `adult === true` are skipped in
  `buildTitlesSitemap()`, `renderTitlesSitemap()` drops deny/review/adult titles, and the
  stored sitemap is also filtered when served (`stripAdultFromSitemapXml()`), so a list
  change drops URLs on deploy without waiting for the daily refresh. That serve-time
  filter only sees the lists (sitemap rows carry no keywords); the keyword rule is
  enforced at render time and by the daily live check below.

### When someone reports a title, or a mainstream title is hidden by mistake

1. Add the key to the right list in `supabase/functions/_shared/adultTitles.js` (deny to
   hide, allow to unhide) with a comment: why, date, who checked. Remove it from the list
   it was on before (the tests fail if a key is in both allow and deny/review).
2. Run `pnpm run title-renderer` (regenerates the Cloudflare renderer) and
   `node scripts/adult-title-health.mjs --offline`.
3. Bump `TITLE_CACHE_VERSION` in `apps/website/functions/_lib/title.js` and merge to
   `main`. The Supabase function and Cloudflare renderer both pick up the lists on
   deploy. A zone purge by URL does not clear the stored sitemap; bump
   `SITEMAP_CACHE_VERSION` in `apps/website/functions/_lib/sitemap.js` too when a sitemap
   change must apply immediately.

Savannah confirms borderline cases by hand; Jacob maintains the lists.

### Automated checks

- **CI unit tests** (`scripts/tests/adultTitles.test.mjs`, `titleSitemap.test.mjs`,
  `title.test.js`): the rule order, every keyword, the allow/deny/review lists, Savannah's
  24 confirmed titles stay hidden, the mainstream titles she named stay indexable, and
  title words alone never flag a page.
- **`pnpm run title-renderer -- --check`**: ensures the Cloudflare-side renderer stays in
  sync with the Supabase source (including the inlined `adultTitles.js`).
- **Scheduled live health check** (`.github/workflows/adult-title-health.yml`): daily,
  fetches the production sitemap, looks up every title in TMDB (adult flag and
  keywords), and fails if any flagged title is in the sitemap, then samples flagged pages
  for noindex. When it finds one it sends the urgent email (subject starts
  `Plot Update:`), each day until the sitemap is clean. It opens no GitHub issue. A run
  that could not read the sitemap or reach TMDB ends as `unreadable`: the run goes red
  and shows in the weekly report, but it sends nothing, because it saw nothing. Cloudflare challenges GitHub's runners, so the check retries and then
  reads the same sitemap from the `title-page` function. (From 4 to 13 Dec 2026 every
  run was refused with a 403 and reported as adult titles found, #1868.)

  **When it finds a title, look before editing a list.** The sitemap should hold
  keep-list titles only. A flagged title that is not on the keep-list is there because
  the stored sitemap (`title_sitemap_cache`) is out of date, and a list edit hides the
  symptom. The stored copy is rebuilt daily by the pg_cron job `title-sitemap-refresh`;
  with Savannah's yes, `select public.run_title_sitemap_refresh();` in the production
  SQL editor rebuilds it now. `select url_count, generated_at from
  public.title_sitemap_cache;` shows whether it worked. The public copy then follows
  within a day (the Pages cache), or at once if `SITEMAP_CACHE_VERSION` is bumped
  after the rebuild. A flagged title that is on the keep-list goes on the deny list
  (or the allow list if the keyword caught a mainstream title), as above.
- **Offline health check** (`node scripts/adult-title-health.mjs --offline`): runs
  without network, asserts deny/review entries and TMDB-keyword fixtures render noindex,
  that title words alone do not, that allow-listed titles stay indexable, and that
  deny/review entries are absent from a rendered sitemap. It runs in CI as part of
  `pnpm run test:unit`.

New catalog or ingest code that makes a title indexable must call `adultTitleReason()`
(pass TMDB `adult` and `tmdbKeywordNames(data)`) before allowing indexing.
