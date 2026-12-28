import { useEffect, useRef, useState } from 'react';
import { FAILED_ACTIONS, reportActionFailure } from './actionFailures.js';
import { getConfig } from './config.js';

/** How many recent searches each account keeps on a device. */
export const RECENT_SEARCHES_LIMIT = 10;

/**
 * One list per account, so a shared device never shows one person's searches
 * to another.
 * @param {string} userId
 */
export function recentSearchesKey(userId) {
  return `plot_recent_searches:${userId}`;
}

/**
 * The sentences typed into "Describe what you want to watch" (iPhone) keep
 * their own list: they are requests, not titles, and are offered again on the
 * describe sheet rather than on Search.
 * @param {string} userId
 */
export function describeRequestsKey(userId) {
  return `plot_describe_requests:${userId}`;
}

/** @param {string[]} items @param {string} query */
export function rememberSearch(items, query) {
  const text = query.trim();
  if (!text) return items;
  return [text, ...items.filter(item => item.toLowerCase() !== text.toLowerCase())].slice(0, RECENT_SEARCHES_LIMIT);
}

/**
 * Read a stored list, dropping anything that is not a non-empty string.
 * @param {string | null | undefined} raw
 * @returns {string[]}
 */
export function parseRecentSearches(raw) {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter(item => typeof item === 'string' && item.trim()).slice(0, RECENT_SEARCHES_LIMIT);
  } catch {
    return [];
  }
}

/**
 * Searches made before the stored list finished loading go first.
 * @param {string[]} current @param {string[]} stored
 */
export function mergeRecentSearches(current, stored) {
  return [...current].reverse().reduce((items, text) => rememberSearch(items, text), stored);
}

/**
 * @typedef {object} RecentSearchStorage
 * @property {(key: string) => string | null | Promise<string | null>} getItem
 * @property {(key: string, value: string) => void | Promise<void>} setItem
 */

/**
 * Keep only the final settled query when the person clears the field.
 * Kept per account on this device when `storage` is given (localStorage on
 * web, AsyncStorage on iPhone); pass a stable object. Never sent anywhere,
 * and no search terms go to analytics.
 * @param {string|null|undefined} userId
 * @param {string} query
 * @param {boolean} settled
 * @param {(value:string) => void} setQuery
 * @param {RecentSearchStorage} [storage]
 */
export function useRecentSearches(userId, query, settled, setQuery, storage) {
  const [state, setState] = useState({
    userId,
    items: /** @type {string[]} */ ([]),
    pending: '',
    // The account whose stored list has been read (or cleared). Nothing is
    // saved before that, so a slow or failed read never overwrites the list.
    loadedFor: /** @type {string|null|undefined} */ (null),
    // What the read found ('' for nothing stored); null before a read.
    stored: /** @type {string|null} */ (null),
  });
  const written = useRef({ userId: /** @type {string|null|undefined} */ (null), value: '' });
  const latest = useRef(state);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- record the transition from a completed search to an empty field
    setState(last => {
      const same = userId && last.userId === userId;
      const items = same ? last.items : [];
      const loadedFor = same ? last.loadedFor : null;
      const stored = same ? last.stored : null;
      if (!userId || !query.trim()) {
        return { userId, items: same ? rememberSearch(items, last.pending) : [], pending: '', loadedFor, stored };
      }
      return { userId, items, pending: settled ? query : same ? last.pending : '', loadedFor, stored };
    });
  }, [userId, query, settled]);

  // Load this account's list once per account. A clear that lands first
  // wins; a read that fails leaves the stored list alone for this visit.
  useEffect(() => {
    if (!userId || !storage) return undefined;
    let live = true;
    Promise.resolve()
      .then(() => storage.getItem(recentSearchesKey(userId)))
      .then(raw => {
        if (!live) return;
        setState(last => (last.userId !== userId || last.loadedFor === userId) ? last
          : { ...last, items: mergeRecentSearches(last.items, parseRecentSearches(raw)), loadedFor: userId, stored: raw || '' });
      }, () => { /* unreadable: keep this visit's searches in memory only */ });
    return () => { live = false; };
  }, [userId, storage]);

  // Save after it has loaded, and only when the list itself changed.
  useEffect(() => {
    latest.current = state;
    if (!storage || !state.userId || state.loadedFor !== state.userId) return;
    if (written.current.userId !== state.userId) written.current = { userId: state.userId, value: state.stored ?? '' };
    const value = JSON.stringify(state.items);
    // Nothing stored and nothing to store: no need to write "[]".
    if (written.current.value === value || (state.stored === '' && !state.items.length && written.current.value === '')) return;
    written.current = { userId: state.userId, value };
    try {
      void Promise.resolve(storage.setItem(recentSearchesKey(state.userId), value)).catch(() => {});
    } catch { /* storage full or blocked: keep the list for this visit only */ }
  }, [storage, state]);

  // Leaving Search by opening a result unmounts it with the search still in
  // the field, so the field never clears. Keep that search too.
  useEffect(() => () => {
    const last = latest.current;
    if (!storage || !last.userId || last.loadedFor !== last.userId || !last.pending.trim()) return;
    try {
      void Promise.resolve(storage.setItem(recentSearchesKey(last.userId), JSON.stringify(rememberSearch(last.items, last.pending)))).catch(() => {});
    } catch { /* best effort */ }
  }, [storage]);

  return {
    items: userId && userId === state.userId ? state.items : [],
    open(/** @type {string} */ text) {
      if (!state.items.includes(text) || state.userId !== userId) return;
      try {
        setQuery(text);
      } catch (error) {
        reportActionFailure(FAILED_ACTIONS.RECENT_SEARCH_OPEN, error);
        return;
      }
      try { getConfig().onRecentSearchOpened?.(); } catch { /* analytics is best-effort */ }
    },
    clear() {
      if (!userId || state.userId !== userId) return;
      setState(last => last.userId !== userId ? last : { ...last, items: [], pending: '', loadedFor: userId });
      try { getConfig().onRecentSearchesCleared?.(); } catch { /* analytics is best-effort */ }
    },
  };
}
