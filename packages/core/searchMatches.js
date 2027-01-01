/**
 * Search, when what was typed reads as a request rather than a name: "a funny
 * movie under 2 hours" finds no title by name, so the search also shows
 * titles that fit it. It is part of ordinary search (Savannah, 22 Dec 2026:
 * "it's just all search"): it has no name, nothing is counted, nothing is
 * kept and nothing is recorded on the account. That is the difference from
 * Describe search on iPhone (describeSearch.js), which is counted.
 *
 * Reading is the free rules in pickerFromText.js. On an iPhone with Apple
 * Intelligence the phone's own language model also reads the sentence
 * (`askModel`, the same mood question Describe asks): it runs on the phone,
 * costs nothing and sends nothing anywhere, so it is not counted either.
 * Web hands in no model and never gets one (a model on web would be a paid
 * service per request). Whatever goes wrong with the model (missing, slow,
 * failing, an answer that is not a mood) the rules' reading stands, and the
 * results by name never wait for it.
 *
 * `searchMatchesPlacement` is the whole "should the block show" rule, kept
 * free of React so either app can use it. Both Search pages use it (web since
 * 22 Dec 2026, iPhone since 1 Jan 2027).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { smartListFromSearch } from './smartLists.js';
import { getConfig } from './config.js';
import { FAILED_LOADS, reportLoadFailure } from './actionFailures.js';
import {
  cleanPickerText, moodsFromAnswer, pickerMoodFields, pickerRequestFromText, readPickerText, PICKER_MOOD_INSTRUCTIONS,
} from './pickerFromText.js';
import { useTonightPicker } from './tonightPicker.js';

/** After the last keystroke. Longer than the title search's own pause: a
 *  request is several catalog calls, so it waits for the typing to stop. */
export const SEARCH_MATCHES_PAUSE_MS = 700;

/** Longest the phone's model may take to answer before the rules' reading
 *  stands. In the iOS 27 simulator (1 Jan 2027) it answered in 2 to 3.5
 *  seconds, and 4.4 the first time after a launch. */
export const SEARCH_MATCHES_MODEL_MS = 5000;

/** Fewer words than this are almost always a name being typed, so the model
 *  is not asked about them. */
const MODEL_MIN_WORDS = 3;

/** @typedef {import('./moodGenres.js').Mood} Mood */
/** @typedef {(instructions: string, prompt: string, fields: import('./pickerFromText.js').PickerTextField[]) => Promise<unknown>} AskModel */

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
 * `modelMoods` is what the phone's model read (readSearchMatchesWithModel).
 * A mood from it lifts a sentence the rules read too little of ("a cozy
 * show to fall asleep to"), but never past a title: a reading that needed
 * the model goes first or not at all, so a name half typed ("the walking")
 * that the model happens to call scary draws nothing extra. The model never
 * takes away what the rules read.
 *
 * @param {unknown} text As typed.
 * @param {Array<string|null|undefined>} [titles] Titles of the results found by name.
 * @param {{ modelMoods?: Mood[] }} [opts]
 * @returns {'none'|'below'|'lead'}
 */
export function searchMatchesPlacement(text, titles = [], { modelMoods = [] } = {}) {
  const clean = cleanPickerText(text);
  if (!clean) return 'none';
  const byRules = readsAsRequest(readPickerText(clean));
  const byModel = !byRules && Array.isArray(modelMoods) && modelMoods.length > 0;
  if (!byRules && !byModel) return 'none';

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
  if (held) return byRules ? 'below' : 'none';
  return 'lead';
}

/**
 * Whether the phone's model is worth asking about this text: three words or
 * more, some of them words the rules could not read, and an answer that
 * would change something. Its mood is used only where the rules found none,
 * and it lifts only a sentence the rules read too little of; so "something
 * short and funny for a school night", which the rules already read well
 * enough and found a mood in, is drawn at once without waiting for it.
 * @param {unknown} text As typed.
 * @returns {boolean}
 */
export function searchMatchesAsksModel(text) {
  const clean = cleanPickerText(text);
  if (!clean || clean.split(' ').length < MODEL_MIN_WORDS) return false;
  const read = readPickerText(clean);
  if (!read.unread) return false;
  return read.moods.length === 0 || !readsAsRequest(read);
}

/**
 * Whether the block shows only because of the model: the rules read too
 * little of the text, and the model found a mood in it. The words the rules
 * left over ("cozy", "to fall asleep to") are then what the model read as
 * the mood, so they are not also looked up as subjects that every title
 * must carry: "cozy" as a TMDB keyword left nothing to show.
 * @param {unknown} text As typed.
 * @param {Mood[]} [modelMoods]
 * @returns {boolean}
 */
export function searchMatchesLiftedByModel(text, modelMoods = []) {
  const clean = cleanPickerText(text);
  if (!clean || !Array.isArray(modelMoods) || modelMoods.length === 0) return false;
  return !readsAsRequest(readPickerText(clean));
}

/**
 * The rules' bar for reading as a request (searchMatchesPlacement): two or
 * more things set, or one with no word left over, and at least one of them
 * saying what is wanted.
 * @param {import('./pickerFromText.js').PickerTextRead} read
 */
function readsAsRequest(read) {
  const fields = new Set(read.matched);
  // "Shows like Severance" says what is wanted too: titles like that one.
  const saysWhat = !!read.like || [...fields].some(field => SAYS_WHAT.has(field));
  return saysWhat && (fields.size >= 2 || !read.unread);
}

/**
 * @typedef {object} SearchMatchesModelRead
 * @property {'answered'|'no_mood'|'failed'|'timeout'|'skipped'} outcome
 *   answered: a mood from the list. no_mood: it said the text describes no
 *   mood, or answered with something that is not one. failed: it threw.
 *   timeout: no answer in time. skipped: no model, or nothing typed.
 * @property {Mood[]} moods None or one.
 * @property {unknown} reply The model's reply as given, when it answered with a mood, to hand on to pickerRequestFromText
 *   so the same sentence is not asked twice. Otherwise null.
 */

/**
 * Ask the phone's model the mood question about the text, within a time
 * limit. Never rejects and never throws: every way it can go wrong reads as
 * no moods, and the rules' reading stands. A late answer is dropped.
 *
 * @param {unknown} text As typed.
 * @param {AskModel|null|undefined} askModel The phone's model (apps/mobile/modules/plot-language-model fillForm), or null.
 * @param {{ timeoutMs?: number }} [opts]
 * @returns {Promise<SearchMatchesModelRead>}
 */
export async function readSearchMatchesWithModel(text, askModel, { timeoutMs = SEARCH_MATCHES_MODEL_MS } = {}) {
  const prompt = cleanPickerText(text);
  if (!prompt || typeof askModel !== 'function') return { outcome: 'skipped', moods: [], reply: null };
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const late = new Promise(resolve => { timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs); });
  try {
    const reply = await Promise.race([
      Promise.resolve().then(() => askModel(PICKER_MOOD_INSTRUCTIONS, prompt, pickerMoodFields())),
      late,
    ]);
    if (reply === TIMED_OUT) return { outcome: 'timeout', moods: [], reply: null };
    const moods = moodsFromAnswer(reply);
    return moods.length ? { outcome: 'answered', moods, reply } : { outcome: 'no_mood', moods: [], reply: null };
  } catch {
    return { outcome: 'failed', moods: [], reply: null };
  } finally {
    clearTimeout(timer);
  }
}

