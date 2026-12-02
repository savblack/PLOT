// Notifications on the History shell: requests first (folded in from the old
// /requests page), new followers rolled into one row, everything else by day.
// Option C from the 17 Sep 2026 Notifications canvas. Native parity: the
// grouping lives in @plot/core/notificationGroups.js.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../hooks/useApp.js';
import { useNotifications } from '../hooks/useNotifications.js';
import { useFollowRequests } from '../hooks/useFollowRequests.js';
import { useWatchTogether } from '@plot/core/useWatchTogether.js';
import { AcceptDialog } from './WatchTogetherParts.jsx';
import EmptyState from './EmptyState.jsx';
import { SHOW_WATCH_TOGETHER, SHOW_SHARED_LISTS } from '../launchFeatures.js';
import { COMMON } from '../copy/common.js';
import { notificationPhrase, alertPhrase, alertBadge, ALERT_NOTIFICATIONS, NOTIFICATIONS_EMPTY, NOTIFICATIONS_PAGE as T, titleBadge, titleFallback, titlePhrase, SMART_LIST_DIGEST } from '@plot/core/copy/notifications.js';
import { STREAMING_ALERTS } from '@plot/core/copy/streamingAlerts.js';
import { groupNotifications, notificationKind, actorName, rollupNames, isAlertNotification, isTitleNotification, smartListDigest } from '@plot/core/notificationGroups.js';
import { collectionPath, customListKey } from '@plot/core/listCollections.js';
import { relativeTime } from '@plot/core/date.js';
import { posterUrl, profileUrl } from '../utils/images.js';
import { PEOPLE } from '@plot/core/copy/people.js';
import { requestShareCard, CARD_IDS } from '@plot/core/shareCards.js';
import { useMonthWrapMoment } from '../hooks/useMonthWrapMoment.js';
import { SHARE_CARDS } from '../copy/shareCards.js';
import './NotificationsView.css';
import SharedAvatar from './Avatar.jsx';

const KindIcon = ({ kind }) => kind === 'request'
  ? <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></svg>
  : kind === 'follow'
    ? <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
    : <svg viewBox="0 0 24 24"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l8.8 8.8 8.8-8.8a5.5 5.5 0 0 0 0-7.8z" /></svg>;

// Title rows (Premium alerts, new_episode and movie_release) have no actor: the poster stands
// where the avatar would.
function Poster({ path }) {
  return path
    ? <img className="notif-poster" src={posterUrl(path, 'w92')} alt="" />
    : <span className="notif-poster" aria-hidden="true" />;
}

// A release-day row for someone you follow: their headshot sits on the poster's
// corner (board R2-3).
function PosterWithPerson({ path, personPath }) {
  const face = profileUrl(personPath, 'w92');
  return <span className="notif-poster-wrap">
    <Poster path={path} />
    {face && <img className="notif-poster-face" src={face} alt="" />}
  </span>;
}

// The weekly smart lists roll-up (C4): three posters fanned where an avatar
// would be, one sentence, the lists it came from, and See them.
function DigestRow({ n, digest, unread, now, onOpenSmartLists }) {
  return <div className="notif-row notif-digest">
    <span className={`notif-dot${unread ? '' : ' notif-dot--read'}`} aria-hidden="true" />
    <span className="notif-digest-stack" aria-hidden="true">
      {digest.posters.map(path => <img key={path} className="notif-digest-poster" src={posterUrl(path, 'w92')} alt="" />)}
    </span>
    <span className="notif-row-text">
      <span className="notif-row-line"><strong>{SMART_LIST_DIGEST.title(digest.count)}</strong></span>
      {digest.lists.length > 0 && <span className="hist-card-note notif-digest-lists">{SMART_LIST_DIGEST.lists(digest.lists)}</span>}
      <span className="hist-card-note notif-digest-time">{relativeTime(n.created_at, now)}</span>
    </span>
    <button type="button" className="btn btn-secondary btn-xs notif-digest-action" onClick={() => onOpenSmartLists?.(digest)}>{SMART_LIST_DIGEST.seeThem}</button>
  </div>;
}

function Avatar({ url, name, small = false, kind }) {
  return <span className="notif-avatar-wrap">
    <SharedAvatar src={url} name={name} size={small ? 32 : 44} stacked={small} />
    {kind && <span className={`notif-kind notif-kind--${kind}`} aria-hidden="true"><KindIcon kind={kind} /></span>}
  </span>;
}

