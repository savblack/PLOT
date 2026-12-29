import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { NEWS_ENABLED } from './features.js';
import { fetchReadingList, newsOpenedProps, saveNewsPost, unsaveNewsPost } from './news.js';
import { getConfig } from './config.js';
import { reportActionFailure, FAILED_ACTIONS } from './actionFailures.js';

/* The reading list: news stories saved from Home's shelf.
 *
 * One list for the whole app, held here rather than in each screen: Home saves
 * a story and the profile's Reading list shelf, already on screen in another
 * tab, has it at once. A save shows straight away and is put back if the
 * server refuses it.
 */

/** @typedef {import('./news.js').NewsPost} NewsPost */

const NO_POSTS = /** @type {NewsPost[]} */ ([]);
/** @type {{ userId: string | null, posts: NewsPost[], loaded: boolean }} */
let state = { userId: null, posts: NO_POSTS, loaded: false };
const listeners = new Set();
/** The account a read is in flight for, so two screens mounting together read once. */
let loadingFor = /** @type {string | null} */ (null);
/** Stories with a save or removal on its way. A second tap waits for the first:
 *  two requests for one story can land in either order and leave the bookmark
 *  and the server disagreeing. */
const inFlight = new Set();
/** A read that failed is tried again a few times, so one dropped request does
 *  not leave every bookmark empty until the app is reopened. */
const RETRY_MS = 4000;
const MAX_RETRIES = 3;
let retryTimer = /** @type {any} */ (null);

function set(next) {
  state = next;
  for (const listener of listeners) listener();
}
function subscribe(listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
const snapshot = () => state;

async function load(userId, attempt = 0) {
  if (loadingFor === userId) return;
  loadingFor = userId;
  const { posts, error } = await fetchReadingList();
  if (loadingFor !== userId) return;
  loadingFor = null;
  if (error) {
    // Still unloaded. Try again while a screen is showing this account's list.
    if (attempt < MAX_RETRIES && listeners.size > 0) {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => { if (state.userId === userId && !state.loaded) void load(userId, attempt + 1); }, RETRY_MS);
    }
    return;
  }
  // Keep a story saved while the read was on its way.
  const kept = state.userId === userId ? state.posts.filter(p => !posts.some(q => q.id === p.id)) : [];
  set({ userId, posts: [...kept, ...posts], loaded: true });
}

/** Test seam: forget the list between tests. */
export function resetReadingListForTests() {
  loadingFor = null;
  clearTimeout(retryTimer);
  inFlight.clear();
  state = { userId: null, posts: NO_POSTS, loaded: false };
  listeners.clear();
}

/**
 * Save a story, or take it off the list if it is there.
 * @param {string} userId
 * @param {NewsPost} post
 * @returns {Promise<boolean>} whether the change was kept
 */
export async function toggleReadingListPost(userId, post) {
  if (!userId || !post) return false;
  const flightKey = `${userId}:${post.id}`;
  if (inFlight.has(flightKey)) return false;
  inFlight.add(flightKey);
  try {
    return await toggleOnce(userId, post);
  } finally {
    inFlight.delete(flightKey);
  }
}

async function toggleOnce(userId, post) {
  const before = state.userId === userId ? state.posts : NO_POSTS;
  const saved = before.some(p => p.id === post.id);
  const base = { userId, loaded: state.userId === userId && state.loaded };
  set({ ...base, posts: saved ? before.filter(p => p.id !== post.id) : [post, ...before] });
  const { error } = saved ? await unsaveNewsPost(userId, post.id) : await saveNewsPost(userId, post.id);
  if (error) {
    // Put back only this story, so another save made meanwhile is not lost.
    if (state.userId === userId) {
      const now = state.posts;
      set({ ...state, posts: saved ? (now.some(p => p.id === post.id) ? now : [post, ...now]) : now.filter(p => p.id !== post.id) });
    }
    reportActionFailure(saved ? FAILED_ACTIONS.NEWS_POST_UNSAVE : FAILED_ACTIONS.NEWS_POST_SAVE, error, { ...newsOpenedProps(post), notice: false });
    return false;
  }
  getConfig().onNewsSave?.({ ...newsOpenedProps(post), saved: !saved });
  return true;
}

/**
 * The signed-in person's reading list. Empty while NEWS_ENABLED is off, while
 * signed out and until the first read lands.
 *
 * @param {{ userId?: string | null }} options
 * @returns {{ posts: NewsPost[], isSaved: (postId: number) => boolean, toggle: (post: NewsPost) => Promise<boolean> }}
 */
export function useReadingList({ userId }) {
  const enabled = NEWS_ENABLED && !!userId;
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  const mine = enabled && current.userId === userId;

  useEffect(() => {
    if (!enabled) return;
    if (state.userId === userId && state.loaded) return;
    // Another account's list never shows under this one.
    if (state.userId !== userId) set({ userId: /** @type {string} */ (userId), posts: NO_POSTS, loaded: false });
    void load(/** @type {string} */ (userId));
  }, [enabled, userId]);

  const posts = mine ? current.posts : NO_POSTS;
  const isSaved = useCallback((postId) => posts.some(p => p.id === postId), [posts]);
  const toggle = useCallback((post) => (enabled ? toggleReadingListPost(/** @type {string} */ (userId), post) : Promise.resolve(false)), [enabled, userId]);
  return { posts, isSaved, toggle };
}
