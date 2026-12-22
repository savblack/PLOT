import { useEffect, useState } from 'react';
import { FAILED_ACTIONS, reportActionFailure } from './actionFailures.js';
import { getConfig } from './config.js';

/** @param {string[]} items @param {string} query */
export function rememberSearch(items, query) {
  const text = query.trim();
  if (!text) return items;
  return [text, ...items.filter(item => item.toLowerCase() !== text.toLowerCase())].slice(0, 5);
}

/**
 * Keep only the final settled query when the person clears the field.
 * No persistent storage, no search terms in analytics.
 * @param {string|null|undefined} userId
 * @param {string} query
 * @param {boolean} settled
 * @param {(value:string) => void} setQuery
 */
export function useRecentSearches(userId, query, settled, setQuery) {
  const [state, setState] = useState({ userId, items: /** @type {string[]} */ ([]), pending: '' });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- record the transition from a completed search to an empty field
    setState(last => {
      const same = userId && last.userId === userId;
      const items = same ? last.items : [];
      if (!userId || !query.trim()) {
        return { userId, items: same ? rememberSearch(items, last.pending) : [], pending: '' };
      }
      return { userId, items, pending: settled ? query : same ? last.pending : '' };
    });
  }, [userId, query, settled]);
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
  };
}
