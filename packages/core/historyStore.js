/* One copy of a user's watch history for the whole client.
 *
 * useHistory() is mounted in a dozen places at once (the app context, the
 * title panel, search, Discover, My Lists, ...). Each instance used to page
 * through the whole table on mount and again on every "history changed"
 * signal, so opening a title downloaded everything and one rating downloaded
 * it once per mounted instance. Every instance now reads this store instead:
 *
 * - one load in flight per user, which every instance awaits;
 * - local writes (log, rate, edit, remove) patch the shared rows, so every
 *   instance shows them at once with no read;
 * - a read from the server only when something this client did not write
 *   changed the table (an import, a sync, an undo, a bulk clear), on an
 *   explicit reload, or when the rows are older than `maxAgeMs` at mount;
 * - the copy of the rows kept on the device (`readCached`), when there is one,
 *   is what a reader draws from until the first read lands. It is never
 *   taken for loaded: that first read still runs, and replaces it.
 *
 * Plain JS with no React, Supabase or platform globals, so it runs under
 * `node --test` and on both apps. useHistory.js owns the instance.
 */

/**
 * @typedef {{ entries: any[], loading: boolean, loadError: boolean }} HistorySnapshot
 * @typedef {{
 *   fetchAll: (userId: string) => Promise<any[]>,
 *   onLoadError?: (error: unknown) => void,
 *   maxAgeMs?: number,
 *   reloadDelayMs?: number,
 *   foregroundMaxAgeMs?: number,
 *   now?: () => number,
 *   readCached?: (userId: string) => any[] | null | undefined,
 *   writeCached?: (userId: string, entries: any[]) => void,
 * }} HistoryStoreOptions
 */

const EMPTY_ENTRIES = Object.freeze([]);
/** Signed out: nothing to show and nothing to wait for. */
const SIGNED_OUT = Object.freeze({ entries: EMPTY_ENTRIES, loading: false, loadError: false });
/** A user whose rows have not been asked for yet. */
const NOT_LOADED = Object.freeze({ entries: EMPTY_ENTRIES, loading: true, loadError: false });

/** How long loaded rows are trusted before a newly mounted reader refreshes them. */
export const HISTORY_MAX_AGE_MS = 5 * 60 * 1000;
/* How long to wait after a change signal before reading. Long enough for the
   writer that signalled to claim it (see claimLocalWrite) and for a burst of
   signals to collapse into one read; short enough not to be noticed. */
export const HISTORY_RELOAD_DELAY_MS = 50;
/* How old the rows may be when the app comes back on screen before they are
   read again. Something logged on the phone should be on the web app by the
   time the person looks at it, and the other way round. */
export const HISTORY_FOREGROUND_MAX_AGE_MS = 30 * 1000;

/**
 * @param {HistoryStoreOptions} options
 */
