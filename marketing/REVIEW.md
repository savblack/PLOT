# Weekly marketing review — agent runbook

The conversational control room for Plot's weekly marketing, as a runbook **any**
coding agent can follow (Claude Code, Codex, and others).

Article actions match `supabase/functions/_shared/reviewActions.js`.
The Notion review sweep calls it for approve, reject, unapprove, reschedule,
and publish-now. These actions do not re-queue Buffer publication rows.

> Two places, one database. **Notion** What's On Articles
> (`https://app.notion.com/p/3f04f244aec781baaffbc1523b57ecb4`) is where an
> article is approved or edited. Status Review is a draft. Scheduled approves
> it. Canceled rejects it. **Buffer** (`https://publish.buffer.com`) is where a
> caption is edited, moved, or deleted. Linear article cards are off
> (`MARKETING_LINEAR_ENABLED=off`). The old `admin.theplot.tv` desk is gone
> (`docs/ops/retire-admin-review.md`). If the human asks for something you can
> do here, write the database row, and say when it will show up on the Notion
> page. The sweep runs about every five minutes. A second write is a no-op
> when the row already has that status.

You load the week from the database, show the human everything, and apply their
edits/approvals via the Supabase REST API. Everything is $0 and uses the repo's
existing contracts.

> Model-agnostic, like the copy worker (`marketing/copy/AGENT.md`). Nothing here
> depends on which agent you are.

## 0. Setup (do this first)
- Run from the **repo root on `main`** (not a worktree) so `.env` is present.
- `.env` must hold: `SUPABASE_URL` (or `VITE_SUPABASE_URL`), `SUPABASE_SERVICE_ROLE_KEY`
  (or `SUPABASE_SERVICE_KEY`), `BUFFER_API_KEY`, `TMDB_API_KEY`, `RESEND_API_KEY`.
  **Never print secret values.**
- You need **network access** (Supabase + Buffer + TMDB) and permission to run
  `node` and `gh`. Node 20+.
- Talk to the DB with Node + the REST API, e.g.:
  ```bash
  node --env-file=.env -e '
    const u=process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL, k=process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SUPABASE_SERVICE_KEY;
    const h={apikey:k,Authorization:`Bearer ${k}`};
    fetch(`${u}/rest/v1/marketing_posts?...&select=...`,{headers:h}).then(r=>r.json()).then(d=>console.log(JSON.stringify(d,null,2)));
  '
  ```
  For writes add `"Content-Type":"application/json"`, `Prefer:"return=representation"`, `method:"PATCH"`.

### Data model
- `marketing_posts`: `status`, `copy` (jsonb: x, instagram, threads, hashtags, alt_text,
  cta_variant, page_title, page_body[], sources[]), `media`, `scheduled_for`, `payload`,
  `slug`, `post_type`, `topic_key`, `tmdb_refs`.
- `marketing_post_publications`: one row per platform — `platform` (x/instagram/threads),
  `status` (queued→publishing→published/failed/skipped), `permalink`.
- `marketing_settings`: `publishing_paused`. `marketing_subscribers`: newsletter list.
- `marketing_posts.notion_page_id` / `notion_page_url`: the mirrored Notion page,
  once that sweep has created one. Include `notion_page_url` the same way. Null
  means the page does not exist yet.
- Post types by Eastern Time weekday: Monday `trending`, Tuesday `upcoming`
  (then the mid question), Wednesday `watch_tonight`, Thursday a trailer or
  else a countdown (then the mid question), Friday `now_streaming`, Saturday
  `hidden_gem`, Sunday the lead question then `on_this_day`. If Thursday,
  Friday, or Sunday's non-question lead has no candidate, the fill mix runs.
  Fill types are `now_streaming`, `countdown`, `trailer`, and `on_this_day`,
  plus anniversary or spotlight when one qualifies. `question` is text-only.
