/**
 * For You (Figma "Mobile / For You"; issue #1872): one pick at a time, with
 * the reason it was picked. The iPhone counterpart of web's
 * components/stageB/ForYouStageB.jsx and ForYouView.jsx, shown at
 * /(app)/for-you while STAGE_B_ENABLED is on. The feed, every button and the
 * wording come from @plot/core/useForYou.js, forYou.js and copy/forYou.js, so
 * the two apps deal the same picks and count the same actions once.
 *
 * The pick fills the screen under the status bar: chips across the top, the
 * actions on the artwork, and the top of the next pick showing above the tab
 * bar. A swipe up or down moves, as on web's phone layout.
 *
 * Where it departs from web, because this is a phone: there are no "Why this
 * pick", "Your taste so far" or "Coming up" panels (web shows them from
 * 1024px only), and "See Premium" opens Settings' Premium section, since
 * this app has no plans page.
 */
import { useEffect, useMemo, useState } from 'react';
import { Image, PanResponder, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRecommendationShelves } from '@plot/core/useHomeShelves.js';
import { useForYou } from '@plot/core/useForYou.js';
import {
  firstSentence, forYouMeta, forYouPersonalSeenKey, isPersonalPick, FOR_YOU_FILTERS, FOR_YOU_PREMIUM_CONTROLS,
  type ForYouReason,
} from '@plot/core/forYou.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { titleForView } from '@plot/core/navigation.js';
import { localDateStr } from '@plot/core/date.js';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import { ONBOARDING_FLOW } from '@plot/core/copy/onboardingFlow.js';
import { tmdb } from '../../lib/tmdb';
import { readStorage, writeStorage } from '../../lib/storage';
import { PREMIUM_SETTINGS_PATH } from '../../lib/premium';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { posterUrl, Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { track, type AnalyticsProps } from '../../lib/analytics';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import { fetchHomeTitle } from '../people/HomeShelves';
import BottomSheet from '../BottomSheet';
import Button, { TextLink } from '../Button';
import Icon from '../Icon';
import { StarGlyph } from '../Stars';

const F = FOR_YOU;
const KINDS: Record<'movie' | 'tv' | 'anime', string> = ONBOARDING_FLOW.pick5.kinds;
// What "Not for me" has taught this device, and the day's recommendation
// shelves. AsyncStorage answers later, which useForYou allows for.
const STORAGE = { getItem: (key: string) => readStorage(key), setItem: writeStorage };
// useForYou sends only strings, numbers and booleans, which is what this app's track takes.
const trackFeed = (event: string, props?: Record<string, unknown>) => track(event, props as AnalyticsProps);
const STARS = [1, 2, 3, 4, 5];
// The Premium controls with a chip of their own on a phone (web hides
// "Advanced filters" below 1024px; "sources" lives in a desktop panel).
const PHONE_CONTROLS = FOR_YOU_PREMIUM_CONTROLS.filter(c => c === 'mood' || c === 'mix');
// A swipe this long, mostly vertical, moves to the next or previous pick.
const SWIPE = 60;
// The pick's ground and scrim are the ink colour, in both themes: the words
// sit on artwork and use the image text tokens.
const INK = '#292924';
const SCRIM = ['rgba(26,20,18,0.5)', 'rgba(26,20,18,0)', 'rgba(26,20,18,0)', 'rgba(26,20,18,0.82)', 'rgba(26,20,18,0.96)'] as const;
const SCRIM_STOPS = [0, 0.22, 0.38, 0.66, 1] as const;

type Feed = ReturnType<typeof useForYou>;
type Control = typeof FOR_YOU_PREMIUM_CONTROLS[number];
type Styles = ReturnType<typeof makeStyles>;

function reasonLine(reason: ForYouReason) {
  if (reason.type === 'watched') return F.reason.watched(reason.title, reason.stars);
  if (reason.type === 'saved') return F.reason.saved(reason.titles);
  return F.reason.trending(reason.kind);
}

export default function ForYouStageB() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { open: openPanel } = useMediaPanel();
  const { watchlist, watching, history, profile, userId } = useAppData();

  const listsReady = !history.loading && !watchlist.loading && !watching.loading;
  const recs = useRecommendationShelves({
    history: history.entries ?? [],
    watchlist: watchlist.items,
    watching: watching.items,
    fetchDetails: fetchHomeTitle,
    today: localDateStr(),
    enabled: listsReady,
    userId,
    storage: STORAGE,
  });
  const feed = useForYou({ tmdb, userId, storage: STORAGE, history, watchlist, watching, recs, track: trackFeed });

  const { current, details, genreNames, next, previous, hasNext, hasPrevious, openControl } = feed;
  const meta = useMemo(
    () => (current ? forYouMeta(current, { details, genreNames, seasons: F.seasons, episodes: F.episodes }) : []),
    [current, details, genreNames],
  );
  const overview = current ? firstSentence(current.item.overview || details?.overview) : '';

  // "Picks are getting personal" shows once on this device: on the first pick
  // drawn from the viewer's own titles, until they move on.
  const [personalNew, setPersonalNew] = useState<{ userId: string; fresh: boolean } | null>(null);
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    readStorage(forYouPersonalSeenKey(userId)).then(seen => { if (active) setPersonalNew({ userId, fresh: !seen }); });
    return () => { active = false; };
  }, [userId]);
  const showPersonal = !!personalNew?.fresh && personalNew.userId === userId
    && feed.index === 0 && feed.filter === 'all' && isPersonalPick(current);
  useEffect(() => {
    if (showPersonal && userId) void writeStorage(forYouPersonalSeenKey(userId), '1');
  }, [showPersonal, userId]);

  const [control, setControl] = useState<Control | null>(null);
  const onControl = (name: Control) => { openControl(name); setControl(name); };
  const seePremium = () => {
    setControl(null);
    router.push(PREMIUM_SETTINGS_PATH as Href);
  };

  // A swipe up or down on the pick moves. Taps still reach the buttons: the
  // responder is only claimed once the finger has travelled, mostly vertically.
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
    onPanResponderRelease: (_e, g) => {
      if (g.dy < -SWIPE && hasNext) next();
      else if (g.dy > SWIPE && hasPrevious) previous();
    },
  }), [next, previous, hasNext, hasPrevious]);

  const premium = isPremiumProfile(profile);
  const tabClear = insets.bottom + TAB_BAR_CLEARANCE;

  // Loading, nothing left and offline are the title and one message, with no
  // chips (Figma "States / For You").
  const bare = feed.loading || feed.failed || (!current && feed.filter === 'all');
  if (bare) {
    return (
      <View style={[styles.screen, styles.bare, { paddingTop: insets.top + spacing.lg, paddingBottom: tabClear }]}>
        <Text style={styles.heading} accessibilityRole="header">{titleForView('for-you')}</Text>
        {feed.loading ? (
          <View style={styles.skeleton} accessible accessibilityRole="progressbar" accessibilityLabel={F.loading}>
            <View style={[styles.skeletonLine, styles.skeletonShort]} />
            <View style={[styles.skeletonLine, styles.skeletonTitle]} />
            <View style={[styles.skeletonLine, styles.skeletonMid]} />
          </View>
        ) : feed.failed ? (
          <Message icon="offline" title={F.error.title} body={F.error.body} action={F.error.retry} onAction={feed.reload} styles={styles} colors={colors} />
        ) : (
          <Message icon="bookmark" title={F.empty.title} body={F.empty.body} action={F.empty.action} onAction={() => router.push('/(app)' as Href)} primary styles={styles} colors={colors} />
        )}
      </View>
    );
  }

  const sheet = (
    <BottomSheet visible={control !== null} onClose={() => setControl(null)} title={F.premium.title} closeLabel={null}>
      <Text style={styles.premiumBody}>{F.premium.body}</Text>
      <View style={styles.premiumList}>
        {FOR_YOU_PREMIUM_CONTROLS.map(name => (
          <View key={name} style={[styles.chip, styles.chipLocked]}>
            <Text style={[styles.chipText, styles.chipLockedText]} numberOfLines={1}>{F.controls[name]}</Text>
            <Icon name="spark" size={12} color={colors.accentSecondary} filled />
          </View>
        ))}
      </View>
      <View style={styles.premiumActions}>
        <Button label={F.premium.see} variant="primary" onPress={seePremium} />
        <TextLink label={F.premium.notNow} onPress={() => setControl(null)} />
      </View>
    </BottomSheet>
  );

  // A kind with no picks keeps its chips, drawn for the page ground instead of artwork.
  if (!current) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + spacing.md, paddingBottom: tabClear }]}>
        <Chips feed={feed} premium={premium} onControl={onControl} onImage={false} styles={styles} colors={colors} />
        <Message title={F.empty.filtered} action={F.empty.showAll} onAction={() => feed.setFilter('all')} styles={styles} colors={colors} />
        {sheet}
      </View>
    );
  }

  const { state } = feed;
  const title: string = current.item.title;
  const poster = posterUrl(current.item.poster_path, 'w780');
  const quiet = !!state.seen || !!state.hidden;
  const upcoming = feed.comingUp[0];
  const peek = upcoming ? posterUrl(upcoming.item.poster_path, 'w342') : null;

  return (
    <View style={[styles.screen, { paddingBottom: tabClear }]}>
      <View style={styles.card} {...pan.panHandlers}>
        {poster ? <Image source={{ uri: poster }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
        {/* A scrim so the chips and the words stay readable over any poster. */}
        <LinearGradient colors={SCRIM} locations={SCRIM_STOPS} style={StyleSheet.absoluteFill} pointerEvents="none" />

        <View style={[styles.chipsOnImage, { top: insets.top + spacing.md }]}>
          <Chips feed={feed} premium={premium} onControl={onControl} onImage styles={styles} colors={colors} />
        </View>

        {feed.toast ? (
          <View style={[styles.toast, { top: insets.top + 56 }]} accessibilityLiveRegion="polite">
            <Text style={styles.toastText} numberOfLines={1}>{F.savedToast}</Text>
            <Pressable onPress={feed.undoWant} hitSlop={12} accessibilityRole="button">
              <Text style={styles.undo}>{F.undo}</Text>
            </Pressable>
          </View>
        ) : showPersonal ? (
          <View style={[styles.toast, styles.toastNote, { top: insets.top + 56 }]}>
            <Icon name="forYou" size={14} color={colors.accentText} />
            <Text style={styles.toastText} numberOfLines={1}>{F.personal}</Text>
          </View>
        ) : null}

        {feed.swipeHint && hasNext && !quiet ? (
          <View style={styles.swipeHintWrap} pointerEvents="none">
            <Text style={styles.swipeHint} numberOfLines={1}>{F.swipeHint}</Text>
          </View>
        ) : null}

        <View style={[styles.body, quiet && styles.bodyWide]}>
          <View style={styles.kind}>
            <Text style={styles.kindText} numberOfLines={1}>{KINDS[current.kind].toUpperCase()}</Text>
          </View>
          <Text
            style={styles.title}
            numberOfLines={3}
            onPress={() => openPanel(current.item.id, current.item.media_type)}
            accessibilityRole="button"
            accessibilityLabel={F.open(title)}
          >
            {title}
          </Text>
          {!quiet && meta.length > 0 ? <Text style={styles.meta} numberOfLines={1}>{meta.join(' · ')}</Text> : null}
          {!quiet && overview ? <Text style={styles.overview} numberOfLines={3}>{overview}</Text> : null}
          {!quiet ? (
            <View style={styles.reason}>
              <Icon name="forYou" size={14} color={colors.imageTextPrimary} />
              <Text style={styles.reasonText} numberOfLines={2}>{reasonLine(current.reason)}</Text>
            </View>
          ) : null}
          {state.seen && !state.hidden ? <RateBox feed={feed} title={title} styles={styles} /> : null}
          {state.hidden ? <HiddenBox feed={feed} styles={styles} /> : null}
          {feed.saveFailed ? <Text style={styles.error} accessibilityLiveRegion="polite">{F.saveError}</Text> : null}
          {!quiet ? (
            <TouchableOpacity
              style={[styles.want, state.saved ? styles.wantSaved : styles.wantAccent, feed.busy && styles.off]}
              activeOpacity={0.75}
              onPress={state.saved ? feed.undoWant : feed.want}
              disabled={feed.busy}
              accessibilityRole="button"
              accessibilityState={{ selected: !!state.saved, disabled: feed.busy }}
              accessibilityLabel={state.saved ? F.saved : F.wantLabel(title)}
            >
              <Icon name={state.saved ? 'check' : 'bookmark'} size={18} color={state.saved ? colors.imageTextPrimary : colors.onAccentFill} />
              <Text style={[styles.wantText, state.saved && styles.wantSavedText]} numberOfLines={1}>{state.saved ? F.saved : F.want}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {!quiet ? (
          <View style={styles.round}>
            <RoundAction icon="check" label={F.seen} spoken={F.seenLabel(title)} onPress={feed.seen} disabled={feed.busy} styles={styles} colors={colors} />
            <RoundAction icon="close" label={F.notForMe} spoken={F.notForMeLabel(title)} onPress={feed.notForMe} styles={styles} colors={colors} />
          </View>
        ) : null}
      </View>

      {/* The top of the next pick, showing there is more below. */}
      {upcoming ? (
        <TouchableOpacity style={styles.peek} activeOpacity={0.85} onPress={next} accessibilityRole="button" accessibilityLabel={F.nextLabel}>
          {peek ? <Image source={{ uri: peek }} style={styles.peekArt} resizeMode="cover" /> : null}
        </TouchableOpacity>
      ) : <View style={styles.peekGap} />}

      {sheet}
    </View>
  );
}

function Chips({ feed, premium, onControl, onImage, styles, colors }: {
  feed: Feed; premium: boolean; onControl: (name: Control) => void; onImage: boolean; styles: Styles; colors: Palette;
}) {
  const filterChip = (id: typeof FOR_YOU_FILTERS[number]) => {
    const on = feed.filter === id;
    return (
      <TouchableOpacity
        key={id}
        style={[styles.chip, onImage && styles.chipOnImage, on && (onImage ? styles.chipOnImageOn : styles.chipOn)]}
        activeOpacity={0.75}
        onPress={() => feed.setFilter(id)}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
      >
        <Text style={[styles.chipText, onImage && styles.chipOnImageText, on && (onImage ? styles.chipOnImageOnText : styles.chipOnText)]} numberOfLines={1}>
          {F.filters[id]}
        </Text>
      </TouchableOpacity>
    );
  };
  const [all, ...kinds] = FOR_YOU_FILTERS;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.chipsScroll}
      contentContainerStyle={styles.chips}
      accessibilityRole="radiogroup"
      accessibilityLabel={F.mediaLabel}
    >
      {/* All, the Premium controls, then the kinds, as on web's phone layout. */}
      {filterChip(all)}
      {premium ? null : PHONE_CONTROLS.map(name => (
        <TouchableOpacity
          key={name}
          style={[styles.chip, onImage ? styles.chipLockedOnImage : styles.chipLocked]}
          activeOpacity={0.75}
          onPress={() => onControl(name)}
          accessibilityRole="button"
          accessibilityLabel={F.controlLocked(F.controls[name])}
        >
          <Text style={[styles.chipText, onImage ? styles.chipLockedOnImageText : styles.chipLockedText]} numberOfLines={1}>{F.controls[name]}</Text>
          {/* The sage spark marks a Premium control. */}
          <Icon name="spark" size={12} color={onImage ? colors.accentSecondaryFill : colors.accentSecondary} filled />
        </TouchableOpacity>
      ))}
      {kinds.map(filterChip)}
    </ScrollView>
  );
}

function RoundAction({ icon, label, spoken, onPress, disabled = false, styles, colors }: {
  icon: 'check' | 'close'; label: string; spoken: string; onPress: () => void; disabled?: boolean; styles: Styles; colors: Palette;
}) {
  return (
    <TouchableOpacity style={styles.roundBtn} activeOpacity={0.75} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ disabled }} accessibilityLabel={spoken}>
      <View style={styles.roundIcon}><Icon name={icon} size={20} color={colors.imageTextPrimary} /></View>
      <Text style={styles.roundLabel} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

function RateBox({ feed, title, styles }: { feed: Feed; title: string; styles: Styles }) {
  const stars: number = feed.state.stars ?? 0;
  return (
    <View style={styles.box} accessibilityLabel={F.rate.group(title)}>
      <Text style={styles.boxTitle}>{stars ? F.rate.done : F.rate.ask}</Text>
      <View style={styles.stars}>
        {STARS.map(n => (
          <Pressable key={n} style={styles.star} onPress={() => { void feed.rate(n); }} accessibilityRole="button" accessibilityState={{ selected: n === stars }} accessibilityLabel={F.rate.star(n)}>
            <StarGlyph fillPercent={n <= stars ? 100 : 0} ghost={false} size={28} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function HiddenBox({ feed, styles }: { feed: Feed; styles: Styles }) {
  const less = feed.state.less ?? {};
  const genreOn = less.genre != null;
  const kindOn = less.kind != null;
  return (
    <View style={styles.box}>
      <View style={styles.boxHead}>
        <Text style={styles.boxTitle}>{F.hidden.title}</Text>
        <Pressable onPress={feed.undoNotForMe} hitSlop={12} accessibilityRole="button">
          <Text style={styles.undo}>{F.undo}</Text>
        </Pressable>
      </View>
      <Text style={styles.boxBody} accessibilityLiveRegion="polite">{genreOn || kindOn ? F.hidden.noted : F.hidden.body}</Text>
      <View style={styles.boxChips}>
        {feed.chips?.genre ? (
          <TouchableOpacity style={[styles.chip, genreOn && styles.chipTint]} activeOpacity={0.75} onPress={() => feed.askLess('genre')} accessibilityRole="button" accessibilityState={{ selected: genreOn }}>
            <Text style={[styles.chipText, genreOn && styles.chipTintText]} numberOfLines={1}>{F.hidden.lessGenre(feed.chips.genre.name)}</Text>
          </TouchableOpacity>
        ) : null}
        {feed.chips ? (
          <TouchableOpacity style={[styles.chip, kindOn && styles.chipTint]} activeOpacity={0.75} onPress={() => feed.askLess('kind')} accessibilityRole="button" accessibilityState={{ selected: kindOn }}>
            <Text style={[styles.chipText, kindOn && styles.chipTintText]} numberOfLines={1}>{F.hidden.fewerKind(feed.chips.kind)}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

function Message({ icon, title, body, action, onAction, primary = false, styles, colors }: {
  icon?: 'offline' | 'bookmark'; title: string; body?: string; action: string; onAction: () => void; primary?: boolean; styles: Styles; colors: Palette;
}) {
  return (
    <View style={styles.message}>
      {icon ? <View style={styles.messageIcon}><Icon name={icon} size={20} color={colors.textPrimary} /></View> : null}
      <Text style={styles.messageTitle} accessibilityRole="header">{title}</Text>
      {body ? <Text style={styles.messageBody}>{body}</Text> : null}
      <Button label={action} size="sm" variant={primary ? 'primary' : 'outline'} onPress={onAction} style={styles.messageAction} />
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },

  // ── Chips ──
  chipsScroll: { flexGrow: 0 },
  chips: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md },
  chipsOnImage: { position: 'absolute', left: 0, right: 0, zIndex: 3 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30, paddingVertical: 4, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill },
  chipText: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  chipOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipOnText: { color: colors.bg },
  chipLocked: { backgroundColor: colors.surfaceRaised, borderColor: colors.border },
  chipLockedText: { color: colors.textPrimary },
  chipOnImage: { borderColor: 'rgba(248,242,234,0.32)' },
  chipOnImageText: { color: colors.imageTextSecondary },
  chipOnImageOn: { backgroundColor: colors.imageTextPrimary, borderColor: colors.imageTextPrimary },
  chipOnImageOnText: { color: INK },
  chipLockedOnImage: { backgroundColor: 'rgba(41,41,36,0.72)', borderColor: 'rgba(248,242,234,0.32)' },
  chipLockedOnImageText: { color: colors.imageTextPrimary },
  // A chosen "less" chip: the pale accent tint with charcoal text.
  chipTint: { backgroundColor: colors.accentDim, borderColor: 'transparent' },
  chipTintText: { color: colors.textPrimary },

  // ── The pick ──
  card: { flex: 1, justifyContent: 'flex-end', overflow: 'hidden', backgroundColor: INK },
  body: { alignItems: 'flex-start', gap: spacing.sm, paddingTop: spacing.lg, paddingLeft: spacing.lg, paddingRight: 96, paddingBottom: spacing.xl },
  bodyWide: { paddingRight: spacing.lg },
  kind: { paddingVertical: 3, paddingHorizontal: spacing.sm, borderRadius: radii.pill, backgroundColor: 'rgba(41,41,36,0.72)' },
  kindText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, color: colors.imageTextPrimary },
  title: { fontFamily: fontFamily.display, fontSize: 30, lineHeight: 34, letterSpacing: -0.75, color: colors.imageTextPrimary },
  meta: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.imageTextSecondary },
  overview: { fontFamily: fontFamily.sans, fontSize: 14, lineHeight: 22, color: colors.imageTextSecondary },
  reason: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reasonText: { flexShrink: 1, fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextPrimary },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextPrimary },
  want: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 44, marginTop: spacing.sm, paddingHorizontal: 20, borderRadius: radii.pill, borderWidth: 1, borderColor: 'transparent' },
  wantAccent: { backgroundColor: colors.accentFill },
  wantSaved: { backgroundColor: 'rgba(255,255,255,0.16)', borderColor: 'rgba(255,255,255,0.32)' },
  wantText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.onAccentFill },
  wantSavedText: { color: colors.imageTextPrimary },
  off: { opacity: 0.6 },

  // Seen it and Not for me, on the pick.
  round: { position: 'absolute', right: spacing.md, bottom: 28, gap: 14 },
  roundBtn: { alignItems: 'center', gap: 4, minWidth: 72 },
  roundIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(41,41,36,0.72)' },
  roundLabel: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextPrimary },

  // "Saved to Want to watch · Undo", and "Picks are getting personal".
  toast: { position: 'absolute', zIndex: 2, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  toastNote: { gap: 6 },
  toastText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  undo: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, lineHeight: 18, color: colors.accentText },

  swipeHintWrap: { position: 'absolute', top: '40%', left: 0, right: 0, alignItems: 'center' },
  swipeHint: { overflow: 'hidden', paddingVertical: 6, paddingHorizontal: spacing.md, borderRadius: radii.pill, backgroundColor: 'rgba(41,41,36,0.72)', fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextPrimary },

  // "How was it?" and "Not for me", in place of the pick's details.
  box: { alignSelf: 'stretch', gap: 10, marginTop: spacing.sm, padding: spacing.lg, borderRadius: 20, backgroundColor: colors.surfaceRaised },
  boxHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  boxTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  boxBody: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  boxChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stars: { flexDirection: 'row', gap: 4 },
  star: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },

  peek: { height: 32, marginTop: spacing.md, marginHorizontal: 20, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden', backgroundColor: INK },
  peekArt: { width: '100%', height: 160 },
  peekGap: { height: 32 + spacing.md },

  // ── Loading, nothing left, offline ──
  bare: { paddingHorizontal: spacing.lg },
  heading: { fontFamily: fontFamily.display, fontSize: 30, lineHeight: 34, letterSpacing: -0.75, color: colors.textPrimary },
  skeleton: { flex: 1, maxHeight: 640, justifyContent: 'flex-end', gap: spacing.sm, marginTop: spacing.lg, padding: spacing.lg, borderRadius: 28, backgroundColor: colors.surfaceRaised },
  skeletonLine: { height: 14, borderRadius: 8, backgroundColor: colors.border },
  skeletonShort: { width: '30%' },
  skeletonTitle: { width: '60%', height: 24 },
  skeletonMid: { width: '45%' },
  message: { alignItems: 'center', gap: spacing.md, paddingTop: 96, paddingHorizontal: spacing.xl, paddingBottom: 48 },
  messageIcon: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  messageTitle: { fontFamily: fontFamily.display, fontSize: 22, lineHeight: 28, color: colors.textPrimary, textAlign: 'center' },
  messageBody: { maxWidth: 320, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },
  messageAction: { alignSelf: 'center' },

  // ── Premium sheet ──
  premiumBody: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  premiumList: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  premiumActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg, paddingTop: spacing.sm },
});