export function createHistoryStore({
  fetchAll,
  onLoadError,
  maxAgeMs = HISTORY_MAX_AGE_MS,
  reloadDelayMs = HISTORY_RELOAD_DELAY_MS,
  foregroundMaxAgeMs = HISTORY_FOREGROUND_MAX_AGE_MS,
  now = Date.now,
  readCached,
  writeCached,
}) {
  /** userId -> per-user state. Keyed by user so one account never reads another's rows. */
  const states = new Map();
  /** userId -> Set of listeners. Kept apart from the rows so reset() cannot drop a mounted reader. */
  const listeners = new Map();
  let unclaimedSignals = 0;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let reloadTimer = null;

  function stateFor(userId) {
    let state = states.get(userId);
    if (!state) {
      const cached = readCached?.(userId);
      const fromDevice = Array.isArray(cached);
      state = {
        entries: fromDevice ? cached : EMPTY_ENTRIES,
        fromDevice,        // showing the device's copy until the first read lands
        loaded: false,     // a read has succeeded at least once
        loadedAt: 0,
        stale: false,      // changed outside this client while nobody was reading
        loadError: false,
        inflight: null,    // Promise<void> while a read (and its follow-ups) runs
        again: false,      // read once more when the current read finishes
        writes: 0,         // bumped by every local patch
        snapshot: fromDevice ? { entries: cached, loading: false, loadError: false } : NOT_LOADED,
      };
      states.set(userId, state);
    }
    return state;
  }

  function publish(userId, state) {
    const loading = !state.loaded && !state.fromDevice && !!state.inflight;
    const previous = state.snapshot;
    if (previous.entries !== state.entries || previous.loading !== loading || previous.loadError !== state.loadError) {
      state.snapshot = { entries: state.entries, loading, loadError: state.loadError };
    }
    listeners.get(userId)?.forEach((listener) => listener());
  }

  function hasReaders(userId) {
    return (listeners.get(userId)?.size ?? 0) > 0;
  }

  /**
   * Read the user's rows. Joins the read already in flight; `again` asks for
   * one more read after it, for a caller that needs rows newer than a read
   * which may have started before their change.
   */
  function load(userId, { again = false } = {}) {
    const state = stateFor(userId);
    if (state.inflight) {
      if (again) state.again = true;
      return state.inflight;
    }
    const run = async () => {
      let repeat = true;
      while (repeat) {
        repeat = false;
        state.again = false;
        const writesAtStart = state.writes;
        try {
          const rows = await fetchAll(userId);
          if (states.get(userId) !== state) return; // reset or released meanwhile
          if (state.writes !== writesAtStart) {
            /* A local write landed while this read was out. The rows may
               predate it, and showing them would undo what the person just
               did on screen. Keep the patched rows and read again. */
            repeat = true;
            continue;
          }
          state.entries = rows;
          writeCached?.(userId, rows);
          state.loaded = true;
          state.loadedAt = now();
          state.stale = false;
          state.loadError = false;
          repeat = state.again;
          if (repeat) publish(userId, state);
        } catch (error) {
          if (states.get(userId) !== state) return;
          state.loadError = true;
          onLoadError?.(error);
          // Not retried here: the next signal, mount or reload() tries again.
        }
      }
    };
    state.loadError = false;
    state.inflight = run().finally(() => {
      if (states.get(userId) !== state) return;
      state.inflight = null;
      publish(userId, state);
    });
    publish(userId, state);
    return state.inflight;
  }

  function flushSignals() {
    reloadTimer = null;
    if (unclaimedSignals <= 0) return;
    unclaimedSignals = 0;
    for (const [userId, state] of states) {
      if (hasReaders(userId)) void load(userId, { again: true });
      else state.stale = true; // refreshed when someone next reads it
    }
  }

  return {
    /**
     * The rows to render. The same object is returned until something changes.
     * @param {string|null|undefined} userId
     * @returns {HistorySnapshot}
     */
    getSnapshot(userId) {
      if (!userId) return SIGNED_OUT;
      // A first render happens before ensureLoaded(): if the device holds a
      // copy, that render draws from it and not from an empty, loading list.
      const state = states.get(userId) ?? (Array.isArray(readCached?.(userId)) ? stateFor(userId) : null);
      return state?.snapshot ?? NOT_LOADED;
    },

    /**
     * The current rows, for a write that needs them now and not as of the last render.
     * @param {string|null|undefined} userId
     * @returns {any[]}
     */
    getEntries(userId) {
      return (userId && states.get(userId)?.entries) || EMPTY_ENTRIES;
    },

    /**
     * @param {string|null|undefined} userId
     * @param {() => void} listener
     * @returns {() => void} unsubscribe
     */
    subscribe(userId, listener) {
      if (!userId) return () => {};
      if (!listeners.has(userId)) listeners.set(userId, new Set());
      listeners.get(userId).add(listener);
      return () => {
        const set = listeners.get(userId);
        set?.delete(listener);
        if (set && !set.size) listeners.delete(userId);
      };
    },

    /**
     * Called by each reader as it mounts. Reads only when there is nothing
     * loaded, the rows are stale, or they are older than `maxAgeMs`; otherwise
     * the reader shares what is already here.
     * @param {string|null|undefined} userId
     * @returns {Promise<void>}
     */
    ensureLoaded(userId) {
      if (!userId) return Promise.resolve();
      const state = stateFor(userId);
      if (state.inflight) return state.inflight;
      if (state.loaded && !state.stale && now() - state.loadedAt <= maxAgeMs) return Promise.resolve();
      return load(userId);
    },

    /**
     * The app is on screen again (a tab shown, the phone app reopened). Rows
     * older than `foregroundMaxAgeMs` are read again behind what is showing:
     * once per user with a mounted reader, however many readers there are. A
     * read already in flight is left alone, so a burst of these starts one
     * read at most; when it lands the rows are fresh and the rest do nothing.
     */
    appBecameVisible() {
      for (const [userId, state] of states) {
        if (!hasReaders(userId) || state.inflight || !state.loaded) continue;
        if (now() - state.loadedAt > foregroundMaxAgeMs) void load(userId);
      }
    },

    /**
     * Read from the server now. Resolves once rows fetched after this call are in.
     * @param {string|null|undefined} userId
     * @returns {Promise<void>}
     */
    reload(userId) {
      if (!userId) return Promise.resolve();
      return load(userId, { again: true });
    },

    /**
     * Patch the shared rows after a write this client made. Every reader sees
     * the result at once; nothing is read from the server.
     * @param {string|null|undefined} userId
     * @param {(entries: any[]) => any[]} patch
     */
    mutate(userId, patch) {
      if (!userId) return;
      const state = stateFor(userId);
      state.entries = patch(state.entries);
      // Once the server's rows are in, the device copy follows every change.
      if (state.loaded) writeCached?.(userId, state.entries);
      state.writes += 1;
      publish(userId, state);
    },

    /**
     * The table changed and the rows here may not show it (HISTORY_CHANGED_EVENT).
     * Schedules one read for every user with a mounted reader, however many
     * signals arrive together. A writer that has already patched the rows
     * calls claimLocalWrite() to take its own signal back.
     */
    noteChanged() {
      unclaimedSignals += 1;
      if (reloadTimer == null) reloadTimer = setTimeout(flushSignals, reloadDelayMs);
    },

    /**
     * Take back one signal: the caller made that write and has patched the
     * rows itself. Signals are emitted synchronously inside the write, so the
     * writer's own continuation always runs before the delayed read does. A
     * signal from anyone else in the same window is still counted, and still
     * causes a read.
     */
    claimLocalWrite() {
      if (unclaimedSignals > 0) unclaimedSignals -= 1;
      if (!unclaimedSignals && reloadTimer != null) { clearTimeout(reloadTimer); reloadTimer = null; }
    },

    /**
     * Forget a user's rows once nobody is reading them (the account changed).
     * @param {string|null|undefined} userId
     */
    release(userId) {
      if (!userId || hasReaders(userId)) return;
      states.delete(userId);
    },

    /**
     * Sign-out: forget every user's rows. A read still in flight is discarded.
     * A reader that is somehow still mounted gets a fresh read, not an empty
     * list it would take for the truth.
     */
    reset() {
      states.clear();
      unclaimedSignals = 0;
      if (reloadTimer != null) { clearTimeout(reloadTimer); reloadTimer = null; }
      for (const userId of [...listeners.keys()]) void load(userId);
    },
  };
}
