# News on Home

Headlines about movies and TV on Home, on web and iPhone. Each post is a
publication's own headline, its name, and a link to its article, shown with
Plot's own artwork for the title the story is about. Decided with Savannah on
2026-12-28. This is the record later work builds from.

**It is on** (Savannah, 2026-12-29). `NEWS_ENABLED` in
`packages/core/features.js` is the one line that takes the shelf off both
apps again; the daily job keeps collecting either way.

**The rule above all the others** (Savannah, 2026-12-29): a story must never
sit on the wrong title. When there is any doubt, the story is left out for
that day and only the confident ones are shown.

## Decisions

| # | Decision |
|---|---|
| 1 | A post shows the publication's headline unedited, its name, and a link straight to its article. |
| 2 | Nothing else of the publication's is kept or shown: not the feed's description, not the article, not an image. Only the public RSS feed is read. The article page is never fetched. |
| 3 | The picture and the line under the headline are Plot's, from TMDB, for the title the story is about. |
| 4 | A headline with no confident title match is not shown. No post beats a post with the wrong poster. |
| 5 | A block is not worked around. A feed that redirects (a paid gate for automated readers) is skipped. |
| 6 | A publication that asks to be removed is removed the same day (below). |
| 7 | No paid news service. No AI summary of a publication's reporting without that publication's permission or a feed that allows it. Confirmed 2026-12-28: a post is the headline and the link, with no caption and no AI writer. |
| 8 | On iPhone the article opens in the system's in-app browser, so closing it returns to the same place on Home. On web it opens in a new tab, because publications do not allow their pages inside another site. |

## Publications and permission

The list is `NEWS_SOURCES` in `supabase/functions/_shared/newsFeed.js`.

| Publication | In the list | Terms, as read on 2026-12-28 |
|---|---|---|
| Deadline, The Hollywood Reporter, IndieWire | Yes | Penske Media terms (updated 2026-08-21). Section 19 allows feed headlines with credit and a direct link. Sections 3, 4 and 9 limit use to personal and non-commercial, and forbid automated aggregation. Plot is commercial, so this is used at Plot's own risk until Penske Media says yes. Ask: licensing@pmc.com. |
| Variety | No | Same owner. Its site sends automated readers to a paid gate. |
| IGN | No | Ziff Davis terms (effective September 2026): personal use only, no automated reading, no use with AI. Ask: Brand_Licensing@ziffdavis.com. |
| Publishers Weekly, Book Riot, Penguin Random House, BBC, NPR, Kirkus | No | Each forbids commercial reuse or automated reading without permission. |
| Literary Hub, Reactor | No | No terms found. Ask before use. |
| Anime News Network | No (anime is not built yet) | Allows rewriting in your own words with credit and a link. |
| TV Insider, /Film | No | Tried on a day of real headlines: mostly lists and celebrity items, or nothing labeled as news. |

Savannah accepted the risk for the three listed publications on 2026-12-28. A
lawyer's read before the shelf is switched on was recommended and has not
happened.

## Taking a publication off

