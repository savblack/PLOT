/**
 * One full-screen card of Stage B's vertical feeds (Figma "Proposal / Feed
 * style" and "Home feed", iPhone): artwork under everything, tabs and search
 * across the top, an action rail on the right, the title and its line at the
 * bottom left, and the floating glass tab bar over the lot. Home's Up next
 * cards and For You's picks are both drawn with it, so the two feeds look and
 * swipe the same way.
 *
 * A tap on the card opens the title (the buttons keep their own taps, and the
 * strip the tabs sit in never opens it: a tab that was missed by a few points
 * used to open the title page instead). The card follows the finger: a swipe
 * up slides it away while the next one rises under it, a swipe down brings the
 * previous one back, and at the first card a pull down asks for new ones
 * (`onRefresh`). The tabs, search and the field above the tab bar stay put
 * while the cards move. The screen decides what the card shows and does. This
 * file only lays it out and moves it.
 */
import { ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo, Animated, Easing, Image, PanResponder, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { APP_SHELL } from '@plot/core/copy/appShell.js';
import { TAB_BAR_HEIGHT, TAB_BAR_INSET, tabBarBottom } from '../../lib/tabBar';
import { Palette, alpha, fontFamily, fontSize, palettes, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import GlassSurface, { GlassRoundButton } from '../GlassSurface';
import Icon from '../Icon';

// A swipe this long, mostly vertical, moves to the next or previous card. A quick flick needs less.
const SWIPE = 60;
const FLICK = 0.6;
const FLICK_MIN = 20;
// How long one card takes to leave while the next arrives.
const SLIDE_MS = 280;
// At the first card a pull down moves the card this much of the finger's
// travel, and this far (of the finger) asks for new cards.
const PULL_GIVE = 0.45;
const PULL_REFRESH = 120;
// With nowhere to go the card gives a little and springs back.
const EDGE_GIVE = 0.2;
// The tabs row's height (label, underline and the tab's padding), with a little room.
const TABS_ROW = 48;
// A field above the tab bar (Home's describe field, 44 high): the gap under it,
// and how far the card's words rise so they clear it (Figma: 54).
// The trailer frame sits this far under the tabs, clear of the toast line.
const MEDIA_GAP = 56;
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

/** What moves with the card: everything but the tabs, search, the toast and the field above the tab bar. */
type Face = {
  artUri?: string | null;
  actions: FeedAction[];
  eyebrow: string;
  title: string;
  meta?: string;
  line?: string;
  extra?: ReactNode;
  footer?: ReactNode;
  nextLabel?: string;
  children?: ReactNode;
};

type Styles = ReturnType<typeof makeStyles>;

function CardFace({ face, base, onNext, styles, colors }: {
  face: Face;
  /** The bottom edge the card's words sit on: the tab bar's top, or the field above it. */
  base: number;
  /** The footer's own "next" press. Left off on the card that is sliding away. */
  onNext?: () => void;
  styles: Styles;
  colors: Palette;
}) {
  const { artUri, actions, eyebrow, title, meta, line, extra, footer, nextLabel, children } = face;
  return (
    <>
      {/* Keyed by its address: without it the last pick's picture stays up until the
          new one has loaded, under the new pick's name (seen 28 Dec 2026). */}
      {artUri ? <Image key={artUri} source={{ uri: artUri }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      <LinearGradient colors={SCRIM_TOP} locations={[0, 0.55, 1]} style={styles.scrimTop} pointerEvents="none" />
      <LinearGradient colors={SCRIM_BOTTOM} locations={[0, 0.5, 1]} style={styles.scrimBottom} pointerEvents="none" />

      <View style={[styles.rail, { bottom: base + spacing.lg + 20 }]}>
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

      <View style={[styles.info, { bottom: base + spacing.lg + 24 }]} pointerEvents="box-none">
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
        <View style={[styles.footer, { bottom: base + spacing.sm }]} pointerEvents="box-none">
          {onNext && nextLabel ? (
            <TouchableOpacity style={styles.next} activeOpacity={0.8} onPress={onNext} accessibilityRole="button" accessibilityLabel={nextLabel}>
              {footer}
            </TouchableOpacity>
          ) : footer}
        </View>
      ) : null}
    </>
  );
}

// How far the card lifts in the swipe-up hint.
const HINT_LIFT = 96;

/** Reduce Motion: the cards change in place, with no slide. */
function useReduceMotion(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (alive) setOn(value); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setOn);
    return () => { alive = false; sub.remove(); };
  }, []);
  return on;
}

