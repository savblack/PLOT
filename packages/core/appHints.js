// Hints: a small card on Home that points at one thing Plot can do and has
// not been done yet ("Make Plot yours", "Rate something you finished", ...).
// Savannah, 23 Dec 2026: a small family of helpful hints, one at a time,
// rotating, each dismissible.
//
// Pure, so web and iPhone pick the same hint from the same signals. Each app
// hands in what it already has loaded (its lists, the plan, the alerts
// choice); nothing here reads the database, and a signal an app has not loaded
// keeps the hints that need it hidden rather than guessing.
//
// The card's own state (which hints were put away, which were used or done
// elsewhere, how many sessions this device has seen) is per account and per
// device. Like homeStageB.js, this module owns the key and the encoding; web
// reads localStorage, mobile reads AsyncStorage.
//
// Using a hint's action is one analytics event, app_hint_used, fired through
// reportHintUsed once the action has worked (config.js onAppHintUsed).

import { CUSTOM_LOOKS_ENABLED, MEDIA_CATALOG_ENABLED } from './features.js';
import { getConfig } from './config.js';
import { canTrack } from './freeType.js';
import { TRIAL_DAYS } from './trialStageB.js';

/**
 * @typedef {'make-plot-yours' | 'search' | 'describe-search' | 'import' | 'rate' | 'library' | 'reminders'} AppHintId
 * @typedef {'web' | 'ios'} AppHintPlatform
 * @typedef {'themes' | 'search' | 'describe' | 'import' | 'title' | 'library' | 'reminders'} AppHintTarget
 *   Where the action goes. Each app maps these to its own screens:
 *   themes     the Themes screen (web /settings/themes)
 *   search     ordinary search
 *   describe   search with a typed sentence (iPhone Describe search)
 *   import     the import screen
 *   title      the title in `subject` (to rate it)
 *   library    find a book or game: Search, with Books (or Games) picked
 *              where the app's search has that filter, plain Search otherwise
 *              (web's search mixes every kind and has no such filter)
 *   reminders  turn alerts on (useHomeSetupAlerts turnOn); used only once on
 */

/**
 * What an app knows right now. Leave a field undefined when it has not loaded:
 * the hints that depend on it stay hidden.
 * @typedef {object} AppHintSignals
 * @property {AppHintPlatform} platform
 * @property {number} now  ms epoch
 * @property {boolean | null} [isPremium]  the app's own answer; null while loading
 * @property {import('./freeType.js').FreePlan | null} [plan]  useFreePlan().plan
 * @property {number} [titlesCount]  movies and shows in their lists (countOwnTitles)
 * @property {Array<{ tmdb_id?: number, media_type?: string, title?: string, rating?: number | null }>} [history]
 *   finished titles, newest first, with their ratings
 * @property {number} [watchingCount]  shows being watched
 * @property {boolean} [alertsOn]  alerts reach this person
 * @property {number} [mediaCount]  books, audiobooks and games in the library
 * @property {import('./freeType.js').TypeAccess} [access]  what the free plan lets them save
 *   (useFreePlan().access); without it the Library hint stays hidden
 * @property {boolean} [importedBefore]  an import has finished on this account
 * @property {boolean} [setupShowing]  Home's "Get set up" card is still up
 * @property {boolean} [readOnly]  movies and TV are read-only on their plan
 * @property {boolean} [otherNotice]  another note already sits in the slot
 */

/**
 * @typedef {object} AppHintsState
 * @property {AppHintId[]} dismissed  put away with the X
 * @property {AppHintId[]} done  the action was used, or the thing was done elsewhere
 * @property {number} sessions  app sessions this device has counted
 * @property {number | null} [restDay]  the local day (appHintDay) a tip was put away
 *   or used on: no other tip shows until the next day
 */

/**
 * @typedef {object} AppHint
 * @property {AppHintId} id
 * @property {AppHintTarget} target
 * @property {{ tmdb_id: number, media_type: string, title: string } | null} subject
 *   the title a `title` hint is about
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/** "Make Plot yours" waits this long into the 14 days unless Get set up is done. */
export const MAKE_PLOT_YOURS_AFTER_DAYS = 2;