Delete its entry from `NEWS_SOURCES` and merge. The next daily run deletes
its rows, so its posts leave Home within the hour. To take one post down
sooner, delete its row from `news_posts` on production (a production write:
it needs Savannah's yes).

## How a headline finds its title

Rules and their tests: `supabase/functions/_shared/newsFeed.js`,
`apps/web/tests/unit/newsFeed.test.js`.

- A name in single quotes in the headline is a candidate. Double quotes are speech.
- A label the feed itself puts on the story is a candidate when the headline says it word for word.
- A shortened quoted name ('Doomsday') is tried as the feed's fuller label first ("Avengers: Doomsday").
- The name must equal a TMDB title exactly, and that title must be current or well known. One quoted word the feed does not label only counts for a current title.
- When that fuller label finds only an old title and the name as written is a current one, the current one wins.
- A current title too new to be well known counts only when it is the one such title of that name, or stands well clear of its namesakes in popularity.
- A headline that names a season ("Season 3") counts only for a show that could be on that season.
- A headline that says "series", "season" or "episode" counts only for a show, and one that says "film", "box office" or "screenplay" only for a movie.
- When several titles of one name still qualify, the most popular is believed only when it is the one current title among them or stands well clear of the next. If not, the story is left out.
- Politics, music, sport and similar sections, and death notices, are left out.
- A title Plot treats as adult is never shown.

On the feeds of 2026-12-28 this gave 19 posts from 34 stories, all 19 on the
right title. The earlier rules put three stories on the wrong title; the
rules above are what fixed them.

The first production run (2026-12-28, 21:50 UTC) stored 21 posts and three
were on the wrong title: a 'Harry Potter' story about the 2026 series on the
2001 film (the feed labels the series with its first season's name), 'One
Piece' Season 3 on the 1999 anime instead of the 2023 series, and a newly
announced 'Thoughts and Prayers' on one of seven little-known films of that
name. The last three rules above were added for these on 2026-12-29 and are
pinned by tests, and the three that follow them were added the same day when
Savannah asked for doubt to mean leaving a story out. The live feeds read
again with all of them: 17 posts, each checked by eye, all on the right
title. The three wrong rows (ids 9, 15, 19) were deleted from production on
2026-12-29 with her yes. A story already stored is not looked up again, so a
wrong row stays until it is deleted or ages out after 30 days (a row on
someone's reading list does not age out: see "Reading list").

To pull one story: delete its row from `news_posts` on production (a
production write: it needs Savannah's yes).

## Where things are

- Job: `supabase/functions/news-refresh` (daily at 21:50 UTC, `run_news_refresh`).
  Each run leaves a row in `alert_job_runs` with what it read and wrote.
- Table: `news_posts` (`20261228120000_news_posts.sql`). Signed-in people can
  read rows with status `published`. `unmatched` and `skipped` rows are kept so
  a headline is not looked up again each day, and to judge the rules.
- Shared reading code: `packages/core/news.js`, `useNews.js`, `copy/news.js`.
- Web: `NewsShelf` in `apps/web/src/components/stageB/HomeShelvesStageBView.jsx`.
- iPhone: `NewsShelf` in `apps/mobile/components/stageB/HomeSections.tsx`.
- Events: `news_post_opened`, `news_post_shared` (`docs/analytics/README.md`, "News on Home").

## Reading list

A story's bookmark saves it to the person's reading list, never the watchlist
(Savannah, 2026-12-29). The list is the "Reading list" shelf on the profile,
on web and iPhone, shown once it holds a story.

- Table: `news_saves` (`20261229200000_news_saves.sql`): who, which story,
  when. Nothing of the publication's is copied; the headline and link are read
  from `news_posts` through the row. A person reads, adds and removes only
  their own rows, and only a published story can be saved.
- A saved story is kept past 30 days: the daily job ages stories out through
  `prune_news_posts()`, which skips one someone has saved.
- Taking a story or a publication down (above) removes it from every reading
  list as well, because a save is deleted with its story.
- Shared code: `packages/core/useReadingList.js` (one list for the whole app)
  and the "Reading list" part of `news.js`. Cards: `newsTiles.ts` on iPhone,
  `useNewsCards.js` on web, used by Home and the profile alike.
- Events: `news_post_saved`, `news_post_unsaved`, and `action_failed` with
  `news_post_save` or `news_post_unsave`.
- Test of the access rules on Staging: `pnpm run staging:test -- news-saves`.
- A person's data export lists their saves (`news_saves`: story id and date).

## Share and Read

Each card carries Save, Share and Read on the artwork. Share sends the
publication's own link with its headline (`news_post_shared`). Read opens the
article as before. The publication's name stays over the headline.

## Not built yet

- **A few sentences under each headline.** These need either each
  publication's permission to show its own description, or a writer. An AI
  writer needs a paid key, which nothing in production has today. Savannah
  decided on 2026-12-28 to leave posts as the headline and the link.
- **Books, games and anime.** Each needs its own title matching (Open Library,
  IGDB, AniList) and its own publications. Anime News Network is the one
  outlet found so far whose terms allow it.
- **The shelf in Customize Home.** It has a fixed place just above "Movies of the
  moment" and cannot be hidden or moved, like Top TV, On this day and Movies
  of the moment around it. Customize Home moves four shelves between four
  places (`HOME_STAGE_B_SHELVES` in `packages/core/homeLayout.js`); a shelf
  that can be hidden but not moved would be a new kind of choice in that
  sheet on both apps.
- **News in the generated database types.** `pnpm run gen:db-types` on
  2026-12-29 produced a file that fails `edge:check` in seven other functions
  (the committed file is far behind production and the current CLI types
  `Json` differently), so it was not committed. `news-refresh` types its table
  by hand.

Storybook: "Home/Home (Stage B)", stories "Returning With News" and
"Returning No News".
