import { useEffect, useState } from 'react';
import { NEWS_ENABLED } from './features.js';
import { fetchNewsPosts } from './news.js';

/**
 * The posts for Home's news shelf. Empty while NEWS_ENABLED is off, while
 * signed out, while loading and when the read fails: Home draws no shelf for
 * an empty list.
 *
 * @param {{ userId?: string | null }} options
 * @returns {import('./news.js').NewsPost[]}
 */
export function useNews({ userId }) {
  const [posts, setPosts] = useState(/** @type {import('./news.js').NewsPost[]} */ ([]));
  const enabled = NEWS_ENABLED && !!userId;

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    fetchNewsPosts().then((found) => { if (!cancelled) setPosts(found); });
    return () => { cancelled = true; };
  }, [enabled]);

  return enabled ? posts : [];
}
