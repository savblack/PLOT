// The title page: the data and the saves behind TitleStageBView.jsx. It takes
// MediaPanel's props, so App.jsx mounts it in MediaPanel's place for a movie
// or a show. Every write is the one MediaPanel
// makes (watchlist, watching and history from useApp(), through
// @plot/core/mediaStatus.js), so the same analytics events fire. TITLE_VIEWED
// is sent by App.jsx when the title opens, not here.
import { useEffect, useMemo, useRef, useState } from 'react';
import { tmdb, getTmdbRegion } from '@plot/core/tmdb.js';
import { recommendationsFromDetails } from '@plot/core/media.js';
import { markMediaAsWatched, moveSavedShowToWatching } from '@plot/core/mediaStatus.js';
import { offersFromTmdb, networksFromDetails, regionDisplayName } from '@plot/core/availability.js';
import { signupLinkFor, signupLinkClickProps } from '@plot/core/signupLinks.js';
import { movieGuide, tvGuide } from '@plot/core/parentalGuide.js';
import { SEASON_READY_ALERTS_ENABLED, TALENT_PAGES_ENABLED } from '@plot/core/features.js';
import { showStreamingArrivalAsk } from '@plot/core/useStreamingAlerts.js';
import { useEpisodeWatches } from '@plot/core/useEpisodeWatches.js';
import { getLastSeasonNumber, isSeriesComplete } from '@plot/core/watchingProgress.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { useAlsoAs } from '@plot/core/useAlsoAs.js';
import { reportAlsoAsOpen } from '@plot/core/mediaLibrary.js';
import { alsoAsInCatalog, alsoAsLabel } from '@plot/core/mediaItemPage.js';
import { mediaItemPath } from '@plot/core/navigation.js';
import { nextRating } from '@plot/core/ratings.js';
import { clearUndo } from '@plot/core/undo.js';
import { localDateStr } from '@plot/core/date.js';
import { favoriteWords } from '@plot/core/spelling.js';
import { FAVOURITES_ENABLED } from '@plot/core/features.js';
import {
  episodeTickPlan, splitTitleOffers, titleCast, titleDetailRows, titleEpisodeRows, titleFacts, titleInTheaters,
  titleOpeningSeason, titleSeasonNumbers, titleStageBKind, titleStatus, titleTrailerKey, titleWriting, titleWritingBoxes,
} from '@plot/core/titleStageB.js';
import { usePrivateNoteEditor } from '@plot/core/usePrivateNoteEditor.js';
import { TITLE_STAGE_B } from '@plot/core/copy/titleStageB.js';
import { MEDIA_PANEL } from '../../copy/mediaPanel.js';
import { COMMON } from '../../copy/common.js';
import { AFFILIATE_LEAVE } from '@plot/core/copy/affiliateLeave.js';
import { useApp } from '../../hooks/useApp.js';
import { useEscapeToClose } from '../../hooks/useEscapeToClose.js';
import { useShareTitle } from '../../hooks/useShareTitle.js';
import { backdropUrl, logoUrl, posterUrl } from '../../utils/images.js';
import { track, EVENTS, captureException } from '../../lib/analytics.js';
import ConfirmModal from '../ConfirmModal.jsx';
import NoteDialog from '../NoteDialog.jsx';
import ResponsiveDialog from '../ResponsiveDialog.jsx';
import { EpisodeGuide } from '../EpisodeGuide.jsx';
import EpisodeAlertsCard from '../EpisodeAlertsCard.jsx';
import { SeasonReadyAlert } from '../PremiumAlertButtons.jsx';
import StreamingAlertsCard from '../StreamingAlertsCard.jsx';
import StreamingArrivalAsk from '../StreamingArrivalAsk.jsx';
import TitleStageBView, { TitleListsDialog, TitleReviewDialog } from './TitleStageBView.jsx';
import { useFollowPerson } from '../../hooks/useFollowPerson.jsx';

const T = TITLE_STAGE_B;
const NO_SERVICES = [];
const NO_OFFERS = { offers: [], region: null };
const NO_NOTES = { rows: {}, loading: true, error: '', save: async () => null, reload: async () => false };