export default function FeedCard({
  artUri, tabs, actions, eyebrow, title, meta, line, extra, footer, toast, onOpen, openLabel,
  onNext, onPrevious, nextLabel, onRefresh, refreshLabel, bar, media, children, hint = false, onHinted,
}: {
  /** Show how to move on: the card lifts and drops back twice, once. Skipped under Reduce Motion. */
  hint?: boolean;
  /** The hint has played (or was skipped), so it is not shown again. */
  onHinted?: () => void;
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
  /** A pull down on the first card (no `onPrevious`) asks for new cards. */
  onRefresh?: () => void;
  /** The line shown while pulling: "Pull down for new picks". */
  refreshLabel?: string;
  /** Sits just above the glass tab bar (Home's describe field). The card's words move up to clear it. */
  bar?: ReactNode;
  /**
   * A widescreen frame near the top of the card (For You's trailer trial).
   * Only the card on screen has one, never the copy that slides away, and
   * nothing else is drawn over it.
   */
  media?: ReactNode;
  /** Replaces the details block (the rating box after "Seen it"). */
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const reduceMotion = useReduceMotion();
  // The glass bar's top edge, from the screen's bottom: the card runs under it.
  const barTop = tabBarBottom(insets.bottom) + TAB_BAR_HEIGHT;
  // With a field above the bar, everything that sat on the bar sits on the field.
  const base = barTop + (bar ? BAR_LIFT : 0);
  const tabsBottom = insets.top + spacing.sm + TABS_ROW;

  const face: Face = { artUri, actions, eyebrow, title, meta, line, extra, footer, nextLabel, children };

  // The card on screen follows `drag`. While one card leaves, a copy of it is
  // drawn on `leave` and slides away as the new one arrives on `drag`.
  const [drag] = useState(() => new Animated.Value(0));
  const [leave] = useState(() => new Animated.Value(0));
  const [leaving, setLeaving] = useState<Face | null>(null);
  const moving = useRef<{ dir: 1 | -1; step: () => void } | null>(null);
  // What the gesture reads when it ends: this render's callbacks and card.
  const live = useRef({ face, onNext, onPrevious, onOpen, onRefresh, tabsBottom, height, reduceMotion });
  useLayoutEffect(() => {
    live.current = { face, onNext, onPrevious, onOpen, onRefresh, tabsBottom, height, reduceMotion };
  });

  const settle = () => Animated.spring(drag, { toValue: 0, useNativeDriver: true, speed: 18, bounciness: 4 }).start();
  // The swipe-up hint: the card lifts a little and drops back, twice.
  const hinted = useRef(false);
  useEffect(() => {
    if (!hint || hinted.current || !onNext) return undefined;
    hinted.current = true;
    if (reduceMotion) { onHinted?.(); return undefined; }
    const lift = () => Animated.sequence([
      Animated.timing(drag, { toValue: -HINT_LIFT, duration: 380, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(drag, { toValue: 0, useNativeDriver: true, speed: 14, bounciness: 6 }),
    ]);
    const run = Animated.sequence([Animated.delay(700), lift(), Animated.delay(150), lift()]);
    run.start(({ finished }) => { if (finished) onHinted?.(); });
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- plays once, when first asked for
  }, [hint, reduceMotion]);
  /** Move to the next (1) or previous (-1) card, from where the finger left this one. */
  const go = (dir: 1 | -1, from = 0) => {
    if (moving.current) return;
    const step = dir === 1 ? live.current.onNext : live.current.onPrevious;
    if (!step) { settle(); return; }
    if (live.current.reduceMotion) { drag.setValue(0); step(); return; }
    moving.current = { dir, step };
    leave.setValue(from);
    setLeaving(live.current.face);
  };
  // Once the leaving copy is drawn over the card, the card itself jumps to the
  // far edge, takes the new content, and the two slide together.
  useLayoutEffect(() => {
    const move = moving.current;
    if (!leaving || !move) return;
    const far = live.current.height;
    drag.setValue(move.dir * far);
    move.step();
    const slide = (value: Animated.Value, toValue: number) => Animated.timing(value, { toValue, duration: SLIDE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    Animated.parallel([slide(leave, -move.dir * far), slide(drag, 0)]).start(() => {
      moving.current = null;
      setLeaving(null);
    });
    // Runs once per move, when the copy has been drawn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);

  // Taps still reach the buttons: the responder is only claimed once the
  // finger has travelled, mostly vertically (next or previous card) or to the
  // left (into the title's details).
  // A drag that starts on the tabs row is left to the row, which scrolls sideways.
  // (Where it started is worked out from the finger and dy: g.y0 is only set once claimed.)
  const sideways = useRef(false);
  // eslint-disable-next-line react-hooks/refs -- the handlers read `live` and `moving` when a finger moves or lifts, never while rendering
  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (e, g) => !moving.current && e.nativeEvent.pageY - g.dy > live.current.tabsBottom
      && ((Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5) || (g.dx < -12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5)),
    onPanResponderGrant: (_e, g) => { drag.stopAnimation(); sideways.current = Math.abs(g.dx) > Math.abs(g.dy); },
    onPanResponderMove: (_e, g) => {
      if (sideways.current) return;
      const { onNext: next, onPrevious: previous, onRefresh: refresh } = live.current;
      if (g.dy < 0) drag.setValue(next ? g.dy : g.dy * EDGE_GIVE);
      else drag.setValue(previous ? g.dy : g.dy * (refresh ? PULL_GIVE : EDGE_GIVE));
    },
    onPanResponderRelease: (_e, g) => {
      const { onNext: next, onPrevious: previous, onRefresh: refresh, onOpen: open } = live.current;
      if (sideways.current) {
        if (g.dx < -SWIPE) open();
        return;
      }
      const up = g.dy < -SWIPE || (g.vy < -FLICK && g.dy < -FLICK_MIN);
      const down = g.dy > SWIPE || (g.vy > FLICK && g.dy > FLICK_MIN);
      if (up && next) go(1, g.dy);
      else if (down && previous) go(-1, g.dy);
      else {
        settle();
        if (!previous && refresh && g.dy > PULL_REFRESH) refresh();
      }
    },
    onPanResponderTerminate: () => settle(),
    // Made once: everything it needs is read from `live` when the finger moves or lifts.
  }));

  const canRefresh = !!onRefresh && !onPrevious && !!refreshLabel;

  return (
    <View style={styles.card} {...pan.panHandlers}>
      {leaving ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.layer, { transform: [{ translateY: leave }] }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <CardFace face={leaving} base={base} styles={styles} colors={colors} />
        </Animated.View>
      ) : null}

      <Animated.View style={[StyleSheet.absoluteFill, styles.layer, { transform: [{ translateY: drag }] }]}>
        {/* A tap anywhere under the tabs strip that is not a button opens the title. */}
        <Pressable style={[StyleSheet.absoluteFill, { top: tabsBottom + spacing.sm }]} onPress={onOpen} accessibilityRole="button" accessibilityLabel={openLabel} />
        <CardFace face={face} base={base} onNext={onNext ? () => go(1) : undefined} styles={styles} colors={colors} />
        {media ? <View style={[styles.media, { top: tabsBottom + MEDIA_GAP }]}>{media}</View> : null}
      </Animated.View>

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

      {canRefresh ? (
        // Fades in as the first card is pulled down.
        <Animated.View
          style={[styles.toastWrap, { top: insets.top + 64, opacity: drag.interpolate({ inputRange: [0, 16, PULL_REFRESH * PULL_GIVE], outputRange: [0, 0, 1], extrapolate: 'clamp' }) }]}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <GlassSurface radius={radii.pill} onArtwork style={styles.pull}><Text style={styles.pullText} numberOfLines={1}>{refreshLabel}</Text></GlassSurface>
        </Animated.View>
      ) : null}

      {toast ? <View style={[styles.toastWrap, { top: insets.top + 64 }]} pointerEvents="box-none">{toast}</View> : null}

      {bar ? <View style={[styles.bar, { bottom: barTop + BAR_GAP }]} pointerEvents="box-none">{bar}</View> : null}
    </View>
  );
}

/** Search, top right (it replaced the account avatar, which is now the tab bar's last tab). */
function FeedSearch() {
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <GlassRoundButton size={36} onPress={() => router.push('/(app)/search' as Href)} accessibilityLabel={APP_SHELL.openSearch}>
      <Icon name="search" size={20} color={colors.imageTextPrimary} />
    </GlassRoundButton>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  card: { flex: 1, backgroundColor: INK, overflow: 'hidden' },
  layer: { backgroundColor: INK },
  media: { position: 'absolute', left: spacing.lg, right: spacing.lg, aspectRatio: 16 / 9, borderRadius: radii.md, overflow: 'hidden' },
  scrimTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 190 },
  scrimBottom: { position: 'absolute', bottom: 0, left: 0, right: 0, height: '58%' },

  top: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', paddingLeft: spacing.lg, paddingRight: spacing.lg },
  // Runs to the screen's left edge so a scrolled tab slides off it, and stops short of search.
  tabsScroll: { flexGrow: 0, flexShrink: 1, marginLeft: -spacing.lg, marginRight: spacing.md },
  tabs: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg, paddingLeft: spacing.lg },
  // 44pt tall, so a thumb lands on the tab and not on the card under it.
  tab: { alignItems: 'flex-start', justifyContent: 'center', gap: 4, minHeight: 44, paddingTop: 8 },
  tabLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tabText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: alpha(colors.imageTextPrimary, 0.78) },
  tabTextOn: { color: colors.imageTextPrimary },
  tabLine: { width: 22, height: 2, borderRadius: 1, backgroundColor: 'transparent' },
  tabLineOn: { backgroundColor: colors.imageTextPrimary },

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

  // As wide as the tab bar under it (it was wider, which read as a mistake: Savannah, 26 Dec 2026).
  bar: { position: 'absolute', left: TAB_BAR_INSET, right: TAB_BAR_INSET },
  pull: { paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  pullText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextPrimary },
  footer: { position: 'absolute', left: spacing.lg, right: 96, alignItems: 'flex-start' },
  next: { flexDirection: 'row', alignItems: 'center', minHeight: 38, paddingVertical: 4, paddingRight: spacing.md, borderRadius: radii.pill },
});

/** The small grey "Up next 1 of 3" line. */
export function FeedFooterText({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text style={{ fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextSecondary }}>{children}</Text>;
}
