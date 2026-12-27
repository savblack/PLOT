/**
 * Stage B Home (Figma, Plot design system, "Stage B / Home": new user with
 * titles saved, new user who skipped, and returning). The iPhone counterpart
 * of web's components/stageB/HomeStageB.jsx and HomeStageBView.jsx, shown by
 * app/(app)/index.tsx in place of the current Home while STAGE_B_ENABLED is
 * on. The three faces, the "Get set up" steps, Up next, the For You card,
 * "Out this week" and the rails all come from @plot/core/homeStageB.js and
 * its hooks, and the wording from @plot/core/copy/homeStageB.js, so the two
 * apps cannot drift.
 *
 * Where it departs from the mockup, on purpose (the same as web): real
 * posters carry their own title, so only the kind label is set on the
 * artwork. Where it departs from web, because this is a phone: the card has
 * no close button, no search field and no import line (its first step opens
 * Search), and "Turn on alerts" asks for the phone's own notifications
 * first (usePushAlerts), falling back to alerts inside the app.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { useContinueWatching, useRecommendationShelves } from '@plot/core/useHomeShelves.js';
import { ownedKeys, recKey } from '@plot/core/recommendations.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { logLastEpisodeSeen } from '@plot/core/watchingProgress.js';
import { titleForView } from '@plot/core/navigation.js';
import { localDateStr } from '@plot/core/date.js';
import {
  countOwnTitles, deriveHomeSetup, homeForYouPicks,
  homeSetupKey, homeStageBMode, homeUpNextRows, parseHomeSetup, serialiseHomeSetup, outThisWeek, railTitles, runtimeLabel, savedSeed, serviceForTitle,
  serviceNames, upNextText, weekdayShort,
  HOME_UP_NEXT_MIXED_LIMIT, homeMediaCount, homeMediaReleases, homeMediaUpNext, homeUpNextMixed, mergeReleases,
  type HomeSetupStep, type HomeUpNextRow, type HomeMediaRow,
} from '@plot/core/homeStageB.js';
import { useMediaLibrary } from '@plot/core/useMediaLibrary.js';
import { MEDIA_CATALOG_ENABLED } from '@plot/core/features.js';
import { CATALOG_SEARCH } from '@plot/core/copy/searchPalette.js';
import { useHomeRailSources, useHomeUpNextDetails } from '@plot/core/useHomeStageB.js';
import { useHomeSetupAlerts } from '@plot/core/useHomeSetupAlerts.js';
import { usePushAlerts } from '@plot/core/usePushAlerts.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { COMMON } from '@plot/core/copy/common.js';
import { ONBOARDING_FLOW } from '@plot/core/copy/onboardingFlow.js';
import { PUSH_ALERTS } from '@plot/core/copy/pushAlerts.js';
import { tmdb } from '../../lib/tmdb';
import { readStorage, writeStorage } from '../../lib/storage';
import { registerPushToken } from '../../lib/pushNotifications';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { backdropUrl, posterUrl, Palette, alpha, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { track, EVENTS } from '../../lib/analytics';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import { useCalendarEvents } from '../../hooks/useCalendarEvents';
import { fetchContinueWatchingTv, fetchHomeTitle } from '../people/HomeShelves';
import GlassHeader, { useGlassOnScroll } from '../GlassHeader';
import ScreenHeaderBar, { SCREEN_HEADER_H } from '../ScreenHeaderBar';
import { useDialog } from '../Dialog';
import Icon from '../Icon';
import ServicesSheet, { type Service } from './ServicesSheet';
import HomeFeedStageB from './HomeFeedStageB';
import { useHomeTopCard } from './HomeTopCard';
import GlassSurface from '../GlassSurface';
import { getLanguageModelStatus } from '../../modules/plot-language-model';
import HomeShelvesStageB from './HomeShelvesStageB';
import { CustomizeHomeLink } from './CustomizeHomeSheet';
import { ImageCard, PlatformChartCard, PosterShelf, type CardAction, type ChartPlatform, type ShelfTile } from './HomeSections';
import { chartsForServices, usePlatformCharts } from '@plot/core/usePlatformCharts.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { forYouPrefsKey, hideCard, parseForYouPrefs, serialiseForYouPrefs, starsByTitle } from '@plot/core/forYou.js';

const H = HOME_STAGE_B;
const KINDS: Record<'movie' | 'tv' | 'anime', string> = ONBOARDING_FLOW.pick5.kinds;
// The day's recommendation shelves are kept here, as the current Home keeps them.
const RECS_STORAGE = { getItem: (key: string) => readStorage(key), setItem: writeStorage };
const NO_SERVICES: Service[] = [];
const CARD_W = 148;

type Mode = 'skipped' | 'new' | 'returning';
type Title = { id: number; media_type: 'movie' | 'tv'; title: string; poster_path?: string | null; backdrop_path?: string | null };
type Rail = { id: string; title: string; sub: string; items: Title[]; seeAll?: string; onSeeAll?: () => void };
type ScreenUpNextRow = HomeUpNextRow & { eyebrow: string; meta: string; readOnly: boolean };
type MediaUpNextRow = HomeMediaRow & { eyebrow: string; meta: string; progress: number | null };
type UpNextRow = ScreenUpNextRow | MediaUpNextRow;
const isMediaRow = (row: UpNextRow): row is MediaUpNextRow => row.source === 'media';

export default function HomeStageB() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const glass = useGlassOnScroll();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { open: openPanel } = useMediaPanel();
  const { watchlist, watching, history, profile, userId, refreshProfile, screenReadOnly, planAccess } = useAppData();
  const { confirm, notify, dialog } = useDialog();
  // A Premium viewer's own artwork choices (custom artwork), where Home draws a title itself.
  const art = useUserArtwork();
  const posterFor = (mediaType: 'movie' | 'tv', id: number, path: string | null | undefined) => art.path(mediaType, id, 'poster') || path;
  const region: string = profile?.region || DEFAULT_REGION;
  const services: Service[] = profile?.streaming_providers ?? NO_SERVICES;
  const todayStr = localDateStr();
  const listsReady = !watchlist.loading && !watching.loading;

  /* ── Get set up ── */
  const alerts = useHomeSetupAlerts(userId);
  const push = usePushAlerts(userId);
  const titlesCount = useMemo(
    () => countOwnTitles(watchlist.items, watching.items, history.entries),
    [watchlist.items, watching.items, history.entries],
  );
  // The same read the Library makes, shared with it (useMediaLibrary userId).
  const media = useMediaLibrary({ enabled: MEDIA_CATALOG_ENABLED, signedIn: Boolean(userId), userId });
  // The setup card and Home's face count books, games and anime too (Savannah,
  // 27 Dec 2026). The tips keep the two counts apart (appHints.js).
  // rows, not homeMediaCount: the rows stay up through a reload, so the count never dips.
  const ownCount = titlesCount + media.rows.length;
  const setup = useMemo(
    () => deriveHomeSetup({ titlesCount: ownCount, servicesCount: services.length, alertsOn: alerts.on, servicesStep: false }),
    [ownCount, services.length, alerts.on],
  );
  // Until the lists and the alerts choice have loaded nobody is "new": the
  // card would flash for someone who finished it long ago.
  const settled = listsReady && !history.loading && !alerts.loading && !(media.loading && media.rows.length === 0);
  // The X on the card, stored per account as web stores it (homeSetupKey).
  // Without it someone who never picked services or turned on alerts kept
  // the card for good and never reached Finishing touches or Rate Plot.
  const [setupDismissed, setSetupDismissed] = useState<{ userId: string; dismissed: boolean } | null>(null);
  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    void readStorage(homeSetupKey(userId)).then(raw => {
      if (alive) setSetupDismissed({ userId, dismissed: parseHomeSetup(raw).dismissed });
    });
    return () => { alive = false; };
  }, [userId]);
  const dismissedRead = setupDismissed?.userId === userId;
  const dismissed = dismissedRead && setupDismissed.dismissed;
  const dismissSetup = useCallback(() => {
    if (!userId) return;
    setSetupDismissed({ userId, dismissed: true });
    void writeStorage(homeSetupKey(userId), serialiseHomeSetup({ dismissed: true }));
    track(EVENTS.HOME_SETUP_DISMISSED, { done_count: setup.doneCount });
  }, [userId, setup.doneCount]);
  const mode: Mode = settled && dismissedRead ? homeStageBMode({ setup, state: { dismissed }, titlesCount: ownCount, readOnly: !!screenReadOnly }) : 'returning';
  const isNew = mode !== 'returning';
  const [servicesOpen, setServicesOpen] = useState(false);
  const chartPlatforms = usePlatformCharts() as ChartPlatform[];
  const [alertsBusy, setAlertsBusy] = useState(false);

  // The phone's own notifications first; if the phone says no, alerts inside
  // the app still turn on, so the step can always be finished.
  // True when alerts are on at the end (the tips' reminders hint counts only then).
  const turnOnAlerts = useCallback(async (): Promise<boolean> => {
    if (alertsBusy) return false;
    if (!(await confirm({ title: PUSH_ALERTS.permissionTitle, message: PUSH_ALERTS.permissionBody, confirmLabel: PUSH_ALERTS.permissionYes, cancelLabel: PUSH_ALERTS.permissionNo }))) return false;
    setAlertsBusy(true);
    let ok = false;
    try {
      const result = await registerPushToken(true);
      if (result === 'ok') {
        ok = !(await push.setEnabled(true)).error;
        if (ok) await alerts.refresh();
        else notify(PUSH_ALERTS.error);
      } else {
        notify(result === 'denied' ? PUSH_ALERTS.permissionDenied
          : result === 'in_use' ? PUSH_ALERTS.inUse : PUSH_ALERTS.permissionUnavailable);
        ok = await alerts.turnOn();
      }
    } catch {
      notify(PUSH_ALERTS.error);
    }
    setAlertsBusy(false);
    if (ok) track(EVENTS.HOME_SETUP_STEP_COMPLETED, { step: 'alerts' });
    return ok;
  }, [alertsBusy, confirm, notify, push, alerts]);

  const onStep = useCallback((id: HomeSetupStep['id']) => {
    if (id === 'titles') router.push('/(app)/search' as Href);
    else if (id === 'services') setServicesOpen(true);
    else void turnOnAlerts();
  }, [router, turnOnAlerts]);

  /* ── Books, games and anime ── */
  const openMediaItem = useCallback((id: string) => {
    router.push({ pathname: '/(app)/media/[id]', params: { id } } as unknown as Href);
  }, [router]);

  /* ── Up next ── */
  const { events } = useCalendarEvents(watchlist.items, watching.items);
  const { items: continueItems } = useContinueWatching(watching.items ?? [], fetchContinueWatchingTv);
  // One shelf for everything under way (Savannah, 23 Dec 2026): shows, and
  // books, games and anime taking turns, then what is saved and not started.
  const upNextMixed = useMemo(() => homeUpNextMixed({
    screenRows: homeUpNextRows({ continueItems, watching: watching.items, watchlist: watchlist.items, limit: HOME_UP_NEXT_MIXED_LIMIT }),
    mediaRows: homeMediaUpNext(media.rows, { access: planAccess }),
    access: planAccess,
  }), [continueItems, watching.items, watchlist.items, media.rows, planAccess]);
  // Only the movie and TV rows have TMDB details to fetch.
  const upNextBase = useMemo(
    () => upNextMixed.filter((row): row is HomeUpNextRow & { readOnly: boolean } => row.source !== 'media'),
    [upNextMixed],
  );
  const upNextDetails = useHomeUpNextDetails(upNextBase, { tmdb, region, services });
  const upNextRows: UpNextRow[] = useMemo(() => upNextMixed.map((row): UpNextRow => (row.source === 'media'
    ? { ...(row as HomeMediaRow), eyebrow: row.kindLabel, meta: H.upNext.mediaMeta(row.status, row.percent), progress: row.percent == null ? null : row.percent / 100 }
    : { ...row, ...upNextText(row, upNextDetails.get(row.key), { isNew, kinds: KINDS, copy: H.upNext }) })), [upNextMixed, upNextDetails, isNew]);
  // The full-screen Up next cards are for movies and TV (their actions are
  // Watched, Save and Share); books, games and anime are on the page's shelf.
  const screenUpNextRows = useMemo(() => upNextRows.filter((row): row is ScreenUpNextRow => !isMediaRow(row)), [upNextRows]);
  const [markBusy, setMarkBusy] = useState<string | null>(null);
  const [markFailed, setMarkFailed] = useState(false);
  const markRow = useCallback(async (row: HomeUpNextRow) => {
    setMarkBusy(row.key);
    setMarkFailed(false);
    const run = async (): Promise<boolean> => {
      if (row.mediaType === 'movie') {
        return !!(await history.logWatched({ id: row.tmdbId, media_type: 'movie', title: row.title, poster_path: row.posterPath }));
      }
      if (row.source === 'watching') {
        return (await watching.markEpisodeWatched(row.tmdbId, { undo: true }))?.ok !== false;
      }
      // A saved show not started yet: the tick is its first episode.
      const season = await watching.fetchSeason(row.tmdbId, 1);
      const episodeCount: number = season?.episodes?.length ?? 0;
      if (!episodeCount) return false;
      return (await logLastEpisodeSeen({
        startWatching: watching.startWatching,
        setProgress: watching.setProgress,
        show: { id: row.tmdbId, media_type: 'tv', title: row.title, poster_path: row.posterPath },
        season: 1,
        episodeNumber: 1,
        episodeCount,
      })).ok;
    };
    const ok = await run().catch(() => false);
    setMarkBusy(null);
    setMarkFailed(!ok);
  }, [history, watching]);

  /* ── Rails and For You ── */
  const owned = useMemo(
    () => ownedKeys(history.entries, watchlist.items, watching.items),
    [history.entries, watchlist.items, watching.items],
  );
  const seed = useMemo(() => (isNew ? savedSeed(watchlist.items) : null), [isNew, watchlist.items]);
  const sources = useHomeRailSources({ tmdb, seed, popular: true });
  const recs = useRecommendationShelves({
    history: history.entries ?? [],
    watchlist: watchlist.items,
    watching: watching.items,
    fetchDetails: fetchHomeTitle,
    today: todayStr,
    enabled: settled && !isNew,
    userId,
    storage: RECS_STORAGE,
  });

  // The rails keep a title in place after it is saved (the + turns into a
  // check), so only what was owned when the rail was built is left out.
  const [railOwned, setRailOwned] = useState<Set<string> | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- frozen once, when the lists first settle
    if (settled && !railOwned) setRailOwned(owned);
  }, [settled, railOwned, owned]);
  const rails: Rail[] = useMemo(() => {
    if (!railOwned) return [];
    const popular = (): Rail => ({ id: 'popular', title: H.popular.title, sub: H.popular.sub, items: railTitles(sources.popular, { owned: railOwned }) });
    if (mode === 'skipped') return [popular()];
    if (mode === 'new') {
      const similar = railTitles(sources.similar, { owned: railOwned, fallbackType: seed?.media_type ?? 'tv' });
      return similar.length && seed
        ? [{ id: 'because-saved', title: H.becauseSaved.title(seed.title), sub: H.becauseSaved.sub, items: similar }]
        : [popular()];
    }
    return recs.because
      ? [{ id: 'because-loved', title: H.becauseLoved.title(recs.because.seed.title), sub: H.becauseLoved.sub, items: railTitles(recs.because.items, { owned: railOwned }), seeAll: H.becauseLoved.seeAll, onSeeAll: () => router.push('/(app)/for-you' as Href) }]
      : [];
  }, [railOwned, mode, sources.popular, sources.similar, seed, recs.because, router]);

  const picks = useMemo(
    () => (mode === 'returning' && railOwned ? homeForYouPicks({ forYou: recs.forYou, because: recs.because, popular: sources.popular, owned: railOwned }) : []),
    [mode, railOwned, recs.forYou, recs.because, sources.popular],
  );
  // The one card at the top of Home (HomeTopCard.tsx). null until the person
  // picks: Home then opens on the Up next cards, unless a card that should be
  // seen now (an import, a first week of Premium) is waiting on the page.
  const [view, setView] = useState<'feed' | 'page' | null>(null);
  // The typed-sentence search lives on the Up next cards (HomeFeedStageB's
  // Describe bar), and only where the phone's own model runs.
  const [modelReady, setModelReady] = useState(false);
  useEffect(() => {
    let alive = true;
    getLanguageModelStatus().then(status => { if (alive) setModelReady(status === 'available'); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  const hasFeed = mode === 'returning' && upNextRows.length > 0;
  const openDescribe = useMemo(() => (modelReady && hasFeed ? () => setView('feed') : null), [modelReady, hasFeed]);
  const topCard = useHomeTopCard({
    settled: settled && dismissedRead,
    setupDone: setup.allDone || dismissed,
    titlesCount,
    alertsOn: alerts.loading ? undefined : alerts.on,
    setupShowing: isNew,
    turnOnAlerts,
    describe: openDescribe,
    mediaCount: homeMediaCount(media),
  });
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- latched, so closing the card does not swap the page for the feed under the reader
    if (view === null && topCard.ready && topCard.opensPage) setView('page');
  }, [view, topCard.ready, topCard.opensPage]);
  const [pickIndex, setPickIndex] = useState(0);
  const pick = picks.length ? picks[pickIndex % picks.length] : null;
  const pickKey = pick ? recKey(pick.item.media_type, pick.item.id) : '';
  const [pickDetails, setPickDetails] = useState<{ key: string; details: unknown }>({ key: '', details: null });
  useEffect(() => {
    if (!pick) return undefined;
    let active = true;
    (pick.item.media_type === 'tv' ? tmdb.getTVDetails(pick.item.id) : tmdb.getMovieDetails(pick.item.id))
      .then((details: unknown) => { if (active) setPickDetails({ key: pickKey, details }); })
      .catch(() => {});
    return () => { active = false; };
    // pick is captured through pickKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickKey]);
  const [wantBusy, setWantBusy] = useState(false);
  const hasNext = picks.length > 1;

  const releases = useMemo(() => {
    if (mode !== 'returning') return null;
    const names = serviceNames(services);
    // Saved books, games and anime out this week sit with the movies and shows, by day.
    const merged = mergeReleases(outThisWeek(events, todayStr), homeMediaReleases(media.rows, todayStr));
    return {
      cards: merged.map(card => ('mediaItemId' in card
        ? { key: card.key, title: card.title, posterPath: null, artUri: card.coverUrl, kindLabel: CATALOG_SEARCH.kind[card.kind],
          meta: H.outThisWeek.meta(CATALOG_SEARCH.kind[card.kind], '', weekdayShort(card.date)), open: () => openMediaItem(card.mediaItemId) }
        : { key: card.key, title: card.title, posterPath: art.path(card.mediaType, card.tmdbId, 'poster') || card.posterPath, artUri: null, kindLabel: KINDS[card.kind],
          meta: H.outThisWeek.meta(KINDS[card.kind], card.label, weekdayShort(card.date)), open: () => openPanel(card.tmdbId, card.mediaType, { enter: 'right' }) })),
      sub: names.length ? H.outThisWeek.subServices(names) : H.outThisWeek.subPlain,
    };
  }, [mode, services, events, todayStr, media.rows, openMediaItem, openPanel, art]);

  const shelfBelow = rails.some(rail => rail.items.length > 0);
  const HEADER_H = insets.top + SCREEN_HEADER_H;

  const forYouCard = () => {
    if (!pick) return null;
    const item: Title = pick.item;
    const details = pickDetails.key === pickKey ? pickDetails.details as { runtime?: number } | null : null;
    const service = serviceForTitle(details, region, services);
    const length = item.media_type === 'movie' ? runtimeLabel(details?.runtime) : '';
    const detail = [length, service ? H.forYou.onService(service) : ''].filter(Boolean).join(' · ');
    const reason = pick.because ? H.forYou.because(pick.because) : H.forYou.popular;
    const saved: boolean = watchlist.isInList(item.id);
    const backdrop = backdropUrl(art.path(item.media_type, item.id, 'backdrop') || item.backdrop_path, 'w780');
    const off = saved || wantBusy;
    return (
      <View style={styles.forYou}>
        {backdrop ? <Image source={{ uri: backdrop }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
        {/* A scrim so the words stay readable over any artwork. */}
        <View style={[StyleSheet.absoluteFill, styles.forYouScrim]} />
        <View style={styles.forYouTop}>
          <View style={styles.forYouStack} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {hasNext ? <View style={[styles.forYouPeek, styles.forYouPeekFar]} /> : null}
            {hasNext ? <View style={styles.forYouPeek} /> : null}
            <Cover path={posterFor(item.media_type, item.id, item.poster_path)} title={item.title} width={96} styles={styles} />
          </View>
          <View style={styles.forYouTitles}>
            <Text style={styles.forYouEyebrow}>{H.forYou.eyebrow.toUpperCase()}</Text>
            <Text
              style={styles.forYouTitle}
              numberOfLines={3}
              onPress={() => openPanel(item.id, item.media_type)}
              accessibilityRole="button"
              accessibilityLabel={H.forYou.open(item.title)}
            >
              {item.title}
            </Text>
          </View>
        </View>
        <Text style={styles.forYouReason}>{[reason, detail].filter(Boolean).join(' ')}</Text>
        <View style={styles.forYouActions}>
          {/* Movies and TV read-only on this free plan (core freeType.js screenReadOnly): no Want. */}
          {screenReadOnly ? null : (
          <TouchableOpacity
            style={[styles.btn, styles.btnAccent, off && styles.btnOff]}
            activeOpacity={0.75}
            disabled={off}
            onPress={async () => {
              setWantBusy(true);
              await watchlist.addToList(item, { source: 'home_for_you' });
              setWantBusy(false);
            }}
            accessibilityRole="button"
            accessibilityState={{ disabled: off }}
          >
            {/* No bookmark on a Want to watch button: the words are the button (Savannah, 26 Dec 2026). */}
            {saved ? <Icon name="check" size={16} color={colors.onAccentFill} /> : null}
            <Text style={styles.btnAccentText} numberOfLines={1}>{saved ? H.forYou.saved : H.forYou.want}</Text>
          </TouchableOpacity>
          )}
          {hasNext ? (
            <TouchableOpacity style={[styles.btn, styles.btnGlass]} activeOpacity={0.75} onPress={() => setPickIndex(i => i + 1)} accessibilityRole="button">
              <Text style={styles.btnGlassText} numberOfLines={1}>{H.forYou.nextMobile}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  };

  // The returning page (Figma "Home page"): the For You card is an image card
  // with Save, Seen it and Not for me; Out this week is a poster shelf with the
  // title on the poster. New accounts keep the cards above.
  const forYouImage = (() => {
    if (!pick) return null;
    const item: Title = pick.item;
    const details = pickDetails.key === pickKey ? pickDetails.details as { runtime?: number } | null : null;
    const service = serviceForTitle(details, region, services);
    const length = item.media_type === 'movie' ? runtimeLabel(details?.runtime) : '';
    const detail = [length, service ? H.forYou.onService(service) : ''].filter(Boolean).join(' · ');
    const stars = pick.because ? starsByTitle(history.entries ?? []).get(pick.because) : undefined;
    const reason = pick.because ? (stars ? H.page.because(pick.because, stars) : H.forYou.because(pick.because)) : H.forYou.popular;
    const saved: boolean = watchlist.isInList(item.id);
    const next = () => setPickIndex(i => i + 1);
    return (
      <ImageCard
        badge={H.page.badges.forYou}
        artPath={item.backdrop_path ?? item.poster_path}
        backdrop={!!item.backdrop_path}
        kind={KINDS[pickKind(item)]}
        title={item.title}
        meta={detail || undefined}
        line={reason}
        onOpen={() => openPanel(item.id, item.media_type, { enter: 'right' })}
        openLabel={H.forYou.open(item.title)}
        actions={[
          // Movies and TV read-only on this free plan (core freeType.js screenReadOnly): no Save or Seen it.
          ...(screenReadOnly ? [] : [
            { icon: 'bookmark', label: saved ? H.feed.saved : H.page.save, spoken: H.save(item.title), filled: saved, disabled: saved || wantBusy,
              onPress: async () => { setWantBusy(true); await watchlist.addToList(item, { source: 'home_for_you' }); setWantBusy(false); } },
            { icon: 'check', label: H.page.seenIt, spoken: H.upNext.markWatched(item.title),
              onPress: () => { void history.logWatched({ id: item.id, media_type: item.media_type, title: item.title, poster_path: item.poster_path }); next(); } },
          ] satisfies CardAction[]),
          { icon: 'close', label: H.page.notForMe, spoken: H.page.notForMe,
            onPress: () => {
              if (userId) {
                const key = forYouPrefsKey(userId);
                void readStorage(key).then(raw => writeStorage(key, serialiseForYouPrefs(hideCard(parseForYouPrefs(raw), recKey(item.media_type, item.id)))));
              }
              next();
            } },
        ]}
      />
    );
  })();

  const outShelf = releases && releases.cards.length > 0 ? (
    <PosterShelf
      title={H.outThisWeek.title}
      sub={releases.sub}
      onSeeAll={() => router.push('/(app)/calendar' as Href)}
      seeAllLabel={titleForView('calendar')}
      tiles={releases.cards.map((card): ShelfTile => ({
        key: card.key,
        title: card.title,
        posterPath: card.posterPath,
        artUri: card.artUri,
        caption: card.meta,
        onOpen: card.open,
      }))}
    />
  ) : null;

  // Returning accounts with something to watch next get the full-screen Up next
  // cards first (up to three); a swipe up past the last lands on this page, and
  // the pill at its top goes back. New accounts keep the page: setup comes first.
  const feedRows = mode === 'returning' ? screenUpNextRows.slice(0, 3) : [];
  if (feedRows.length > 0 && (view === 'feed' || (view === null && topCard.ready && !topCard.opensPage))) {
    return (
      <HomeFeedStageB
        rows={feedRows}
        picks={picks}
        markBusy={markBusy}
        markFailed={markFailed}
        onMark={row => { void markRow(row); }}
        isSaved={id => watchlist.isInList(id)}
        onSave={item => { void watchlist.addToList(item, { source: 'home_feed' }); }}
        onOpen={(id, mediaType) => openPanel(id, mediaType, { enter: 'right' })}
        onPage={() => setView('page')}
      />
    );
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.page, { paddingTop: HEADER_H + spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={glass.onScroll}
      >
        {feedRows.length > 0 ? (
          <TouchableOpacity
            style={styles.backPill}
            activeOpacity={0.8}
            onPress={() => setView('feed')}
            accessibilityRole="button"
            accessibilityLabel={H.feed.backToFeedLabel}
          >
            <View style={styles.backIcon}><Icon name="chevronRight" size={14} color={colors.textPrimary} /></View>
            <Text style={styles.backText}>{H.feed.backToFeed}</Text>
          </TouchableOpacity>
        ) : null}
        {/* No "Good evening" heading on iPhone: the page opens on its content (Savannah, 27 Dec 2026). */}

        {/* The tip (or other top card) sits close above Get set up, not a page gap away. */}
        {topCard.node || isNew ? (
          <View style={styles.topGroup}>
            {topCard.node}

            {isNew ? (
              <GlassSurface radius={24} style={styles.setup}>
                <View style={styles.setupHead}>
                  <Text style={styles.shelfTitle} accessibilityRole="header">{H.setup.title}</Text>
                  <View style={styles.setupEnd}>
                    <Text style={styles.setupCount} accessibilityLabel={H.setup.progress(setup.doneCount, setup.total)}>
                      {H.setup.progressShort(setup.doneCount, setup.total)}
                    </Text>
                    <TouchableOpacity style={styles.setupClose} onPress={dismissSetup} accessibilityRole="button" accessibilityLabel={COMMON.dismiss} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                      <Icon name="close" size={16} color={colors.textSecondary} />
                    </TouchableOpacity>
                  </View>
                </View>
                <View style={styles.steps}>
                  {setup.steps.map(step => (
                    <SetupStep
                      key={step.id}
                      step={step}
                      titlesCount={setup.titlesCount}
                      servicesCount={services.length}
                      shelfBelow={shelfBelow}
                      alertsBusy={alertsBusy || alerts.busy}
                      alertsFailed={alerts.failed}
                      onStep={onStep}
                      styles={styles}
                      colors={colors}
                    />
                  ))}
                </View>
              </GlassSurface>
            ) : null}
          </View>
        ) : null}

        {upNextRows.length > 0 ? (
          <View style={styles.shelf}>
            <ShelfHeader
              title={H.upNext.title}
              sub={isNew ? H.upNext.subNew(ownCount) : H.upNext.subReturning}
              seeAll={isNew ? undefined : titleForView('my-lists')}
              onSeeAll={() => router.push('/(app)/my-lists' as Href)}
              styles={styles}
              colors={colors}
            />
            <View style={styles.nextList}>
              {upNextRows.map(row => {
                const busy = markBusy === row.key;
                const mediaRow = isMediaRow(row);
                return (
                  <View key={row.key} style={styles.next}>
                    <TouchableOpacity
                      style={styles.nextOpen}
                      activeOpacity={0.75}
                      onPress={() => (mediaRow ? openMediaItem(row.mediaItemId) : openPanel(row.tmdbId, row.mediaType))}
                      accessibilityRole="button"
                    >
                      <Cover path={mediaRow ? null : posterFor(row.mediaType, row.tmdbId, row.posterPath)} uri={mediaRow ? row.coverUrl : null} title="" width={51} radius={10} size="w154" styles={styles} />
                      <View style={styles.nextBody}>
                        <Text style={[styles.eyebrow, styles.eyebrowAccent]} numberOfLines={1}>{row.eyebrow.toUpperCase()}</Text>
                        <Text style={styles.nextTitle} numberOfLines={1}>{row.title}</Text>
                        <Text style={styles.nextMeta} numberOfLines={1}>{row.meta}</Text>
                        {row.progress != null ? (
                          <View style={styles.bar}>
                            <View style={[styles.barFill, { width: `${Math.round(Math.max(0, Math.min(1, row.progress)) * 100)}%` }]} />
                          </View>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                    {/* A book, game or anime is moved on from its own page, and a
                        read-only row (free plan) has nothing to mark. */}
                    {mediaRow || row.readOnly ? null : (
                    /* The 44pt button is the tap target; the ring drawn inside it is 28pt. */
                    <TouchableOpacity
                      style={styles.check}
                      onPress={() => { void markRow(row); }}
                      disabled={busy}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: busy }}
                      accessibilityLabel={row.mediaType === 'tv' && row.season && row.episode
                        ? H.upNext.markEpisode(row.title, row.season, row.episode)
                        : H.upNext.markWatched(row.title)}
                    >
                      <View style={[styles.checkRing, busy && styles.checkRingBusy]}>
                        {busy ? <Icon name="check" size={16} color={colors.onAccentFill} strokeWidth={2.25} /> : null}
                      </View>
                    </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </View>
            {markFailed ? <Text style={styles.error} accessibilityLiveRegion="polite">{H.upNext.markError}</Text> : null}
          </View>
        ) : null}

        {mode === 'returning' ? (
          <HomeShelvesStageB
            hideKids={!(profile?.include_kids_content ?? true)}
            todayStr={todayStr}
            events={events}
            upNextRows={upNextRows}
            forYou={forYouImage}
            outThisWeekShelf={outShelf}
            reminders={{ on: alerts.on, busy: alerts.busy, turnOn: alerts.turnOn, notify }}
            onPickServices={() => setServicesOpen(true)}
          />
        ) : (
          <>
            {forYouCard()}

            {releases && releases.cards.length > 0 ? (
              <View style={styles.shelf}>
                <ShelfHeader title={H.outThisWeek.title} sub={releases.sub} seeAll={titleForView('calendar')} onSeeAll={() => router.push('/(app)/calendar' as Href)} styles={styles} colors={colors} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.railBleed} contentContainerStyle={styles.rail}>
                  {releases.cards.map(card => (
                    <PosterCard
                      key={card.key}
                      title={card.title}
                      path={card.posterPath}
                      uri={card.artUri}
                      meta={card.meta}
                      onOpen={card.open}
                      styles={styles}
                      colors={colors}
                    />
                  ))}
                </ScrollView>
              </View>
            ) : null}

            {rails.filter(rail => rail.items.length > 0).map(rail => (
              <View key={rail.id} style={styles.shelf}>
                <ShelfHeader title={rail.title} sub={rail.sub} seeAll={rail.seeAll} onSeeAll={rail.onSeeAll} styles={styles} colors={colors} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.railBleed} contentContainerStyle={styles.rail}>
                  {rail.items.map(item => {
                    const kind = KINDS[pickKind(item)];
                    return (
                      <PosterCard
                        key={`${item.media_type}-${item.id}`}
                        title={item.title}
                        path={posterFor(item.media_type, item.id, item.poster_path)}
                        meta={kind}
                        saved={watchlist.isInList(item.id)}
                        onOpen={() => openPanel(item.id, item.media_type)}
                        onToggleSave={screenReadOnly ? undefined : () => watchlist.toggle(item, { source: 'home_rail', undo: true })}
                        styles={styles}
                        colors={colors}
                      />
                    );
                  })}
                </ScrollView>
              </View>
            ))}
            {/* The Top 10 charts from the start, on the default platforms (Savannah, 27 Dec 2026). */}
            <PlatformChartCard
              platforms={chartsForServices(chartPlatforms, services)}
              onOpen={(id, mediaType) => openPanel(id, mediaType, { enter: 'right' })}
              onCustomize={services.length === 0 ? () => setServicesOpen(true) : undefined}
            />
            {/* Customize Home before Get set up is finished, not only after (iPhone test pass, 22 Dec 2026). */}
            <CustomizeHomeLink />
          </>
        )}
      </ScrollView>

      <GlassHeader scrollY={glass.scrollY} height={HEADER_H}>
        <ScreenHeaderBar title={titleForView('home')} logo />
      </GlassHeader>


      {userId ? (
        <ServicesSheet
          visible={servicesOpen}
          userId={userId}
          region={region}
          selected={services}
          onClose={() => setServicesOpen(false)}
          onSaved={(count) => {
            setServicesOpen(false);
            track(EVENTS.HOME_SETUP_STEP_COMPLETED, { step: 'services', services_added: count });
            refreshProfile();
          }}
        />
      ) : null}
      {dialog}
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;

// No Movie or TV tag in the poster's corner: the line under the poster says it (Savannah, 26 Dec 2026).
function Cover({ path, uri = null, title, width, radius = radii.md, size = 'w342', styles }: {
  path: string | null | undefined;
  /** A whole image address (a book, game or anime cover), used instead of path. */
  uri?: string | null;
  title: string; width: number; radius?: number; size?: string; styles: Styles;
}) {
  const img = uri || posterUrl(path, size);
  return (
    <View style={[styles.cover, { width, borderRadius: radius }]}>
      {img
        ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        : title ? <Text style={styles.coverTitle} numberOfLines={3}>{title}</Text> : null}
    </View>
  );
}

function ShelfHeader({ title, sub, seeAll, onSeeAll, styles, colors }: {
  title: string; sub?: string; seeAll?: string; onSeeAll?: () => void; styles: Styles; colors: Palette;
}) {
  return (
    <View style={styles.shelfHead}>
      <View style={styles.shelfTitles}>
        <Text style={styles.shelfTitle} accessibilityRole="header" numberOfLines={2}>{title}</Text>
        {sub ? <Text style={styles.shelfSub}>{sub}</Text> : null}
      </View>
      {/* Phones show the chevron alone, as in the mockup; its name is spoken. */}
      {seeAll && onSeeAll ? (
        <TouchableOpacity style={styles.seeAll} onPress={onSeeAll} hitSlop={{ top: 8, bottom: 8, left: 12, right: 8 }} accessibilityRole="button" accessibilityLabel={seeAll}>
          <Icon name="chevronRight" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function SetupStep({ step, titlesCount, servicesCount, shelfBelow, alertsBusy, alertsFailed, onStep, styles, colors }: {
  step: HomeSetupStep;
  titlesCount: number;
  servicesCount: number;
  shelfBelow: boolean;
  alertsBusy: boolean;
  alertsFailed: boolean;
  onStep: (id: HomeSetupStep['id']) => void;
  styles: Styles;
  colors: Palette;
}) {
  const S = H.setup.steps;
  let title: string;
  let sub: string;
  if (step.id === 'titles') {
    title = S.titles.title;
    // With no shelf under the card the phone's way in is Search, not a field on the card.
    sub = step.done ? S.titles.subDone(titlesCount) : shelfBelow ? S.titles.subOpen : S.titles.subOpenSearch;
  } else if (step.id === 'services') {
    title = S.services.title;
    sub = step.done ? S.services.subDone(servicesCount) : S.services.sub;
  } else {
    title = S.alerts.title;
    sub = alertsFailed ? S.alerts.error : step.done ? S.alerts.subDone : S.alerts.sub;
  }
  const body = (
    <>
      <View style={[styles.stepDot, step.current && styles.stepDotCurrent, step.done && styles.stepDotDone]}>
        {step.done
          ? <Icon name="check" size={16} color={colors.surface} strokeWidth={2.25} />
          : <Text style={[styles.stepNumber, step.current && styles.stepNumberCurrent]}>{step.number}</Text>}
      </View>
      <View style={styles.stepText}>
        <Text style={[styles.stepTitle, step.done && styles.stepTitleDone]} numberOfLines={1}>{title}</Text>
        <Text style={styles.stepSub} numberOfLines={2}>{sub}</Text>
      </View>
      {step.current ? <Icon name="arrowRight" size={20} color={colors.textPrimary} /> : null}
    </>
  );
  // A finished step has nothing to open.
  if (step.done) {
    return (
      <View style={styles.step} accessible accessibilityLabel={`${H.setup.stepNumber(step.number)}, ${title}, ${H.setup.done}`}>
        {body}
      </View>
    );
  }
  const off = step.id === 'alerts' && alertsBusy;
  return (
    <TouchableOpacity
      style={[styles.step, step.current && styles.stepCurrent]}
      activeOpacity={0.75}
      onPress={() => onStep(step.id)}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
    >
      {body}
    </TouchableOpacity>
  );
}

function PosterCard({ title, path, uri = null, meta, saved = false, onOpen, onToggleSave, styles, colors }: {
  title: string; path: string | null | undefined; uri?: string | null; meta: string; saved?: boolean;
  onOpen: () => void; onToggleSave?: () => void; styles: Styles; colors: Palette;
}) {
  return (
    <View style={styles.card}>
      <View>
        <TouchableOpacity activeOpacity={0.85} onPress={onOpen} accessibilityRole="button" accessibilityLabel={H.forYou.open(title)}>
          <Cover path={path} uri={uri} title={title} width={CARD_W} styles={styles} />
        </TouchableOpacity>
        {onToggleSave ? (
          <GlassSurface radius={17} onArtwork interactive style={styles.badge}>
            <TouchableOpacity
              style={styles.badgeHit}
              onPress={onToggleSave}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityState={{ selected: saved }}
              accessibilityLabel={saved ? H.unsave(title) : H.save(title)}
            >
              {/* Saving a title is the bookmark everywhere, outline then solid, cream
                  on the app's round glass and not a pink disc (Savannah, 26 Dec 2026). */}
              <Icon name="bookmark" size={18} color={colors.imageTextPrimary} filled={saved} strokeWidth={2.25} />
            </TouchableOpacity>
          </GlassSurface>
        ) : null}
      </View>
      <Text style={styles.cardTitle} numberOfLines={1}>{title}</Text>
      <Text style={styles.cardMeta} numberOfLines={1}>{meta}</Text>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: spacing.lg, gap: 32 },

  // The pill under the header that goes back to the Up next cards.
  backPill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32, paddingVertical: 4, paddingLeft: spacing.sm, paddingRight: spacing.md, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  backIcon: { transform: [{ rotate: '-90deg' }] },
  backText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  eyebrow: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, color: colors.textMuted },
  eyebrowAccent: { color: colors.accentText },
  headline: { fontFamily: fontFamily.display, fontSize: 30, lineHeight: 34, letterSpacing: -0.75, color: colors.textPrimary },

  // Apple glass (GlassSurface draws the material and its edge; Savannah, 23 Dec 2026).
  // The steps carry their own inset, so the card's is small: one indent, not two (Savannah, 27 Dec 2026).
  setup: { gap: spacing.sm, padding: spacing.sm },
  topGroup: { gap: spacing.md },
  setupHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, paddingTop: spacing.sm, paddingHorizontal: spacing.md },
  setupEnd: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  setupClose: { width: 28, height: 28, marginRight: -4, alignItems: 'center', justifyContent: 'center' },
  setupCount: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  steps: { gap: 2 },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: 'transparent', borderRadius: 16 },
  stepCurrent: { backgroundColor: colors.surfaceRaised, borderColor: colors.borderStrong },
  stepDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  stepDotCurrent: { borderColor: 'transparent', backgroundColor: colors.accentFill },
  // Done is the sage green, the quieter second voice.
  stepDotDone: { borderColor: 'transparent', backgroundColor: colors.accentSecondary },
  stepNumber: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  stepNumberCurrent: { color: colors.onAccentFill },
  stepText: { flex: 1, minWidth: 0, gap: 2 },
  stepTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  stepTitleDone: { color: colors.textSecondary },
  stepSub: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },

  shelf: { gap: spacing.lg },
  shelfHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.lg },
  shelfTitles: { flex: 1, minWidth: 0, gap: 4 },
  shelfTitle: { fontFamily: fontFamily.displaySemi, fontSize: 22, lineHeight: 26, letterSpacing: -0.33, color: colors.textPrimary },
  shelfSub: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  seeAll: { minHeight: 32, justifyContent: 'center' },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.danger },

  cover: { aspectRatio: 2 / 3, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  coverTitle: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.md, fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, color: colors.textPrimary },
  kindWrap: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.lg },
  // The legibility case over artwork (the design rules allow a scrim there).
  kindScrim: { backgroundColor: alpha(colors.imageInk, 0.35) },
  kind: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, color: colors.imageTextSecondary },
  kindBare: { color: colors.textSecondary },

  nextList: { gap: spacing.md },
  next: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 100, paddingVertical: spacing.md, paddingLeft: spacing.md, paddingRight: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: 20, backgroundColor: colors.surface },
  nextOpen: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  nextBody: { flex: 1, minWidth: 0, gap: 6 },
  nextTitle: { fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: -0.18, color: colors.textPrimary },
  nextMeta: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  bar: { height: 4, borderRadius: radii.pill, backgroundColor: colors.borderStrong, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: radii.pill, backgroundColor: colors.accentFill },
  check: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  checkRing: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  checkRingBusy: { borderColor: 'transparent', backgroundColor: colors.accentFill },

  // The rail runs to the screen's edges; its first card lines up with the page.
  railBleed: { marginHorizontal: -spacing.lg },
  rail: { paddingHorizontal: spacing.lg, gap: spacing.md },
  card: { width: CARD_W },
  badge: { position: 'absolute', top: 10, right: 10, width: 34, height: 34 },
  badgeHit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { marginTop: spacing.sm, fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  cardMeta: { marginTop: 2, fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },

  // The card sits on artwork in both themes, so its ground is the ink
  // colour and its words use the image text tokens.
  forYou: { gap: spacing.md, paddingVertical: 20, paddingHorizontal: spacing.lg, borderRadius: 24, overflow: 'hidden', backgroundColor: colors.imageInk },
  forYouScrim: { backgroundColor: colors.imageChip },
  forYouTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg, paddingTop: spacing.sm },
  forYouStack: { width: 104 },
  forYouPeek: { position: 'absolute', top: 0, left: 0, width: 96, aspectRatio: 2 / 3, borderRadius: radii.md, backgroundColor: 'rgba(255,255,255,0.28)', transform: [{ translateX: 8 }, { translateY: -4 }] },
  forYouPeekFar: { backgroundColor: 'rgba(255,255,255,0.14)', transform: [{ translateX: 16 }, { translateY: -8 }] },
  forYouTitles: { flex: 1, minWidth: 0, gap: 10, paddingTop: spacing.md },
  forYouEyebrow: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, color: 'rgba(255,255,255,0.8)' },
  forYouTitle: { fontFamily: fontFamily.display, fontSize: 28, lineHeight: 32, letterSpacing: -0.84, color: colors.imageTextPrimary },
  forYouReason: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: 'rgba(255,255,255,0.82)' },
  forYouActions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md, paddingTop: spacing.sm },

  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: 20, borderRadius: radii.pill, borderWidth: 1, borderColor: 'transparent' },
  btnAccent: { backgroundColor: colors.accentFill },
  btnOff: { opacity: 0.6 },
  btnAccentText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.onAccentFill },
  btnGlass: { backgroundColor: 'rgba(255,255,255,0.16)', borderColor: 'rgba(255,255,255,0.32)' },
  btnGlassText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.imageTextPrimary },
});
