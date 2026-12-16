/**
 * One full-screen card of Stage B's vertical feeds (Figma "Proposal / Feed
 * style" and "Home feed", iPhone): artwork under everything, tabs and the
 * account avatar across the top, an action rail on the right, the title and
 * its line at the bottom left, and the floating glass tab bar over the lot.
 * Home's Up next cards and For You's picks are both drawn with it, so the two
 * feeds look and swipe the same way.
 *
 * A tap anywhere on the card opens the title (the buttons keep their own
 * taps); a swipe up or down moves to the next or previous card. The screen
 * decides what the card shows and does. This file only lays it out.
 */
import { ReactNode, useMemo } from 'react';
import { Image, PanResponder, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNotifications } from '@plot/core/useNotifications.js';
import { APP_SHELL } from '@plot/core/copy/appShell.js';
import { TAB_BAR_HEIGHT, tabBarBottom } from '../../lib/tabBar';
import { Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useDrawer } from '../../contexts/DrawerContext';
import Icon from '../Icon';

// A swipe this long, mostly vertical, moves to the next or previous card.
const SWIPE = 60;
// The art's ground and scrims are the ink colour in both themes: the words sit
// on artwork and use the image text tokens.
const INK = '#292924';
const SCRIM_TOP = ['rgba(26,20,18,0.55)', 'rgba(26,20,18,0)'] as const;
const SCRIM_BOTTOM = ['rgba(26,20,18,0)', 'rgba(26,20,18,0.78)', 'rgba(26,20,18,0.96)'] as const;

/** `locked` with an empty label draws the sage Premium spark alone; `spoken` names it. */
export type FeedTab = { id: string; label: string; selected: boolean; onPress: () => void; locked?: boolean; spoken?: string };
export type FeedAction = {
  icon: 'check' | 'bookmark' | 'upload' | 'more' | 'close';
  label: string;
  spoken: string;
  onPress: () => void;
  disabled?: boolean;
  /** Drawn solid (a saved bookmark). */
  filled?: boolean;
};

