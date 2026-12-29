import { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { followUser, unfollowUser } from '@plot/core/useFollows.js';
import { useTheme } from '../contexts/ThemeContext';
import { Palette, fontFamily, fontSize, spacing } from '../lib/tokens';
import { Avatar, ProfileBadges } from './Avatar';
import UserModerationMenu from './UserModerationMenu';
import { useBlocks } from '@plot/core/useBlocks.js';
import Button from './Button';

type BlocksApi = {
  isBlocked: (id: string) => boolean;
  block: (id: string) => Promise<boolean>;
  unblock: (id: string) => Promise<boolean>;
};

export interface SocialUser {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_url?: string | null;
  is_premium?: boolean;
  is_public?: boolean;
  follow_status?: string | null;
}

/** Follow / Request / Following / Requested button driven by the `follows` table. */
export function FollowButton({
  targetId, isPublic, status: initial = null, viewerId, onChange,
}: {
  targetId: string; isPublic?: boolean; status?: string | null;
  viewerId?: string | null; onChange?: (s: string | null) => void;
}) {
  const [status, setStatus] = useState<string | null>(initial);
  const [busy, setBusy] = useState(false);
  if (!viewerId || viewerId === targetId) return null;

  const act = async () => {
    if (busy) return;
    setBusy(true);
    if (status) {
      if (await unfollowUser({ viewerId, targetId })) {
        setStatus(null);
        onChange?.(null);
      }
    } else {
      const result = await followUser({ viewerId, targetId });
      if (result.ok) {
        setStatus(result.status);
        onChange?.(result.status);
      }
    }
    setBusy(false);
  };

  const label = status === 'accepted' ? 'Following'
    : status === 'pending' ? 'Requested'
    : isPublic ? 'Follow' : 'Request';
  const filled = !status;

  return (
    <Button variant="outline" size="sm" label={label} onPress={act} disabled={busy} selected={!filled} />
  );
}

export function UserRow({
  user, viewerId, onNavigate, surface = 'search_result', blocks,
}: {
  user: SocialUser; viewerId?: string | null; onNavigate?: () => void;
  surface?: string; blocks?: BlocksApi;
}) {
  const { colors } = useTheme();
  const styles2 = makeStyles(colors);
  const router = useRouter();
  const name = user.display_name || user.username;

  const goProfile = () => {
    onNavigate?.();
    router.push(`/(app)/u/${user.username}` as Href);
  };

  return (
    <View style={styles2.row}>
      <TouchableOpacity style={styles2.rowMain} activeOpacity={0.7} onPress={goProfile} accessibilityRole="button">
        <Avatar url={user.avatar_url} name={name} size={44} colors={colors} />
        <View style={styles2.rowText}>
          <View style={styles2.nameLine}>
            <Text style={styles2.name} numberOfLines={1}>{name}</Text>
            <ProfileBadges isPremium={user.is_premium} colors={colors} />
          </View>
          <Text style={styles2.handle} numberOfLines={1}>@{user.username}</Text>
        </View>
      </TouchableOpacity>
      <FollowButton
        targetId={user.id}
        isPublic={user.is_public}
        status={user.follow_status ?? null}
        viewerId={viewerId}
      />
      {blocks ? (
        <UserModerationMenu
          targetId={user.id}
          targetName={name}
          surface={surface}
          viewerId={viewerId}
          blocks={blocks}
        />
      ) : null}
    </View>
  );
}

/**
 * `surface` names the screen a report came from, so the operator can see where
 * abuse actually surfaces. It must be one of REPORT_SURFACES.
 *
 * The block list is loaded ONCE here and shared with every row; a hook per row
 * would fire one RPC per result.
 */
export function UserList({
  users, viewerId, onNavigate, empty = 'No one here yet.', surface = 'search_result',
}: {
  users: SocialUser[]; viewerId?: string | null; onNavigate?: () => void;
  empty?: string; surface?: string;
}) {
  const { colors } = useTheme();
  const blocks = useBlocks(viewerId);
  // A person blocked from this list leaves it at once. Blocking removes the
  // follow on the server, but `users` was read before that. Unblock is in
  // Settings > Data & privacy.
  const shown = (users ?? []).filter(u => !blocks.isBlocked(u.id));
  if (!shown.length) {
    return (
      <View style={{ paddingVertical: spacing.xl, alignItems: 'center' }}>
        <Text style={{ fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textMuted }}>{empty}</Text>
      </View>
    );
  }
  return (
    <View>
      {shown.map(u => (
        <UserRow key={u.id} user={u} viewerId={viewerId} onNavigate={onNavigate} surface={surface} blocks={blocks} />
      ))}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, minWidth: 0 },
  rowText: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: 'row', alignItems: 'center' },
  name: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.textPrimary, flexShrink: 1 },
  handle: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textMuted, marginTop: 1 },
});