/** One title's details and where it can be watched, the same two calls MediaPanel makes. */
function useTitleDetails(itemId, itemType, profileRegion) {
  const [loaded, setLoaded] = useState({ key: '', details: null, watch: NO_OFFERS, certification: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  // The saved region arrives with the profile, which can be after a page opened
  // by its link has started loading. It is part of the key so the page loads
  // again for the right country instead of keeping the default's ratings and
  // services.
  const region = profileRegion || getTmdbRegion();
  const key = `${itemType}:${itemId}:${attempt}:${region}`;
  useEffect(() => {
    if (!itemId) return undefined;
    let cancelled = false;
    const isMovie = itemType === 'movie';
    Promise.all([
      isMovie ? tmdb.getMovieDetails(itemId) : tmdb.getTVDetails(itemId),
      tmdb.getWatchProviders(itemId, itemType),
    ]).then(([details, providers]) => {
      if (cancelled) return;
      if (!details) { setLoaded({ key, details: null, watch: NO_OFFERS, certification: null, failed: true }); return; }
      const watch = { offers: offersFromTmdb(providers?.results?.[region] || {}), region };
      setLoaded({ key, details, watch, certification: isMovie ? movieGuide(details.release_dates, region)?.certification ?? null : null, failed: false });
      // A show's certification is its own call. The page does not wait for it.
      if (!isMovie) {
        tmdb.contentRatings(itemId).then(ratings => {
          const certification = tvGuide(ratings, region)?.certification ?? null;
          if (!cancelled && certification) setLoaded(now => (now.key === key ? { ...now, certification } : now));
        }).catch(() => {});
      }
    }).catch(() => {
      if (!cancelled) setLoaded({ key, details: null, watch: NO_OFFERS, certification: null, failed: true });
    });
    return () => { cancelled = true; };
  }, [itemId, itemType, key, region]);
  const current = loaded.key === key;
  return {
    details: current ? loaded.details : null,
    watch: current ? loaded.watch : NO_OFFERS,
    certification: current ? loaded.certification : null,
    state: /** @type {'loading' | 'error' | 'ready'} */ (!current ? 'loading' : loaded.failed ? 'error' : 'ready'),
    retry: () => setAttempt(n => n + 1),
  };
}

/** One season's episodes from TMDB. */
function useSeasonEpisodes(tvId, season) {
  const key = `${tvId}:${season}`;
  const [loaded, setLoaded] = useState({ key: '', episodes: [], failed: false });
  useEffect(() => {
    if (season == null) return undefined;
    let cancelled = false;
    tmdb.getSeason(tvId, season).then(data => {
      if (!cancelled) setLoaded({ key, episodes: data?.episodes ?? [], failed: !data });
    }).catch(() => {
      if (!cancelled) setLoaded({ key, episodes: [], failed: true });
    });
    return () => { cancelled = true; };
  }, [tvId, season, key]);
  const current = loaded.key === key;
  return { episodes: current ? loaded.episodes : [], loading: season != null && !current, failed: current && loaded.failed };
}

export default function TitleStageB({ itemId, itemType, initialListOpen = false, closing, onClose, onBrowse }) {
  const { watchlist, watching, history, favorites, customLists, user, profile, openPanel, screenReadOnly, privateNotes } = useApp();
  const { shareTitle, copied } = useShareTitle();
  const follow = useFollowPerson();
  const isMovie = itemType === 'movie';
  const { details, watch, certification, state, retry } = useTitleDetails(itemId, itemType, profile?.region);
  const titleKey = `${itemType}:${itemId}`;

  // Escape closes the page, unless a menu or a dialog on top of it took the key.
  const pageRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  useEscapeToClose(true, onClose, { rootRef: pageRef });
  useEffect(() => {
    // The page covers the app and scrolls by itself.
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, []);
  useEffect(() => {
    // A title opened from More like this starts at its top.
    pageRef.current?.scrollTo?.(0, 0);
    pageRef.current?.focus({ preventScroll: true });
  }, [titleKey]);

  // ── Where the viewer stands ──
  const inList = watchlist.isInList(itemId);
  const isWatching = !isMovie && watching.isWatching(itemId);
  const progress = isMovie ? null : watching.getProgress(itemId);
  const watchedEntry = history.entries.find(entry => entry.tmdb_id === Number(itemId) && entry.media_type === itemType) ?? null;
  const watched = history.isWatched(itemId, itemType);
  const status = titleStatus({ inList, isWatching, watched, dnf: !!watchedEntry?.dnf });
  // The watched date defaults to the day the title was saved, as in MediaPanel.
  const savedAt = watchlist.items?.find(item => item.tmdb_id === Number(itemId))?.created_at;
  const defaultWatchedAt = savedAt ? savedAt.slice(0, 10) : localDateStr();
  const item = { ...details, id: itemId, media_type: itemType };

  const [busy, setBusy] = useState(false);
  const [statusError, setStatusError] = useState({ key: '', text: '' });
  const run = async (action) => {
    if (busy) return null;
    setBusy(true);
    setStatusError({ key: titleKey, text: '' });
    try {
      const result = await action();
      if (result && !result.ok) setStatusError({ key: titleKey, text: result.error || T.statusError });
      return result;
    } finally {
      setBusy(false);
    }
  };

  const toggleWant = () => run(async () => {
    if (inList) await watchlist.removeFromList(itemId, { undo: true });
    else await watchlist.addToList(item);
    return { ok: true };
  });

  const startWatching = () => run(() => moveSavedShowToWatching({
    startWatching: () => watching.startWatching({ ...item, media_type: 'tv' }),
    removeFromSaved: () => (inList ? watchlist.removeFromList(itemId) : Promise.resolve(true)),
    rollbackWatching: () => watching.stopWatching(itemId),
  }));

  const logWatched = async (dnf) => {
    const result = await markMediaAsWatched({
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

  // Rating and review rewrite the watched entry's own fields, as MediaPanel's foot bar does.
  const saveEntry = async ({ rating, note }) => !!await history.updateEntry(itemId, {
    rating, note, dnf: !!watchedEntry?.dnf, watched_at: watchedEntry?.watched_at || defaultWatchedAt,
  }, itemType);
  const rate = (picked) => run(async () => {
    const ok = await saveEntry({ rating: nextRating(watchedEntry?.rating || 0, picked) || null, note: watchedEntry?.note || null });
    return ok ? { ok: true } : { ok: false, error: T.reviewError };
  });
  const [review, setReview] = useState({ open: false, saving: false, error: '' });
  const saveReview = async (text) => {
    setReview({ open: true, saving: true, error: '' });
    const ok = await saveEntry({ rating: watchedEntry?.rating || null, note: text.trim() || null });
    setReview(ok ? { open: false, saving: false, error: '' } : { open: true, saving: false, error: T.reviewError });
  };

  // The private note: its own table, for any title, watched or not, readable
  // only by its owner (usePrivateNotes.js, which sends private_note_saved).
  const notes = privateNotes ?? NO_NOTES;
  const noteEditor = usePrivateNoteEditor(notes, Number(itemId), itemType, details?.title || details?.name || '');
  // A title opened from More like this reuses this page: a draft from the
  // last title must not carry over (React's adjust-state-on-prop-change).
  const [noteTitle, setNoteTitle] = useState(titleKey);
  if (noteTitle !== titleKey) {
    setNoteTitle(titleKey);
    noteEditor.cancel();
  }
  const notesReady = !!user && !notes.loading && !notes.error;
  const writing = titleWriting({ status, readOnly: !!screenReadOnly, notesReady });
  // The two boxes under the status; none when signed out.
  const writingBoxes = user ? titleWritingBoxes({
    status,
    readOnly: !!screenReadOnly,
    notes: notes.loading ? 'loading' : notes.error ? 'error' : 'ready',
    review: watchedEntry?.note,
    note: noteEditor.note,
  }) : null;

  // ── Episodes ──
  const sparse = useEpisodeWatches(isMovie ? null : user?.id, itemId);
  const seasons = useMemo(() => (isMovie ? [] : titleSeasonNumbers(details)), [details, isMovie]);
  const [picked, setPicked] = useState({ key: '', season: /** @type {number | null} */ (null) });
  const season = (picked.key === titleKey && picked.season) || titleOpeningSeason(seasons, progress);
  const seasonData = useSeasonEpisodes(itemId, isMovie || state !== 'ready' ? null : season);
  const [ticking, setTicking] = useState(/** @type {number | null} */ (null));
  const [tickError, setTickError] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);
  const tracking = !!progress || sparse.hasEpisodes;
  const rows = season == null ? [] : titleEpisodeRows(seasonData.episodes, {
    season, progress, episodeStates: sparse.states, allWatched: status === 'watched' && !tracking,
  });

  // Watching the last episode of a show that has ended finishes it: the same
  // step, and the same event, as the episode guide.
  const finishSeries = async () => (watched ? { ok: true } : logWatched(false));
  const finishIfComplete = async (nextSeason) => {
    const lastSeason = getLastSeasonNumber(details);
    if (!isSeriesComplete({ lastSeason, nextSeason, status: details?.status })) return;
    clearUndo();
    track(EVENTS.SERIES_COMPLETED, { tmdb_id: itemId, seasons: lastSeason });
    const result = await finishSeries();
    if (!result.ok) setTickError(result.error || T.statusError);
  };
  const tick = async (row) => {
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
  const services = profile?.streaming_providers ?? NO_SERVICES;
  const offers = useMemo(() => splitTitleOffers(watch.offers, services), [watch.offers, services]);
  const hasOffers = watch.offers.length > 0;
  const networks = useMemo(() => (isMovie || hasOffers ? [] : networksFromDetails(details)), [details, hasOffers, isMovie]);
  // The "Sign up for <service>" step a chip with a sign-up link opens: { link, offer }.
  const [signup, setSignup] = useState(null);

  // ── Also as: the books this was made from, their audiobooks, and its games ──
  const alsoAsLinks = useAlsoAs(itemType, itemId, { signedIn: Boolean(user) });
  const alsoAs = useMemo(() => alsoAsLinks.map(link => ({ ...link, key: `${link.kind}:${link.id ?? link.tmdbId}`, label: alsoAsLabel(link) })), [alsoAsLinks]);

  // ── More like this ──
  const similar = useMemo(() => recommendationsFromDetails(details).map(rec => {
    const type = rec.media_type === 'tv' ? 'tv' : 'movie';
    return {
      ...rec,
      media_type: type,
      title: rec.title || rec.name || '',
      year: String(rec.release_date || rec.first_air_date || '').slice(0, 4),
      kind: pickKind({ ...rec, media_type: type }),
      poster: rec.poster_path ? posterUrl(rec.poster_path, 'w342') : null,
    };
  }), [details]);

  // ── The "more" menu ──
  const [listsOpenFor, setListsOpenFor] = useState(initialListOpen ? titleKey : '');
  const [listBusy, setListBusy] = useState(/** @type {string | null} */ (null));
  const [listError, setListError] = useState('');
  const listsOpen = listsOpenFor === titleKey && state === 'ready' && !screenReadOnly;
  const name = details?.title || details?.name || '';
  const toggleList = async (list) => {
    if (listBusy) return;
    setListBusy(list.id);
    setListError('');
    const ok = list.on
      ? await customLists.removeItem(list.id, itemId, { undo: true, mediaType: itemType, title: name })
      : await customLists.addItem(list.id, { id: itemId, media_type: itemType, title: name, poster_path: details?.poster_path || null });
    // An undo that was declined is not a failure: only a failed add says so.
    if (!ok && !list.on) setListError(T.listsError);
    setListBusy(null);
  };
  const isFavorite = favorites.isFavorite(itemId);
  const favoriteLabels = favoriteWords(profile?.region);
  const menu = [
    !screenReadOnly && { label: T.addToList, onClick: () => { setListError(''); setListsOpenFor(titleKey); } },
    FAVOURITES_ENABLED && (!screenReadOnly || isFavorite) && { label: isFavorite ? favoriteLabels.un : favoriteLabels.noun, onClick: () => favorites.toggleFavorite(item) },
    // A show can be marked watched without being started first.
    !isMovie && !screenReadOnly && (status === 'none' || status === 'want') && { label: T.markWatched, onClick: () => run(() => logWatched(false)) },
    // A saved title's "Want to watch" button is hidden once it is being watched or is watched.
    inList && status !== 'want' && { label: T.removeFromWatchlist, onClick: () => watchlist.removeFromList(itemId, { undo: true }) },
    (status === 'watching' || status === 'watched' || status === 'dnf') && { label: T.clearStatus, danger: true, onClick: clearStatus },
  ].filter(Boolean);

  const kind = titleStageBKind(details, itemType);
  const backdrop = details?.backdrop_path ? backdropUrl(details.backdrop_path, 'w1280') : null;

  return (
    <>
      <TitleStageBView
        pageRef={pageRef}
        state={state}
        closing={closing}
        onBack={onClose}
        onRetry={retry}
        title={details ? {
          name,
          kind,
          facts: titleFacts(details, itemType, { certification })
            .map(fact => (fact.kind === 'seasons' ? T.seasons(fact.value) : fact.kind === 'episodes' ? T.episodeCount(fact.value) : fact.value))
            .join(T.factsSeparator),
          backdrop,
          genres: (details.genres || []).slice(0, 3).map(genre => genre.name).filter(Boolean),
          overview: details.overview || '',
        } : undefined}
        share={{ onShare: () => shareTitle({ tmdbId: itemId, mediaType: itemType, title: name }), copied }}
        favorite={FAVOURITES_ENABLED && (!screenReadOnly || isFavorite) ? { on: isFavorite, label: isFavorite ? favoriteLabels.un : favoriteLabels.noun, onToggle: () => favorites.toggleFavorite(item) } : null}
        menu={menu}
        status={{
          value: status,
          isMovie,
          readOnly: !!screenReadOnly,
          busy,
          error: statusError.key === titleKey ? statusError.text : '',
          rating: watchedEntry?.rating || 0,
          publicProfile: !!profile?.is_public,
          onToggleWant: toggleWant,
          onStart: startWatching,
          onMarkWatched: () => run(() => logWatched(false)),
          onDidntFinish: () => run(() => logWatched(true)),
          onRate: rate,
          onReview: () => setReview({ open: true, saving: false, error: '' }),
          writing: writingBoxes,
          onNote: noteEditor.begin,
        }}
        trailer={(() => {
          const key = titleTrailerKey(details);
          return key ? { key, image: details?.backdrop_path ? backdropUrl(details.backdrop_path, 'w780') : null } : null;
        })()}
        details={titleDetailRows(details, itemType)}
        cast={titleCast(details)}
        // Each director in the Details table opens their page and can be followed (Premium).
        people={{
          canFollow: follow.signedIn,
          isFollowing: follow.isFollowing,
          busyId: follow.busyId,
          onToggle: follow.toggle,
          onOpen: TALENT_PAGES_ENABLED ? (person) => openPanel(person.id, 'person', 'title_page') : null,
        }}
        watch={{
          ...offers,
          networks,
          inTheaters: titleInTheaters(details, itemType, hasOffers),
          region: regionDisplayName(watch.region),
          logo: (path) => (path ? (path.startsWith('http') ? path : logoUrl(path, 'w45')) : null),
          signupFor: (offer) => signupLinkFor({ offer, region: watch.region }),
          onSignup: (offer, link) => setSignup({ offer, link }),
          // A film with no offer in the viewer's region: ask to be told when one arrives.
          arrivalAsk: showStreamingArrivalAsk(itemType, hasOffers) && !screenReadOnly && details ? (
            <StreamingArrivalAsk
              userId={user?.id}
              movie={details}
              inList={inList}
              onAdd={() => watchlist.addToList({ ...details, id: itemId, media_type: 'movie' }, { source: 'streaming_arrival_ask' })}
            />
          ) : null,
        }}
        episodes={isMovie || season == null ? null : {
          season,
          seasons,
          onSeason: (next) => setPicked({ key: titleKey, season: next }),
          rows,
          loading: seasonData.loading || sparse.loading,
          error: seasonData.failed,
          // No ticks while movies and TV are read-only on the free plan, or
          // for a show that is not being tracked: the same rule as the guide.
          canTick: tracking && !screenReadOnly && !sparse.error && !sparse.refreshing,
          busy: ticking,
          tickError,
          onTick: tick,
          onAll: () => setGuideOpen(true),
        }}
        alerts={details && (
          isMovie ? (inList && <StreamingAlertsCard movie={details} />) : (
            <>
              {(inList || isWatching) && <EpisodeAlertsCard show={details} />}
              {/* Season-ready alerts are Premium and off with SEASON_READY_ALERTS_ENABLED. */}
              {SEASON_READY_ALERTS_ENABLED && <SeasonReadyAlert show={details} />}
            </>
          )
        )}
        alsoAs={{
          links: alsoAs,
          // A book's or game's page is a page of its own: leave this one for it (App.jsx handleBrowse).
          // Another movie or show made from the same book opens as a title page, like More like this.
          onOpen: (link) => {
            reportAlsoAsOpen(itemType, link);
            if (alsoAsInCatalog(link)) onBrowse?.(mediaItemPath(link.id));
            else if (link.tmdbId != null && (link.kind === 'movie' || link.kind === 'tv')) openPanel(link.tmdbId, link.kind, 'also_as');
          },
        }}
        similar={{
          items: similar,
          isSaved: (rec) => watchlist.isInList(rec.id),
          canSave: !screenReadOnly,
          onOpen: (rec) => openPanel(rec.id, rec.media_type, 'more_like_this'),
          onToggleSave: (rec) => watchlist.toggle(rec, { source: 'more_like_this' }),
        }}
      />

      {listsOpen && (
        <TitleListsDialog
          lists={(customLists?.lists ?? []).map(list => ({ id: list.id, name: list.name, on: customLists.isInList(list.id, itemId, { media_type: itemType, title: name }) }))}
          busyId={listBusy}
          error={listError}
          onToggle={toggleList}
          onClose={() => setListsOpenFor('')}
        />
      )}

      {review.open && watchedEntry && (
        <TitleReviewDialog review={watchedEntry.note || ''} saving={review.saving} error={review.error} onSave={saveReview} onClose={() => setReview({ open: false, saving: false, error: '' })} />
      )}

      {noteEditor.editing && writing.note && (
        <NoteDialog
          key={titleKey}
          value={noteEditor.draft}
          saved={noteEditor.note}
          onChange={noteEditor.setDraft}
          saving={noteEditor.busy}
          error={noteEditor.error}
          conflict={noteEditor.conflict}
          onReload={noteEditor.reload}
          // An emptied note is a delete, as the old panel's editor treated it.
          onSave={() => noteEditor.save(!noteEditor.draft.trim())}
          onDelete={() => noteEditor.save(true)}
          onClose={noteEditor.cancel}
        />
      )}

      {guideOpen && !isMovie && details && (
        <ResponsiveDialog title={T.allEpisodes} onClose={() => setGuideOpen(false)} closeLabel={T.done} tall>
          <div className="tb-guide-body">
            <EpisodeGuide tvId={itemId} currentProgress={progress} details={details} timezone={profile?.timezone || null} onSeriesFinished={finishSeries} />
          </div>
        </ResponsiveDialog>
      )}

      {signup && (
        <ConfirmModal
          title={AFFILIATE_LEAVE.title(signup.link.opens)}
          message={AFFILIATE_LEAVE.message}
          confirmLabel={COMMON.continue}
          onConfirm={() => {
            track(EVENTS.SIGNUP_LINK_CLICKED, signupLinkClickProps({ link: signup.link, tmdbId: itemId, mediaType: itemType, region: watch.region }));
            window.open(signup.link.url, '_blank', 'noopener');
          }}
          onClose={() => setSignup(null)}
        />
      )}
      {follow.sheet}
    </>
  );
}
