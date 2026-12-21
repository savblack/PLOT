/**
 * "One type is free, combining types is Premium" (stage C/D of the pivot
 * plan; Savannah, 5 and 6 Dec 2026).
 *
 * Every signup gets 14 days of everything. When that ends the person is asked
 * to subscribe to keep every type. If they do not, they pick the one type
 * they want to keep tracking and stay free. The other types become
 * read-only: everything saved stays visible, nothing is ever removed, and
 * nothing new can be added or changed there.
 *
 * The four types: Screen (movies and TV), Books (books and audiobooks),
 * Games, and Anime (anime and manga, from AniList).
 *
 * typeAccess() is the rule both apps draw from. The database is the
 * authority for writes: can_track_type() guards books, audiobooks, games and anime
 * (20261206150000, 20261216110000), and a trigger guards the movie and TV tables
 * (20261207100000), answering `screen_read_only` (code 42501). This decides
 * what to show, so nobody is offered a button that would be refused.
 *
 * The choice can be changed once every 30 days (Savannah, 13 Dec 2026; it was
 * permanent before that). A change removes nothing: what they leave becomes
 * read-only and what they move to opens, with everything saved there intact.
 */
import { supabase } from './supabase.js';
import { getConfig } from './config.js';
import { reportActionFailure, reportLoadFailure, isReadOnlyRefusal, FAILED_ACTIONS, FAILED_LOADS } from './actionFailures.js';
import { emit, FREE_PLAN_CHANGED_EVENT } from './events.js';

/** @typedef {'screen'|'books'|'games'|'anime'} TypeGroup */

/** The types a person can pick between, in the order they are offered. */
export const TYPE_GROUPS = Object.freeze(['screen', 'books', 'games', 'anime']);

const GROUP_OF = { movie: 'screen', tv: 'screen', book: 'books', audiobook: 'books', game: 'games', anime: 'anime', manga: 'anime' };

/**
 * The type a kind of title belongs to, or null for a kind Plot does not have.
 * @param {string} kind 'movie' | 'tv' | 'book' | 'audiobook' | 'game' | 'anime' | 'manga'
 * @returns {TypeGroup|null}
 */
export function typeGroupFor(kind) {
  return Object.hasOwn(GROUP_OF, kind) ? GROUP_OF[kind] : null;
}

/**
 * @typedef {Object} TypeAccess
 * @property {'full'|'read_only'} screen
 * @property {'full'|'read_only'} books
 * @property {'full'|'read_only'} games
 * @property {'full'|'read_only'} anime
 * @property {boolean} everything  Every type is open (Premium, or still in the 14 days).
 * @property {boolean} needsChoice The 14 days are over, they are not Premium
 *   and have not picked: ask them to subscribe or pick a type. Until they do,
 *   every type is read-only.
 * @property {TypeGroup|null} freeType The type they picked, when that is what
 *   limits them; null while everything is open or no choice has been made.
 */

/**
 * What a person can do with each type.
 *
 * - Premium, or inside the 14 days: everything, whatever they picked before.
 *   (The database knows the trial too, through free_trial_over(), so a
 *   person on trial is never refused on save for lack of a pick.)
 * - Picked a type: that type in full, the others read-only.
 * - The 14 days are over and nothing picked: `needsChoice`.
 * - No trial end known (`trialEnded` false or missing): everything. That is
 *   every account while the rule is off.
 *
 * @param {{ isPremium?: boolean, trialActive?: boolean, trialEnded?: boolean, freeType?: string|null }} account
 * @returns {TypeAccess}
 */
export function typeAccess({ isPremium = false, trialActive = false, trialEnded = false, freeType = null } = {}) {
  const all = (level) => Object.fromEntries(TYPE_GROUPS.map((g) => [g, level]));
  if (isPremium || trialActive) return { ...all('full'), everything: true, needsChoice: false, freeType: null };
  if (TYPE_GROUPS.includes(freeType)) {
    return { ...all('read_only'), [freeType]: 'full', everything: false, needsChoice: false, freeType };
  }
  if (trialEnded) return { ...all('read_only'), everything: false, needsChoice: true, freeType: null };
  return { ...all('full'), everything: true, needsChoice: false, freeType: null };
}

/**
 * Whether a title of this kind can be added or changed. A kind Plot does not
 * have is never trackable.
 * @param {TypeAccess} access
 * @param {string} kind
 * @returns {boolean}
 */
export function canTrack(access, kind) {
  const group = typeGroupFor(kind);
  return Boolean(group) && access?.[group] === 'full';
}