/**
 * The hints, in rotation order. `basic`: may show in someone's first session
 * before they have saved anything. `saves`: its action saves something, so it
 * is left out while movies and TV are read-only.
 * @type {ReadonlyArray<{ id: AppHintId, target: AppHintTarget, platforms: readonly AppHintPlatform[], basic?: boolean, saves?: boolean }>}
 */
export const APP_HINTS_LIST = Object.freeze([
  { id: 'make-plot-yours', target: 'themes', platforms: ['web', 'ios'] },
  { id: 'search', target: 'search', platforms: ['web', 'ios'], basic: true },
  { id: 'describe-search', target: 'describe', platforms: ['ios'] },
  { id: 'import', target: 'import', platforms: ['web', 'ios'], saves: true },
  { id: 'rate', target: 'title', platforms: ['web', 'ios'], saves: true },
  { id: 'library', target: 'library', platforms: ['web', 'ios'] },
  { id: 'reminders', target: 'reminders', platforms: ['web', 'ios'] },
]);

/** @type {readonly AppHintId[]} */
export const APP_HINT_IDS = Object.freeze(APP_HINTS_LIST.map(h => h.id));

/* ── State ── */

/** @param {string} userId */
export function appHintsKey(userId) {
  return `plot.appHints.${userId}`;
}

/** @returns {AppHintsState} */
export function emptyAppHints() {
  return { dismissed: [], done: [], sessions: 0, restDay: null };
}

/** @param {unknown} list @returns {AppHintId[]} */
function ids(list) {
  return Array.isArray(list) ? APP_HINT_IDS.filter(id => list.includes(id)) : [];
}

/**
 * @param {string | null | undefined} value
 * @returns {AppHintsState}
 */
export function parseAppHints(value) {
  if (!value) return emptyAppHints();
  try {
    const raw = JSON.parse(value);
    const sessions = Number(raw?.sessions);
    const restDay = Number(raw?.restDay);
    return {
      dismissed: ids(raw?.dismissed), done: ids(raw?.done), sessions: Number.isInteger(sessions) && sessions > 0 ? sessions : 0,
      restDay: raw?.restDay != null && Number.isInteger(restDay) ? restDay : null,
    };
  } catch {
    return emptyAppHints();
  }
}

/** @param {AppHintsState} state */
export function serialiseAppHints(state) {
  return JSON.stringify({ dismissed: ids(state?.dismissed), done: ids(state?.done), sessions: state?.sessions || 0, restDay: state?.restDay ?? null });
}

/**
 * The device's local day number for `now`: it turns at local midnight.
 * @param {number} now  ms epoch
 * @param {number} [timezoneOffsetMinutes]  Date#getTimezoneOffset() at `now`; tests pass it
 */
export function appHintDay(now, timezoneOffsetMinutes) {
  const offset = Number.isFinite(timezoneOffsetMinutes) ? /** @type {number} */ (timezoneOffsetMinutes) : new Date(now).getTimezoneOffset();
  return Math.floor((now - offset * 60 * 1000) / DAY_MS);
}

/**
 * The X on a tip. With `now`, that is today's tip done: no other tip shows
 * until the next local day (at most one tip a day).
 * @param {AppHintsState} state
 * @param {AppHintId} id
 * @param {{ now?: number, timezoneOffsetMinutes?: number }} [at]
 * @returns {AppHintsState}
 */
export function dismissAppHint(state, id, { now, timezoneOffsetMinutes } = {}) {
  const next = state.dismissed.includes(id) ? state : { ...state, dismissed: ids([...state.dismissed, id]) };
  return Number.isFinite(now) ? { ...next, restDay: appHintDay(/** @type {number} */ (now), timezoneOffsetMinutes) } : next;
}

