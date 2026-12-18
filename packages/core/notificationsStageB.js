// The Notifications page (Stage B): the feed as rows the page can draw
// without knowing one notification type from another. Shared by web and
// iPhone, so both say the same thing about the same row.
//
// Which rows are dropped and which day a row belongs to is
// notificationGroups.js; the wording is copy/notificationsStageB.js.

import { NOTIFICATIONS_STAGE_B as N } from './copy/notificationsStageB.js';
import { alertBadge, alertPhrase, notificationPhrase } from './copy/notifications.js';
import { actorName, groupNotifications, isAlertNotification, isTitleNotification, smartListDigest } from './notificationGroups.js';

/** @typedef {import('./notificationGroups.js').NotificationRow} NotificationRow */

/**
 * Where a row goes when it is opened.
 * @typedef {{ type: 'title', tmdbId: number, mediaType: 'movie' | 'tv' }
 *   | { type: 'person', username: string | null, notification: string }
 *   | { type: 'smartLists', lists: Array<{ id: string, name: string, count: number }> }} NotificationTarget
 */

/**
 * One row of the page.
 * @typedef {Object} NotificationItem
 * @property {string} id
 * @property {'title' | 'person' | 'digest'} kind  title and digest rows lead with a poster, person rows with a face
 * @property {string} headline
 * @property {string} detail  the second line, without the time
 * @property {string | null} posterPath
 * @property {string | null} avatarUrl
 * @property {string} name  who the avatar is, for its initial
 * @property {string} createdAt
 * @property {NotificationTarget} target
 */

/** A title row's words after the colon. @param {NotificationRow} n */
function titlePhraseB(n) {
  if (n.type === 'streaming_arrival') return n.release_kind === 'free' ? N.free(n.provider_name) : N.streaming(n.provider_name);
  if (n.type === 'movie_release') return n.release_kind === 'digital' ? N.movie.digital : N.movie.theatrical;
  return N.episode({ season: n.season_number ?? 0, episode: n.episode_number ?? 0, count: n.episode_count && n.episode_count > 1 ? n.episode_count : 1 });
}

/**
 * One feed row, ready to draw.
 * @param {NotificationRow & { post_title?: string | null, smart_list_digest?: any }} n
 * @returns {NotificationItem}
 */
export function notificationItem(n) {
  const base = { id: n.id, posterPath: null, avatarUrl: null, name: '', createdAt: n.created_at };
  const digest = smartListDigest(n);
  if (digest) {
    return {
      ...base, kind: 'digest', headline: N.digestTitle(digest.count), detail: N.digestLists(digest.lists),
      posterPath: digest.posters[0] ?? null, target: { type: 'smartLists', lists: digest.lists },
    };
  }
  const title = { type: /** @type {'title'} */ ('title'), tmdbId: /** @type {number} */ (n.tmdb_id), mediaType: /** @type {'movie' | 'tv'} */ (n.media_type === 'movie' ? 'movie' : 'tv') };
  if (isAlertNotification(n)) {
    // Premium alerts keep their own sentence: it names the person and the service.
    return { ...base, kind: 'title', headline: `${n.media_title || N.untitled}${alertPhrase(n) ?? ''}`, detail: alertBadge(n), posterPath: n.media_poster_path ?? null, target: title };
  }
  if (isTitleNotification(n)) {
    const detail = n.type === 'new_episode' ? ((n.episode_count ?? 1) > 1 ? N.newEpisodes : N.newEpisode) : N.saved;
    return { ...base, kind: 'title', headline: N.headline(n.media_title || N.untitled, titlePhraseB(n)), detail, posterPath: n.media_poster_path ?? null, target: title };
  }
  const name = actorName(n);
  return {
    ...base, kind: 'person', headline: `${name} ${notificationPhrase(n.type)}`, detail: n.post_title || '',
    avatarUrl: n.actor_avatar_url ?? null, name, target: { type: 'person', username: n.actor_username ?? null, notification: n.type },
  };
}

/**
 * The feed in the page's two groups, newest first: today, then everything
 * before it. Follow requests are answered in their own card, so their rows
 * are dropped (groupNotifications), and followers are not rolled together:
 * every row is its own line.
 *
 * @param {NotificationRow[]} list newest first
 * @param {number} [now]
 * @returns {Array<{ key: 'today' | 'earlier', items: NotificationItem[] }>}
 */
export function notificationFeed(list, now = Date.now()) {
  const { groups } = groupNotifications(list, now, { rollupMin: Infinity });
  const today = [];
  const earlier = [];
  for (const group of groups) (group.key === 'today' ? today : earlier).push(...group.items.map(notificationItem));
  return /** @type {Array<{ key: 'today' | 'earlier', items: NotificationItem[] }>} */ ([
    { key: 'today', items: today }, { key: 'earlier', items: earlier },
  ].filter(group => group.items.length));
}