/**
 * Whether the movie and TV controls should be hidden: the person picked Books,
 * Games or Anime, so the database refuses every movie and TV save
 * (enforce_screen_tracking). Controls that only remove something stay.
 *
 * Not true for someone who has not answered the question yet, although
 * typeAccess() calls everything read-only for them. The database refuses their
 * saves too (free_trial_over, 20261216100000), but the question is what they
 * see, and it opens the app again once they answer.
 *
 * @param {TypeAccess|null|undefined} access
 * @returns {boolean}
 */
export function screenReadOnly(access) {
  return Boolean(access?.freeType) && access.screen === 'read_only';
}

// Kept importable from here; it lives with the failure reporter that uses it.
export { isReadOnlyRefusal };

/**
 * @typedef {Object} FreePlan
 * @property {TypeGroup|null} freeType What they picked, or null.
 * @property {string|null} trialEndsAt When their 14 days end (ISO), or null
 *   while the rule is off (no row in free_type_rule: today).
 * @property {boolean} trialEnded Whether those 14 days are over, judged by the
 *   database's clock. A phone's own clock is never asked.
 * @property {boolean} canChange Whether the choice may be changed now: it is
 *   at least 30 days old, by the database's clock. False with no choice.
 * @property {string|null} canChangeAt When it next may be (ISO), or null with
 *   no choice.
 * @property {boolean} premium Premium by the database's own is_premium(), the
 *   one the save rules use. An app's copy of it can be out of date.
 * @property {boolean} picked Whether they have answered the question, by a row
 *   of their own. `freeType` can be Movies and TV by default (20261221110000)
 *   without this being true. A server that does not send it reads as true, so
 *   nobody is asked on a guess.
 */

// One read per signed-in person, shared by every screen that asks, so they
// all draw from the same answer. Forgotten when a choice is made and when the
// 14 days run out (useFreePlan); somebody else signing in is a different key.
let planRead = null;

/**
 * The signed-in person's free plan, from my_free_plan() (20261213100000). The
 * 14 days are counted by the database, from signup or from the day the rule
 * started, whichever is later.
 * @param {string} key Whose plan is being read; only keys the shared read.
 * @returns {Promise<FreePlan & { error: any }>}
 */
export function loadFreePlan(key) {
  if (planRead?.key === key) return planRead.promise;
  const promise = Promise.resolve(supabase.rpc('my_free_plan')).then(({ data, error }) => {
    if (error) {
      reportLoadFailure(FAILED_LOADS.FREE_TYPE, error);
      if (planRead?.promise === promise) planRead = null;
      return { freeType: null, trialEndsAt: null, trialEnded: false, canChange: false, canChangeAt: null, premium: false, picked: true, error };
    }
    return {
      freeType: TYPE_GROUPS.includes(data?.free_type) ? data.free_type : null,
      trialEndsAt: typeof data?.trial_ends_at === 'string' ? data.trial_ends_at : null,
      trialEnded: data?.trial_ended === true,
      canChange: data?.can_change === true,
      canChangeAt: typeof data?.can_change_at === 'string' ? data.can_change_at : null,
      premium: data?.premium === true,
      picked: data?.picked !== false,
      error: null,
    };
  });
  planRead = { key, promise };
  return promise;
}

/** What the device remembers once the day-15 question is put away. */
export const FREE_TYPE_QUESTION_DISMISSED = '1';

/**
 * Where "Not now" on the day-15 question is remembered on this device.
 * @param {string} userId
 */
export const freeTypeQuestionKey = (userId) => `plot.freeTypeQuestion.${userId}`;

/**
 * Whether to ask the day-15 question: "go Premium, or pick what to keep for
 * free". Once their 14 days are over, an account that is not Premium and has
 * not answered is asked, until it answers or puts the question away.
 * Putting it away changes nothing: with no answer, Movies and TV stay free
 * (the database's default, 20261221110000), so nobody is stopped by it.
 *
 * @param {FreePlan|null|undefined} plan
 * @param {{ isPremium?: boolean, dismissed?: boolean }} [options] `dismissed`:
 *   this device has had the question put away.
 * @returns {boolean}
 */
export function shouldAskFreeType(plan, { isPremium = false, dismissed = false } = {}) {
  return plan?.trialEnded === true && plan.picked === false && plan.premium !== true && !isPremium && !dismissed;
}

/**
 * A plan date for a sentence: "January 12". US English, like the rest of the
 * copy. Empty for something that is not a date.
 * @param {string|null|undefined} iso
 * @returns {string}
 */
export function planDate(iso) {
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime())) return '';
  return at.toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
}

