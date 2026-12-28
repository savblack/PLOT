import { ReactNode, useMemo } from 'react';
import { Animated, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import GlassSurface from './GlassSurface';
import PlotWordmark from './PlotWordmark';
import { useRouter } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { IconSearch } from './icons';
import { useAppData } from '../contexts/AppDataContext';
import { useNotifications } from '@plot/core/useNotifications.js';
import { useTheme } from '../contexts/ThemeContext';
import { Palette, fontFamily, fontSize, spacing } from '../lib/tokens';
import { STAGE_B_ENABLED } from '../lib/stageB';
import { APP_SHELL } from '@plot/core/copy/appShell.js';
import Icon from './Icon';

// The search + title + bell row shared by every fixed blurred screen header.
// Search sits on the left, where the menu button used to be: the menu is now
// the last button in the tab bar (app/(app)/_layout.tsx), on every screen. Screens keep their own BlurView/fixedHeader wrapper
// (heights and extra content like tabs vary) and render just this row inside it.
/** The title bar's height below the status bar. Every screen with a fixed
 *  header is this one row, so the pages line up. */
export const SCREEN_HEADER_H = 56;

// Stage B (iPhone): the wordmark sits at the left on Home, the bell is a round
// button with a dot when something is unread, and Search is a round button at
// the right end of every screen's header (Savannah, 16 Dec 2026: Search moved
// up here and the account menu took its place in the tab bar).
function StageBSearch({ onPress, label, glass }: { onPress: () => void; label: string; glass: boolean }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <RoundGlass on={glass}>
    <TouchableOpacity
      style={[styles.roundBtn, glass && styles.roundBtnGlass]}
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon name="search" size={20} color={colors.textPrimary} />
    </TouchableOpacity>
    </RoundGlass>
  );
}

/** The round button's ground as Apple glass, for a header with no bar behind it. */
function RoundGlass({ on, children }: { on: boolean; children: ReactNode }) {
  if (!on) return <>{children}</>;
  return <GlassSurface radius={18} interactive>{children}</GlassSurface>;
}

// The wordmark's font size on Home: a little larger than a screen title, so
// the logo reads at the same weight as the words it replaces.
const LOGO_SIZE = 28;

export default function ScreenHeaderBar({
  title,
  logo = false,
  center,
  showSearch = true,
  onSearchPress,
  searchLabel = 'Open search',
  showNotifications = true,
  rightExtra,
  glassButtons = false,
  logoOpacity,
}: {
  title?: string;
  /** Draws the plot wordmark in the title's place; `title` stays as its
   *  spoken name (Home). */
  logo?: boolean;
  center?: ReactNode;
  showSearch?: boolean;
  onSearchPress?: () => void;
  /** Names the search button where a screen points it at its own search (My Lists, History). */
  searchLabel?: string;
  /** Screens that are themselves the notifications view hide the bell. */
  showNotifications?: boolean;
  /** Sits after the bell, in its own icon slot: the page's filter on Home, My Lists and History. */
  rightExtra?: ReactNode;
  /** The bell and Search are glass and float over the page: for a header with no bar (Home). */
  glassButtons?: boolean;
  /** Fades the wordmark, so it can leave as the page scrolls (Home). */
  logoOpacity?: Animated.AnimatedInterpolation<number>;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  const { userId } = useAppData();
  // Count only — the list is loaded by the notifications screen itself.
  const { unread } = useNotifications(userId);

  return (
    <View style={styles.row} pointerEvents={glassButtons ? 'box-none' : 'auto'}>
      {STAGE_B_ENABLED ? (
        // Stage B: notifications at the left, the title or wordmark in the middle,
        // Search at the right (Savannah, 16 Dec 2026).
        showNotifications ? (
          <RoundGlass on={glassButtons}>
          <TouchableOpacity
            style={[styles.roundBtn, glassButtons && styles.roundBtnGlass]}
            onPress={() => router.push('/(app)/notifications')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
            accessibilityLabel={unread > 0 ? APP_SHELL.notificationsUnread(unread) : APP_SHELL.notifications}
            accessibilityRole="button"
          >
            <Icon name="bell" size={20} color={colors.textPrimary} />
            {unread > 0 && <View style={styles.dot} />}
          </TouchableOpacity>
          </RoundGlass>
        ) : <View style={styles.iconBtn} />
      ) : showSearch ? (
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={onSearchPress ?? (() => router.push('/(app)/search'))}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel={searchLabel}
          accessibilityRole="button"
        >
          <IconSearch color={colors.textPrimary} />
        </TouchableOpacity>
      ) : (
        // Keeps the row's two ends in place on a screen with no search.
        <View style={styles.iconBtn} />
      )}

      {center ?? (logo ? (
        <Animated.View style={[styles.logo, logoOpacity ? { opacity: logoOpacity } : null]} pointerEvents="none" accessible accessibilityRole="header" accessibilityLabel={title}>
          <PlotWordmark size={LOGO_SIZE} color={colors.textPrimary} label={null} />
        </Animated.View>
      ) : title ? <Text style={styles.title} pointerEvents="none">{title}</Text> : null)}

      <View style={[styles.rightGroup, STAGE_B_ENABLED && styles.rightGroupStageB]}>
      {STAGE_B_ENABLED ? null : showNotifications ? (
        <TouchableOpacity
          style={styles.iconBtn}
          onPress={() => router.push('/(app)/notifications')}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityLabel={unread ? `Notifications (${unread} unread)` : 'Notifications'}
          accessibilityRole="button"
        >
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.textPrimary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
            <Path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </Svg>
          {unread > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unread > 9 ? '9+' : String(unread)}</Text>
            </View>
          )}
        </TouchableOpacity>
      ) : null}

      {/* A screen's extra takes the same 36pt slot as the bell, so every page's
          filter lands in the same place without styling its own wrapper. */}
      {rightExtra ? <View style={styles.iconBtn}>{rightExtra}</View> : (showNotifications || STAGE_B_ENABLED ? null : <View style={styles.iconBtn} />)}
      {STAGE_B_ENABLED && showSearch ? <StageBSearch onPress={onSearchPress ?? (() => router.push('/(app)/search'))} label={searchLabel} glass={glassButtons} /> : null}
      </View>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  iconBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  // The bell and a screen's extra share the right slot; the title stays absolutely centred, so
  // grouping them keeps the row's space-between layout intact.
  rightGroup: { flexDirection: 'row', alignItems: 'center' },
  rightGroupStageB: { gap: spacing.sm },
  roundBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  roundBtnGlass: { backgroundColor: 'transparent' },
  dot: { position: 'absolute', top: 7, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, borderWidth: 1.5, borderColor: colors.surfaceRaised },
  badge: {
    position: 'absolute', top: 2, right: 2,
    minWidth: 16, height: 16, paddingHorizontal: 4, borderRadius: 8,
    backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center',
  },
  badgeText: { fontFamily: fontFamily.sansBold, fontSize: 10, lineHeight: 13, color: '#fff' },
  logo: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  title: {
    position: 'absolute',
    left: 0, right: 0,
    textAlign: 'center',
    fontFamily: fontFamily.display,
    fontSize: fontSize.xl,
    color: colors.textPrimary,
  },
});