/** Pure layout; data comes from the hooks in NotificationsView (and from a story). */
export function NotificationsPage({ list, requests, watchRequests = [], loading, onApprove, onDecline, onReviewWatch, onDeclineWatch, onOpen, onOpenTitle, onOpenPeople, onOpenSmartLists, onManageSmartLists, onManageAlerts, onMarkAllRead, now, region = null, wasUnread = () => false, moment = null, onShareMoment, onDismissMoment }) {
  const { rollup, groups } = useMemo(() => groupNotifications(list, now), [list, now]);
  const unread = list.filter(wasUnread).length;
  const requestTotal = requests.length + watchRequests.length;
  const empty = !loading && list.length === 0 && requestTotal === 0 && !moment;
  const labels = { today: T.today, yesterday: T.yesterday, earlier: T.earlier };
  return <div className="hist-page notif-page">
    {unread > 0
      ? <div className="hist-toolbar notif-toolbar">
        <span className="hist-toolbar-sub">{T.unreadCount(unread)}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onMarkAllRead}>{T.markAllRead}</button>
      </div>
      : !loading && !empty && <div className="notif-caught-up" role="status">
        <span className="notif-caught-up-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><polyline points="5 12.5 9.5 17 19 7.5" /></svg>
        </span>
        <span className="notif-caught-up-copy">
          <strong>{T.upToDate}</strong>
          <span>{T.upToDateBody}</span>
        </span>
      </div>}
    {loading ? <p className="hist-card-note notif-status" role="status">{COMMON.loading}</p>
      : empty ? <EmptyState title={NOTIFICATIONS_EMPTY.title} body={NOTIFICATIONS_EMPTY.body}
          action={onManageAlerts && <button type="button" className="btn btn-secondary btn-sm" onClick={onManageAlerts}>{NOTIFICATIONS_EMPTY.action}</button>} />
      : <div className="notif-body">
        {moment && <section className="hist-card notif-moment" aria-label={SHARE_CARDS.monthWrapTitle(moment.monthName)}>
          <div className="notif-moment-text">
            <strong>{SHARE_CARDS.monthWrapTitle(moment.monthName)}</strong>
            <span className="hist-card-note">{moment.sentence || SHARE_CARDS.monthWrapNoticeBody(moment.count, moment.monthName)}</span>
          </div>
          <div className="notif-moment-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={onShareMoment}>{SHARE_CARDS.shareTheCard}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onDismissMoment}>{SHARE_CARDS.dismiss}</button>
          </div>
        </section>}
        {requestTotal > 0 && <section className="notif-section">
          <div className="cal-stream-month"><h2 className="cal-stream-month-name">{T.requests}</h2><span className="cal-stream-month-count">{T.requestCount(requestTotal)}</span></div>
          <div className="notif-request-grid">
            {watchRequests.map(r => <div className="hist-card notif-request" key={`wt-${r.other_id}`}>
              <Avatar url={r.avatar_url} name={r.display_name || r.username} />
              <span className="notif-request-text">
                <button type="button" className="notif-request-name" onClick={() => onOpen?.(r.username)}>{r.display_name || r.username}</button>
                <span className="hist-card-note">@{r.username} · {T.wantsToWatchTogether}</span>
              </span>
              <span className="notif-request-actions">
                <button type="button" className="btn btn-primary btn-xs" onClick={() => onReviewWatch?.(r)}>{T.review}</button>
                <button type="button" className="btn btn-secondary btn-xs" onClick={() => onDeclineWatch?.(r)}>{T.decline}</button>
              </span>
            </div>)}
            {requests.map(r => <div className="hist-card notif-request" key={r.follower_id}>
              <Avatar url={r.avatar_url} name={r.display_name || r.username} />
              <span className="notif-request-text">
                <button type="button" className="notif-request-name" onClick={() => onOpen?.(r.username)}>{r.display_name || r.username}</button>
                <span className="hist-card-note">@{r.username} · {T.wantsToFollow}</span>
              </span>
              <span className="notif-request-actions">
                <button type="button" className="btn btn-primary btn-xs" onClick={() => onApprove(r.follower_id)}>{T.approve}</button>
                <button type="button" className="btn btn-secondary btn-xs" onClick={() => onDecline(r.follower_id)}>{T.decline}</button>
              </span>
            </div>)}
          </div>
        </section>}

        {rollup && <section className="notif-section">
          <div className="cal-stream-month"><h2 className="cal-stream-month-name">{T.newFollowers}</h2><span className="cal-stream-month-count">{T.thisWeek}</span></div>
          {(() => { const { names, tail } = rollupNames(rollup.items, T.others); return (
            <button type="button" className="hist-card notif-rollup interactive-surface" onClick={() => onOpen?.(rollup.items[0].actor_username)}>
              <span className={`notif-dot${rollup.unread && rollup.items.some(wasUnread) ? '' : ' notif-dot--read'}`} aria-hidden="true" />
              <span className="notif-stack">{rollup.items.slice(0, 3).map(n => <Avatar key={n.id} url={n.actor_avatar_url} name={actorName(n)} small />)}</span>
              <span className="notif-rollup-text">{names.map((name, i) => <span key={name}>{i > 0 && ', '}<strong>{name}</strong></span>)}{names.length > 0 && ' and '}<strong>{tail}</strong> {T.startedFollowing}</span>
              <span className="hist-card-note notif-time">{T.peopleCount(rollup.items.length)}</span>
            </button>
          ); })()}
        </section>}

        {groups.length > 0 && <section className="notif-section">
          {(requests.length > 0 || rollup) && <div className="cal-stream-month"><h2 className="cal-stream-month-name">{T.everythingElse}</h2></div>}
          {groups.map(group => <div className="notif-group" key={group.key}>
            <div className="notif-group-label">{labels[group.key]}</div>
            <div className="notif-rows">
              {group.items.map(n => smartListDigest(n)
                ? <DigestRow key={n.id} n={n} digest={smartListDigest(n)} unread={wasUnread(n)} now={now} onOpenSmartLists={onOpenSmartLists} />
                : isAlertNotification(n)
                ? <button type="button" className="notif-row interactive-surface" key={n.id} onClick={() => onOpenTitle?.(n.tmdb_id, n.media_type)}>
                  <span className={`notif-dot${wasUnread(n) ? '' : ' notif-dot--read'}`} aria-hidden="true" />
                  <PosterWithPerson path={n.media_poster_path} personPath={n.person_profile_path} />
                  <span className="notif-row-text">
                    <span className="notif-badge">{alertBadge(n)}</span>
                    <span className="notif-row-line"><strong>{n.media_title || ALERT_NOTIFICATIONS.untitled}</strong>{alertPhrase(n)}</span>
                  </span>
                  <span className="hist-card-note notif-time">{relativeTime(n.created_at, now, region)}</span>
                </button>
                : isTitleNotification(n)
                ? <button type="button" className="notif-row interactive-surface" key={n.id} onClick={() => onOpenTitle?.(n.tmdb_id, n.media_type)}>
                  <span className={`notif-dot${wasUnread(n) ? '' : ' notif-dot--read'}`} aria-hidden="true" />
                  <Poster path={n.media_poster_path} />
                  <span className="notif-row-text">
                    <span className="notif-badge">{titleBadge(n)}</span>
                    <span className="notif-row-line"><strong>{n.media_title || titleFallback(n)}</strong> {titlePhrase(n)}</span>
                  </span>
                  <span className="hist-card-note notif-time">{relativeTime(n.created_at, now, region)}</span>
                </button>
                : <button type="button" className="notif-row interactive-surface" key={n.id} onClick={() => onOpen?.(n.actor_username, n.type)}>
                <span className={`notif-dot${wasUnread(n) ? '' : ' notif-dot--read'}`} aria-hidden="true" />
                <Avatar url={n.actor_avatar_url} name={actorName(n)} kind={notificationKind(n.type)} />
                <span className="notif-row-text"><strong>{actorName(n)}</strong> {notificationPhrase(n.type)}{n.post_title && <span className="hist-card-note"> · {n.post_title}</span>}</span>
                <span className="hist-card-note notif-time">{relativeTime(n.created_at, now, region)}</span>
              </button>)}
            </div>
          </div>)}
          {list.some(n => n.type === 'person_release') && (
            <button type="button" className="hist-card notif-people-footer interactive-surface" onClick={onOpenPeople}>
              <span className="notif-people-footer-text">{PEOPLE.notificationsFooter.body}</span>
              <span className="notif-people-footer-link">{PEOPLE.notificationsFooter.link}</span>
            </button>
          )}
          {onManageAlerts && list.some(n => n.type === 'streaming_arrival') && (
            <button type="button" className="hist-card notif-people-footer interactive-surface" onClick={onManageAlerts}>
              <span className="notif-people-footer-text">{STREAMING_ALERTS.notificationsFooter.body}</span>
              <span className="notif-people-footer-link">{STREAMING_ALERTS.notificationsFooter.link}</span>
            </button>
          )}
          {onManageSmartLists && list.some(n => smartListDigest(n)) && (
            <button type="button" className="hist-card notif-people-footer notif-digest-footer interactive-surface" onClick={onManageSmartLists}>
              <span className="notif-people-footer-text">{SMART_LIST_DIGEST.manageBody}</span>
              <span className="notif-people-footer-link">{SMART_LIST_DIGEST.manageLink}</span>
            </button>
          )}
        </section>}
        {!groups.length && !rollup && requestTotal > 0 && <p className="hist-card-note notif-status">{T.nothingElse}</p>}
      </div>}
  </div>;
}

