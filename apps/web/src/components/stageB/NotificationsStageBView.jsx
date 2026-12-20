// Notifications (Figma "Web / Notifications" and "Mobile / Notifications";
// Stage B). Render only: NotificationsStageB.jsx owns the data, so Storybook
// can draw every state. Shown at /notifications while STAGE_B_ENABLED is on.
//
// Today, then Earlier. A row is a poster (or a face), one line of news, a
// quiet line with the time, and a dot while it has not been seen. Follow
// requests, when there are any, are answered in their own card first.
//
// Mobile: no Stage B Notifications screen yet (same rows from @plot/core/notificationsStageB.js).
import { NOTIFICATIONS_STAGE_B } from '@plot/core/copy/notificationsStageB.js';
import { relativeTime } from '@plot/core/date.js';
import { titleForView } from '@plot/core/navigation.js';
import { posterUrl } from '../../utils/images.js';
import Avatar from '../Avatar.jsx';
import Icon from '../Icon.jsx';
import './NotificationsStageB.css';

const T = NOTIFICATIONS_STAGE_B;

function Row({ item, unread, time, onOpen, art }) {
  const path = art(item.posterPath);
  return (
    <li>
      <button type="button" className="nt-row" onClick={() => onOpen(item)}>
        {item.kind === 'person'
          ? <Avatar src={item.avatarUrl} name={item.name} size={36} className="nt-face" />
          : <span className="nt-thumb">{path && <img src={path} alt="" loading="lazy" />}</span>}
        <span className="nt-row-text">
          <span className="nt-row-title">{item.headline}</span>
          <span className="nt-row-meta">{T.detail([item.detail, time])}</span>
        </span>
        {unread && <span className="nt-dot" role="img" aria-label={T.unread} />}
      </button>
    </li>
  );
}

/**
 * @param {{
 *   groups: Array<{ key: 'today' | 'earlier', items: import('@plot/core/notificationsStageB.js').NotificationItem[] }>,
 *   requests?: Array<{ follower_id: string, username: string, display_name?: string | null, avatar_url?: string | null }>,
 *   loading: boolean,
 *   isUnread: (id: string) => boolean,
 *   now: number,
 *   region?: string | null,
 *   onOpen: (item: import('@plot/core/notificationsStageB.js').NotificationItem) => void,
 *   onMarkAllRead: () => void,
 *   onApprove?: (followerId: string) => void,
 *   onDecline?: (followerId: string) => void,
 *   onAlerts: () => void,
 *   onBack: () => void,
 *   art?: (path: string | null | undefined) => string | null,
 * }} props  `isUnread` says which rows still wear a dot; Mark all read shows while any does.
 */
export default function NotificationsStageBView({
  groups, requests = [], loading, isUnread, now, region = null, onOpen, onMarkAllRead, onApprove, onDecline, onAlerts, onBack,
  art = (path) => (path ? posterUrl(path, 'w92') : null),
}) {
  const anyUnread = groups.some(group => group.items.some(item => isUnread(item.id)));
  const empty = !loading && groups.length === 0 && requests.length === 0;
  return (
    <div className="nt-page">
      <div className="nt-head">
        <div className="nt-title">
          <button type="button" className="nt-icon-btn nt-back" onClick={onBack} aria-label={T.back}><Icon name="chevronRight" size={22} /></button>
          <h1 className="nt-heading">{titleForView('notifications')}</h1>
        </div>
        <div className="nt-tools">
          {anyUnread && (
            <button type="button" className="nt-tool" onClick={onMarkAllRead} aria-label={T.markAllRead}>
              <Icon name="check" size={16} /><span>{T.markAllRead}</span>
            </button>
          )}
          <button type="button" className="nt-icon-btn nt-alerts" onClick={onAlerts} aria-label={T.alerts}><Icon name="settings" size={22} strokeWidth={1.8} /></button>
        </div>
      </div>

      {loading ? (
        <ul className="nt-card" role="status" aria-label={T.loading}>
          {Array.from({ length: 4 }, (_, i) => <li key={i} className="nt-row nt-row--skeleton"><span className="nt-thumb" /><span className="nt-skeleton" /></li>)}
        </ul>
      ) : empty ? (
        <div className="nt-empty" role="status">
          <p className="nt-empty-title">{T.empty.title}</p>
          <p className="nt-empty-body">{T.empty.body}</p>
          <button type="button" className="nt-tool nt-tool--text" onClick={onAlerts}>{T.empty.action}</button>
        </div>
      ) : (
        <>
          {requests.length > 0 && (
            <section className="nt-group" aria-labelledby="nt-requests">
              <h2 id="nt-requests" className="nt-group-heading">{T.requests}</h2>
              <ul className="nt-card">
                {requests.map(request => {
                  const name = request.display_name || request.username;
                  return (
                    <li key={request.follower_id} className="nt-row nt-request">
                      <Avatar src={request.avatar_url} name={name} size={36} className="nt-face" />
                      <span className="nt-row-text">
                        <span className="nt-row-title">{name}</span>
                        <span className="nt-row-meta">{T.detail([`@${request.username}`, T.wantsToFollow])}</span>
                      </span>
                      <span className="nt-request-actions">
                        <button type="button" className="nt-tool nt-tool--text nt-tool--primary" onClick={() => onApprove?.(request.follower_id)}>{T.approve}</button>
                        <button type="button" className="nt-tool nt-tool--text" onClick={() => onDecline?.(request.follower_id)}>{T.decline}</button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          {groups.map(group => (
            <section key={group.key} className="nt-group" aria-labelledby={`nt-${group.key}`}>
              <h2 id={`nt-${group.key}`} className="nt-group-heading">{T.groups[group.key]}</h2>
              <ul className="nt-card">
                {group.items.map(item => (
                  <Row key={item.id} item={item} unread={isUnread(item.id)} time={relativeTime(item.createdAt, now, region)} onOpen={onOpen} art={art} />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
