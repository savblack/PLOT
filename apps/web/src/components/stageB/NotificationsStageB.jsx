// Notifications: the data behind NotificationsStageBView.jsx. The feed, the
// follow requests and Mark all read are the live page's own hooks
// (NotificationsView.jsx); the rows are shaped by rules shared with the
// iPhone app in @plot/core/notificationsStageB.js.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FOLLOWS_ENABLED, PUBLIC_PROFILES_ENABLED } from '@plot/core/features.js';
import { collectionPath, customListKey } from '@plot/core/listCollections.js';
import { notificationFeed } from '@plot/core/notificationsStageB.js';
import { useApp } from '../../hooks/useApp.js';
import { useFollowRequests } from '../../hooks/useFollowRequests.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { SHOW_SHARED_LISTS } from '../../launchFeatures.js';
import NotificationsStageBView from './NotificationsStageBView.jsx';

// The same destinations as the live page: a shared list row opens the
// Library, and with public profiles hidden a row about a person opens nothing.
function personPath(username, type) {
  if (SHOW_SHARED_LISTS && type === 'watch_together_list') return '/my-lists';
  return PUBLIC_PROFILES_ENABLED && username ? `/u/${username}` : null;
}

export default function NotificationsStageB() {
  const { user, profile, openPanel } = useApp();
  const navigate = useNavigate();
  const { list, loading, refreshList, markAllRead, markRead } = useNotifications(user?.id);
  const { requests, loading: requestsLoading, approve, decline } = useFollowRequests(FOLLOWS_ENABLED ? user?.id : null);
  // The rows that were unread when the page opened keep their dots until
  // Mark all read, as on the live page.
  const [unreadIds, setUnreadIds] = useState(null);
  const [now] = useState(() => Date.now());
  useEffect(() => { refreshList(); }, [refreshList]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- snapshot the unread set once the first load lands
    if (unreadIds === null && !loading && list.length) setUnreadIds(new Set(list.filter(n => !n.read_at || Date.parse(n.read_at) > Date.now() - 5000).map(n => n.id)));
  }, [list, loading, unreadIds]);
  const groups = useMemo(() => notificationFeed(list, now), [list, now]);

  const open = (item) => {
    const { target } = item;
    // Opening a row clears that row's dot; the others wait for Mark all read.
    void markRead(item.id);
    setUnreadIds(ids => { if (!ids?.has(item.id)) return ids; const next = new Set(ids); next.delete(item.id); return next; });
    if (target.type === 'title') { openPanel(target.tmdbId, target.mediaType, 'notification'); return; }
    // One list: open it. Several: the Library, where each says how many are new.
    if (target.type === 'smartLists') { navigate(target.lists.length === 1 ? collectionPath(customListKey(target.lists[0].id)) : '/my-lists'); return; }
    const path = personPath(target.username, target.notification);
    if (path) navigate(path);
  };

  if (!user) return null;
  return (
    <NotificationsStageBView
      groups={groups}
      requests={requests}
      loading={loading || requestsLoading}
      isUnread={(id) => unreadIds?.has(id) ?? false}
      now={now}
      region={profile?.region}
      onOpen={open}
      onMarkAllRead={async () => { await markAllRead(); setUnreadIds(new Set()); }}
      onApprove={approve}
      onDecline={decline}
      onAlerts={() => navigate('/settings?section=viewing')}
      onBack={() => navigate(-1)}
    />
  );
}
