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
import { Image, PanResponder, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_SHELL } from '@plot/core/copy/appShell.js';
import { TAB_BAR_HEIGHT, tabBarBottom } from '../../lib/tabBar';
import { Palette, alpha, fontFamily, fontSize, palettes, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import Icon from '../Icon';

// A swipe this long, mostly vertical, moves to the next or previous card.
const SWIPE = 60;
// The tabs row's height (label, underline and the tab's top padding), with a little room.
const TABS_ROW = 44;
// A field above the tab bar (Home's describe field, 44 high): the gap under it,
// and how far the card's words rise so they clear it (Figma: 54).
const BAR_GAP = 12;
const BAR_LIFT = 54;
// The art's ground and scrims are the ink colour in both themes: the words sit
// on artwork and use the image text tokens.
const INK = palettes.light.imageInk;
const SHADE = palettes.light.imageShade;
// Strong enough under the tabs that they stay readable on bright artwork
// (Severance's white office was the case that lost them), fading out below.
const SCRIM_TOP = [alpha(SHADE, 0.78), alpha(SHADE, 0.5), alpha(SHADE, 0)] as const;
const SCRIM_BOTTOM = [alpha(SHADE, 0), alpha(SHADE, 0.78), alpha(SHADE, 0.96)] as const;

/** `locked` with an empty label draws the sage Premium spark alone; `spoken` names it. */
export type FeedTab = { id: string; label: string; selected: boolean; onPress: () => void; locked?: boolean; spoken?: string };
export type FeedAction = {
  icon: 'check' | 'bookmark' | 'upload' | 'more' | 'close' | 'spark';
  label: string;
  spoken: string;
  onPress: () => void;
  disabled?: boolean;
  /** Drawn solid (a saved bookmark). */
  filled?: boolean;
};

export default function FeedCard({
  artUri, tabs, actions, eyebrow, title, meta, line, extra, footer, toast, onOpen, openLabel,
  onNext, onPrevious, nextLabel, bar, children,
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
  /** Sits just above the glass tab bar (Home's describe field). The card's words move up to clear it. */
  bar?: ReactNode;
  /** Replaces the details block (the rating box after "Seen it"). */
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // The glass bar's top edge, from the screen's bottom: the card runs under it.
  const barTop = tabBarBottom(insets.bottom) + TAB_BAR_HEIGHT;
  // With a field above the bar, everything that sat on the bar sits on the field.
  const lift = bar ? BAR_LIFT : 0;

  // Taps still reach the buttons: the responder is only claimed once the
  // finger has travelled, mostly vertically (next or previous card) or to the
  // left (into the title's details).
  // A drag that starts on the tabs row is left to the row, which scrolls sideways.
  // (Where it started is worked out from the finger and dy: g.y0 is only set once claimed.)
  const tabsBottom = insets.top + spacing.sm + TABS_ROW;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (e, g) => e.nativeEvent.pageY - g.dy > tabsBottom && ((Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5)
      || (g.dx < -12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5)),
    onPanResponderRelease: (_e, g) => {
      if (Math.abs(g.dx) > Math.abs(g.dy)) {
        if (g.dx < -SWIPE) onOpen();
      } else if (g.dy < -SWIPE) onNext?.();
      else if (g.dy > SWIPE) onPrevious?.();
    },
  }), [onNext, onPrevious, onOpen, tabsBottom]);

  return (
    <View style={styles.card} {...pan.panHandlers}>
      {artUri ? <Image source={{ uri: artUri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      <LinearGradient colors={SCRIM_TOP} locations={[0, 0.55, 1]} style={styles.scrimTop} pointerEvents="none" />
      <LinearGradient colors={SCRIM_BOTTOM} locations={[0, 0.5, 1]} style={styles.scrimBottom} pointerEvents="none" />

      {/* A tap anywhere that is not a button opens the title. */}
      <Pressable style={StyleSheet.absoluteFill} onPress={onOpen} accessibilityRole="button" accessibilityLabel={openLabel} />

      <View style={[styles.top, { top: insets.top + spacing.sm }]} pointerEvents="box-none">
        {/* Scrolls sideways once the tabs outgrow the row (For You has seven), so the last one is never under search. */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tabsScroll}
          contentContainerStyle={styles.tabs}
          accessibilityRole="tablist"
        >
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
        </ScrollView>
        <FeedSearch />
      </View>

      {toast ? <View style={[styles.toastWrap, { top: insets.top + 64 }]} pointerEvents="box-none">{toast}</View> : null}

      <View style={[styles.rail, { bottom: barTop + lift + spacing.lg + 20 }]}>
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

      <View style={[styles.info, { bottom: barTop + lift + spacing.lg + 24 }]} pointerEvents="box-none">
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
        <View style={[styles.footer, { bottom: barTop + lift + spacing.sm }]} pointerEvents="box-none">
          {onNext && nextLabel ? (
            <TouchableOpacity style={styles.next} activeOpacity={0.8} onPress={onNext} accessibilityRole="button" accessibilityLabel={nextLabel}>
              {footer}
            </TouchableOpacity>
          ) : footer}
        </View>
      ) : null}

      {bar ? <View style={[styles.bar, { bottom: barTop + BAR_GAP }]} pointerEvents="box-none">{bar}</View> : null}
    </View>
  );
}

/** Search, top right (it replaced the account avatar, which is now the tab bar's last tab). */
function FeedSearch() {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const router = useRouter();
  return (
    <TouchableOpacity
      style={styles.avatar}
      activeOpacity={0.8}
      onPress={() => router.push('/(app)/search' as Href)}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={APP_SHELL.openSearch}
    >
      <Icon name="search" size={20} color={colors.imageTextPrimary} />
    </TouchableOpacity>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  card: { flex: 1, backgroundColor: INK, overflow: 'hidden' },
  scrimTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 190 },
  scrimBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '58%' },

  top: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingLeft: spacing.lg, paddingRight: spacing.lg },
  // Runs to the screen's left edge so a scrolled tab slides off it, and stops short of search.
  tabsScroll: { flexGrow: 0, flexShrink: 1, marginLeft: -spacing.lg, marginRight: spacing.md },
  tabs: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg, paddingLeft: spacing.lg },
  tab: { alignItems: 'flex-start', gap: 4, paddingTop: 8 },
  tabLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tabText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: alpha(colors.imageTextPrimary, 0.78) },
  tabTextOn: { color: colors.imageTextPrimary },
  tabLine: { width: 22, height: 2, borderRadius: 1, backgroundColor: 'transparent' },
  tabLineOn: { backgroundColor: colors.imageTextPrimary },

  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(colors.imageInk, 0.55) },
  // The line box is the circle's height so the letter is centred in it; at 22 it sat high.
  badge: { position: 'absolute', top: -5, right: -6, minWidth: 18, minHeight: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentText },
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

  bar: { position: 'absolute', left: spacing.lg, right: spacing.lg },
  footer: { position: 'absolute', left: spacing.lg, right: 96, alignItems: 'flex-start' },
  next: { flexDirection: 'row', alignItems: 'center', minHeight: 38, paddingVertical: 4, paddingRight: spacing.md, borderRadius: radii.pill },
});

/** The small grey "Up next 1 of 3" line. */
export function FeedFooterText({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text style={{ fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextSecondary }}>{children}</Text>;
}