/**
 * The action was used, or the thing was done somewhere else (opening Themes
 * from Settings closes "Make Plot yours" too). Pass `now` when it was the
 * tip's own action, so it counts as today's tip (as for dismissAppHint);
 * leave it out for something done elsewhere.
 * @param {AppHintsState} state
 * @param {AppHintId} id
 * @param {{ now?: number, timezoneOffsetMinutes?: number }} [at]
 * @returns {AppHintsState}
 */
export function markAppHintDone(state, id, { now, timezoneOffsetMinutes } = {}) {
  const next = state.done.includes(id) ? state : { ...state, done: ids([...state.done, id]) };
  return Number.isFinite(now) ? { ...next, restDay: appHintDay(/** @type {number} */ (now), timezoneOffsetMinutes) } : next;
}

/**
 * A new app session on this device (web: once per tab session).
 * @param {AppHintsState} state
 * @returns {AppHintsState}
 */
export function countAppHintSession(state) {
  return { ...state, sessions: (state.sessions || 0) + 1 };
}

/** Below this many titles and finished titles together, nobody has imported. */
export const IMPORT_HINT_MAX_TITLES = 10;

/**
 * Whether an import has happened, from what an app already holds: an import
 * this device saw finish (finishingTouches.js importDone / traktImportDone)
 * says yes; a small library says no; a big one without that record is not
 * known, so the Import hint stays hidden rather than asking someone who
 * clearly brought their history already.
 * @param {{ importDone?: boolean, titlesCount?: number, historyCount?: number }} input
 * @returns {boolean | undefined}
 */
export function importedBeforeSignal({ importDone = false, titlesCount, historyCount } = {}) {
  if (importDone) return true;
  if (!Number.isFinite(titlesCount) || !Number.isFinite(historyCount)) return undefined;
  return Number(titlesCount) + Number(historyCount) < IMPORT_HINT_MAX_TITLES ? false : undefined;
}

/* ── Rules ── */

/**
 * Inside the 14 days with every theme open: not a member (a member has them
 * anyway), nothing kept free yet, and the days not over by the database's
 * answer. Never on an unknown Premium answer.
 * @param {boolean | null | undefined} isPremium
 * @param {import('./freeType.js').FreePlan | null | undefined} plan
 * @param {boolean} [themesOn]
 */
export function inThemeTrial(isPremium, plan, themesOn = CUSTOM_LOOKS_ENABLED) {
  return themesOn && isPremium === false && !!plan && plan.premium !== true && !plan.freeType
    && plan.trialEnded !== true && Boolean(plan.trialEndsAt);
}

/** Days since the 14 days began, from their end date. Null without one. */
function trialAgeDays(plan, now) {
  const ends = plan?.trialEndsAt ? Date.parse(plan.trialEndsAt) : NaN;
  if (!Number.isFinite(ends) || !Number.isFinite(now)) return null;
  return (now - (ends - TRIAL_DAYS * DAY_MS)) / DAY_MS;
}

/** The newest finished title without a rating, or null. */
function unratedFinished(history) {
  const row = (history ?? []).find(r => r && r.rating == null && Number.isFinite(Number(r.tmdb_id)) && r.title);
  return row ? { tmdb_id: Number(row.tmdb_id), media_type: row.media_type === 'tv' ? 'tv' : 'movie', title: String(row.title) } : null;
}

/**
 * Whether one hint is worth showing now, before rotation and dismissal.
 * Returns the hint's subject for `rate`, true for the others, false for no.
 * @param {AppHintId} id
 * @param {AppHintSignals} s
 * @param {AppHintsState} state
 * @param {{ themesOn?: boolean, catalogOn?: boolean }} [switches]  tests pass these
 */