const TIMED_OUT = Symbol('timed out');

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
 * @param {{ byName: Record<string, number | null>, byNameOpen?: boolean, kindOf: (item: any) => string }} opts
 *   `byName`: countSearchKinds of the results by name. `kindOf`: a match's chip (onboardingPick5.js pickKind).
 * @returns {{ matchesFirst: boolean, byNameHidden: boolean, counts: Record<string, number | null> | null }}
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
  // A kind still loading by name (countSearchKinds' null) has no count yet.
  if (byNameOpen) for (const kind of Object.keys(counts)) counts[kind] = byName?.[kind] === null ? null : counts[kind] + (byName?.[kind] ?? 0);
  return { matchesFirst, byNameHidden: !byNameOpen, counts };
}

/**
 * The matches for what is typed in Search, as state. Waits for the search by
 * name to answer (the rule needs its titles), then for the typing to stop,
 * then reads the text and draws up to five titles that fit.
 *
 * With `askModel` (the iPhone, when its model is available) and a sentence
 * the rules could not read in full (searchMatchesAsksModel), the model is
 * asked once after the pause, for up to `modelTimeoutMs`, and the draw waits
 * for that answer or the time limit. Matches the rules already placed show
 * as loading meanwhile; the results by name never wait. The model's mood is
 * used where the rules found none (pickerRequestFromText), and it can lift
 * a sentence into the block (searchMatchesPlacement), in which case the
 * left-over words are not looked up as subjects (searchMatchesLiftedByModel).
 * Without `askModel`
 * (web) this is the rules alone, exactly as before.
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
 *   askModel?: AskModel|null,
 *   modelTimeoutMs?: number,
 *   userId?: string|null,
 *   watchlistItems: any[],
 *   watchlistReady?: boolean,
 *   streamingProviders: any[]|null|undefined,
 *   region: string,
 * }} opts `titles` are the results found by name for `query`; `settled` is true once that search has answered.
 * @returns {{ placement: 'none'|'below'|'lead', loading: boolean, items: any[], rules: ReturnType<typeof smartListFromSearch>, open: (item: any) => void }}
 */
