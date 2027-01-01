/**
 * The title page for a movie, a show or an anime (Figma "Mobile / Title /
 * Movie", "TV" and "Anime"; Stage B). The iPhone counterpart of web's
 * stageB/TitleStageB.jsx, shown by app/_layout.tsx in MediaPanel's place while
 * STAGE_B_ENABLED is on. It takes MediaPanel's props.
 *
 * The rules (kind, facts line, Details rows, which services go where, which
 * episode rows to draw, what a tick writes) are @plot/core/titleStageB.js and
 * the wording is copy/titleStageB.js, so the two apps say the same things.
 * Every write is the one MediaPanel makes (watchlist, watching and history
 * from useAppData(), through @plot/core/mediaStatus.js), so the same
 * analytics events fire. MediaPanel sends TITLE_VIEWED itself once its
 * details load; it is not mounted while this page is, so this page sends it,
 * once, at the same moment.
 *
 * Where it departs from web, because this is a phone: the page is a
 * full-screen modal (as MediaPanel is a modal), "More" opens a sheet of
 * choices, and "All episodes" opens the rest of the chosen season in place
 * (MediaPanel's full guide is private to that file).
 *
 * Brought back from MediaPanel on 22 Dec 2026 (they were not meant to go): the
 * trailer, the grid of episode ratings, the private note, and the streaming
 * and episode alert cards. Web's Stage B page has the trailer and the private
 * note too since 24 Dec 2026. The age rating never left: it is on the facts line
 * (titleFacts), which is all MediaPanel's ParentalGuide drew.
 *
 * Left out, as on web: cast and crew, scores and critics' reviews, keywords,
 * the foot bar, collections, specials (season 0) and episode search.
 *
 * Custom artwork (Premium) is in "More": Customize artwork opens
 * ArtworkSheetStageB for a Premium viewer, and the paywall for a Free one
 * where the storefront allows a link to buy (US); elsewhere a Free viewer is
 * not offered it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Easing, Linking, PanResponder, ScrollView, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import { tmdb, getTmdbRegion } from '@plot/core/tmdb.js';
import { recommendationsFromDetails } from '@plot/core/media.js';
import { useAlsoAs } from '@plot/core/useAlsoAs.js';
import { reportAlsoAsOpen } from '@plot/core/mediaLibrary.js';
import { alsoAsInCatalog, alsoAsLabel } from '@plot/core/mediaItemPage.js';
import { markMediaAsWatched, moveSavedShowToWatching } from '@plot/core/mediaStatus.js';
import { offersFromTmdb, networksFromDetails, regionDisplayName } from '@plot/core/availability.js';
import { signupLinkFor, signupLinkClickProps, type SignupLink } from '@plot/core/signupLinks.js';
import { movieGuide, tvGuide } from '@plot/core/parentalGuide.js';
import { useEpisodeWatches } from '@plot/core/useEpisodeWatches.js';
import { getLastSeasonNumber, isSeriesComplete } from '@plot/core/watchingProgress.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { nextRating, REVIEW_MAX } from '@plot/core/ratings.js';
import { PRIVATE_NOTE_LIMIT, noteLength } from '@plot/core/privateNotes.js';
import { usePrivateNoteEditor } from '@plot/core/usePrivateNoteEditor.js';
import { clearUndo } from '@plot/core/undo.js';
import { localDateStr } from '@plot/core/date.js';
import { favoriteWords } from '@plot/core/spelling.js';
import { FAVOURITES_ENABLED } from '@plot/core/features.js';
import { buildTitleShareUrl } from '@plot/core/sharing.js';
import { displayPosterPath } from '@plot/core/artwork.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { CUSTOM_LOOKS_ENABLED, TALENT_PAGES_ENABLED } from '@plot/core/features.js';
import { ARTWORK } from '@plot/core/copy/artwork.js';
import {
  episodeTickPlan, splitTitleOffers, titleCast, titleDetailRows, titleEpisodeRows, titleFacts, titleInTheaters,
  titleOpeningSeason, titleSeasonNumbers, titleStageBKind, titleStatus, titleStatusChoices, titleTrailerKey,
  type TitleEpisodeRow, type TitleOffer, type TitleStatusChoice,
} from '@plot/core/titleStageB.js';
import { TITLE_STAGE_B } from '@plot/core/copy/titleStageB.js';
import { MEDIA_PANEL } from '@plot/core/copy/mediaPanel.js';
import { AFFILIATE_LEAVE } from '@plot/core/copy/affiliateLeave.js';
import { COMMON } from '@plot/core/copy/common.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { shareLink } from '../../lib/share';
import { useLinkOutAllowed } from '../../lib/useLinkOutAllowed';
import { PREMIUM_SETTINGS_PATH } from '../../lib/premium';
import { backdropUrl, logoUrl, posterUrl, spacing } from '../../lib/tokens';
import { track, EVENTS, captureException } from '../../lib/analytics';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import AppModal from '../AppModal';
import BottomSheet from '../BottomSheet';
import Button, { TextLink } from '../Button';
import ComposeSheet from '../ComposeSheet';
import { chooseAction } from '../../lib/actionSheet';
import { confirmDone, tapLight } from '../../lib/feedback';
import EpisodeAlertsCard from '../EpisodeAlertsCard';
import { EpisodeAlertsPromptToast } from '../EpisodeAlertsPrompt';
import { EpisodeRatingsPageSheet, hasEpisodeRatings } from '../EpisodeRatingsSheet';
import Icon from '../Icon';
import NoticeToast from '../NoticeToast';
import StreamingAlertsCard from '../StreamingAlertsCard';
import UndoToast from '../UndoToast';
import UpgradeSheet from '../UpgradeSheet';
import ArtworkSheetStageB from './ArtworkSheetStageB';
import { useFollowPerson } from '../people/useFollowPerson';
import {
  AlsoAs, CastRow, DetailsTable, Episodes, Hero, Similar, Status, Trailer, WhereToWatch, makeTitleStyles,
  type SimilarItem, type Styles,
} from './TitleStageBView';

const T = TITLE_STAGE_B;
type MediaType = 'movie' | 'tv';
type Props = { itemId: number; itemType: MediaType; onClose: () => void };
// `enter: 'right'` is the page pushed in from the right (a swipe left from a feed card).
type ShellProps = Props & { enter?: 'right' };
type Result = { ok: boolean; error?: string };
type Offers = ReturnType<typeof offersFromTmdb>;
/** The parts of a TMDB details payload this page reads itself; the rest goes to core as it came. */
type Details = {
  title?: string; name?: string; overview?: string; status?: string;
  backdrop_path?: string | null; poster_path?: string | null;
  genres?: { id: number; name: string }[];
  release_dates?: unknown;
};
type Loaded = { attempt: number; details: Details | null; offers: Offers; region: string | null; certification: string | null; failed: boolean };
type Recommendation = { id: number; media_type?: string; title?: string; name?: string; release_date?: string; first_air_date?: string; poster_path?: string | null };
type ListRow = { id: string; name?: string };
type MenuItem = { label: string; destructive?: boolean; run: () => void };