export function appHintRelevant(id, s, state, { themesOn = CUSTOM_LOOKS_ENABLED, catalogOn = MEDIA_CATALOG_ENABLED } = {}) {
  switch (id) {
    case 'make-plot-yours': {
      // Only in the 14 days, never on a read-only screen, and not on day one
      // before Get set up is done: it waits for that or for two days in.
      if (!inThemeTrial(s.isPremium, s.plan, themesOn) || s.readOnly) return false;
      const age = trialAgeDays(s.plan, s.now);
      return s.setupShowing === false || (age != null && age >= MAKE_PLOT_YOURS_AFTER_DAYS);
    }
    case 'search':
    case 'describe-search':
      return true;
    case 'import':
      return s.importedBefore === false;
    case 'rate': {
      if (!Array.isArray(s.history) || s.history.some(r => r?.rating != null)) return false;
      return unratedFinished(s.history) ?? false;
    }
    case 'library':
      // Only someone whose plan lets them save a book or a game: a free
      // account that kept Movies and TV would be refused (freeType.js).
      return catalogOn && s.mediaCount === 0 && (canTrack(s.access, 'book') || canTrack(s.access, 'game'));
    case 'reminders':
      return s.alertsOn === false && Number(s.watchingCount) > 0;
    default:
      return false;
  }
}

/**
 * Every hint that could show now, in list order, with its subject.
 * @param {AppHintSignals} s
 * @param {AppHintsState} state
 * @param {{ themesOn?: boolean, catalogOn?: boolean }} [switches]
 * @returns {AppHint[]}
 */
export function eligibleAppHints(s, state, switches) {
  const st = state ?? emptyAppHints();
  // Someone's first session with nothing saved yet gets the basic hint only.
  const firstLook = (st.sessions || 0) <= 1 && !(Number(s.titlesCount) > 0);
  /** @type {AppHint[]} */
  const out = [];
  for (const hint of APP_HINTS_LIST) {
    if (!hint.platforms.includes(s.platform)) continue;
    if (st.dismissed.includes(hint.id) || st.done.includes(hint.id)) continue;
    if (firstLook && !hint.basic) continue;
    if (hint.saves && s.readOnly) continue;
    const relevant = appHintRelevant(hint.id, s, st, switches);
    if (!relevant) continue;
    out.push({ id: hint.id, target: hint.target, subject: relevant === true ? null : relevant });
  }
  return out;
}

/**
 * The one hint to show, or null. Nothing while another note is in the slot.
 * "Make Plot yours" goes first while it can show, because it only lasts the
 * 14 days; the rest take turns, one a day (by the device's local day), so the
 * card does not change under someone mid-session. Once today's tip is put
 * away or used (state.restDay), nothing shows until the next local day.
 * @param {AppHintSignals} s
 * @param {AppHintsState} state
 * @param {{ themesOn?: boolean, catalogOn?: boolean, timezoneOffsetMinutes?: number }} [switches]
 *   timezoneOffsetMinutes: Date#getTimezoneOffset() at `now`, so the day turns at local midnight.
 * @returns {AppHint | null}
 */
export function pickAppHint(s, state, switches = {}) {
  if (s.otherNotice) return null;
  // At most one tip a day: once today's is put away or used, none until tomorrow.
  const day = appHintDay(s.now, switches.timezoneOffsetMinutes);
  if (state?.restDay === day) return null;
  const hints = eligibleAppHints(s, state, switches);
  if (!hints.length) return null;
  const first = hints.find(h => h.id === 'make-plot-yours');
  if (first) return first;
  return hints[((day % hints.length) + hints.length) % hints.length];
}

/**
 * The small "Try themes" note on Settings' appearance row: inside the 14 days
 * until Themes has been opened.
 * @param {{ isPremium?: boolean | null, plan?: import('./freeType.js').FreePlan | null }} s
 * @param {AppHintsState} state
 * @param {boolean} [themesOn]
 */
export function themesHintShows(s, state, themesOn = CUSTOM_LOOKS_ENABLED) {
  return inThemeTrial(s.isPremium, s.plan, themesOn) && !(state ?? emptyAppHints()).done.includes('make-plot-yours');
}

/**
 * Report a hint's action, once it has worked: the screen it opens has opened,
 * or the save it makes has succeeded. One event for every hint, on both apps.
 * @param {AppHintId} id
 * @param {AppHintPlatform} platform
 */
export function reportHintUsed(id, platform) {
  try { getConfig().onAppHintUsed?.({ hint: id, platform }); } catch { /* analytics is best-effort */ }
}
