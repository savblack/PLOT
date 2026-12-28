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
 * 1024px only).
 *
 * Books, games and anime from the catalog are dealt in as on web
 * (@plot/core/catalogPicks.js). A pick the free plan does not keep shows a
 * Premium button that opens the upgrade sheet, but only where the phone may
 * link out to the purchase (usePremiumCheckout `allowed`, the US storefront);
 * elsewhere the pick shows with no saves, so there is never a dead button.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRecommendationShelves } from '@plot/core/useHomeShelves.js';
import { useForYou } from '@plot/core/useForYou.js';
import { useMediaLibrary } from '@plot/core/useMediaLibrary.js';
import { MEDIA_CATALOG_ENABLED } from '@plot/core/features.js';
import { CATALOG_SEARCH } from '@plot/core/copy/searchPalette.js';
import {
  firstSentence, forYouMeta, forYouPersonalSeenKey, forYouSwipeHintSeenKey, isPersonalPick, reasonText, FOR_YOU_FILTERS, FOR_YOU_PERSONAL_AFTER,
  type ForYouReason,
} from '@plot/core/forYou.js';
import { titleForView } from '@plot/core/navigation.js';
import { localDateStr } from '@plot/core/date.js';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { buildTitleShareUrl } from '@plot/core/sharing.js';
import { ONBOARDING_FLOW } from '@plot/core/copy/onboardingFlow.js';
import { tmdb } from '../../lib/tmdb';
import { readStorage, writeStorage } from '../../lib/storage';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { posterUrl, Palette, alpha, fontFamily, fontSize, palettes, radii, spacing } from '../../lib/tokens';
import { track, EVENTS, type AnalyticsProps } from '../../lib/analytics';
import { shareLink } from '../../lib/share';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import { fetchHomeTitle } from '../people/HomeShelves';
import Button from '../Button';
import { Spinner } from '../Loader';
import UpgradeSheet from '../UpgradeSheet';
import { usePremiumCheckout } from '../../lib/usePremiumCheckout';
import { PREMIUM_SETTINGS_PATH } from '../../lib/premium';
import GlassSurface from '../GlassSurface';
import { useTrailerSlot, type TrailerFrame } from './TrailerHost';
import { FOR_YOU_TRAILERS_ENABLED } from '../../lib/launchFeatures';
import { titleTrailerKeys } from '@plot/core/titleStageB.js';
import { tapLight } from '../../lib/feedback';
import Icon from '../Icon';
import FeedCard, { type FeedAction, type FeedTab } from './FeedCard';
import { StarGlyph } from '../Stars';

const F = FOR_YOU;
const KINDS: Record<string, string> = { ...ONBOARDING_FLOW.pick5.kinds, ...CATALOG_SEARCH.kind };
// What "Not for me" has taught this device, and the day's recommendation
// shelves. AsyncStorage answers later, which useForYou allows for.
const STORAGE = { getItem: (key: string) => readStorage(key), setItem: writeStorage };
// useForYou sends only strings, numbers and booleans, which is what this app's track takes.
const STARS = [1, 2, 3, 4, 5];
// The trailer frame needs this much screen height (it would meet the action rail on a shorter phone), and waits this long.
const TRAILER_MIN_HEIGHT = 780;
const TRAILER_WAIT_MS = 250;
const NO_TRAILERS: string[] = [];
const TRAILER_FADE_MS = 350;
// How long "Picks are getting personal" stays before it fades out.
const PERSONAL_HOLD_MS = 3000;
// Past this the loading pill leaves; a late trailer still fades in.
const TRAILER_GIVE_UP_MS = 8000;
// The ink colour, in both themes: chips drawn over artwork use it for text on a light chip.
const INK = palettes.light.imageInk;

type Feed = ReturnType<typeof useForYou>;
type Styles = ReturnType<typeof makeStyles>;

function reasonLine(reason: ForYouReason) {
  return reasonText(reason, F.reason);
}

// All, Movies, TV, Anime, then Books and Games (core FOR_YOU_FILTERS), as on web.
const FILTERS = FOR_YOU_FILTERS;

