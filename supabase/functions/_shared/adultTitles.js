// Adult-content filtering for title pages and sitemaps.
//
// Three signals flag a title as adult:
//   1. TMDB's `adult` boolean (set by TMDB's own classification)
//   2. A static denylist of known adult TMDB IDs
//   3. A narrow keyword match on the title text
//
// A flagged title still renders at 200 for anyone with the URL, but it gets
// `<meta name="robots" content="noindex,follow">` and `X-Robots-Tag: noindex, follow`
// so search engines drop it, and it is excluded from the sitemap entirely.
//
// ── Denylist ──────────────────────────────────────────────────────────────
// Add entries as "movie:<tmdb_id>" or "tv:<tmdb_id>".
// Before adding: confirm the title is genuinely adult on TMDB. Note the reason,
// the date, and who checked.
//
// Format: ['movie:123456', 'tv:789012']
//
// Example:
//   'movie:123456',  // "Some Title" — TMDB adult=true missed by API, confirmed 2026-12-03 (Jacob)
//
// Savannah confirms borderline cases by hand; Jacob maintains the lists.
const ADULT_DENYLIST_ENTRIES = [
  // Seed list is empty. Populate from a TMDB sweep of the sitemap.
];

/** @type {Set<string>} */
export const ADULT_TITLE_DENYLIST = new Set(ADULT_DENYLIST_ENTRIES);

// ── Title keyword regex ───────────────────────────────────────────────────
// Narrow explicit terms only. Whole-word, case-insensitive.
// Must NOT match mainstream titles like "Sex Education", "Sex and the City",
// "The Naked Gun", "Naked and Afraid", "Dirty Dancing", "Dick Tracy",
// "The Dick Cavett Show", "Sex Drive", "Orgazmo".
/** @type {string[]} */
export const ADULT_TITLE_KEYWORDS = [
  'porn',
  'porno',
  'pornographic',
  'xxx',
  'hentai',
  'nympho',
  'milf',
  'bdsm',
  'orgy',
  'softcore',
  'erotica',
  'adult film',
  'sex tape',
  'sex slave',
];

const ADULT_TITLE_REGEX = new RegExp(
  '\\b(?:' + ADULT_TITLE_KEYWORDS.map(k => k.replace(/\s+/g, '\\s+')).join('|') + ')\\b',
  'i',
);

/**
 * Returns the reason a title should be treated as adult content, or null if
 * the title is not flagged.
 *
 * @param {{ type: string, id: number, adult?: boolean, title?: string }} info
 * @returns {'tmdb_adult' | 'denylist' | 'title_keyword' | null}
 */
export function adultTitleReason({ type, id, adult, title }) {
  if (adult === true) return 'tmdb_adult';
  const key = `${type}:${id}`;
  if (ADULT_TITLE_DENYLIST.has(key)) return 'denylist';
  if (title && ADULT_TITLE_REGEX.test(title)) return 'title_keyword';
  return null;
}