const NO_SERVICES: { id: number | string }[] = [];
const NO_OFFERS: Offers = [];
const NO_LISTS: ListRow[] = [];

/** One title's details and where it can be watched, the same two calls MediaPanel makes. */
function useTitleDetails(itemId: number, itemType: MediaType) {
  const [loaded, setLoaded] = useState<Loaded>({ attempt: -1, details: null, offers: NO_OFFERS, region: null, certification: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const isMovie = itemType === 'movie';
    const region: string = getTmdbRegion();
    const fail = () => { if (!cancelled) setLoaded({ attempt, details: null, offers: NO_OFFERS, region, certification: null, failed: true }); };
    Promise.all([
      isMovie ? tmdb.getMovieDetails(itemId) : tmdb.getTVDetails(itemId),
      tmdb.getWatchProviders(itemId, itemType),
    ]).then(([details, providers]) => {
      if (cancelled) return;
      if (!details) { fail(); return; }
      // MediaPanel's own event, at the moment it sends it: once per title opened.
      track(EVENTS.TITLE_VIEWED, { tmdb_id: itemId, media_type: itemType });
      const offers = offersFromTmdb(providers?.results?.[region] || {});
      setLoaded({ attempt, details, offers, region, certification: isMovie ? movieGuide(details.release_dates, region)?.certification ?? null : null, failed: false });
      // A show's certification is its own call. The page does not wait for it.
      if (!isMovie) {
        tmdb.contentRatings(itemId).then((ratings: Parameters<typeof tvGuide>[0]) => {
          const certification: string | null = tvGuide(ratings, region)?.certification ?? null;
          if (!cancelled && certification) setLoaded(now => (now.attempt === attempt ? { ...now, certification } : now));
        }).catch(() => {});
      }
    }).catch(fail);
    return () => { cancelled = true; };
  }, [itemId, itemType, attempt]);
  const current = loaded.attempt === attempt;
  const state: 'loading' | 'error' | 'ready' = !current ? 'loading' : loaded.failed ? 'error' : 'ready';
  return {
    details: current ? loaded.details : null,
    offers: current ? loaded.offers : NO_OFFERS,
    region: current ? loaded.region : null,
    certification: current ? loaded.certification : null,
    state,
    retry: () => setAttempt(n => n + 1),
  };
}

/** One season's episodes from TMDB. */
function useSeasonEpisodes(tvId: number, season: number | null) {
  const key = `${tvId}:${season}`;
  const [loaded, setLoaded] = useState<{ key: string; episodes: unknown[]; failed: boolean }>({ key: '', episodes: [], failed: false });
  useEffect(() => {
    if (season == null) return undefined;
    let cancelled = false;
    tmdb.getSeason(tvId, season).then((data: { episodes?: unknown[] } | null) => {
      if (!cancelled) setLoaded({ key, episodes: data?.episodes ?? [], failed: !data });
    }).catch(() => {
      if (!cancelled) setLoaded({ key, episodes: [], failed: true });
    });
    return () => { cancelled = true; };
  }, [tvId, season, key]);
  const current = loaded.key === key;
  return { episodes: current ? loaded.episodes : [], loading: season != null && !current, failed: current && loaded.failed };
}