/** `initialFilter`: the chip a link asked for (`?filter=new`, where the old New Releases route sends people). */
export default function ForYouStageB({ initialFilter = null }: { initialFilter?: string | null } = {}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const router = useRouter();
  const { colors } = useTheme();
  const art = useUserArtwork();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { open: openPanel } = useMediaPanel();
  const { watchlist, watching, history, userId, screenReadOnly, planAccess } = useAppData();
  // The same read the Library makes, shared with it (useMediaLibrary userId).
  const media = useMediaLibrary({ enabled: MEDIA_CATALOG_ENABLED, signedIn: Boolean(userId), userId });
  const [lockOpen, setLockOpen] = useState(false);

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
  // The tab loads in the background at app start (lazy: false in the tab
  // layout) so it is ready when tapped, with no loading page (Savannah,
  // 27 Dec 2026). Being loaded is not being seen: "viewed" is counted, and a
  // trailer plays, only once the tab is on screen.
  const [focused, setFocused] = useState(false);
  const seen = useRef(false);
  const heldView = useRef<Record<string, unknown> | undefined | null>(null);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    if (!seen.current) {
      seen.current = true;
      if (heldView.current !== null) track(EVENTS.FOR_YOU_VIEWED, heldView.current as AnalyticsProps);
      heldView.current = null;
    }
    return () => setFocused(false);
  }, []));
  const trackFeed = useCallback((event: string, props?: Record<string, unknown>) => {
    if (event === EVENTS.FOR_YOU_VIEWED && !seen.current) { heldView.current = props; return; }
    track(event, props as AnalyticsProps);
  }, []);
  const feed = useForYou({ tmdb, userId, storage: STORAGE, history, watchlist, watching, recs, track: trackFeed, media, access: planAccess, initialFilter });

  // Asks for the storefront only once a locked pick is on screen.
  const checkout = usePremiumCheckout(!!feed.locked);
  const { current, details, genreNames, next, previous, hasNext, hasPrevious } = feed;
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
  // The swipe-up hint plays the first time For You is opened on this device.
  const [swipeHint, setSwipeHint] = useState(false);
  // The first trailer is only got ready ahead of time for someone who has used
  // For You before, so nobody's data is spent on a tab they never open.
  const [openedBefore, setOpenedBefore] = useState(false);
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    readStorage(forYouSwipeHintSeenKey(userId)).then(done => { if (active) { setSwipeHint(!done); setOpenedBefore(!!done); } });
    return () => { active = false; };
  }, [userId]);
  const [screenReader, setScreenReader] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isScreenReaderEnabled().then(on => { if (alive) setScreenReader(on); }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('screenReaderChanged', setScreenReader);
    return () => { alive = false; sub.remove(); };
  }, []);
  // It waits for a few picks to go by, then shows for a moment and fades out.
  const personalDue = !!personalNew?.fresh && personalNew.userId === userId && focused
    && feed.index >= FOR_YOU_PERSONAL_AFTER && feed.filter === 'all' && isPersonalPick(current);
  const [showPersonal, setShowPersonal] = useState(false);
  const personalFired = useRef(false);
  const [personalFade] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!personalDue || personalFired.current || !userId) return undefined;
    personalFired.current = true;
    void writeStorage(forYouPersonalSeenKey(userId), '1');
    setShowPersonal(true);
    Animated.sequence([
      Animated.timing(personalFade, { toValue: 1, duration: 250, useNativeDriver: true }),
      Animated.delay(PERSONAL_HOLD_MS),
      Animated.timing(personalFade, { toValue: 0, duration: 600, useNativeDriver: true }),
    ]).start(() => setShowPersonal(false));
    return undefined;
  }, [personalDue, userId, personalFade]);

  const shareCurrent = (id: number, mediaType: string, name: string) => shareLink({
    url: buildTitleShareUrl({ tmdbId: id, mediaType, source: 'for_you' }),
    title: name,
    text: SHARING.titleText(name),
    event: EVENTS.TITLE_SHARED,
    eventProps: { tmdb_id: id, media_type: mediaType, source: 'for_you' },
  });

  const tabClear = insets.bottom + TAB_BAR_CLEARANCE;
  const upgradeSheet = (
    <UpgradeSheet visible={lockOpen} reason="allMedia" onClose={() => setLockOpen(false)} onCompare={() => router.push(PREMIUM_SETTINGS_PATH as Href)} />
  );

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

  // A kind with no picks keeps its chips, drawn for the page ground instead of artwork.
  if (!current) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + spacing.md, paddingBottom: tabClear }]}>
        <Chips feed={feed} onImage={false} styles={styles} />
        {feed.filterLoading ? (
          // New loads only once it is chosen.
          <View style={styles.skeleton} accessible accessibilityRole="progressbar" accessibilityLabel={F.loading}>
            <View style={[styles.skeletonLine, styles.skeletonShort]} />
            <View style={[styles.skeletonLine, styles.skeletonTitle]} />
            <View style={[styles.skeletonLine, styles.skeletonMid]} />
          </View>
        ) : (
          <Message title={feed.filter === 'new' ? F.empty.newNone : F.empty.filtered} action={F.empty.showAll} onAction={() => feed.setFilter('all')} styles={styles} colors={colors} />
        )}
      </View>
    );
  }

  const { state } = feed;
  const title: string = current.item.title;
  // A book, game or anime from the catalog: a whole cover address, its own
  // page, and wording by kind ("Want to read", "Finished").
  const catalogKind: string | null = current.catalog ? current.item.kind : null;
  const poster = catalogKind
    ? current.item.coverUrl
    : posterUrl(art.path(current.item.media_type, current.item.id, 'poster') || current.item.poster_path, 'w780');
  const quiet = !!state.seen || !!state.hidden;
  const openCurrent = () => {
    if (catalogKind) router.push({ pathname: '/(app)/media/[id]', params: { id: String(current.item.id) } } as unknown as Href);
    else openPanel(current.item.id, current.item.media_type, { enter: 'right' });
  };
  // Saves hide on a pick the free plan does not keep; the lock shows only where checkout can open.
  const canSave = !feed.locked && !(screenReadOnly && !catalogKind);

  // The trailer trial (lib/launchFeatures.ts): a movie or show with a trailer,
  // while its details are showing, on a phone tall enough that the frame
  // clears the buttons and the words under it.
  // The player stays on the page for every pick, so it is loaded once; a pick with no trailer gives it nothing to play.
  const trailersOn = FOR_YOU_TRAILERS_ENABLED && windowHeight >= TRAILER_MIN_HEIGHT;
  const trailerKeys = trailersOn && !catalogKind && !quiet ? titleTrailerKeys(details) : NO_TRAILERS;

  const tabs: FeedTab[] = FILTERS.map(id => ({ id, label: F.filters[id], selected: feed.filter === id, onPress: () => feed.setFilter(id) }));
  const actions: FeedAction[] = quiet ? [] : [
    // A kind the free plan does not keep (core freeType.js): nothing that saves.
    ...(canSave ? [
      // Save leads on every kind of pick (Savannah, 26 Dec 2026).
      { icon: 'bookmark', label: state.saved ? F.saved : HOME_STAGE_B.feed.save, spoken: state.saved ? F.saved : (catalogKind ? F.wantForLabel(catalogKind, title) : F.wantLabel(title)), onPress: state.saved ? feed.undoWant : feed.want, disabled: feed.busy, filled: !!state.saved },
      { icon: 'check', label: catalogKind ? F.doneFor(catalogKind) : F.seen, spoken: catalogKind ? F.doneForLabel(catalogKind, title) : F.seenLabel(title), onPress: feed.seen, disabled: feed.busy },
    ] satisfies FeedAction[] : []),
    ...(feed.locked && checkout.allowed ? [
      { icon: 'spark', label: F.locked.action, spoken: F.locked.label(title), onPress: () => setLockOpen(true) },
    ] satisfies FeedAction[] : []),
    // A title page link is for movies and TV; a book or game has no public page to share yet.
    ...(catalogKind ? [] : [
      { icon: 'upload', label: HOME_STAGE_B.feed.share, spoken: F.shareLabel(title), onPress: () => shareCurrent(current.item.id, current.item.media_type, title) },
    ] satisfies FeedAction[]),
    { icon: 'close', label: F.notForMe, spoken: F.notForMeLabel(title), onPress: feed.notForMe },
  ];

  let toast: ReactNode = null;
  if (feed.toast) {
    toast = (
      <GlassSurface radius={radii.pill} onArtwork style={styles.toast}>
        <Icon name="check" size={14} color={colors.imageTextPrimary} strokeWidth={2.4} />
        <Text style={styles.toastText} numberOfLines={1} accessibilityLiveRegion="polite">{catalogKind ? F.savedToastFor(catalogKind) : F.savedToast}</Text>
        <Pressable onPress={feed.undoWant} hitSlop={12} accessibilityRole="button">
          <Text style={styles.undo}>{F.undo}</Text>
        </Pressable>
      </GlassSurface>
    );
  } else if (showPersonal) {
    toast = (
      <Animated.View style={{ opacity: personalFade }} pointerEvents="none">
        <GlassSurface radius={radii.pill} onArtwork style={[styles.toast, styles.toastNote]}>
          <Icon name="forYou" size={14} color={colors.imageTextPrimary} />
          <Text style={styles.toastText} numberOfLines={1}>{F.personal}</Text>
        </GlassSurface>
      </Animated.View>
    );
  }

  return (
    <View style={styles.screen}>
      <FeedCard
        artUri={poster}
        tabs={tabs}
        actions={actions}
        eyebrow={KINDS[catalogKind ?? current.kind]}
        title={title}
        meta={quiet || meta.length === 0 ? undefined : meta.join(' · ')}
        line={quiet ? undefined : [overview, reasonLine(current.reason)].filter(Boolean).join(' ')}
        extra={quiet ? undefined : (
          <>
            {feed.saveFailed ? <Text style={styles.error} accessibilityLiveRegion="polite">{F.saveError}</Text> : null}
            {feed.locked && checkout.allowed && feed.lockedGroup ? <Text style={styles.error}>{F.locked.line(feed.lockedGroup)}</Text> : null}
            <TouchableOpacity style={styles.details} activeOpacity={0.75} onPress={openCurrent} accessibilityRole="button" accessibilityLabel={F.open(title)}>
              <Text style={styles.detailsText}>{F.viewDetails}</Text>
              <Icon name="chevronRight" size={16} color={colors.imageTextPrimary} />
            </TouchableOpacity>
          </>
        )}
        // No "Next pick" line (Savannah, 27 Dec 2026): the first visit shows the
        // swipe instead. VoiceOver cannot swipe a card, so it keeps the button.
        footer={hasNext && screenReader ? (
          <View style={styles.nextRow}>
            <View style={styles.nextIcon}><Icon name="chevronRight" size={16} color={colors.imageTextPrimary} /></View>
            <Text style={styles.nextText}>{HOME_STAGE_B.forYou.next}</Text>
          </View>
        ) : undefined}
        hint={swipeHint && focused && hasNext}
        onHinted={() => { setSwipeHint(false); if (userId) void writeStorage(forYouSwipeHintSeenKey(userId), '1'); }}
        toast={toast}
        onOpen={openCurrent}
        openLabel={F.open(title)}
        onNext={hasNext ? next : undefined}
        onPrevious={hasPrevious ? previous : undefined}
        nextLabel={F.nextLabel}
        onRefresh={() => { tapLight(); feed.refresh(); }}
        media={trailersOn ? <FeedTrailer videoKeys={focused ? trailerKeys : NO_TRAILERS} primeKey={focused || !openedBefore ? null : trailerKeys[0] ?? null} active={focused} onPlayed={() => track(EVENTS.FOR_YOU_TRAILER_PLAYED, { media_type: current.item.media_type })} /> : undefined}
        refreshLabel={F.refreshHint}
      >
        {state.seen && !state.hidden ? <RateBox feed={feed} title={title} styles={styles} /> : state.hidden ? <HiddenBox feed={feed} title={title} styles={styles} /> : undefined}
      </FeedCard>
      {upgradeSheet}
    </View>
  );
}