export default function FeedCard({
  artUri, tabs, actions, eyebrow, title, meta, line, extra, footer, toast, onOpen, openLabel,
  onNext, onPrevious, nextLabel, children,
}: {
  artUri?: string | null;
  tabs: FeedTab[];
  actions: FeedAction[];
  eyebrow: string;
  title: string;
  meta?: string;
  line?: string;
  /** Under the line: "View details". */
  extra?: ReactNode;
  /** The small line above the glass bar: "Up next 1 of 3", or "Next pick". */
  footer?: ReactNode;
  /** Floats under the tabs ("Saved · Undo"). */
  toast?: ReactNode;
  onOpen: () => void;
  openLabel: string;
  /** Called by a swipe up. Leave it off when there is nowhere further to go. */
  onNext?: () => void;
  onPrevious?: () => void;
  nextLabel?: string;
  /** Replaces the details block (the rating box after "Seen it"). */
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // The glass bar's top edge, from the screen's bottom: the card runs under it.
  const barTop = tabBarBottom(insets.bottom) + TAB_BAR_HEIGHT;

  // Taps still reach the buttons: the responder is only claimed once the
  // finger has travelled, mostly vertically (next or previous card) or to the
  // left (into the title's details).
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => (Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5)
      || (g.dx < -12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5),
    onPanResponderRelease: (_e, g) => {
      if (Math.abs(g.dx) > Math.abs(g.dy)) {
        if (g.dx < -SWIPE) onOpen();
      } else if (g.dy < -SWIPE) onNext?.();
      else if (g.dy > SWIPE) onPrevious?.();
    },
  }), [onNext, onPrevious, onOpen]);

  return (
    <View style={styles.card} {...pan.panHandlers}>
      {artUri ? <Image source={{ uri: artUri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      <LinearGradient colors={SCRIM_TOP} style={styles.scrimTop} pointerEvents="none" />
      <LinearGradient colors={SCRIM_BOTTOM} locations={[0, 0.5, 1]} style={styles.scrimBottom} pointerEvents="none" />

      {/* A tap anywhere that is not a button opens the title. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={onOpen} accessibilityRole="button" accessibilityLabel={openLabel} />

      <View style={[styles.top, { top: insets.top + spacing.sm }]} pointerEvents="box-none">
        <View style={styles.tabs} accessibilityRole="tablist">
          {tabs.map(tab => (
            <TouchableOpacity
              key={tab.id}
              style={styles.tab}
              activeOpacity={0.75}
              onPress={tab.onPress}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="tab"
              accessibilityLabel={tab.spoken}
              accessibilityState={{ selected: tab.selected }}
            >
              <View style={styles.tabLabelRow}>
                {tab.label ? <Text style={[styles.tabText, tab.selected && styles.tabTextOn]} numberOfLines={1}>{tab.label}</Text> : null}
                {tab.locked ? <Icon name="spark" size={tab.label ? 11 : 18} color={colors.accentSecondaryFill} filled /> : null}
              </View>
              <View style={[styles.tabLine, tab.selected && styles.tabLineOn]} />
            </TouchableOpacity>
          ))}
        </View>
        <FeedAvatar />
      </View>

      {toast ? <View style={[styles.toastWrap, { top: insets.top + 64 }]} pointerEvents="box-none">{toast}</View> : null}

      <View style={[styles.rail, { bottom: barTop + spacing.lg + 20 }]}>
        {actions.map(action => (
          <TouchableOpacity
            key={action.label}
            style={styles.action}
            activeOpacity={0.75}
            onPress={action.onPress}
            disabled={action.disabled}
            hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={action.spoken}
            accessibilityState={{ disabled: !!action.disabled }}
          >
            <Icon name={action.icon} size={28} color={colors.imageTextPrimary} filled={action.filled} strokeWidth={1.75} />
            <Text style={styles.actionLabel} numberOfLines={1}>{action.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={[styles.info, { bottom: barTop + spacing.lg + 24 }]} pointerEvents="box-none">
        <Text style={styles.eyebrow} numberOfLines={1} pointerEvents="none">{eyebrow.toUpperCase()}</Text>
        <Text style={styles.title} numberOfLines={3} pointerEvents="none">{title}</Text>
        {children ?? (
          <>
            {meta ? <Text style={styles.meta} numberOfLines={1} pointerEvents="none">{meta}</Text> : null}
            {line ? <Text style={styles.line} numberOfLines={3} pointerEvents="none">{line}</Text> : null}
            {extra}
          </>
        )}
      </View>

      {footer ? (
        <View style={[styles.footer, { bottom: barTop + spacing.sm }]} pointerEvents="box-none">
          {onNext && nextLabel ? (
            <TouchableOpacity style={styles.next} activeOpacity={0.8} onPress={onNext} accessibilityRole="button" accessibilityLabel={nextLabel}>
              {footer}
            </TouchableOpacity>
          ) : footer}
        </View>
      ) : null}
    </View>
  );
}

/** The account avatar, with the unread notifications number on it (the bell is gone on these screens). Opens the account menu. */
function FeedAvatar() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const drawer = useDrawer();
  const { profile, user, userId } = useAppData();
  const { unread } = useNotifications(userId);
  const name = profile?.first_name || profile?.username || user?.email || '';
  return (
    <TouchableOpacity
      style={styles.avatar}
      activeOpacity={0.8}
      onPress={drawer.open}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={unread > 0 ? `${APP_SHELL.openAccountMenu}. ${APP_SHELL.notificationsUnread(unread)}` : APP_SHELL.openAccountMenu}
      accessibilityState={{ expanded: drawer.isOpen }}
    >
      {profile?.avatar_url
        ? <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
        : <Text style={styles.avatarInitial}>{(name || '?').charAt(0).toUpperCase()}</Text>}
      {unread > 0 ? (
        <View style={styles.badge}><Text style={styles.badgeText}>{unread > 9 ? '9+' : String(unread)}</Text></View>
      ) : null}
    </TouchableOpacity>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  card: { flex: 1, backgroundColor: INK, overflow: 'hidden' },
  scrimTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 160 },
  scrimBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '58%' },

  top: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingLeft: spacing.lg, paddingRight: spacing.lg },
  tabs: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg, flexShrink: 1 },
  tab: { alignItems: 'flex-start', gap: 4, paddingTop: 8 },
  tabLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tabText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: 'rgba(248,242,234,0.62)' },
  tabTextOn: { color: colors.imageTextPrimary },
  tabLine: { width: 22, height: 2, borderRadius: 1, backgroundColor: 'transparent' },
  tabLineOn: { backgroundColor: colors.imageTextPrimary },

  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentFill },
  avatarImage: { width: 36, height: 36, borderRadius: 18 },
  // The line box is the circle's height so the letter is centred in it; at 22 it sat high.
  avatarInitial: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 36, height: 36, textAlign: 'center', textAlignVertical: 'center', color: colors.onAccentFill },
  badge: { position: 'absolute', top: -5, right: -6, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentText },
  badgeText: { fontFamily: fontFamily.sansBold, fontSize: 10, lineHeight: 13, color: '#fff' },

  toastWrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 2 },

  rail: { position: 'absolute', right: spacing.md, gap: 18, alignItems: 'center' },
  action: { alignItems: 'center', gap: 4, minWidth: 64 },
  actionLabel: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextPrimary },

  info: { position: 'absolute', left: spacing.lg, right: 96, gap: 6, alignItems: 'flex-start' },
  eyebrow: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, color: colors.imageTextSecondary },
  title: { fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.75, color: colors.imageTextPrimary },
  meta: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.imageTextSecondary },
  line: { fontFamily: fontFamily.sans, fontSize: 14, lineHeight: 22, color: colors.imageTextSecondary },

  footer: { position: 'absolute', left: spacing.lg, right: 96, alignItems: 'flex-start' },
  next: { flexDirection: 'row', alignItems: 'center', minHeight: 38, paddingVertical: 4, paddingRight: spacing.md, borderRadius: radii.pill },
});

/** The small grey "Up next 1 of 3" line. */
export function FeedFooterText({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text style={{ fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextSecondary }}>{children}</Text>;
}
