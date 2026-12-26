/**
 * Search, when what was typed reads as a request rather than a name: "a funny
 * movie under 2 hours" finds no title by name, so the search also shows
 * titles that fit it. It is part of ordinary search (Savannah, 22 Dec 2026:
 * "it's just all search"): it has no name, nothing is counted, nothing is
 * kept and nothing is recorded on the account. That is the difference from
 * Describe search on iPhone (describeSearch.js), which is counted.
 *
 * Reading is the free rules in pickerFromText.js. Never a language model.
 *
 * `searchMatchesPlacement` is the whole "should the block show" rule, kept
 * free of React so either app can use it. The web Search page does; the
 * iPhone Search screen does not yet.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { smartListFromSearch } from './smartLists.js';
import { getConfig } from './config.js';
import { FAILED_LOADS, reportLoadFailure } from './actionFailures.js';
import { cleanPickerText, pickerRequestFromText, readPickerText } from './pickerFromText.js';
import { useTonightPicker } from './tonightPicker.js';

/** After the last keystroke. Longer than the title search's own pause: a
 *  request is several catalog calls, so it waits for the typing to stop. */
export const SEARCH_MATCHES_PAUSE_MS = 700;

/** Words that say nothing about which title is meant. */
const FILLER = new Set(['a', 'an', 'the', 'of', 'to', 'for', 'with', 'in', 'on', 'and', 'or', 'from', 'that', 'this', 'is', 'it', 'me', 'my', 'i', 'something', 'anything', 'some', 'any']);

/** The things a sentence can set that choose titles (names from readPickerText's `matched`). */
const SAYS_WHAT = new Set(['moods', 'length', 'era', 'language', 'score', 'format']);

/**
 * A title or a query reduced to what is compared: lower case, no accents or
 * punctuation, no leading article. "The LEGO Movie" and "the lego movie" are
 * the same.
 * @param {unknown} text
 * @returns {string}
 */
