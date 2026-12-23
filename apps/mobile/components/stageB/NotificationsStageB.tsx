/**
 * Notifications (Figma "Mobile / Notifications"; Stage B). The iPhone
 * counterpart of web's components/stageB/NotificationsStageB.jsx and
 * NotificationsStageBView.jsx, shown by app/(app)/notifications.tsx in place
 * of the current screen while STAGE_B_ENABLED is on. The rows, the two groups
 * and every word are @plot/core/notificationsStageB.js and
 * copy/notificationsStageB.js, so the two apps say the same thing about the
 * same notification.
 *
 * Nothing is read or saved in a new way: the feed and Mark all read are
 * useNotifications, the follow requests are useFollowRequests, and a row
 * opens what it opens on the current screen (the title's panel, a profile,
 * a smart list). A push notification that opens this screen is handled as the
 * current screen handles it: that one row is marked read and its title opens.
 *
 * Today, then Earlier. A row is a poster (or a face), one line of news, a
 * quiet line with the time, and a dot while it has not been seen. As on web,
 * the dots stay until Mark all read (the tick beside the gear); the gear opens
 * Settings, Viewing, where alerts are chosen.
 *
 * Not brought across from the current screen, as on web's Stage B page: the
 * "Turn on push alerts" row for Premium and the two footers (Your people,
 * Manage alerts). The gear leads to the same settings.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FOLLOWS_ENABLED, PUBLIC_PROFILES_ENABLED } from '@plot/core/features.js';
import { relativeTime } from '@plot/core/date.js';
import { titleForView } from '@plot/core/navigation.js';
import { notificationFeed, type NotificationItem } from '@plot/core/notificationsStageB.js';
import { useNotifications } from '@plot/core/useNotifications.js';
import { NOTIFICATIONS_STAGE_B } from '@plot/core/copy/notificationsStageB.js';
import { SHOW_SHARED_LISTS } from '../../lib/launchFeatures';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { posterUrl, Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import { useFollowRequests, type FollowRequester } from '../../hooks/useFollowRequests';
import { Avatar } from '../Avatar';
import Icon from '../Icon';
import { IconChevronLeft } from '../icons';

const T = NOTIFICATIONS_STAGE_B;
const GROUP_LABELS: Record<'today' | 'earlier', string> = T.groups;
const HIT = { top: 6, bottom: 6, left: 6, right: 6 };
const ALERTS_PATH = '/(app)/settings?section=viewing';

type Styles = ReturnType<typeof makeStyles>;
type FeedRow = { id: string; read_at: string | null };
type FeedGroup = { key: 'today' | 'earlier'; items: NotificationItem[] };

export default function NotificationsStageB() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { open: openPanel } = useMediaPanel();
  const { userId, profile } = useAppData();
  const { list, loading, refreshList, markAllRead, markRead: markOneRead } = useNotifications(userId);
  const { requests, loading: requestsLoading, approve, decline } = useFollowRequests(FOLLOWS_ENABLED ? userId : null);
  const [now] = useState(() => Date.now());
  // The rows that were unread when the screen opened keep their dots until Mark all read, as on web.
  const [unreadIds, setUnreadIds] = useState<Set<string> | null>(null);

  useEffect(() => { refreshList(); }, [refreshList]);
  useEffect(() => {
    if (unreadIds !== null || loading || !list.length) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- snapshot the unread set once the first load lands
    setUnreadIds(new Set((list as FeedRow[]).filter(n => !n.read_at || Date.parse(n.read_at) > Date.now() - 5000).map(n => n.id)));
  }, [list, loading, unreadIds]);

  // Opened from a push notification: mark that row read and open its title, as the current screen does.
  const pushParams = useLocalSearchParams<{ open?: string; title?: string; kind?: string }>();
  const openedPush = useRef<string | null>(null);
  useEffect(() => {
    const { open, title, kind } = pushParams;
    const tmdbId = Number(title);
    if (!userId || !open || openedPush.current === open || !Number.isSafeInteger(tmdbId) || tmdbId <= 0 || (kind !== 'movie' && kind !== 'tv')) return;
    openedPush.current = open;
    void markOneRead(open);
    openPanel(tmdbId, kind);
  }, [pushParams, userId, openPanel, markOneRead]);

  const groups: FeedGroup[] = useMemo(() => notificationFeed(list, now), [list, now]);
  const isUnread = (id: string) => unreadIds?.has(id) ?? false;
  const anyUnread = groups.some(group => group.items.some(item => isUnread(item.id)));
  const busy = loading || requestsLoading;
  const empty = !busy && groups.length === 0 && requests.length === 0;

  const back = () => { if (router.canGoBack()) router.back(); else router.replace('/(app)' as Href); };
  const openAlerts = () => router.push(ALERTS_PATH as Href);
  // The same destinations as the current screen: a shared list row opens the
  // Library, and with public profiles hidden a row about a person opens nothing.
  const open = (item: NotificationItem) => {
    const { target } = item;
    // Opening a row clears that row's dot; the others wait for Mark all read.
    void markOneRead(item.id);
    setUnreadIds((ids: Set<string> | null) => { if (!ids?.has(item.id)) return ids; const next = new Set(ids); next.delete(item.id); return next; });
    if (target.type === 'title') { openPanel(target.tmdbId, target.mediaType); return; }
    // One list: open it. Several: the Library, as on web.
    if (target.type === 'smartLists') {
      router.push((target.lists.length === 1 ? `/(app)/smart-list/${target.lists[0].id}` : '/(app)/my-lists') as Href);
      return;
    }
    if (SHOW_SHARED_LISTS && target.notification === 'watch_together_list') { router.push('/(app)/my-lists' as Href); return; }
    if (PUBLIC_PROFILES_ENABLED && target.username) router.push(`/(app)/u/${target.username}` as Href);
  };
  const markRead = async () => { await markAllRead(); setUnreadIds(new Set()); };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.head}>
        <TouchableOpacity style={styles.back} onPress={back} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={T.back}>
          <IconChevronLeft size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.heading} numberOfLines={1} accessibilityRole="header">{titleForView('notifications')}</Text>
        <View style={styles.tools}>
          {anyUnread ? (
            // On a phone Mark all read is its tick alone: the heading and the gear leave no room for the words.
            <TouchableOpacity style={[styles.tool, styles.toolRing]} onPress={markRead} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={T.markAllRead}>
              <Icon name="check" size={16} color={colors.textPrimary} />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.tool} onPress={openAlerts} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={T.alerts}>
            <Icon name="settings" size={22} color={colors.textSecondary} strokeWidth={1.8} />
          </TouchableOpacity>
        </View>
      </View>

      {busy ? (
        <View style={styles.card} accessible accessibilityRole="progressbar" accessibilityLabel={T.loading}>
          {Array.from({ length: 4 }, (_, i) => (
            <View key={i} style={styles.row}>
              <View style={styles.thumb} />
              <View style={styles.skeleton} />
            </View>
          ))}
        </View>
      ) : empty ? (
        <View style={styles.empty} accessibilityLiveRegion="polite">
          <Text style={styles.emptyTitle}>{T.empty.title}</Text>
          <Text style={styles.emptyBody}>{T.empty.body}</Text>
          <TouchableOpacity style={styles.pill} activeOpacity={0.75} onPress={openAlerts} accessibilityRole="button">
            <Text style={styles.pillText} numberOfLines={1}>{T.empty.action}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {requests.length > 0 ? (
            <View style={styles.group}>
              <Text style={styles.groupHeading} accessibilityRole="header">{T.requests}</Text>
              <View style={styles.card}>
                {requests.map(request => (
                  <RequestRow key={request.follower_id} request={request} onApprove={() => { void approve(request.follower_id); }} onDecline={() => { void decline(request.follower_id); }} styles={styles} colors={colors} />
                ))}
              </View>
            </View>
          ) : null}
          {groups.map(group => (
            <View key={group.key} style={styles.group}>
              <Text style={styles.groupHeading} accessibilityRole="header">{GROUP_LABELS[group.key]}</Text>
              <View style={styles.card}>
                {group.items.map(item => (
                  <Row
                    key={item.id}
                    item={item}
                    unread={isUnread(item.id)}
                    time={relativeTime(item.createdAt, now, profile?.region)}
                    onOpen={() => open(item)}
                    styles={styles}
                    colors={colors}
                  />
                ))}
              </View>
            </View>
          ))}
        </>
      )}
    </ScrollView>
  );
}

function Row({ item, unread, time, onOpen, styles, colors }: {
  item: NotificationItem; unread: boolean; time: string; onOpen: () => void; styles: Styles; colors: Palette;
}) {
  const art = useUserArtwork();
  const chosen = item.target.type === 'title' ? art.path(item.target.mediaType, item.target.tmdbId, 'poster') : null;
  const img = posterUrl(chosen || item.posterPath, 'w92');
  const meta = T.detail([item.detail, time]);
  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.7}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={[item.headline, meta, unread ? T.unread : null].filter(Boolean).join(', ')}
    >
      {item.kind === 'person' ? (
        <Avatar url={item.avatarUrl} name={item.name} size={36} colors={colors} />
      ) : (
        <View style={styles.thumb}>
          {img ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
        </View>
      )}
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{item.headline}</Text>
        <Text style={styles.rowMeta}>{meta}</Text>
      </View>
      {unread ? <View style={styles.dot} /> : null}
    </TouchableOpacity>
  );
}

/** Someone asking to follow a private profile: answered here, as on web. */
function RequestRow({ request, onApprove, onDecline, styles, colors }: {
  request: FollowRequester; onApprove: () => void; onDecline: () => void; styles: Styles; colors: Palette;
}) {
  const name = request.display_name || request.username;
  return (
    <View style={styles.row}>
      <Avatar url={request.avatar_url} name={name} size={36} colors={colors} />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>{name}</Text>
        <Text style={styles.rowMeta}>{T.detail([`@${request.username}`, T.wantsToFollow])}</Text>
      </View>
      <View style={styles.requestActions}>
        <TouchableOpacity style={[styles.pill, styles.pillPrimary]} activeOpacity={0.75} onPress={onApprove} hitSlop={HIT} accessibilityRole="button">
          <Text style={[styles.pillText, styles.pillTextPrimary]} numberOfLines={1}>{T.approve}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.pill} activeOpacity={0.75} onPress={onDecline} hitSlop={HIT} accessibilityRole="button">
          <Text style={styles.pillText} numberOfLines={1}>{T.decline}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: spacing.lg, gap: 14 },

  // ── Back, the heading, Mark all read and the gear ──
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  back: { marginLeft: -4, padding: 4 },
  heading: { flex: 1, minWidth: 0, fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.64, color: colors.textPrimary },
  tools: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  tool: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  toolRing: { borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surfaceRaised },

  // ── A day ──
  group: { gap: spacing.sm },
  groupHeading: { fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: -0.18, color: colors.textPrimary },
  card: { paddingVertical: spacing.xs, paddingHorizontal: spacing.lg, borderRadius: radii.md, backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  thumb: { width: 36, height: 54, borderRadius: radii.badge, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  rowMeta: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  // Not seen yet: the accent, as a state.
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  requestActions: { flexDirection: 'row', gap: 6 },
  skeleton: { flex: 1, height: 14, borderRadius: 7, backgroundColor: colors.surfaceSunken },

  // ── Small pills: Approve, Decline, Choose your alerts ──
  pill: { minHeight: 32, justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  pillPrimary: { borderColor: colors.accentFill, backgroundColor: colors.accentFill },
  pillText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  pillTextPrimary: { color: colors.onAccentFill },

  empty: { alignItems: 'center', gap: 4, paddingVertical: 64 },
  emptyTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary, textAlign: 'center' },
  emptyBody: { marginBottom: spacing.md, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },
});
