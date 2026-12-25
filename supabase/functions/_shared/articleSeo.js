/**
 * What's On article SEO helpers: the author (Plot), JSON-LD, and the
 * formula-filler noindex list.
 *
 * The slug list is the same set as marketing/seo/noindex-slugs.json. Keep
 * the two in step; marketing/tests/article-seo.test.mjs checks that.
 *
 * Plain JS so marketing-feed (Deno) and Node tests can both import it.
 */

export const SITE = 'https://theplot.tv';

// Articles are credited to Plot, not to a person (Savannah, 13 Dec 2026).
// There is no author page: the author and the publisher are the same
// organization, and its page is the site.
export const ARTICLE_AUTHOR = {
  name: 'Plot',
  url: SITE,
};

export const PUBLISHER = {
  name: 'Plot',
  url: SITE,
};

/** Formula filler and thin-duplicate slugs (Alix review, 93 posts). */
export const WHATSON_NOINDEX_SLUGS = [
  "10-years-of-teenage-mutant-ninja-turtles-out-of-the-shadows-2026-05-30",
  "14-days-until-avatar-aang-the-last-airbender-2026-07-10",
  "14-days-until-dear-you-2026-08-21",
  "14-days-until-spider-man-brand-new-day-2026-07-17",
  "20-years-of-just-my-luck-2026-05-12",
  "20-years-of-the-lake-house-2026-06-16",
  "20-years-of-x-men-the-last-stand-2026-05-24",
  "21-days-until-avatar-aang-the-last-airbender-2026-07-03",
  "21-days-until-spider-man-brand-new-day-2026-07-10",
  "33-days-until-evil-dead-burn-2026-06-07",
  "40-years-of-ferris-bueller-s-day-off-2026-06-11",
  "46-days-until-spider-man-brand-new-day-2026-06-15",
  "50-50-at-fifteen-and-the-week-that-made-it-2026-09-30",
  "7-days-until-avatar-aang-the-last-airbender-2026-07-17",
  "7-days-until-colony-2026-08-21",
  "7-days-until-spider-man-brand-new-day-2026-07-24",
  "7-days-until-the-last-sunrise-2026-08-19",
  "79-days-until-ice-cream-man-2026-05-20",
  "94-days-until-the-dog-stars-2026-05-26",
  "a-time-to-kill-30-years-on-2026-07-24",
  "american-pie-2-turns-25-2026-08-10",
  "back-to-the-future-41-years-on-2026-07-03",
  "bad-moms-turns-10-this-week-and-the-premise-still-holds-up-2026-07-28",
  "blue-velvet-still-finds-terror-beneath-the-perfect-lawn-2026-09-19",
  "boyka-undisputed-iv-turns-ten-2026-08-01",
  "captain-america-the-first-avenger-15-years-on-2026-07-22",
  "carnage-turns-15-and-the-brooklyn-apartment-was-never-real-2026-09-16",
  "children-of-men-made-the-future-look-terrifyingly-familiar-2026-09-22",
  "contagion-turns-15-2026-09-08",
  "crocodile-dundee-turned-an-australian-persona-into-a-global-2026-09-26",
  "die-hard-38-years-on-2026-07-15",
  "fall-2-deadpoint-arrives-in-cinemas-in-one-week-2026-08-26",
  "fifteen-years-later-sleep-tight-s-point-of-view-is-still-the-2026-10-14",
  "fifteen-years-of-crazy-stupid-love-2026-07-29",
  "fifteen-years-of-perfect-sense-the-pandemic-romance-nobody-w-2026-09-29",
  "fifteen-years-of-shame-and-the-rating-nobody-else-would-take-2026-10-02",
  "first-look-spider-man-brand-new-day-2026-07-14",
  "friends-with-benefits-15-years-on-2026-07-21",
  "ghost-in-the-cell-turns-a-prison-hierarchy-against-the-super-2026-09-25",
  "head-in-the-clouds-22-years-on-2026-04-29",
  "headhunters-turns-15-2026-08-26",
  "heart-of-the-beast-makes-survival-a-two-hander-2026-09-18",
  "hope-opens-in-two-weeks-and-it-s-na-hong-jin-s-first-film-in-2026-08-24",
  "imperium-turns-10-2026-08-19",
  "inception-16-years-on-2026-07-16",
  "it-s-only-the-end-of-the-world-traps-a-family-inside-what-go-2026-09-21",
  "jay-and-silent-bob-strike-back-turns-25-2026-08-22",
  "little-miss-sunshine-turns-20-2026-07-25",
  "mechanic-resurrection-turns-10-2026-08-25",
  "moana-turns-10-the-same-year-its-live-action-remake-arrived-2026-10-13",
  "moneyball-made-institutional-change-feel-like-a-thriller-2026-09-23",
  "monsters-inc-turns-25-and-its-door-vault-chase-still-tops-pi-2026-11-01",
  "moonlight-turns-10-and-it-deserves-to-be-remembered-for-more-2026-10-21",
  "other-mommy-turns-a-child-s-viewpoint-into-domestic-horror-2026-09-25",
  "resident-evil-is-one-week-from-theaters-2026-09-11",
  "return-to-halloweentown-turns-20-and-the-recast-still-define-2026-10-20",
  "rocky-turns-50-and-its-biggest-gamble-happened-before-a-fram-2026-11-02",
  "silent-movie-turns-fifty-2026-06-17",
  "sleepers-turns-30-and-so-does-the-argument-about-whether-it-2026-10-18",
  "stand-by-me-turns-40-2026-08-08",
  "star-trek-iv-the-voyage-home-turns-40-the-star-trek-film-wit-2026-11-08",
  "suicide-squad-turns-10-2026-08-03",
  "sully-turns-10-2026-09-07",
  "talladega-nights-turns-20-2026-08-04",
  "ten-years-of-hell-or-high-water-2026-08-11",
  "the-artist-at-15-a-silent-film-that-still-wins-over-audience-2026-10-12",
  "the-cat-in-the-hat-counts-down-to-its-first-animated-outing-2026-10-23",
  "the-change-up-turns-15-2026-08-05",
  "the-color-of-money-turns-40-this-month-2026-10-17",
  "the-countdown-to-fall-2-deadpoint-is-on-2026-05-31",
  "the-countdown-to-minions-monsters-is-on-2026-05-13",
  "the-countdown-to-the-end-of-oak-street-is-on-2026-05-19",
  "the-countdown-to-the-odyssey-is-on-2026-05-07",
  "the-countdown-to-toy-story-5-is-on-2026-04-25",
  "the-da-vinci-code-20-years-on-2026-05-17",
  "the-dark-knight-18-years-on-2026-07-18",
  "the-end-of-oak-street-arrives-in-cinemas-next-week-2026-08-07",
  "the-end-of-oak-street-opens-in-two-weeks-on-friday-14-august-2026-07-31",
  "the-failed-sage-s-academy-domination-is-almost-here-2026-06-02",
  "the-love-hypothesis-arrives-on-prime-video-in-two-weeks-2026-09-09",
  "the-love-hypothesis-tests-a-favorite-romance-formula-2026-09-22",
  "the-magnificent-seven-at-10-a-western-built-on-james-horner-2026-09-14",
  "the-moana-trailer-is-here-2026-05-16",
  "the-order-25-years-on-2026-05-05",
  "the-piano-teacher-turns-25-2026-09-05",
  "this-must-be-the-place-turns-15-2026-08-24",
  "train-to-busan-10-years-on-2026-07-22",
  "visionquest-arrives-on-14-october-to-finish-what-wandavision-2026-09-30",
  "war-dogs-turns-10-2026-08-18",
  "warrior-turns-fifteen-this-month-2026-09-09",
  "weekend-turns-15-and-almost-did-not-get-made-at-all-2026-10-23",
  "zach-cregger-s-resident-evil-reboot-arrives-in-two-weeks-2026-09-04",
  "zoolander-at-25-and-the-skyline-it-had-to-hide-2026-09-28",
];