/**
 * The pick's trailer, muted. One player stays loaded for the whole feed and is
 * handed each pick's video, so only the first trailer pays for YouTube's
 * player code (Savannah, 27 Dec 2026: "make the trailer loading WAY faster").
 * A video YouTube refuses, or that has not started in time, is followed by the
 * title's next one. The card must be still for a moment first, so swiping
 * through picks does not start a video for each one passed.
 */
function FeedTrailer({ videoKeys, primeKey, active, onPlayed }: {
  videoKeys: string[];
  /** The pick's first video while the tab is not on screen, so it is ready when it is. */
  primeKey: string | null;
  /** The tab is on screen. */
  active: boolean;
  /** Once per pick, when its video first plays. */
  onPlayed: () => void;
}) {
  const list = videoKeys.join(',');
  // Which of the pick's videos is being tried; past the end means none would play.
  const [turn, setTurn] = useState({ list, at: 0, settled: false });
  const [playing, setPlaying] = useState<string | null>(null);
  if (turn.list !== list) setTurn({ list, at: 0, settled: false });
  const wanted = turn.list === list && turn.settled ? videoKeys[turn.at] ?? null : null;
  const isPlaying = !!wanted && playing === wanted;
  useEffect(() => {
    if (!list) return undefined;
    const wait = setTimeout(() => setTurn(now => (now.list === list ? { ...now, settled: true } : now)), TRAILER_WAIT_MS);
    return () => clearTimeout(wait);
  }, [list]);
  // A video that has not started in time gives way to the next.
  useEffect(() => {
    if (!wanted || isPlaying) return undefined;
    const giveUp = setTimeout(() => setTurn(now => (now.list === list ? { ...now, at: now.at + 1 } : now)), TRAILER_GIVE_UP_MS);
    return () => clearTimeout(giveUp);
  }, [wanted, isPlaying, list]);

  // The player itself lives above the tabs (TrailerHost.tsx). This is its slot:
  // it tells the player where to sit, what to play and when to show.
  const place = useTrailerSlot();
  const box = useRef<View>(null);
  const [frame, setFrame] = useState<TrailerFrame | null>(null);
  const measure = useCallback(() => {
    box.current?.measureInWindow((x, y, width, height) => {
      // A screen that is not showing measures as nothing.
      if (width > 0 && height > 0) setFrame(now => (now && now.x === x && now.y === y && now.width === width && now.height === height ? now : { x, y, width, height }));
    });
  }, []);
  useEffect(() => { if (active) measure(); }, [active, measure]);
  const live = useRef({ wanted, playing, list, onPlayed });
  useEffect(() => { live.current = { wanted, playing, list, onPlayed }; });
  const [handlers] = useState(() => ({
    onPlaying: (key: string) => {
      const now = live.current;
      if (key === now.wanted && now.playing !== key) { now.onPlayed(); setPlaying(key); }
    },
    onFailed: (key: string) => {
      const now = live.current;
      if (key === now.wanted) setTurn(turnNow => (turnNow.list === now.list ? { ...turnNow, at: turnNow.at + 1 } : turnNow));
    },
  }));
  useEffect(() => {
    place?.({ frame, videoKey: wanted, primeKey, show: active && isPlaying, ...handlers });
  }, [place, frame, wanted, primeKey, active, isPlaying, handlers]);
  useEffect(() => () => place?.(null), [place]);

  const waiting = !!list && !isPlaying && turn.at < videoKeys.length;
  // The player stays invisible until YouTube says the video is playing, then
  // fades in over the loading pill. A trailer that never starts never shows,
  // and the pill leaves once there is nothing left to try.
  return (
    <View ref={box} style={trailerStyles.slot} pointerEvents="none" onLayout={measure}>
      {waiting ? (
        <View style={trailerStyles.loading} accessible accessibilityRole="progressbar" accessibilityLabel={F.trailerLoading}>
          <Spinner color={palettes.light.imageTextPrimary} />
          <Text style={trailerStyles.loadingText}>{F.trailerLoading}</Text>
        </View>
      ) : null}
    </View>
  );
}