// Watch together notifications open the feature, not the sender's profile.
function notificationPath(username, type) {
  const u = encodeURIComponent(username);
  if (SHOW_WATCH_TOGETHER && type === 'watch_together_session') return `/together/join/${u}`;
  if (SHOW_WATCH_TOGETHER && type === 'watch_together_accepted') return `/together/with/${u}`;
  if ((SHOW_WATCH_TOGETHER || SHOW_SHARED_LISTS) && type === 'watch_together_list') return '/my-lists';
  return `/u/${username}`;
}

export default function NotificationsView() {
  const { user, profile, openPanel } = useApp();
  const navigate = useNavigate();
  const { list, loading, refreshList, markAllRead } = useNotifications(user?.id);
  const { requests, loading: requestsLoading, approve, decline } = useFollowRequests(user?.id);
  const watch = useWatchTogether(SHOW_WATCH_TOGETHER ? user?.id : null);
  const [reviewing, setReviewing] = useState(null);
  // Snapshot the rows that were unread when the page opened. They keep their
  // dots until the person explicitly uses the Option C "Mark all read" action.
  const [unreadIds, setUnreadIds] = useState(null);
  const [now] = useState(() => Date.now());
  // Last month, wrapped: a client-side notice in the first week of the month.
  const [today] = useState(() => new Date());
  const { moment, dismiss: dismissMoment } = useMonthWrapMoment(user?.id, today);
  useEffect(() => { refreshList(); }, [refreshList]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- snapshot the unread set once the first load lands
    if (unreadIds === null && !loading && list.length) setUnreadIds(new Set(list.filter(n => !n.read_at || Date.parse(n.read_at) > Date.now() - 5000).map(n => n.id)));
  }, [list, loading, unreadIds]);
  const handleMarkAllRead = async () => {
    await markAllRead();
    setUnreadIds(new Set());
  };
  return <>
    <NotificationsPage list={list} requests={requests} watchRequests={watch.incoming} loading={loading || requestsLoading} now={now} region={profile?.region}
      onApprove={approve} onDecline={decline} onOpen={(username, type) => { if (username) navigate(notificationPath(username, type)); }}
      onOpenTitle={(tmdbId, mediaType) => openPanel(tmdbId, mediaType === 'movie' ? 'movie' : 'tv', 'notification')}
      onReviewWatch={setReviewing} onDeclineWatch={r => watch.respond(r.other_id, false)}
      onOpenPeople={() => navigate('/your-people')}
      /* One list: open it. Several: My Lists, where each says how many are new. */
      onOpenSmartLists={digest => navigate(digest.lists.length === 1 ? collectionPath(customListKey(digest.lists[0].id)) : '/my-lists')}
      onManageSmartLists={() => navigate('/my-lists')}
      onManageAlerts={() => navigate('/settings?section=viewing')}
      onMarkAllRead={handleMarkAllRead}
      wasUnread={n => unreadIds?.has(n.id) ?? false}
      moment={moment}
      onShareMoment={() => requestShareCard({ card: CARD_IDS.MONTH_WRAP, source: 'notification' })}
      onDismissMoment={dismissMoment} />
    {reviewing && <AcceptDialog person={reviewing} viewer={profile}
      onClose={() => setReviewing(null)}
      onDecline={() => { watch.respond(reviewing.other_id, false); setReviewing(null); }}
      onAccept={shareFull => { watch.respond(reviewing.other_id, true, shareFull); setReviewing(null); }} />}
  </>;
}