const NOINDEX = new Set(WHATSON_NOINDEX_SLUGS);

export const isNoindexSlug = (slug) => NOINDEX.has(String(slug || ''));

/**
 * dateModified is the later of the publish time and updated_at, when we have it.
 * @param {string | null | undefined} datePublished
 * @param {string | null | undefined} updatedAt
 */
export function articleDateModified(datePublished, updatedAt) {
  const published = datePublished || '';
  const updated = updatedAt || '';
  if (!updated) return published;
  if (!published) return updated;
  return Date.parse(updated) > Date.parse(published) ? updated : published;
}

/**
 * Article JSON-LD. Plot is both the author and the publisher.
 * @param {{ title: string, url: string, datePublished: string, dateModified?: string, image?: string | null }} opts
 */
export function articleJsonLd({ title, url, datePublished, dateModified, image }) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: title,
    datePublished,
    dateModified: dateModified || datePublished,
    url,
    author: {
      '@type': 'Organization',
      name: ARTICLE_AUTHOR.name,
      url: ARTICLE_AUTHOR.url,
    },
    publisher: {
      '@type': 'Organization',
      name: PUBLISHER.name,
      url: PUBLISHER.url,
    },
  };
  if (image) data.image = [image];
  return data;
}

/**
 * Header byline: "By Plot". Plain text, since Plot has no author page.
 * `esc` is the same HTML escaper the feed already uses.
 * @param {{ date: string, readMins: number, esc: (s: unknown) => string }} opts
 */
export function articleBylineHtml({ date, readMins, esc }) {
  const mins = Math.max(1, Number(readMins) || 1);
  const author = esc(ARTICLE_AUTHOR.name);
  return `<div class="a-meta"><span class="d sc">${esc(date)}</span><span class="sep"></span><span class="d sc">${mins} min read</span><span class="sep"></span><span class="d sc">By ${author}</span></div>`;
}

// One line under every What's On article saying AI tools help write it.
// Owner choice in SUH-677 item 8 (compliance review, area 20), approved on
// 24 Dec 2026 as "as subtle as possible". The TMDB credit stays because this
// line is the only place an article page names TMDB as its data source.
export const ARTICLE_AI_NOTE = 'Written with help from AI. Data from TMDB.';

export function articleAiNoteHtml({ esc }) {
  return `<p class="a-ai-note">${esc(ARTICLE_AI_NOTE)}</p>`;
}

export const filterIndexablePosts = (posts) =>
  (posts || []).filter((p) => !isNoindexSlug(p?.slug));