export function comparableTitle(text) {
  return String(text ?? '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(?:the|a|an) (?=\S)/, '');
}

/**
 * Where the matches go for this text, given the titles the search found by
 * name.
 *
 *   none   Draw only the results by name. The text is a name, or too little
 *          of it reads as a request.
 *   below  The results by name first, the matches under them.
 *   lead   No title found by name holds the words that were typed, so the
 *          matches go first and the results by name follow.
 *
 * The bar for reading as a request: the rules set two or more things (a kind
 * and a mood, a mood and a length), or one thing with no word left over. At
 * least one of them has to say what is wanted (SAYS_WHAT, or a title it is
 * like: "shows like Severance"): "movie", "for the family" and "on my
 * services" only widen or narrow where to look, and what they draw alone is
 * whatever is popular. Then a title that is the text almost
 * exactly wins over all of it: "Scary Movie" reads as a scary movie, and is a
 * movie.
 *
 * @param {unknown} text As typed.
 * @param {Array<string|null|undefined>} [titles] Titles of the results found by name.
 * @returns {'none'|'below'|'lead'}
 */
export function searchMatchesPlacement(text, titles = []) {
  const clean = cleanPickerText(text);
  if (!clean) return 'none';
  const read = readPickerText(clean);
  const fields = new Set(read.matched);
  // "Shows like Severance" says what is wanted too: titles like that one.
  const saysWhat = !!read.like || [...fields].some(field => SAYS_WHAT.has(field));
  const enough = saysWhat && (fields.size >= 2 || !read.unread);
  if (!enough) return 'none';

  const typed = comparableTitle(clean);
  const words = typed.split(' ').filter(word => word && !FILLER.has(word));
  let held = false;
  for (const title of titles) {
    const name = comparableTitle(title);
    if (!name) continue;
    if (name === typed) return 'none';
    if (!held && words.length > 0) {
      const inName = new Set(name.split(' '));
      held = words.every(word => inName.has(word));
    }
  }
  return held ? 'below' : 'lead';
}

/** The chip kinds (searchStageB.js SEARCH_MEDIA_KINDS), each at 0. */
const noCounts = () => ({ all: 0, movie: 0, tv: 0, anime: 0, book: 0, game: 0 });

/**
 * What the Search page shows once the matches are in, so the chips and the
 * results by name agree with what the person is looking at.
 *
 * When the matches go first (`lead`: no title found by name holds the words
 * typed), the text was a description and the matches are the answer. The
 * results by name are then titles that only share a word ("80s horror on
 * Netflix" finds sitcoms with "80s" in the name), so they wait behind a link
 * (`byNameHidden`), and the chips count the matches, which is what they
 * filter. Opened, the results by name are counted too.
 *
 * Under a title search (`below`) or with no matches (`none`), nothing changes:
 * the chips count the results by name and they are shown.
 *
 * While matches that go first are still loading, `counts` is null: the chips
 * show no numbers rather than a 0 that is about to change.
 *
 * @param {{ placement: 'none'|'below'|'lead', loading: boolean, items: any[] } | null} matches
 * @param {{ byName: Record<string, number>, byNameOpen?: boolean, kindOf: (item: any) => string }} opts
 *   `byName`: countSearchKinds of the results by name. `kindOf`: a match's chip (onboardingPick5.js pickKind).
 * @returns {{ matchesFirst: boolean, byNameHidden: boolean, counts: Record<string, number> | null }}
 */
export function searchMatchesView(matches, { byName, byNameOpen = false, kindOf }) {
  const matchesFirst = !!matches && matches.placement === 'lead' && (matches.loading || matches.items.length > 0);
  if (!matchesFirst) return { matchesFirst: false, byNameHidden: false, counts: byName };
  if (matches.loading) return { matchesFirst, byNameHidden: !byNameOpen, counts: null };
  const counts = noCounts();
  for (const item of matches.items) {
    counts.all += 1;
    const kind = kindOf(item);
    if (kind in counts) counts[kind] += 1;
  }
  if (byNameOpen) for (const kind of Object.keys(counts)) counts[kind] += byName?.[kind] ?? 0;
  return { matchesFirst, byNameHidden: !byNameOpen, counts };
}

/**
 * The matches for what is typed in Search, as state. Waits for the search by
 * name to answer (the rule needs its titles), then for the typing to stop,
 * then reads the text and draws up to five titles that fit.
 *
 * `search_match_opened` is the one event: call `open(item)` from the card's
 * open handler. Never the words that were typed.
 *
 * @param {{
 *   query: string,
 *   titles: Array<string|null|undefined>,
 *   settled: boolean,
 *   enabled?: boolean,
 *   pauseMs?: number,
 *   userId?: string|null,
 *   watchlistItems: any[],
 *   watchlistReady?: boolean,
 *   streamingProviders: any[]|null|undefined,
 *   region: string,
 * }} opts `titles` are the results found by name for `query`; `settled` is true once that search has answered.
 * @returns {{ placement: 'none'|'below'|'lead', loading: boolean, items: any[], rules: ReturnType<typeof smartListFromSearch>, open: (item: any) => void }}
 */
export function useSearchMatches({ query, titles, settled, enabled = true, pauseMs = SEARCH_MATCHES_PAUSE_MS, userId, watchlistItems, watchlistReady = true, streamingProviders, region }) {
  const picker = useTonightPicker({ enabled: false, storage: null, userId, watchlistItems, watchlistReady, streamingProviders, region });
  const text = cleanPickerText(query);
  const titlesKey = titles.map(title => title ?? '').join('\n');
  const placement = useMemo(
    () => (enabled && settled ? searchMatchesPlacement(text, titlesKey.split('\n')) : 'none'),
    [enabled, settled, text, titlesKey],
  );
  const wanted = placement === 'none' ? null : text;
  /** The text whose matches the picker holds (or is drawing), or null. */
  const [drawn, setDrawn] = useState(/** @type {string|null} */ (null));
  const [missed, setMissed] = useState(/** @type {string|null} */ (null));
  const run = useRef(0);
  const hasWatchlist = (watchlistItems?.length ?? 0) > 0;
  const { applyRequest, backToOptions, hasServices } = picker;

  useEffect(() => {
    const mine = ++run.current;
    if (!wanted) return undefined;
    const timer = setTimeout(async () => {
      let request = null;
      try {
        // Search looks on every service unless the words ask for "my services".
        request = await pickerRequestFromText(wanted, { hasServices, hasWatchlist, servicesByDefault: false });
      } catch (error) {
        // Read as nothing. The draw reports its own failures (useTonightPicker).
        reportLoadFailure(FAILED_LOADS.TONIGHT_PICKS, error);
      }
      if (mine !== run.current) return;
      if (!request) { setMissed(wanted); return; }
      setDrawn(wanted);
      applyRequest(request.options, 'five');
    }, pauseMs);
    return () => clearTimeout(timer);
    // hasServices and hasWatchlist are read when the timer fires; a list that
    // finishes loading must not send the same words a second time.
  }, [wanted, pauseMs, applyRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  // The words changed: the last request's matches are put away.
  useEffect(() => {
    if (drawn !== null && drawn !== wanted) { setDrawn(null); backToOptions(); } // eslint-disable-line react-hooks/set-state-in-effect -- a reset when the text changes
  }, [drawn, wanted, backToOptions]);

  const current = wanted !== null && drawn === wanted;
  const ready = current && picker.phase === 'results';
  // Nothing fits, or it could not be loaded or read: nothing extra is drawn.
  const over = wanted !== null && (missed === wanted || (current && (picker.phase === 'empty' || picker.phase === 'error')));
  const items = ready ? picker.results : NO_ITEMS;

  const open = useCallback((/** @type {any} */ item) => {
    const index = items.findIndex(row => row.id === item?.id && row.media_type === item?.media_type);
    try {
      getConfig().onSearchMatchOpened?.({ tmdb_id: item?.id, media_type: item?.media_type, position: index + 1 || undefined, result_count: items.length });
    } catch { /* analytics is best-effort */ }
  }, [items]);

  return {
    placement: over ? 'none' : placement,
    loading: wanted !== null && !over && !ready,
    items,
    rules: ready ? smartListFromSearch(picker.options, picker.hasServices) : null,
    open,
  };
}

const NO_ITEMS = Object.freeze([]);