/**
 * The title page pushed in from the right, as a swipe left from a feed card
 * opens it. A swipe right (or Back) slides it away again. The page behind it
 * stays visible while it moves, so a Modal with no animation of its own.
 */
function PushedTitle({ itemId, itemType, onClose }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeTitleStyles(colors), [colors]);
  const { width } = useWindowDimensions();
  const slideX = useRef(new Animated.Value(width)).current;
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });
  useEffect(() => {
    Animated.timing(slideX, { toValue: 0, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [slideX]);
  const slideOut = useCallback(() => {
    Animated.timing(slideX, { toValue: width, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true })
      .start(() => onCloseRef.current());
  }, [slideX, width]);
  // A clear swipe to the right goes back, as the page follows the finger.
  const back = useMemo(() => {
    const release = (_e: unknown, g: { dx: number; vx: number }) => {
      if (g.dx > width * 0.25 || g.vx > 0.4) slideOut();
      else Animated.spring(slideX, { toValue: 0, useNativeDriver: true, damping: 26, stiffness: 260 }).start();
    };
    const follow = {
      onPanResponderGrant: () => slideX.stopAnimation(),
      onPanResponderMove: (_e: unknown, g: { dx: number }) => slideX.setValue(Math.max(0, g.dx)),
      onPanResponderRelease: release,
      onPanResponderTerminate: release,
      onPanResponderTerminationRequest: () => false,
    };
    return {
      // Anywhere on the page, for a swipe that is clearly to the right.
      page: PanResponder.create({
        onMoveShouldSetPanResponderCapture: (_e, g) => g.dx > 8 && g.dx > Math.abs(g.dy),
        ...follow,
      }),
      // The left edge claims the touch at once, as iOS's own edge swipe does.
      edge: PanResponder.create({ onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, ...follow }),
    };
  }, [slideX, slideOut, width]);
  return (
    <AppModal visible transparent animationType="none" onRequestClose={slideOut} statusBarTranslucent>
      <Animated.View style={{ flex: 1, transform: [{ translateX: slideX }] }} {...back.page.panHandlers}>
        <View style={styles.screen}>
          <TitlePage key={`${itemType}:${itemId}`} itemId={itemId} itemType={itemType} onClose={slideOut} styles={styles} />
        </View>
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 16 }} {...back.edge.panHandlers} />
      </Animated.View>
    </AppModal>
  );
}

export default function TitleStageB({ itemId, itemType, onClose, enter }: ShellProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeTitleStyles(colors), [colors]);
  if (enter === 'right') return <PushedTitle itemId={itemId} itemType={itemType} onClose={onClose} />;
  return (
    <AppModal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      {/* The hero starts under the status bar, on the page's own ground (the frames). */}
      <View style={styles.screen}>
        {/* Keyed, so a title opened from More like this starts fresh, at its top. */}
        <TitlePage key={`${itemType}:${itemId}`} itemId={itemId} itemType={itemType} onClose={onClose} styles={styles} />
      </View>
    </AppModal>
  );
}

