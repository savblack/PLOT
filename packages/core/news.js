/* The news shelf on Home: headlines about movies and TV, each with Plot's own
 * artwork for the title it is about and a link to the publication's article.
 *
 * The rows are written by the news-refresh Edge Function
 * (supabase/functions/news-refresh, rules in _shared/newsFeed.js). This module
 * is the reading side, shared by web and iPhone: which posts Home shows, the
 * line under a headline, and what the open event carries.
 */

import { supabase } from './supabase.js';
import { cardMetaLine } from './media.js';
import { EVENTS } from './analyticsEvents.js';
import { oncePerSession } from './oncePerSession.js';

/** Posts on Home at once. It is a shelf among others, not a news page. */
export const NEWS_HOME_LIMIT = 6;
/** Rows read to fill it: several publications cover the same title on a busy day. */
const NEWS_FETCH_LIMIT = 40;

/**
 * @typedef {Object} NewsPost
 * @property {number} id
 * @property {string} source_id      The publication, e.g. 'deadline'.
 * @property {string} source_name    Its name as shown, e.g. 'Deadline'.
 * @property {string} url            The publication's article (https).
 * @property {string} headline       The publication's headline, unedited.
 * @property {string} published_at   ISO timestamp.
 * @property {number} tmdb_id
 * @property {'movie' | 'tv'} media_type
 * @property {string} media_title
 * @property {string | null} poster_path
 * @property {string | null} backdrop_path
 * @property {string | null} release_date
 */

/** Only an https link is ever handed to a browser, whatever the row says. */
function isHttpsUrl(value) {
  try { return new URL(String(value)).protocol === 'https:'; } catch { return false; }
}

/**
 * The posts Home shows: newest first, one per title (the newest story about
 * it), so one busy title cannot fill the shelf. A row missing what a post
 * needs is dropped.
 *
 * @param {any[] | null | undefined} rows
 * @param {{ limit?: number }} [options]
 * @returns {NewsPost[]}
 */
export function newsForHome(rows, { limit = NEWS_HOME_LIMIT } = {}) {
  const usable = (rows ?? []).filter(row => row
    && isHttpsUrl(row.url)
    && typeof row.headline === 'string' && row.headline.trim()
    && typeof row.source_name === 'string' && row.source_name.trim()
    && Number.isInteger(row.tmdb_id) && row.tmdb_id > 0
    && (row.media_type === 'movie' || row.media_type === 'tv')
    && !Number.isNaN(Date.parse(row.published_at)));
  usable.sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at));
  const seen = new Set();
  const out = [];
  for (const row of usable) {
    const key = `${row.media_type}-${row.tmdb_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * The line under a headline: the title the story is about and the usual card
 * meta, "Harbor · 2026 · TV".
 * @param {NewsPost} post
 * @returns {string}
 */
export function newsMetaLine(post) {
  const meta = cardMetaLine({ release_date: post.release_date, media_type: post.media_type });
  return [post.media_title, meta].filter(Boolean).join(' · ');
}

/**
 * Props for EVENTS.NEWS_POST_OPENED, the same from both apps. The headline and
 * the link stay out of analytics.
 * @param {NewsPost} post
 */
export function newsOpenedProps(post) {
  return { source_id: post.source_id, tmdb_id: post.tmdb_id, media_type: post.media_type };
}

/**
 * Count that the news shelf was seen: EVENTS.NEWS_SHELF_VIEWED, once per
 * session for this viewer. Each app calls this when the shelf has scrolled on
 * screen (not when Home loads: the shelf sits well down the page), and passes
 * its own `track`. Nothing is counted for a shelf with no posts, which is not
 * drawn.
 * @param {{ userId: string | null | undefined, posts: unknown[], track: (event: string, props: { post_count: number }) => void }} args
 * @returns {boolean} true when the event was sent
 */
export function countNewsShelfSeen({ userId, posts, track }) {
  if (!userId || !posts?.length) return false;
  return oncePerSession(`news-shelf-viewed:${userId}`, () => track(EVENTS.NEWS_SHELF_VIEWED, { post_count: posts.length }));
}

/**
 * Read the newest published posts. Row level security returns published rows
 * only, to a signed-in reader.
 * @returns {Promise<NewsPost[]>} empty on any failure: the shelf is simply not drawn.
 */
export async function fetchNewsPosts() {
  const { data, error } = await supabase
    .from('news_posts')
    .select('id, source_id, source_name, url, headline, published_at, tmdb_id, media_type, media_title, poster_path, backdrop_path, release_date')
    .eq('status', 'published')
    .order('published_at', { ascending: false })
    .limit(NEWS_FETCH_LIMIT);
  if (error) return [];
  return newsForHome(data);
}

/* ── Reading list ──
 * The stories a person saved from the shelf (news_saves, 20261229200000). A
 * row is who, which story and when; the headline and link are read from
 * news_posts through the row, never copied.
 */

const POST_COLUMNS = 'id, source_id, source_name, url, headline, published_at, tmdb_id, media_type, media_title, poster_path, backdrop_path, release_date';

/** A stored row that has everything a post needs to be drawn and opened. */
function isUsablePost(row) {
  return !!row
    && isHttpsUrl(row.url)
    && typeof row.headline === 'string' && !!row.headline.trim()
    && typeof row.source_name === 'string' && !!row.source_name.trim()
    && Number.isInteger(row.tmdb_id) && row.tmdb_id > 0
    && (row.media_type === 'movie' || row.media_type === 'tv');
}

/**
 * The reading list as posts, newest save first. Unlike Home's shelf it keeps
 * every story, including two about one title: each was saved on purpose. A
 * save whose story can no longer be read is dropped.
 *
 * @param {any[] | null | undefined} rows news_saves rows with the story under `post`
 * @returns {NewsPost[]}
 */
export function readingListFrom(rows) {
  const usable = (rows ?? []).filter(row => row && isUsablePost(row.post));
  usable.sort((a, b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0));
  return usable.map(row => row.post);
}

/**
 * Read the signed-in person's reading list. Row level security returns their
 * own rows only.
 * @returns {Promise<{ posts: NewsPost[], error: any }>}
 */
export async function fetchReadingList() {
  const { data, error } = await supabase
    .from('news_saves')
    .select(`created_at, post:news_posts(${POST_COLUMNS})`)
    .order('created_at', { ascending: false });
  if (error) return { posts: [], error };
  return { posts: readingListFrom(data), error: null };
}

/**
 * Save a story. Saving one that is already saved (a second tap, the other
 * device) is a success, not an error.
 * @param {string} userId
 * @param {number} postId
 * @returns {Promise<{ error: any }>}
 */
export async function saveNewsPost(userId, postId) {
  const { error } = await supabase.from('news_saves').insert({ user_id: userId, post_id: postId });
  return { error: error && error.code !== '23505' ? error : null };
}

/**
 * Take a story off the reading list.
 * @param {string} userId
 * @param {number} postId
 * @returns {Promise<{ error: any }>}
 */
export async function unsaveNewsPost(userId, postId) {
  const { error } = await supabase.from('news_saves').delete().eq('user_id', userId).eq('post_id', postId);
  return { error: error ?? null };
}
