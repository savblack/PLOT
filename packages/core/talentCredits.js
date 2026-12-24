// Credit lines for a person's page. Web and mobile both render these.

export function creditTitle(credit) {
  return credit.title || credit.name || 'Untitled';
}

export function mediaType(credit) {
  return credit.media_type === 'tv' ? 'tv' : 'movie';
}

export function creditMeta(credit, type) {
  const year = (credit.release_date || credit.first_air_date || '').slice(0, 4);
  return [year, type === 'tv' ? 'TV' : 'Movie'].filter(Boolean).join(' · ');
}

export function creditDate(credit) {
  return credit.release_date || credit.first_air_date || '';
}

export function shortBiography(biography) {
  if (!biography) return '';
  const cleanedBiography = tidySpacing(biography.replace(
    /^([^\n(]{1,160})\s+\((?=[^)]*\b(?:born|née)\b)[^)]*\)\s*/i,
    '$1 ',
  )).trim();
  const preview = bioSentences(cleanedBiography).slice(0, 3).join(' ').trim();
  return preview || cleanedBiography;
}

// Dropping "(born 1990)" from "Coleman (born 1990), known" leaves
// "Coleman , known": no space belongs before a comma or full stop.
/** @param {string} text */
function tidySpacing(text) {
  return text.replace(/[ \t]+([,.;:!?])/g, '$1');
}

// Words that end in a dot without ending the sentence ("Dr. Smith").
const ABBREVIATIONS = new Set(['dr', 'mr', 'mrs', 'ms', 'st', 'jr', 'sr', 'vs', 'mt', 'no', 'vol', 'inc', 'ltd', 'co', 'corp', 'gen', 'col', 'lt', 'sgt', 'prof', 'rev', 'approx', 'etc']);

/**
 * Whole sentences only. A sentence ends at . ! or ? followed by a space (or the
 * end), never at a dot between digits ("$1.8 billion"), after a known
 * abbreviation ("Dr. Smith") or after initials ("U.S.", "J.K."). Text after the
 * last full stop is dropped rather than kept as a fragment.
 * @param {string} text
 * @returns {string[]}
 */
export function bioSentences(text) {
  text = tidySpacing(text);
  /** @type {string[]} */
  const out = [];
  let start = 0;
  const end = /[.!?]+["”’)]*(?=\s|$)/g;
  let match;
  while ((match = end.exec(text))) {
    const stop = match.index + match[0].length;
    const before = text.slice(start, match.index);
    const word = (before.match(/(\S+)$/)?.[1] ?? '').replace(/^["“‘(]+/, '');
    const isDot = match[0][0] === '.';
    const initials = isDot && /^(?:[A-Za-z]\.)*[A-Za-z]$/.test(word);
    const abbreviation = isDot && ABBREVIATIONS.has(word.toLowerCase());
    if (initials || abbreviation) continue;
    const sentence = text.slice(start, stop).trim();
    if (sentence) out.push(sentence);
    start = stop;
  }
  return out;
}

/**
 * Everything a person is known for on screen, newest first, one card per
 * title: their acting, and the films they directed or the series they created
 * (so a director's page is not empty). A crew credit carries `job` ('Director'
 * or 'Creator') where an acting credit carries `character`. Acting wins when
 * someone both acts in and directs a title, as the panel always showed it.
 * @param {{ cast?: any[], crew?: any[] } | null | undefined} credits
 */
export function dedupedScreenCredits(credits) {
  return dedupedActingCredits([...(credits?.cast || []), ...makingCredits(credits)]);
}

/** Films directed and series created. @param {{ crew?: any[] } | null | undefined} credits */
function makingCredits(credits) {
  return (credits?.crew || []).filter(credit => (credit.media_type === 'movie' && credit.job === 'Director') || (credit.media_type === 'tv' && credit.job === 'Creator'));
}

/**
 * The credits a person's page is built from, web and iPhone. A director
 * (TMDB department "Directing") gets their directing and creator credits only,
 * so Coming up and All credits are their films and series rather than
 * interviews and cameos. Anyone else, or a director with no such credit on
 * TMDB, keeps everything. Feed the result to comingUpFromCredits
 * (peopleFeed.js) and dedupedScreenCredits.
 * @param {{ cast?: any[], crew?: any[] } | null | undefined} credits
 * @param {string | null | undefined} department  the person's known_for_department
 */
export function personWorkCredits(credits, department) {
  if (department !== 'Directing') return credits;
  const making = makingCredits(credits);
  return making.length ? { cast: [], crew: making } : credits;
}

export function dedupedActingCredits(cast) {
  const seen = new Set();
  return (cast || [])
    .filter(credit => credit.id && (credit.media_type === 'movie' || credit.media_type === 'tv'))
    .sort((a, b) => creditDate(b).localeCompare(creditDate(a)) || (b.popularity || 0) - (a.popularity || 0))
    .filter(credit => {
      const key = `${credit.media_type}-${credit.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}
