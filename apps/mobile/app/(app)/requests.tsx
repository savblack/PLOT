/**
 * Follow requests — /(app)/requests (mirrors web RequestsView).
 * Incoming requests to follow a private profile; approve or decline each.
 */
import BackBar from '../../components/BackBar';
import Waiting from '../../components/Waiting';
import { useMemo } from 'react';
import {
  View, Text, ScrollView, StyleSheet,
} from 'react-native';
import { Redirect } from 'expo-router';
import { FOLLOWS_ENABLED } from '@plot/core/features.js';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useFollowRequests, FollowRequester } from '../../hooks/useFollowRequests';
import { PROFILE_PRIVACY } from '@plot/core/copy/profilePrivacy.js';
import EmptyState from '../../components/EmptyState';
import { Avatar } from '../../components/Avatar';
import UserModerationMenu from '../../components/UserModerationMenu';
import { useBlocks } from '@plot/core/useBlocks.js';
import { Palette, fontFamily, fontSize, spacing } from '../../lib/tokens';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import Button from '../../components/Button';

function RequestsScreenBody() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const { userId } = useAppData();
  const { requests, loading, approve, decline } = useFollowRequests(userId);
  // A follow request is a surface Guideline 1.2 names explicitly: it is how an
  // unwanted account reaches someone who has never interacted with them.
  const blocks = useBlocks(userId);
  // A person blocked from this screen leaves it at once. Blocking removes
  // their request on the server, but `requests` was read before that.
  const shown = requests.filter((r: FollowRequester) => !blocks.isBlocked(r.follower_id));

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <BackBar title="Follow requests" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE }}
      >
        <Text style={styles.intro}>{PROFILE_PRIVACY.followRequestsIntro}</Text>

        {loading ? (
          <Waiting fill={false} />
        ) : shown.length === 0 ? (
          <EmptyState title={PROFILE_PRIVACY.followRequestsEmptyTitle} body={PROFILE_PRIVACY.followRequestsEmptyBody} />
        ) : (
          shown.map((r: FollowRequester) => (
            <RequestRow key={r.follower_id} req={r} onApprove={() => approve(r.follower_id)} onDecline={() => decline(r.follower_id)} colors={colors} styles={styles} viewerId={userId} blocks={blocks} />
          ))
        )}
      </ScrollView>
    </View>
  );
}

function RequestRow({
  req, onApprove, onDecline, colors, styles, viewerId, blocks,
}: {
  req: FollowRequester; onApprove: () => void; onDecline: () => void;
  colors: Palette; styles: any;
  viewerId?: string | null;
  blocks: {
    isBlocked: (id: string) => boolean;
    block: (id: string) => Promise<boolean>;
    unblock: (id: string) => Promise<boolean>;
  };
}) {
  const name = req.display_name || req.username;
  return (
    <View style={styles.row}>
      <Avatar url={req.avatar_url} name={name} size={48} colors={colors} />
      <View style={styles.rowId}>
        <Text style={styles.rowName} numberOfLines={1}>{name}</Text>
        <Text style={styles.rowHandle} numberOfLines={1}>@{req.username}</Text>
      </View>
      <View style={styles.rowActions}>
        <Button variant="primary" size="sm" label="Approve" onPress={onApprove} />
        <Button size="sm" label="Decline" onPress={onDecline} />
        <UserModerationMenu
          targetId={req.follower_id}
          targetName={name}
          surface="follow_request"
          viewerId={viewerId}
          blocks={blocks}
        />
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  intro: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textSecondary, lineHeight: 21, marginVertical: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  rowId: { flex: 1, minWidth: 0 },
  rowName: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.textPrimary },
  rowHandle: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textMuted, marginTop: 1 },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexShrink: 0 },
});

/** Hidden while FOLLOWS_ENABLED is off (@plot/core/features.js): a link here goes Home. */
export default function RequestsScreen() {
  if (!FOLLOWS_ENABLED) return <Redirect href="/(app)" />;
  return <RequestsScreenBody />;
}