export function useSearchMatches({ query, titles, settled, enabled = true, pauseMs = SEARCH_MATCHES_PAUSE_MS, askModel = null, modelTimeoutMs = SEARCH_MATCHES_MODEL_MS, userId, watchlistItems, watchlistReady = true, streamingProviders, region }) {
  const picker = useTonightPicker({ enabled: false, storage: null, userId, watchlistItems, watchlistReady, streamingProviders, region });
  const text = cleanPickerText(query);
  const titlesKey = titles.map(title => title ?? '').join('\n');
  const on = enabled && settled;

  // The phone's model: asked once per text, after the pause.
  const asks = useMemo(() => on && typeof askModel === 'function' && searchMatchesAsksModel(text), [on, askModel, text]);
  const [modelRead, setModelRead] = useState(/** @type {{ text: string, moods: Mood[], reply: unknown } | null} */ (null));
  const modelHere = asks && modelRead?.text === text ? modelRead : null;
  const modelPending = asks && !modelHere;
  const modelMoodsKey = modelHere ? modelHere.moods.join(',') : '';
  const reply = modelHere?.reply ?? null;
  const lifted = useMemo(() => searchMatchesLiftedByModel(text, modelHere?.moods), [text, modelHere]);
  const modelText = modelPending ? text : null;
  const asking = useRef(0);
  useEffect(() => {
    const mine = ++asking.current;
    if (!modelText || typeof askModel !== 'function') return undefined;
    const timer = setTimeout(async () => {
      const read = await readSearchMatchesWithModel(modelText, askModel, { timeoutMs: modelTimeoutMs });
      if (mine === asking.current) setModelRead({ text: modelText, moods: read.moods, reply: read.reply });
    }, pauseMs);
    return () => clearTimeout(timer);
  }, [modelText, askModel, pauseMs, modelTimeoutMs]);

  const placement = useMemo(
    () => (on ? searchMatchesPlacement(text, titlesKey.split('\n'), { modelMoods: /** @type {Mood[]} */ (modelMoodsKey ? modelMoodsKey.split(',') : []) }) : 'none'),
    [on, text, titlesKey, modelMoodsKey],
  );
  const wanted = placement === 'none' ? null : text;
  // Drawn once the model has answered, or was never going to be asked.
  const drawing = wanted !== null && !modelPending ? wanted : null;
  /** The text whose matches the picker holds (or is drawing), or null. */
  const [drawn, setDrawn] = useState(/** @type {string|null} */ (null));
  const [missed, setMissed] = useState(/** @type {string|null} */ (null));
  const run = useRef(0);
  /** Whether the model answered with a mood for the matches on screen, for search_match_opened. */
  const modelShaped = useRef(false);
  const hasWatchlist = (watchlistItems?.length ?? 0) > 0;
  const { applyRequest, backToOptions, hasServices } = picker;

  useEffect(() => {
    const mine = ++run.current;
    if (!drawing) return undefined;
    const timer = setTimeout(async () => {
      let request = null;
      try {
        // Search looks on every service unless the words ask for "my services".
        // The model's answer, when it gave a mood, is handed on rather than asked again.
        request = await pickerRequestFromText(drawing, {
          hasServices, hasWatchlist, servicesByDefault: false, askModel: reply ? async () => reply : null,
          ...(lifted ? { findKeywordIds: null } : {}),
        });
      } catch (error) {
        // Read as nothing. The draw reports its own failures (useTonightPicker).
        reportLoadFailure(FAILED_LOADS.TONIGHT_PICKS, error);
      }
      if (mine !== run.current) return;
      if (!request) { setMissed(drawing); return; }
      modelShaped.current = !!reply;
      setDrawn(drawing);
      applyRequest(request.options, 'five');
      // The model was asked after the pause: no second wait.
    }, asks ? 0 : pauseMs);
    return () => clearTimeout(timer);
    // hasServices and hasWatchlist are read when the timer fires; a list that
    // finishes loading must not send the same words a second time.
  }, [drawing, reply, lifted, pauseMs, applyRequest]); // eslint-disable-line react-hooks/exhaustive-deps
  // The words changed: the last request's matches are put away.
  useEffect(() => {
    if (drawn !== null && drawn !== wanted) { setDrawn(null); backToOptions(); } // eslint-disable-line react-hooks/set-state-in-effect -- a reset when the text changes
  }, [drawn, wanted, backToOptions]);

  const current = wanted !== null && drawn === wanted && !modelPending;
  const ready = current && picker.phase === 'results';
  // Nothing fits, or it could not be loaded or read: nothing extra is drawn.
  const over = wanted !== null && !modelPending && (missed === wanted || (current && (picker.phase === 'empty' || picker.phase === 'error')));
  const items = ready ? picker.results : NO_ITEMS;

  const open = useCallback((/** @type {any} */ item) => {
    const index = items.findIndex(row => row.id === item?.id && row.media_type === item?.media_type);
    try {
      getConfig().onSearchMatchOpened?.({
        tmdb_id: item?.id, media_type: item?.media_type, position: index + 1 || undefined, result_count: items.length, used_model: modelShaped.current,
      });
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
