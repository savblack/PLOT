// The Notifications page (Stage B; Figma "Web / Notifications" and
// "Mobile / Notifications"). Shared by web and iPhone. A string another
// catalog module already owns is read from there.

import { COMMON } from './common.js';
import {
  ALERT_NOTIFICATIONS, NEW_EPISODE_NOTIFICATION, NOTIFICATIONS_EMPTY, NOTIFICATIONS_PAGE, SMART_LIST_DIGEST,
} from './notifications.js';

export const NOTIFICATIONS_STAGE_B = {
  back: COMMON.back,
  markAllRead: NOTIFICATIONS_PAGE.markAllRead,
  // The gear on a phone: opens Settings, Viewing, where alerts are chosen.
  alerts: NOTIFICATIONS_EMPTY.action,
  groups: { today: NOTIFICATIONS_PAGE.today, earlier: NOTIFICATIONS_PAGE.earlier },
  // Read out for the dot on a row that has not been seen.
  unread: 'Unread',
  loading: 'Loading your notifications',
  empty: NOTIFICATIONS_EMPTY,

  // A title row is one line: "Severance: season 2, episode 5 is out".
  headline: (title, phrase) => `${title}: ${phrase}`,
  /** @param {{ season: number, episode: number, count: number }} ep */
  episode: ({ season, episode, count }) => {
    if (count > 1 && episode === 1) return `season ${season} is out, ${count} episodes`;
    if (count > 1) return `season ${season}, episodes ${episode} to ${episode + count - 1} are out`;
    return `season ${season}, episode ${episode} is out`;
  },
  movie: { theatrical: 'in theaters now', digital: 'out to watch at home now' },
  /** @param {string | null | undefined} provider */
  streaming: (provider) => (provider ? `now on ${provider}` : 'now streaming'),
  /** @param {string | null | undefined} provider */
  free: (provider) => (provider ? `now free on ${provider}` : 'now free to watch'),
  untitled: ALERT_NOTIFICATIONS.untitled,

  // The quiet second line, before the time.
  newEpisode: NEW_EPISODE_NOTIFICATION.badge,
  newEpisodes: NEW_EPISODE_NOTIFICATION.badgePlural,
  saved: 'You saved this',
  /** @param {Array<string | null | undefined>} parts */
  detail: (parts) => parts.filter(Boolean).join(' · '),

  digestTitle: SMART_LIST_DIGEST.title,
  digestLists: SMART_LIST_DIGEST.lists,

  requests: NOTIFICATIONS_PAGE.requests,
  wantsToFollow: NOTIFICATIONS_PAGE.wantsToFollow,
  approve: NOTIFICATIONS_PAGE.approve,
  decline: NOTIFICATIONS_PAGE.decline,
};