function TitlePage({ itemId, itemType, onClose, styles }: Props & { styles: Styles }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { userId, profile, watchlist, watching, favorites, history, customLists, privateNotes, screenReadOnly, premiumExtras } = useAppData();
  const { open: openTitle } = useMediaPanel();
  const router = useRouter();
  const art = useUserArtwork();
  const follow = useFollowPerson();
  const isMovie = itemType === 'movie';
  const { details, offers: allOffers, region, certification, state, retry } = useTitleDetails(itemId, itemType);
  const name = details?.title || details?.name || '';

  // ── Where the viewer stands ──
  const inList: boolean = watchlist.isInList(itemId);
  const isWatching: boolean = !isMovie && watching.isWatching(itemId);
  const progress: { current_season?: number; current_episode?: number } | null = isMovie ? null : watching.getProgress(itemId) ?? null;
  const entries: { tmdb_id: number; media_type: string; dnf?: boolean; rating?: number | null; note?: string | null; watched_at?: string | null }[] = history.entries ?? [];
  const watchedEntry = entries.find(entry => entry.tmdb_id === Number(itemId) && entry.media_type === itemType) ?? null;
  const watched: boolean = history.isWatched(itemId, itemType);
  const status = titleStatus({ inList, isWatching, watched, dnf: !!watchedEntry?.dnf });
  // The watched date defaults to the day the title was saved, as in MediaPanel.
  const savedItems: { tmdb_id: number | string; created_at?: string }[] = watchlist.items ?? [];
  const savedAt = savedItems.find(row => Number(row.tmdb_id) === Number(itemId))?.created_at;
  const defaultWatchedAt = savedAt ? String(savedAt).slice(0, 10) : localDateStr();
  const item = { ...details, id: itemId, media_type: itemType };

  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState('');
  const run = async (action: () => Promise<Result>) => {
    if (busy) return;
    setBusy(true);
    setStatusError('');
    try {
      const result = await action();
      if (result && !result.ok) setStatusError(result.error || T.statusError);
    } finally {
      setBusy(false);
    }
  };

  const toggleWant = () => run(async () => {
    if (inList) await watchlist.removeFromList(itemId, { undo: true });
    else await watchlist.addToList(item);
    return { ok: true };
  });

  const logWatched = async (dnf: boolean): Promise<Result> => {
    const result: Result = await markMediaAsWatched({
      logWatched: () => history.logWatched(item, { dnf, watchedAt: defaultWatchedAt }),
      clearWatching: () => watching.stopWatching(itemId),
      removeFromSaved: () => watchlist.removeFromList(itemId),
      rollbackHistory: () => history.removeEntry(itemId, itemType),
      mediaType: itemType,
      isWatching,
      inList,
    });
    // The driver's message is diagnostic, not a sentence for the page: report it.
    const realError = !result.ok && history.getLastError?.();
    if (realError) captureException(new Error(realError), { surface: 'title_stage_b', action: 'watched_status' });
    return result;
  };

  const clearStatus = () => run(async () => {
    const cleared = isWatching
      ? await watching.stopWatching(itemId, { undo: true })
      : watched ? await history.removeEntry(itemId, itemType, { undo: true }) : true;
    return cleared ? { ok: true } : { ok: false, error: MEDIA_PANEL.couldNotClearWatchStatus };
  });

  // The "Watch status" menu: every other status is one tap away, so a status
  // can be changed after it is picked (which statuses, in what order, is
  // core's titleStatusChoices). Each move is made of the same saves the
  // buttons already used.
  const moveTo = async (choice: Exclude<TitleStatusChoice, 'clear'>): Promise<Result> => {
    const failed: Result = { ok: false, error: T.statusError };
    if (choice === 'watched' || choice === 'dnf') {
      // Watched and "didn't finish" are one history row: switching between them rewrites its flag.
      if (!watchedEntry) return logWatched(choice === 'dnf');
      const ok = await history.updateEntry(itemId, {
        rating: watchedEntry.rating || null, note: watchedEntry.note || null, dnf: choice === 'dnf',
        watched_at: String(watchedEntry.watched_at || defaultWatchedAt).slice(0, 10),
      }, itemType);
      return ok ? { ok: true } : failed;
    }
    // Back to watching or to saved: the watched row goes first, since watched wins over both.
    if (watched && !await history.removeEntry(itemId, itemType)) return failed;
    if (choice === 'watching') {
      return moveSavedShowToWatching({
        startWatching: () => watching.startWatching({ ...item, media_type: 'tv' }),
        removeFromSaved: () => (inList ? watchlist.removeFromList(itemId) : Promise.resolve(true)),
        rollbackWatching: () => watching.stopWatching(itemId),
      });
    }
    if (isWatching && !await watching.stopWatching(itemId)) return failed;
    if (!inList && !await watchlist.addToList(item, { source: 'title_status' })) return failed;
    return { ok: true };
  };
  const statusChoices = titleStatusChoices({ status, isMovie, readOnly: !!screenReadOnly });
  const STATUS_LABELS: Record<TitleStatusChoice, string> = { want: T.want, watching: T.watching, watched: T.watched, dnf: T.didntFinish, clear: T.clearStatus };
  const openStatusMenu = async () => {
    const picked = await chooseAction({
      title: T.watchStatus,
      options: statusChoices.map(choice => ({ label: STATUS_LABELS[choice], destructive: choice === 'clear' })),
    });
    const choice = picked == null ? null : statusChoices[picked];
    if (!choice) return;
    // Clear offers its own Undo toast, so it needs no second line.
    if (choice === 'clear') { void clearStatus(); return; }
    void run(async () => {
      const result = await moveTo(choice);
      if (result.ok) confirmDone(T.statusNotice[choice]);
      return result;
    });
  };

  // Rating and review rewrite the watched entry's own fields, as MediaPanel's foot bar does.
  const saveEntry = async ({ rating, note }: { rating: number | null; note: string | null }) => !!await history.updateEntry(itemId, {
    rating, note, dnf: !!watchedEntry?.dnf, watched_at: String(watchedEntry?.watched_at || defaultWatchedAt).slice(0, 10),
  }, itemType);
  const rate = (picked: number) => run(async () => {
    const ok = await saveEntry({ rating: nextRating(watchedEntry?.rating || 0, picked) || null, note: watchedEntry?.note || null });
    if (ok) tapLight();
    return ok ? { ok: true } : { ok: false, error: T.reviewError };
  });
  const [review, setReview] = useState({ open: false, saving: false, error: '' });
  const saveReview = async (text: string) => {
    setReview({ open: true, saving: true, error: '' });
    const ok = await saveEntry({ rating: watchedEntry?.rating || null, note: text.trim() || null });
    setReview(ok ? { open: false, saving: false, error: '' } : { open: true, saving: false, error: T.reviewError });
    if (ok && text.trim()) confirmDone(T.reviewSaved);
  };

  // The private note: its own table, for any title, watched or not. Only its
  // owner can read it (usePrivateNotes.js).
  const noteEditor = usePrivateNoteEditor(privateNotes, itemId, itemType, name);
  const closeNote = noteEditor.cancel;

  // ── Episodes ──
  const sparse = useEpisodeWatches(isMovie ? null : userId, itemId);
  const seasons = useMemo(() => (isMovie ? [] : titleSeasonNumbers(details)), [details, isMovie]);
  const [pickedSeason, setPickedSeason] = useState<number | null>(null);
  const season = pickedSeason ?? titleOpeningSeason(seasons, progress);
  const seasonData = useSeasonEpisodes(itemId, isMovie || state !== 'ready' ? null : season);
  const [ticking, setTicking] = useState<number | null>(null);
  const [tickError, setTickError] = useState('');
  const [allEpisodes, setAllEpisodes] = useState(false);
  const [ratingsOpen, setRatingsOpen] = useState(false);
  const tracking = !!progress || sparse.hasEpisodes;
  const rows = season == null ? [] : titleEpisodeRows(seasonData.episodes, {
    season, progress, episodeStates: sparse.states as Record<string, boolean>, allWatched: status === 'watched' && !tracking,
    size: allEpisodes ? Math.max(seasonData.episodes.length, 3) : 3,
  });

  // Watching the last episode of a show that has ended finishes it: the same
  // step, and the same event, as MediaPanel's episode guide.
  const finishIfComplete = async (nextSeason: number | undefined) => {
    const lastSeason = getLastSeasonNumber(details);
    if (!isSeriesComplete({ lastSeason, nextSeason, status: details?.status })) return;
    clearUndo();
    track(EVENTS.SERIES_COMPLETED, { tmdb_id: itemId, seasons: lastSeason });
    const result: Result = watched ? { ok: true } : await logWatched(false);
    if (!result.ok) setTickError(result.error || T.statusError);
  };
  const tick = async (row: TitleEpisodeRow) => {
    if (ticking != null || season == null) return;
    const plan = episodeTickPlan({
      watched: row.state === 'watched', season, episodeNumber: row.number, episodeCount: seasonData.episodes.length, progress, sparse: sparse.hasEpisodes,
    });
    if (plan.type === 'none') return;
    setTicking(row.number);
    setTickError('');
    try {
      if (plan.type === 'sparse') {
        if (!await sparse.setWatched(season, [row.number], plan.watched)) setTickError(T.statusError);
      } else if (plan.type === 'advance') {
        const result = await watching.markEpisodeWatched(itemId, { undo: true });
        if (!result?.ok) setTickError(result?.error || T.statusError);
        else await finishIfComplete(result.data?.current_season);
      } else {
        const result = await watching.setProgress(itemId, plan.season, plan.episode, { undo: true });
        if (!result?.ok) setTickError(T.statusError);
        else if (plan.finishedSeason) await finishIfComplete(plan.finishedSeason);
      }
    } finally {
      setTicking(null);
    }
  };

  // ── Where to watch ──
  const services: { id: number | string }[] = profile?.streaming_providers ?? NO_SERVICES;
  const offers = useMemo(() => splitTitleOffers(allOffers, services), [allOffers, services]);
  const hasOffers = allOffers.length > 0;
  const networks: TitleOffer[] = useMemo(() => (isMovie || hasOffers ? [] : networksFromDetails(details)), [details, hasOffers, isMovie]);
  // A chip with a sign-up link asks first in the system alert, with the
  // commission note (copy/affiliateLeave.js), then opens it. The event fires on
  // Continue only, as on web.
  const openSignup = (_offer: TitleOffer, link: SignupLink) => {
    Alert.alert(AFFILIATE_LEAVE.title(link.opens), AFFILIATE_LEAVE.message, [
      { text: COMMON.cancel, style: 'cancel' },
      {
        text: COMMON.continue,
        isPreferred: true,
        onPress: () => {
          track(EVENTS.SIGNUP_LINK_CLICKED, signupLinkClickProps({ link, tmdbId: itemId, mediaType: itemType, region }));
          Linking.openURL(link.url).catch(() => {});
        },
      },
    ]);
  };

  // ── More like this ──
  const recommendations = useMemo(() => new Map((recommendationsFromDetails(details) as Recommendation[]).map(rec => {
    const type: MediaType = rec.media_type === 'tv' ? 'tv' : 'movie';
    return [`${type}-${rec.id}`, { ...rec, media_type: type, title: rec.title || rec.name || '' }] as const;
  })), [details]);
  // Also as: the books this was made from, their audiobooks, and its games.
  const alsoAsLinks = useAlsoAs(itemType, itemId, { signedIn: Boolean(userId) }) as Array<{ kind: string; id?: string; tmdbId?: number; title: string; year: number | null }>;
  const alsoAs = useMemo(() => alsoAsLinks.map(link => ({ ...link, key: `${link.kind}:${link.id ?? link.tmdbId}`, label: alsoAsLabel(link) })), [alsoAsLinks]);
  const similar: SimilarItem[] = [...recommendations.values()].map(rec => ({
    id: rec.id,
    media_type: rec.media_type,
    title: rec.title,
    year: String(rec.release_date || rec.first_air_date || '').slice(0, 4),
    kind: pickKind(rec),
    poster: posterUrl(displayPosterPath(art.apply(rec)), 'w342'),
  }));

  // ── The "more" sheet ──
  const [listsOpen, setListsOpen] = useState(false);
  const [listBusy, setListBusy] = useState<string | null>(null);
  const [listError, setListError] = useState('');
  const lists: ListRow[] = customLists.lists ?? NO_LISTS;
  // A Premium extra: members and the 14 days (core freeType.js premiumExtrasOn).
  const premium = premiumExtras === true;
  const canUpgradeArtwork = useLinkOutAllowed(CUSTOM_LOOKS_ENABLED && !premium && !!userId);
  const [artworkOpen, setArtworkOpen] = useState(false);
  const [artworkUpgrade, setArtworkUpgrade] = useState(false);
  const toggleList = async (list: ListRow, on: boolean) => {
    if (listBusy) return;
    setListBusy(list.id);
    setListError('');
    const ok = on
      ? await customLists.removeItem(list.id, itemId, { undo: true, mediaType: itemType, title: name })
      : await customLists.addItem(list.id, { id: itemId, media_type: itemType, title: name, poster_path: details?.poster_path || null });
    // An undo that was declined is not a failure: only a failed add says so.
    if (!ok && !on) setListError(T.listsError);
    setListBusy(null);
  };
  const isFavorite: boolean = favorites.isFavorite(itemId);
  const favoriteLabels = favoriteWords(profile?.region);
  const menu: MenuItem[] = [];
  // Read-only on their free plan: nothing that adds, only what takes away.
  if (!screenReadOnly) menu.push({ label: T.addToList, run: () => { setListError(''); setListsOpen(true); } });
  if (FAVOURITES_ENABLED && (!screenReadOnly || isFavorite)) menu.push({ label: isFavorite ? favoriteLabels.un : favoriteLabels.noun, run: () => { void favorites.toggleFavorite(item); } });
  // A saved title's "Want to watch" button is hidden once it is being watched or is watched.
  if (inList && status !== 'want') menu.push({ label: T.removeFromWatchlist, run: () => { void watchlist.removeFromList(itemId, { undo: true }); } });
  // Custom artwork: Premium, or the paywall where a Free viewer may be shown one.
  if (CUSTOM_LOOKS_ENABLED && userId && (premium || canUpgradeArtwork)) {
    menu.push({ label: ARTWORK.customize, run: () => { if (premium) setArtworkOpen(true); else setArtworkUpgrade(true); } });
  }
  const openMenu = async () => {
    // The system action sheet, which brings its own Cancel (the hand-drawn
    // dialog showed two: one in its header and one under the list).
    const picked = await chooseAction({ options: menu.map(({ label, destructive }) => ({ label, destructive })) });
    if (picked != null) menu[picked]?.run();
  };

  // The share MediaPanel makes, with its event.
  const share = () => shareLink({
    url: buildTitleShareUrl({ tmdbId: itemId, mediaType: itemType, source: 'panel' }),
    title: name,
    text: SHARING.titleText(name),
    event: EVENTS.TITLE_SHARED,
    eventProps: { tmdb_id: itemId, media_type: itemType, source: 'panel' },
  });

  const ready = state === 'ready' && !!details;
  const genres = (details?.genres || []).slice(0, 3).map(genre => genre.name).filter(Boolean);
  const detailRows = titleDetailRows(details, itemType);
  // Directors in the Details table open their page and can be followed (Premium).
  const detailPeople = {
    canFollow: follow.signedIn,
    isFollowing: follow.isFollowing,
    busyId: follow.busyId,
    onToggle: (person: { id: number; name: string; profile_path?: string | null; known_for_department?: string }) => { void follow.toggle(person); },
    onOpen: TALENT_PAGES_ENABLED ? (person: { id: number }) => { onClose(); router.push(`/(app)/person/${person.id}` as Href); } : null,
  };
  const backdropPath = art.path(itemType, itemId, 'backdrop') || details?.backdrop_path || null;
  const trailerKey = titleTrailerKey(details);
  const showDetails = isMovie || !details ? null : details as Parameters<typeof hasEpisodeRatings>[0] & { id?: number; name?: string };

  return (
    <>
      <ScrollView style={styles.screen} contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xxl }} showsVerticalScrollIndicator={false}>
        <Hero
          topInset={insets.top}
          title={ready ? {
            name,
            kind: titleStageBKind(details, itemType),
            facts: titleFacts(details, itemType, { certification })
              .map(fact => (fact.kind === 'seasons' ? T.seasons(fact.value) : fact.kind === 'episodes' ? T.episodeCount(fact.value) : fact.value))
              .join(T.factsSeparator),
            backdrop: backdropUrl(backdropPath, 'w1280'),
          } : null}
          onBack={onClose}
          onShare={ready ? share : null}
          favorite={ready && FAVOURITES_ENABLED && (!screenReadOnly || isFavorite) ? { on: isFavorite, label: isFavorite ? favoriteLabels.un : favoriteLabels.noun, onToggle: () => { void favorites.toggleFavorite(item); } } : null}
          onMore={ready && menu.length > 0 ? openMenu : null}
          styles={styles}
          colors={colors}
        />

        {state === 'loading' ? (
          <View style={styles.content} accessible accessibilityRole="progressbar" accessibilityLabel={T.loading}>
            <View style={styles.wait} />
            <View style={[styles.wait, styles.waitShort]} />
          </View>
        ) : null}

        {state === 'error' ? (
          <View style={styles.content}>
            <Text style={styles.note} accessibilityRole="alert">{T.loadError}</Text>
            <Button label={T.retry} size="sm" variant="outline" onPress={retry} />
          </View>
        ) : null}

        {ready ? (
          <View style={styles.content}>
            <Status
              status={{
                value: status,
                isMovie,
                readOnly: !!screenReadOnly,
                busy,
                error: statusError,
                rating: watchedEntry?.rating || 0,
                review: watchedEntry?.note || '',
                // While the notes are still loading there is no button: it would say "Add" over a note that exists.
                note: userId && !privateNotes.loading && !privateNotes.error ? noteEditor.note : null,
                onToggleWant: toggleWant,
                onMarkWatched: () => { void run(async () => {
                  const result = await logWatched(false);
                  if (result.ok) confirmDone(T.statusNotice.watched);
                  return result;
                }); },
                onStatus: statusChoices.length > 0 ? () => { void openStatusMenu(); } : null,
                onRate: rate,
                onReview: () => setReview({ open: true, saving: false, error: '' }),
                onNote: noteEditor.begin,
              }}
              styles={styles}
              colors={colors}
            />
            {/* What it is, then where to watch it, then (for a show) where you are in it.
                The trailer, cast and facts come after: they are for reading, not doing
                (Savannah, 26 Dec 2026: the page's order did not say what mattered). */}
            {genres.length > 0 ? (
              <View style={styles.tags}>
                {genres.map(genre => <View key={genre} style={styles.tag}><Text style={styles.tagText} numberOfLines={1}>{genre}</Text></View>)}
              </View>
            ) : null}
            {details?.overview ? <Text style={styles.overview}>{details.overview}</Text> : null}
            <WhereToWatch
              watch={{
                ...offers,
                networks,
                inTheaters: titleInTheaters(details, itemType, hasOffers),
                region: regionDisplayName(region),
                logo: (path) => (path ? (path.startsWith('http') ? path : logoUrl(path, 'w45')) : null),
                signupFor: (offer) => signupLinkFor({ offer, region }),
                onSignup: openSignup,
              }}
              styles={styles}
              colors={colors}
            />
            {isMovie || season == null ? null : (
              <Episodes
                episodes={{
                  season,
                  seasons,
                  onSeason: (next) => { setPickedSeason(next); setAllEpisodes(false); },
                  rows,
                  loading: seasonData.loading || sparse.loading,
                  error: seasonData.failed,
                  // No ticks while movies and TV are read-only on the free plan, or
                  // for a show that is not being tracked: the same rule as the guide.
                  canTick: tracking && !screenReadOnly && !sparse.error && !sparse.refreshing,
                  busy: ticking,
                  tickError,
                  onTick: tick,
                  all: allEpisodes,
                  canShowAll: seasonData.episodes.length > 3,
                  onToggleAll: () => setAllEpisodes(v => !v),
                  onRatings: showDetails && hasEpisodeRatings(showDetails) ? () => setRatingsOpen(true) : null,
                }}
                styles={styles}
                colors={colors}
              />
            )}
            {/* The alert cards, where web's page has them and under MediaPanel's rules: a movie
                that is saved, a show that is saved or being watched. Both are free. */}
            {isMovie && inList && details ? <StreamingAlertsCard movie={{ id: itemId, title: name }} /> : null}
            {showDetails && (inList || isWatching) ? <EpisodeAlertsCard show={{ ...showDetails, id: itemId, name }} /> : null}
            {trailerKey ? <Trailer videoKey={trailerKey} backdrop={backdropUrl(backdropPath, 'w780')} styles={styles} colors={colors} /> : null}
            <CastRow cast={titleCast(details)} styles={styles} people={detailPeople} />
            {detailRows.length > 0 ? <DetailsTable rows={detailRows} styles={styles} people={detailPeople} /> : null}
            {alsoAs.length > 0 ? (
              <AlsoAs
                links={alsoAs}
                colors={colors}
                // A book's or game's page is a screen of its own: close this one and go to it.
                // Another movie or show made from the same book opens like a More like this title.
                onOpen={(link) => {
                  reportAlsoAsOpen(itemType, link);
                  if (alsoAsInCatalog(link)) { onClose(); router.push({ pathname: '/(app)/media/[id]', params: { id: link.id } } as unknown as Href); }
                  else if (link.tmdbId != null && (link.kind === 'movie' || link.kind === 'tv')) openTitle(link.tmdbId, link.kind);
                }}
                styles={styles}
              />
            ) : null}
            {similar.length > 0 ? (
              <Similar
                similar={{
                  items: similar,
                  isSaved: (rec) => watchlist.isInList(rec.id),
                  canSave: !screenReadOnly,
                  onOpen: (rec) => openTitle(rec.id, rec.media_type),
                  onToggleSave: (rec) => { void watchlist.toggle(recommendations.get(`${rec.media_type}-${rec.id}`), { source: 'more_like_this' }); },
                }}
                styles={styles}
                colors={colors}
              />
            ) : null}
          </View>
        ) : null}
      </ScrollView>

      {/* The page is a Modal and draws over the root's toasts, so they mount here too, as in MediaPanel. */}
      <UndoToast placement="panel" />
      <NoticeToast placement="panel" />
      <EpisodeAlertsPromptToast placement="panel" />

      {/* Sheets render inside the page's Modal: on iOS a Modal mounted beside one that is showing never presents. */}
      <BottomSheet visible={listsOpen && ready && !screenReadOnly} onClose={() => setListsOpen(false)} title={T.addToList} closeLabel={T.done}>
        {listError ? <Text style={styles.error} accessibilityRole="alert">{listError}</Text> : null}
        {lists.length === 0 ? <Text style={styles.note}>{T.listsEmpty}</Text> : lists.map(list => {
          const on: boolean = customLists.isInList(list.id, itemId, { media_type: itemType, title: name });
          return (
            <TouchableOpacity key={list.id} style={styles.listRow} activeOpacity={0.7} onPress={() => { void toggleList(list, on); }} disabled={listBusy === list.id} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: listBusy === list.id }}>
              <Text style={styles.listName}>{list.name || ''}</Text>
              <View style={[styles.tickRing, on && styles.tickRingOn]}>
                {on ? <Icon name="check" size={14} color={colors.accentSecondary} strokeWidth={2.4} /> : null}
              </View>
            </TouchableOpacity>
          );
        })}
      </BottomSheet>

      {ready ? (
        <ArtworkSheetStageB
          visible={artworkOpen && premium}
          onClose={() => setArtworkOpen(false)}
          mediaType={itemType}
          tmdbId={itemId}
          seasonNumber={isMovie ? null : progress?.current_season ?? null}
          defaults={{ poster: details?.poster_path ?? null, backdrop: details?.backdrop_path ?? null }}
        />
      ) : null}
      {follow.sheet}
      <UpgradeSheet
        visible={artworkUpgrade}
        reason="artwork"
        onClose={() => setArtworkUpgrade(false)}
        onCompare={() => { setArtworkUpgrade(false); onClose(); router.push(PREMIUM_SETTINGS_PATH as Href); }}
      />

      {review.open && watchedEntry ? (
        <ReviewSheet review={watchedEntry.note || ''} saving={review.saving} error={review.error} onSave={saveReview} onClose={() => setReview({ open: false, saving: false, error: '' })} />
      ) : null}

      {noteEditor.editing && !screenReadOnly ? (
        <ComposeSheet
          title={T.noteTitle}
          value={noteEditor.draft}
          saved={noteEditor.note}
          onChangeText={noteEditor.setDraft}
          limit={PRIVATE_NOTE_LIMIT}
          length={noteLength(noteEditor.draft)}
          placeholder={T.notePlaceholder}
          hint={T.notePrivacy}
          saveLabel={T.noteSave}
          saving={noteEditor.busy}
          error={noteEditor.error || (noteLength(noteEditor.draft) > PRIVATE_NOTE_LIMIT ? T.noteTooLong : '')}
          blocked={noteEditor.conflict}
          extra={noteEditor.conflict ? <TextLink label={T.noteReload} onPress={() => { void noteEditor.reload(); }} /> : null}
          // An emptied note is a delete, as the old panel's editor treated it.
          onSave={() => { void noteEditor.save(!noteEditor.draft.trim()); }}
          onClose={closeNote}
        />
      ) : null}

      {ratingsOpen && showDetails ? <EpisodeRatingsPageSheet tvId={itemId} details={showDetails} onClose={() => setRatingsOpen(false)} /> : null}
    </>
  );
}

/** "Write a review": one field, saved with the existing watched entry. */
function ReviewSheet({ review, saving, error, onSave, onClose }: {
  review: string; saving: boolean; error: string; onSave: (text: string) => void; onClose: () => void;
}) {
  const [text, setText] = useState(review);
  return (
    <ComposeSheet
      title={T.reviewTitle}
      value={text}
      saved={review}
      onChangeText={setText}
      limit={REVIEW_MAX}
      placeholder={T.reviewPlaceholder}
      saving={saving}
      error={error}
      onSave={() => onSave(text)}
      onClose={onClose}
    />
  );
}