const trailerStyles = StyleSheet.create({
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  // A scrim pill so the words read over any artwork.
  loading: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radii.pill,
    backgroundColor: alpha(palettes.light.imageInk, 0.55),
  },
  loadingText: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: palettes.light.imageTextPrimary },
});

function Chips({ feed, onImage, styles }: { feed: Feed; onImage: boolean; styles: Styles }) {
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
  const [all, ...kinds] = FILTERS;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.chipsScroll}
      contentContainerStyle={styles.chips}
      accessibilityRole="radiogroup"
      accessibilityLabel={F.filtersLabel}
    >
      {/* All, then the kinds, as on web's phone layout. */}
      {filterChip(all)}
      {kinds.map(filterChip)}
    </ScrollView>
  );
}

function RateBox({ feed, title, styles }: { feed: Feed; title: string; styles: Styles }) {
  const stars: number = feed.state.stars ?? 0;
  return (
    <View style={styles.box} accessibilityLabel={F.rate.group(title)}>
      <Text style={styles.boxTitle}>{stars ? F.rate.done : F.rate.ask}</Text>
      <View style={styles.stars}>
        {STARS.map(n => (
          <Pressable key={n} style={styles.star} onPress={() => { tapLight(); void feed.rate(n); }} accessibilityRole="button" accessibilityState={{ selected: n === stars }} accessibilityLabel={F.rate.star(n)}>
            <StarGlyph fillPercent={n <= stars ? 100 : 0} ghost={false} size={28} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function HiddenBox({ feed, title, styles }: { feed: Feed; title: string; styles: Styles }) {
  const less = feed.state.less ?? {};
  const genreOn = less.genre != null;
  const kindOn = less.kind != null;
  return (
    <View style={styles.box}>
      <View style={styles.boxHead}>
        <Text style={styles.boxTitle}>{F.hidden.toast(title)}</Text>
        <Pressable onPress={feed.undoNotForMe} hitSlop={12} accessibilityRole="button">
          <Text style={styles.boxUndo}>{F.undo}</Text>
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
  chipOnImage: { borderColor: alpha(colors.imageTextPrimary, 0.32) },
  chipOnImageText: { color: colors.imageTextSecondary },
  chipOnImageOn: { backgroundColor: colors.imageTextPrimary, borderColor: colors.imageTextPrimary },
  chipOnImageOnText: { color: INK },
  // A chosen "less" chip: the pale accent tint with charcoal text.
  chipTint: { backgroundColor: colors.accentDim, borderColor: 'transparent' },
  chipTintText: { color: colors.textPrimary },

  // ── The pick (the card itself is FeedCard) ──
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextPrimary },
  details: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 32 },
  detailsText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.imageTextPrimary },
  nextRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nextIcon: { transform: [{ rotate: '-90deg' }] },
  nextText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.imageTextPrimary },

  // "Saved to Want to watch · Undo", and "Picks are getting personal".
  toast: { alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  toastNote: { gap: 6 },
  // On dark glass over the artwork: the cream image ink, Undo underlined so it reads as the action.
  toastText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextPrimary },
  undo: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextPrimary, textDecorationLine: 'underline' },

  // "How was it?" and "Not for me", in place of the pick's details.
  box: { alignSelf: 'stretch', gap: 10, marginTop: spacing.sm, padding: spacing.lg, borderRadius: 20, backgroundColor: colors.surfaceRaised },
  boxHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  boxUndo: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, lineHeight: 18, color: colors.accentText },
  boxTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  boxBody: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  boxChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stars: { flexDirection: 'row', gap: 4 },
  star: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },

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
});
