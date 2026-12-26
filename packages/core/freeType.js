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
 * Whether the save, mark and rate controls for a title of this kind should be
 * hidden: the person's free plan keeps something else, so the database refuses
 * every write there (can_track_type for books, games and anime;
 * enforce_screen_tracking for movies and TV). Every surface asks this, so
 * nobody is offered a button that would be refused. Controls that only remove
 * something stay.
 *
 * Not true for someone who has not answered the question yet, although
 * typeAccess() calls everything read-only for them. The database refuses their
 * saves too (free_trial_over, 20261216100000), but the question is what they
 * see, and it opens the app again once they answer. Not true for a kind Plot
 * does not have either: there is nothing to hide.
 *
 * A title from TMDB is 'movie' or 'tv' here whatever a card calls it: TMDB
 * anime is saved with the movies and shows, so it follows Movies and TV.
 *
 * @param {TypeAccess|null|undefined} access
 * @param {string} kind 'movie' | 'tv' | 'book' | 'audiobook' | 'game' | 'anime' | 'manga'
 * @returns {boolean}
 */
export function hidesTrackControls(access, kind) {
  const group = typeGroupFor(kind);
  return Boolean(access?.freeType) && Boolean(group) && access[group] === 'read_only';
}

/**
 * hidesTrackControls() for movies and TV: the person picked Books, Games or
 * Anime. Home, For You, Search, the title page and the Library hold movies and
 * TV, so this is the answer for the whole of each.
 *
 * @param {TypeAccess|null|undefined} access
 * @returns {boolean}
 */
export function screenReadOnly(access) {
  return hidesTrackControls(access, 'movie');
}

// Kept importable from here; it lives with the failure reporter that uses it.
export { isReadOnlyRefusal };

/**
 * @typedef {Object} FreePlan
 * @property {TypeGroup|null} freeType What they picked, or null.
 * @property {string|null} trialStartsAt When their 14 days begin (ISO): the
 *   later of signing up and 1 Jan 2027 (free_type_rule.starts_at), or null
 *   while the rule is off.
 * @property {boolean} trialStarted Whether those 14 days have begun, judged by
 *   the database's clock. Premium's extras wait for it (premiumExtrasOn);
 *   media access does not. A server that does not send it reads as false, so
 *   nothing opens early.
 * @property {string|null} trialEndsAt When their 14 days end (ISO), or null
 *   while the rule is off (no row in free_type_rule).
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
      return { freeType: null, trialStartsAt: null, trialStarted: false, trialEndsAt: null, trialEnded: false, canChange: false, canChangeAt: null, premium: false, picked: true, error };
    }
    return {
      freeType: TYPE_GROUPS.includes(data?.free_type) ? data.free_type : null,
      trialStartsAt: typeof data?.trial_starts_at === 'string' ? data.trial_starts_at : null,
      trialStarted: data?.trial_started === true,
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

/**
 * Whether to ask the day-15 question: "go Premium, or pick what to keep for
 * free". Once their 14 days are over, an account that is not Premium and has
 * not answered is asked, until it answers or puts the question away.
 * Putting it away changes nothing: with no answer, Movies and TV stay free
 * (the database's default, 20261221110000), so nobody is stopped by it.
 *
 * @param {FreePlan|null|undefined} plan
 * @param {{ isPremium?: boolean, dismissed?: boolean }} [options] `dismissed`:
 *   the account has put the question away (ui_prefs.freeTypeQuestionDismissed).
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
 * Inside the 14 days with Premium's extras open: the window has begun
 * (trialStarted, by the database's clock: not before 1 Jan 2027 for anyone
 * who signed up before then), it has not ended, and nothing is picked. Media
 * access counts the 14 days without waiting for the start (freePlanAccess):
 * before 1 Jan every account already tracks everything.
 * @param {FreePlan|null|undefined} plan
 * @returns {boolean}
 */
export function inPremiumTrial(plan) {
  return Boolean(plan && !plan.freeType && plan.trialStarted === true && plan.trialEnded !== true && plan.trialEndsAt);
}

/**
 * The themes and app icon trial: inside the 14 days by the rule they have
 * followed since 18 Dec 2026 (not picked, not over), without waiting for the
 * window to begin. Before 1 Jan 2027 that keeps a Premium theme or app icon a
 * free account picked in its first days of the free plan (Savannah, 26 Dec:
 * "stay as they are now"); from the window's start it is exactly
 * inPremiumTrial, and on the day it ends (15 Jan for accounts from before
 * 1 Jan) it turns false like every other extra. It is also what iPhone builds
 * from before trialStarted existed already do, so old and new builds agree.
 * @param {FreePlan|null|undefined} plan
 * @returns {boolean}
 */
