// Minimal platform-agnostic pub/sub used by shared hooks for cross-component
// signalling (e.g. "history changed"). Replaces direct `window` event usage so
// the same hook works on web and React Native (which has no `window`).

/* Emitted whenever a history row is written or removed. It lives here, with
   the bus, rather than in useHistory: the modules that *write* history have to
   emit it, and they shouldn't have to import a hook to do so. */
export const LISTS_CHANGED_EVENT = 'plot:lists-changed';
export const HISTORY_CHANGED_EVENT = 'plot:history-changed';
export const MEDIA_INTEGRATION_CHANGED_EVENT = 'plot:media-integration-changed';
/* Emitted by writes made outside useFavorites / useWatching (the undo toast's
   restores) so a mounted hook reloads instead of serving stale rows. */
export const FAVOURITES_CHANGED_EVENT = 'plot:favourites-changed';
export const WATCHING_CHANGED_EVENT = 'plot:watching-changed';
/* An episode was ticked or un-ticked on the title page's episode grid. */
export const EPISODES_CHANGED_EVENT = 'plot:episodes-changed';
/* Ask the app to open the share sheet on a card: { card, source }. Any
   surface can emit it (a toast, a notification); one host in each app
   listens and draws the sheet. */
export const SHARE_CARD_REQUESTED_EVENT = 'plot:share-card-requested';
/* Someone was just followed: { name, profilePath, upcoming }. Each app has one
   host that listens and draws the follow toast. */
export const PERSON_FOLLOWED_EVENT = 'plot:person-followed';
// A short confirmation for the shared notice toast: { message }.
export const NOTICE_EVENT = 'plot:notice';
/* The free-plan choice was made (freeType.js): every useFreePlan reads again. */
export const FREE_PLAN_CHANGED_EVENT = 'plot:free-plan-changed';

const listeners = new Map(); // event name -> Set<fn>

/** Subscribe to an event. Returns an unsubscribe function. */
export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => off(event, fn);
}

/** Unsubscribe a previously registered listener. */
export function off(event, fn) {
  listeners.get(event)?.delete(fn);
}

/** Emit an event to all current listeners. */
export function emit(event, payload) {
  listeners.get(event)?.forEach((fn) => {
    try { fn(payload); } catch (err) { console.error(`[events] listener for "${event}" threw`, err); }
  });
}