- Lifecycle: `planned → copy_ready → generated → needs_review → approved → published`.
  `vetoed` = rejected. **Approval here does not gate Buffer.** Social posts are not
  approved in chat. Once copy is saved and the card images exist, `schedule.mjs`
  pushes them into Buffer as dated drafts on their planned day; they send once
  approved in Buffer. Edit them there. Approval here decides whether the **article** goes on theplot.tv once
  `scheduled_for` has passed. That decision stays on the Notion board. Rejecting an article does not change publication rows.
- **Cards before the queue.** Post types with a card template (`upcoming`,
  `trending`, `countdown`, `now_streaming`, `trailer`, `on_this_day`,
  `watch_tonight`, `hidden_gem`) are not pushed while `media` is null or has no
  portrait and landscape file. Those publication rows stay `queued`, the post's
  `error` says the cards are missing, and the daily job renders them before the
  next push. Do not attach a raw TMDB still or the brand image in their place.
  `question` posts are text-only (X and Threads) and have no card. `guide` posts
  are the website article only. This pipeline does not give them a social card.
- A copy file that fails validation does not stop the rest of the week. The
  posts that saved are rendered and queued. The weekly workflow then fails so
  the rejected copy is visible. Rejected posts stay `planned`.
- `marketing_review_events`: append-only audit trail. **After every edit, approve,
  reject, or publish action in §3–§5, POST one row here.** Nothing else logs
  actions taken through you. Skipping it is a permanent blind spot in the trail,
  not a cosmetic gap. `actor` is always `marketing_week_skill`, never a name.
  (Notion writes `notion`; historical rows may use retired actors.)
  ```bash
  node --env-file=.env -e '
    const u=process.env.SUPABASE_URL||process.env.VITE_SUPABASE_URL, k=process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SUPABASE_SERVICE_KEY;
    const h={apikey:k,Authorization:`Bearer ${k}`,"Content-Type":"application/json"};
    fetch(`${u}/rest/v1/marketing_review_events`,{method:"POST",headers:h,
      body:JSON.stringify({actor:"marketing_week_skill",action:"approve",post_id:"<id>",after:{note:"optional"}})});
  '
  ```
  `action` is a free-text verb matching what you did (`edit`, `regenerate`, `reschedule`,
  `approve`, `approve_all`, `reject`, `unapprove`, `publish_now`, `retry`, `pause`, `resume`).
  `post_id` is required for per-post actions, omit it for week-wide ones (`approve_all`,
  `pause`, `resume`).

## 1. Load & summarise the week
Query active posts, grouped by Eastern Time day (`America/New_York`, not the UTC date):
`status=in.(planned,needs_review,copy_ready,generated,approved,vetoed)`,
`select=id,post_type,scheduled_for,status,slug,copy,payload,topic_key,tmdb_refs,marketing_post_publications(platform,status,permalink,error)`,
`order=scheduled_for`.
Give a tight summary: counts (needs review / approved / rejected), then per post the
day, the **why** (decode `topic_key`+`payload`+`tmdb_refs` like `reason()` in
`supabase/functions/_shared/postSummary.js`), status, target platforms, and
`notion_page_url` when the post has them. Lead with what
needs review. Send the human to the Notion page once it exists. Captions stay in Buffer.

## 2. Read the week locally when you need the full copy
One local page with every post's full copy (X / Instagram / Threads / article), its
card images, the "why" + platforms + sources, per-platform publish status, a paused
banner, recent-published history, and the rendered newsletter. Build it if you
need to read all of that in one place:
```bash
node --env-file=.env marketing/preview/week.mjs && open marketing/preview/out/week.html
```
Re-run after edits to refresh. The weekly email points to Notion and Buffer.