/** Forget the shared read, so the next loadFreePlan asks again. */
export function forgetFreePlan() {
  planRead = null;
}

/**
 * typeAccess() for a plan as the database answered it.
 *
 * A choice wins over the clock: the database refuses a choice before the 14
 * days are over, so a plan with one is past them, and can_user_track_type()
 * limits that account whatever the date says. No plan yet (still loading, or
 * the read failed) is everything: the database stays the authority on saves.
 * Premium is the plan's own answer, or the app's when it knows first (just
 * back from checkout).
 *
 * @param {FreePlan|null|undefined} plan
 * @param {{ isPremium?: boolean }} [options]
 * @returns {TypeAccess}
 */
export function freePlanAccess(plan, { isPremium = false } = {}) {
  const freeType = plan?.freeType ?? null;
  const ended = plan?.trialEnded === true;
  return typeAccess({
    isPremium: isPremium || plan?.premium === true,
    freeType,
    trialActive: !freeType && !ended && Boolean(plan?.trialEndsAt),
    trialEnded: ended,
  });
}

/**
 * The type the signed-in person picked, or null when they have not. Read
 * from their own row; nobody else's is visible.
 * @returns {Promise<{ freeType: TypeGroup|null, error: any }>}
 */
export async function loadFreeType() {
  const { data, error } = await supabase.from('account_free_type').select('free_type').maybeSingle();
  if (error) {
    reportLoadFailure(FAILED_LOADS.FREE_TYPE, error);
    return { freeType: null, error };
  }
  return { freeType: TYPE_GROUPS.includes(data?.free_type) ? data.free_type : null, error: null };
}

/**
 * Save the one type to keep tracking for free, or change it.
 *
 * Picking the type already kept succeeds quietly. Picking a different one:
 * - answering the question (`change` false) comes back `alreadyChosen` with
 *   nothing changed: another tab or the other app answered first;
 * - changing it from Settings (`change` true) is saved when the current choice
 *   is at least 30 days old, and comes back `alreadyChosen` when it is not.
 *   The database decides; FreePlan.canChange says so beforehand.
 *
 * Reports `onFreeTypeChosen` only when this call made or changed the choice
 * (`changed` true for a change), and an `action_failed` event when the save
 * fails.
 *
 * @param {string} type One of TYPE_GROUPS.
 * @param {{ source?: string, change?: boolean }} [options] `source`: where in
 *   the app this was done, for the failure report.
 * @returns {Promise<{ ok: boolean, freeType: TypeGroup|null, alreadyChosen: boolean, error: any }>}
 */
export async function chooseFreeType(type, { source = 'unknown', change = false } = {}) {
  if (!TYPE_GROUPS.includes(type)) {
    return { ok: false, freeType: null, alreadyChosen: false, error: new Error('Unknown type') };
  }
  // Read first so a repeat of the same choice is not counted as a new one.
  const before = await loadFreeType();
  if (before.error) return { ok: false, freeType: null, alreadyChosen: false, error: before.error };
  if (before.freeType && (before.freeType === type || !change)) {
    // This screen was behind (another tab or the other app chose): catch up.
    forgetFreePlan();
    emit(FREE_PLAN_CHANGED_EVENT);
    return { ok: before.freeType === type, freeType: before.freeType, alreadyChosen: before.freeType !== type, error: null };
  }
  const { data, error } = await supabase.rpc('choose_free_type', { p_type: type });
  if (error) {
    // Somebody (another tab, the other app) chose between the read and the
    // save, or it is too soon to change.
    if (/free_type_already_chosen/.test(error.message || '')) {
      const now = await loadFreeType();
      if (now.error || !now.freeType) return { ok: false, freeType: null, alreadyChosen: false, error: now.error || error };
      forgetFreePlan();
      emit(FREE_PLAN_CHANGED_EVENT);
      return { ok: now.freeType === type, freeType: now.freeType, alreadyChosen: now.freeType !== type, error: null };
    }
    reportActionFailure(FAILED_ACTIONS.FREE_TYPE_CHOOSE, error, { source });
    return { ok: false, freeType: null, alreadyChosen: false, error };
  }
  // The function answers true only when this call made or changed the choice.
  // Another tab or the other app choosing the same type first is a success
  // here, but theirs is the one that was counted.
  if (data === true) {
    try { getConfig().onFreeTypeChosen?.({ type, changed: Boolean(before.freeType) }); } catch { /* analytics is best-effort */ }
  }
  // Every screen holding the old plan reads it again.
  forgetFreePlan();
  emit(FREE_PLAN_CHANGED_EVENT);
  return { ok: true, freeType: type, alreadyChosen: false, error: null };
}