export function inLooksTrial(plan) {
  return Boolean(plan && !plan.freeType && plan.trialEnded !== true && plan.trialEndsAt);
}

/**
 * Whether Premium themes and the alternate app icon are open: premiumExtrasOn,
 * plus inLooksTrial before the window begins. Every other extra asks
 * premiumExtrasOn and stays locked until 1 Jan 2027.
 * @param {boolean|null|undefined} isPremium
 * @param {FreePlan|null|undefined} plan
 * @param {{ planPending?: boolean }} [opts]
 * @returns {boolean|null}
 */
export function premiumLooksOn(isPremium, plan, { planPending = false } = {}) {
  const extras = premiumExtrasOn(isPremium, plan, { planPending });
  if (extras === true || inLooksTrial(plan)) return true;
  return extras;
}

/**
 * Whether Premium's extras are on for this person: a member, or someone inside
 * their 14 days. The trial card says "Premium is on for 14 days"
 * (copy/trialStageB.js), and every Premium feature opens during them
 * (Savannah, 25 Dec 2026: "yes, everything should unlock"), all through this
 * one rule (themes and the app icon ask premiumLooksOn, which is this plus
 * the rule they already followed before 1 Jan 2027), custom artwork (useUserArtwork ArtworkProvider), pinned
 * shelves (homeLayout.js visibleHomePins), lists past the free five
 * (premium.js canCreateCustomList), following people and their alerts, the
 * live calendar feed, and the smart lists weekly roll-up. The database asks
 * the same question in premium_extras_on() (20261226100000), so its policies,
 * the calendar feed and the alert sweeps agree with the apps.
 *
 * When the 14 days end without Premium it answers false, and each extra falls
 * back on its own. Nothing made during the 14 days is deleted: lists past five
 * stay and stay editable (only a new one is refused), pins and artwork are kept
 * but stop showing, follows are kept but stop sending alerts, and the calendar
 * link keeps working as an empty calendar. Taking out Premium brings each back
 * as it was. A false here can also mean "the plan could not be read", so
 * nothing saved is cleared on it alone; premiumExtrasStatus says when the 14
 * days are known to be over, and only that clears a Premium pick (themes.js
 * themeAfterPlanChange, Savannah 23 Dec 2026).
 *
 * Three answers, like the themes gate: true, false, or null while it is not
 * known yet (the profile or the plan still loading), so nothing is taken away
 * on a guess. The trial is the plan's, as the database counts it: 14 days with
 * an end date, not over, and nothing picked. No plan (the free-plan rule off,
 * or the read failed) is no trial.
 *
 * @param {boolean|null|undefined} isPremium The app's own answer (is_premium).
 * @param {FreePlan|null|undefined} plan useFreePlan().plan
 * @param {{ planPending?: boolean }} [options] `planPending`: the plan is being
 *   read and has not answered yet.
 * @returns {boolean|null}
 */
export function premiumExtrasOn(isPremium, plan, { planPending = false } = {}) {
  if (isPremium === true || plan?.premium === true) return true;
  if (inPremiumTrial(plan)) return true;
  if (isPremium == null || planPending) return null;
  return false;
}

/**
 * @typedef {'on' | 'ended' | 'off' | 'unknown'} PremiumExtrasStatus
 *   on       a member, or inside the 14 days (premiumExtrasOn is true)
 *   ended    the 14 days are over by the database's own answer, and neither
 *            the app nor the database says Premium. A saved Premium pick
 *            goes back to the default (themes.js themeAfterPlanChange).
 *   off      not Premium, but nothing says the 14 days ran out (the free-plan
 *            rule off, or no end date): locked, and nothing saved is cleared.
 *   unknown  the profile or the plan is still loading, or the plan read
 *            failed (useFreePlan keeps it pending then).
 */

/**
 * Where Premium's extras stand, with "the 14 days are over" told apart from
 * "not known". Clearing a saved choice is not undone by a later read, so it
 * waits for a plan the database actually returned that says the days ended
 * (or that a free type is already kept), with Premium a confirmed no on both
 * sides. A plan that failed to load is never an answer: useFreePlan keeps it
 * pending.
 *
 * @param {boolean|null|undefined} isPremium The app's own answer (is_premium).
 * @param {FreePlan|null|undefined} plan useFreePlan().plan
 * @param {{ planPending?: boolean }} [options]
 * @returns {PremiumExtrasStatus}
 */
export function premiumExtrasStatus(isPremium, plan, { planPending = false } = {}) {
  const on = premiumExtrasOn(isPremium, plan, { planPending });
  if (on === true) return 'on';
  if (on === null) return 'unknown';
  if (isPremium === false && plan && plan.premium !== true && (plan.trialEnded === true || Boolean(plan.freeType))) return 'ended';
  return 'off';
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