**QA scan before approving** — flag (don't silently pass) anything off:
- A card date in the PAST or that contradicts the copy ("Streaming · March 31" on an
  "upcoming this week" card; a countdown "X days" that doesn't match the date).
  Dates a reader sees are US order (June 19, Friday, June 19).
- British spelling (colour, favourite, theatre, organise, programme) or a UK or
  Australian platform or release date. The post is for a US reader.
- An upcoming / now-streaming title that already released — not "new".
- X over 280 chars, a URL in a social caption other than the official YouTube trailer link,
  a caption that mentions a trailer without that link, or an article that narrates its sources (§3).
Surface these with the fix (edit, regenerate, reschedule) rather than approving as-is.

## 3. Edit (conversational) — write to the DB
Follow the contracts: **`marketing/VOICE.md`** (voice + CTAs) and the article rules in
**`marketing/copy/brief.mjs`** (a finished editorial article, NEVER narrate sources).
Enforce **`marketing/copy/schema.mjs`** (re-exported from
`supabase/functions/_shared/copySchema.js`): X ≤280 chars, no hashtags; Threads no hashtags;
Instagram 3–5 hashtags. No URLs in any caption, except that a caption that mentions a trailer
must include the official YouTube trailer link (youtube.com/watch or youtu.be, from the
payload's `trailer_url` or TMDB). Never invent one: if none is known, drop the trailer mention.
Articles stay link-free. Questions are generic and text-only (X + Threads), never
tied to a title. You write the copy yourself (you are the copy worker too — do NOT call
a paid API; see `marketing/copy/AGENT.md`).
- **Article fields** (`page_title`, `page_body`, `cta_variant`): read current `copy`,
  spread, merge changed fields, PATCH `marketing_posts` (never drop other fields).
  Validate with the copy schema before writing, the same way `marketing-notion-sync`
  does. A failed check writes nothing.
- **Social fields** (`x`, `instagram`, `threads`, `hashtags`, `alt_text`): edit these
  in Buffer once the post is scheduled there. A database edit does not update a
  post Buffer already has. If the publication row is still `queued` (not in Buffer
  yet), patching those fields changes what the next push sends. Say which case
  you are in.
- **Edit copy shape**: `page_body` is an array of paragraphs. For a **guide** post
  with `copy.inline_titles === true`, that array is a strict 1:1 shape the renderer
  depends on — `page_body[0]` is the intro, `page_body[1..tmdb_refs.length]` is exactly
  one paragraph per `tmdb_refs` entry in order (its image renders next to that
  paragraph), and the last entry is the close. Editing text within a paragraph is fine;
  splitting, merging, adding, or removing one breaks the alignment. The renderer
  re-checks the length before trusting the flag, so a mismatch just falls back to the
  old end-of-article poster grid rather than showing misaligned images — but the
  per-title layout is lost for that post until regenerated.
- **Comparison table**: put it in its own paragraph, with a blank line before and
  after. GitHub-style markdown is the one to use in `/copy`:

  ```
  | Stay | Export | Switch |
  | --- | --- | --- |
  | Keep the diary | Download a file | Move the account |
  ```

  One row per line, including the `| --- |` separator. Do not wrap the table in a
  code fence, and do not leave a cell blank. A blank cell and a row break look the
  same once the lines have been flattened, and the page will show the pipes as
  text. A table that was already saved as one line of pipes still renders when
  every row has the same number of cells. If it does not, paste it again with
  the line breaks kept. Cells are plain text. Bold, links, and images in a markdown cell are not
  rendered. An HTML `<table>` in that same paragraph also works, if you need a
  cell to span columns or a `<strong>`. Allowed tags are `table`, `thead`,
  `tbody`, `tfoot`, `tr`, `th`, `td`, `caption`, `br`, `strong`, and `em`.
  `colspan`, `rowspan`, and `scope` are kept. Anything else is stripped, and a
  table that is not actually a table is shown as text. The article still needs
  at least three paragraphs. The table counts as one. No em or en dashes in the
  cells. The same rules as the rest of the article apply.
- **No hero image**: leave `hero_image` empty and do not attach a landscape still.
  The article is text-led. There is no image frame on the page, and the feed row
  does not keep an empty picture box. A post that still has a landscape file in
  `media` uses that file, which is how the trending chart keeps its card. Link
  previews fall back to the brand image when nothing else is there.
- **Regenerate**: rewrite the copy fresh per the contract and save (all fields).
  This does not edit or delete a post already sitting in Buffer.
- **Reschedule**: set `scheduled_for` to 9:00am Eastern on that calendar day.
  October 12, 2026 is `2026-10-12T13:00:00.000Z` (daylight time). January 15,
  2026 is `2026-01-15T14:00:00.000Z` (standard time). Do not write noon UTC.
  The Eastern day is the day the title and the article URL use. A Notion or
  Notion reschedule comment does this for you.
- **Bulk-edit in a spreadsheet** (best for many at once):
  `node --env-file=.env marketing/preview/copy-export.mjs && open marketing/preview/out/copy.csv`
  → edit the copy columns → `node --env-file=.env marketing/preview/copy-import.mjs --dry`
  to preview, then without `--dry` to apply. Keys by id, PATCHes only changed fields.
  Article columns are the ones to apply. Social columns only change what a later
  push sends, and only while that publication row is still `queued`. They do not
  update a post Buffer already has.
- **Log it**: one `marketing_review_events` row per post touched (§0), `action` = `edit`
  or `regenerate` or `reschedule`. For the bulk-spreadsheet path, one row per post is
  still preferred, but a single row summarizing the whole batch (`after` listing the ids)
  is acceptable if you edited many at once.

## 4. Approve / reject (article status only)
Touch `marketing_posts.status` and nothing else. Do not update
`marketing_post_publications`. Do not re-queue `skipped` or `failed` rows.
Do not set `queued` rows to `skipped`. Those side effects belonged to the old
desk and do not match the Notion review.

- **Approve**: `status='approved'`. The article goes on theplot.tv once its day
  arrives. Social posts are unaffected. Tell the human that.
- **Approve the week**, only if the human asks for every remaining article at
  once: every `needs_review` row that has a slug → `approved`. Still do not
  touch publication rows. Question posts have no article. Leave them. Prefer
  the human doing this on the Notion board, one card at a time, unless they
  asked you to write the rows. Once the Notion page exists, that board is the
  other place to do it one article at a time.
- **Reject**: `status='vetoed'`. The article stays off theplot.tv. Captions
  already in Buffer are drafts there and send only if approved in Buffer;
  captions still `queued` in the database will be pushed as drafts too. Do not
  skip the rows yourself.
- **Unapprove / restore**: `status='needs_review'`. Do not touch publication rows.
- **Log it**: one `marketing_review_events` row per action (§0). `action` is
  `approve`, `approve_all` (no `post_id`; put the affected ids in `after`),
  `reject`, or `unapprove`.

## 5. Publish
**Nothing here sends.** Social posts are pushed into Buffer once their copy and
cards are ready, with no chat approval, and Buffer sends them. A card post
with no rendered images stays `queued` until the daily render retry fills them.
Do not schedule one by hand with a TMDB backdrop. Approval governs the
**website article** only: an approved post appears on `/whats-on` once its
`scheduled_for` has passed. Articles still go through the Notion board.
- **To change or drop a social post**: do it in Buffer, on the post. Nothing
  needs to be told. The daily reconcile run reads the change back.
- **Article live now**: set it `approved` and `scheduled_for=now()`. No dispatch
  needed. `/whats-on` reads the row directly. Do not re-queue publication rows.
  Moving the caption earlier is a drag in Buffer, not a database write.
- **Retry a failed Buffer push** is a separate request, not part of approve or
  reject. Only do it when the human asks. Set that post's `failed` publication
  rows back to `queued` (clear `error`), then
  `gh workflow run marketing-publish.yml --repo savblack/PLOT -f retry_failed=true`.
  Do **not** re-queue `canceled` rows: those are posts deleted in Buffer, and
  re-queueing pushes back the thing that was removed. Do **not** re-queue rows
  as a side effect of approving.
- **Pause / Resume all**: PATCH `marketing_settings` (id=1) `publishing_paused = true/false`.
  This stops posts **entering** Buffer's queue. Anything already scheduled there
  is unaffected and must be removed in Buffer.
Buffer gotcha (handled in `marketing/publish/buffer.mjs`): Instagram needs
`metadata.instagram = { type: post, shouldShareToFeed: true }`; X copy must have no URL except
the official YouTube trailer link on a post that mentions a trailer.
After a run, verify each post's `marketing_post_publications.status`/`permalink`.
- **Log it**: one `marketing_review_events` row (§0). `action` is `publish_now`, `retry`,
  `pause`, or `resume` (the last two take no `post_id`).

## Notion review

The private What's On review database has one page per website article. Change
Status to Scheduled to approve, Review to unapprove, or Canceled to reject.
Published is set by the sweep when the approved article day arrives. Change
Scheduled to move the day. `/copy` comments edit the article using `title:`,
`body:`, or `cta:`; `/publish-now`, `/regenerate`, `/pause`, `/resume`,
`/generate`, and `/help` are also available. Captions remain in Buffer.

`marketing-notion-mirror` runs once a day, at 20:41 UTC (07:41 in Sydney). It
creates missing pages, applies a Status or date edit, applies slash
comments, then rewrites the page from the row. `marketing-notion-sync` can wake
that comparison for one page as soon as Notion's webhook arrives, so most edits apply
at once. The daily sweep is what makes a missed webhook harmless for Status and the
date, but a missed one can wait up to a day. Notion does not send the previous property value, so
the sweep stores `notion_observed_status` and `notion_observed_date` and treats
a difference as the only decision. That is the polling stand-in for Linear's
`updatedFrom.stateId`.

How to act, once the database exists:

- Set Status to Scheduled to approve, Review to send it back, Canceled to reject.
  Published is not a command. The sweep sets that when the article's day has arrived.
- Change the Scheduled date to move the day. Same write as a `/reschedule YYYY-MM-DD`
  comment.
- The page does not list slash commands. They still work as comments, including
  `/copy`. Comment `/copy` with `title:`, `body:`, or `cta:` to edit the article.
  Same parser and validators as Linear (`reviewCommands.js`, `copySchema.js`).
  A failed check writes nothing.
- `/publish-now`, `/unapprove`, `/regenerate`, `/pause`, `/resume`, `/generate`,
  and `/help` are the same comments as on a Linear card.
- Approving sets `status` only. It does not touch `marketing_post_publications`
  or Buffer.
- The next sweep after this change rewrites existing pages. The body fingerprint
  now includes a shape mark the stored hash does not have, so Name and the body
  are painted again even when the article text is unchanged. That rewrite is
  not a status change and it is not a human edit. Status and Scheduled still
  count only when they differ from `notion_observed_status` and
  `notion_observed_date`.

Guards, same as Linear:

- A Status change counts only when the page differs from the status the sweep last wrote.
- If the row already has the target status, the sweep does not write it again.
- A Status edit does not walk `published` or `partially_published` backwards.
  A `/unapprove` comment still can.
- Replies start with the bot marker and are not parsed as commands.

`MARKETING_LINEAR_ENABLED=off` is set in production. New article cards are not
filed in Linear. The Monday website-refresh workflow was retired on 2026-10-13.
`/pause`, `/resume`, `/generate`, and `/help` still run if someone comments on
an old Linear card. Notion is the board to use.

Chat still writes rows with actor `marketing_week_skill`. You do not comment on
the Notion page unless the human is looking at it and asked you to. The mirror
picks the row up.

### Turn Notion on

Do this by hand. Merging the migration schedules the cron. The function answers
200 and writes nothing until the secrets exist. Do not deploy from this runbook
unless the human asked, and do not run the setup script against a live workspace
unless they asked for the database to be created.

1. Create a Notion internal integration and copy its token. Share the parent
   page with that integration.
2. Parent page. Savannah's Growth page, under 01 · Plot. Page id
   `3ed4f244-aec7-818c-8c18-c3f1228a4525`. Put that id in `NOTION_PARENT_PAGE_ID`.
   The script has no built-in parent.
3. Dry-run the schema, then create the database:

   ```bash
   DRY_RUN=1 node --env-file=.env marketing/setup/notion-review-db.mjs
   node --env-file=.env marketing/setup/notion-review-db.mjs
   ```

   The script prints the database id. It does not create article pages.

4. Supabase edge secrets, not GitHub:
   - `NOTION_TOKEN`, or `NOTION_API_KEY`
   - `NOTION_MARKETING_DATABASE_ID`, the id the script printed
   - Optional `NOTION_WEBHOOK_SECRET`. Subscribe the webhook at
     `<SUPABASE_URL>/functions/v1/marketing-notion-sync` for page property
     updates, page content updates, and comments. The first delivery is an
     unsigned `{ "verification_token": "..." }`. Paste that token into the
     secret. Until then event deliveries are refused and the cron still applies edits.
   - `/generate` and `/regenerate` reuse `GH_DISPATCH_TOKEN_CONTENT`
     (fallback `GH_DISPATCH_TOKEN`) and `GH_REPO`.

5. Dry-run the sweep before the first real tick:

   ```bash
   curl -sX POST "$SUPABASE_URL/functions/v1/marketing-notion-mirror" \
     -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
     -H 'Content-Type: application/json' -d '{"dry_run": true}'
   ```

   Read `would_create`. Real sweeps create at most 15 pages each, newest
   `scheduled_for` first.

6. Production already points `NOTION_MARKETING_DATABASE_ID` at
   `3f04f244-aec7-81ba-affb-c1523b57ecb4` and has `MARKETING_LINEAR_ENABLED`
   set to `off`. Do not create a second database. A sweep creates at most 15
   pages, newest day first. Question posts have no page.
   The retired Linear mirror and webhook are removed by
   `20261017120000_private_notion_intake_and_retire_linear.sql`.

What is not the same as Linear:

- The Monday website-refresh PR workflow was retired on 2026-10-13. Notion does not merge pull requests.
- Comments on a page whose day was more than 21 days ago apply when the webhook
  fires, or if someone also edits the page. Status and the date are read every
  tick for every page in the database.
- Editing a comment the sweep already handled does not run it again.
- Typing in the page body, or in the Social copy property, is overwritten on
  the next refresh. `/copy` is the edit path.
- The first sweeps fill the board 15 pages at a time. Linear used to open a
  card for every eligible row in one pass.

## 6. Newsletter
Preview it locally:
```bash
DRY_RUN=1 node --env-file=.env marketing/newsletter/send-digest.mjs
```
Edit subject or content on request (the script is
`marketing/newsletter/send-digest.mjs`). **To send** (CONFIRM first: this emails
all `active` subscribers): `node --env-file=.env marketing/newsletter/send-digest.mjs`.

## Safety
- **Confirm before a newsletter send.** That email is public. Do not hold a
  social post for a chat approval. The pipeline queues it once copy and cards
  are ready, and the edit happens in Buffer. Editing or approving an article in
  the database is reversible. Changing a caption that is already in Buffer is
  not something this runbook can undo, because it cannot see Buffer's editor.
- **$0 only**: never use a paid API. You write copy yourself per the contract.
- Verify state with a read before and after each write. Report exactly what changed,
  plus Notion links when the post has them. Article status
  shows up on each board on the next mirror sweep.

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
  `Plot urgent:`), each day until the sitemap is clean. It opens no GitHub issue. A run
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
