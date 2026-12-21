import { useEpisodeWatches, useSpecialEpisodeWatches } from '@plot/core/useEpisodeWatches.js';
import { EPISODE_SEARCH_LIMIT, useEpisodeSearch } from '@plot/core/episodeSearch.js';
import SearchField from './SearchField.jsx';
import EmptyState from './EmptyState.jsx';
import { displayPosterPath } from '@plot/core/artwork.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import CustomizeArtwork from './ArtworkSheet.jsx';
import ParentalGuide from './ParentalGuide.jsx';
import PrivateNote from './PrivateNote.jsx';
import { customListCreationError, isCustomListLimitError } from '@plot/core/customListCreation.js';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useApp } from '../hooks/useApp.js';
import { countdownChip, formatDate } from '../utils/countdown.js';
import { backdropUrl, logoUrl, posterUrl } from '../utils/images.js';
import { tmdb, getTmdbRegion } from '@plot/core/tmdb.js';
import { findDuplicateCustomList } from '@plot/core/customLists.js';
import { recommendationsFromDetails } from '@plot/core/media.js';
import { useHistory } from '../hooks/useHistory.js';
import { localDateStr } from '../utils/date.js';
import { getEpisodeGuideState } from '../utils/episodeProgress.js';
import { markMediaAsWatched, moveSavedShowToWatching } from '../utils/mediaStatus.js';
import { resolveMediaPanelEscapeAction } from '../utils/mediaPanel.js';
import { nextSheetSnap } from '../utils/mobileSheets.js';
import { pickBestTvmazeShowMatch } from '../utils/tvmaze.js';
import { favoriteWords } from '../utils/spelling.js';
import { BROWSE_ENABLED, CUSTOM_LOOKS_ENABLED, FAVOURITES_ENABLED, PERSON_ALERTS_ENABLED, TALENT_PAGES_ENABLED, TOP_FIVE_ENABLED } from '@plot/core/features.js';
import { STAR_COUNT } from '../utils/ratings.js';
import { useShareTitle } from '../hooks/useShareTitle.js';
import { track, EVENTS, captureException } from '../lib/analytics.js';
import { TalentWork } from './TalentCredits.jsx';
import TalentPanelView from './TalentPanelView.jsx';
import { BROWSE } from '@plot/core/copy/browse.js';
import { browseTapProps, collapseKeywords, genreBrowseParams, keywordBrowseParams, topKeywords } from '@plot/core/browse.js';
import CollectionCard from './CollectionCard.jsx';
import { creditMeta, creditTitle, mediaType } from '../utils/talentCredits.js';
import { canCreateCustomList } from '@plot/core/premium.js';
import UpgradeSheet from './UpgradeSheet.jsx';
import { SeasonReadyAlert } from './PremiumAlertButtons.jsx';
import EpisodeAlertsCard from './EpisodeAlertsCard.jsx';
import StreamingAlertsCard from './StreamingAlertsCard.jsx';
import StreamingArrivalAsk from './StreamingArrivalAsk.jsx';
import { showStreamingArrivalAsk } from '@plot/core/useStreamingAlerts.js';
import { CastFollowCard, CrewFollowRow, PersonFollow } from './PeopleFollow.jsx';
import { useFollowPerson } from '../hooks/useFollowPerson.jsx';
import { PEOPLE } from '@plot/core/copy/people.js';
import { CUSTOM_LISTS } from '@plot/core/copy/customLists.js';
import { TOP_LIST_SIZE } from '@plot/core/listCollections.js';
import { buildWatchLink } from '@plot/core/watchLinks.js';
import {
  getLastSeasonNumber,
  getSeasonToggleProgress,
  getSeasonWatchState,
  guideSeasonSelection,
  guideSeasons,
  isSeriesComplete,
} from '@plot/core/watchingProgress.js';
import { fallbackEpisodeRuntime, showTimeLeft, timeLeftCaption } from '@plot/core/timeLeft.js';
import { formatOfferPrice, offersFromTmdb, networksFromDetails, regionDisplayName } from '@plot/core/availability.js';
import { signupLinkFor, signupLinkClickProps } from '@plot/core/signupLinks.js';
import ConfirmModal from './ConfirmModal.jsx';
import { fetchCriticScore, reportAwardsShown, pickAudienceQuote, getConsensusLine, audienceScoreFromDetails } from '@plot/core/reviews.js';
import LoadingSpinner from './LoadingSpinner.jsx';
import ResponsiveDialog from './ResponsiveDialog.jsx';
import EpisodeRatingsEntry from './EpisodeRatingsSheet.jsx';
import PlotLoader from '@plot/ui/PlotLoader.jsx';
import Spinner from './Spinner.jsx';
import StarIcon from './StarIcon.jsx';
import KebabMenu from './KebabMenu.jsx';
import TitleFootBar from './TitleFootBar.jsx';
import { COMMON } from '../copy/common.js';
import { MEDIA } from '../copy/media.js';
import { MEDIA_PANEL } from '../copy/mediaPanel.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { SHOW_SHARED_LISTS } from '../launchFeatures.js';
import { isSharedList } from '@plot/core/sharedLists.js';
import { MemberStack } from './CollaborativeListParts.jsx';
import { clearUndo } from '@plot/core/undo.js';
import Icon from './Icon.jsx';
import { Tag } from './Chip.jsx';

/* ── Close icon ── */
function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2.5">
      <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
    </svg>
  );
}

/* ── Back icon ── */
function BackIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6"/>
    </svg>
  );
}

/* ── Action-cluster icons (1.25rem tray glyphs + Save affordance) ── */
function ShareIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
    </svg>
  );
}
function CheckIcon({ size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12"/>
    </svg>
  );
}
function ChevronIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6"/>
    </svg>
  );
}
function LockIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>
    </svg>
  );
}
function StatusIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>
    </svg>
  );
}
function ListIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="14" y2="18"/>
      <line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
    </svg>
  );
}

/* ── Format a local time string from an ISO airstamp ── */
function fmtAirstamp(airstamp, timezone) {
  if (!airstamp) return '';
  const d = new Date(airstamp);
  if (isNaN(d)) return '';
  const opts = { hour: 'numeric', minute: '2-digit', hour12: true };
  if (timezone) opts.timeZone = timezone;
  return d.toLocaleTimeString('en', opts).toLowerCase();
}

/* ── Check icon (circle with tick) ── */
function CheckCircleIcon({ filled }) {
  return filled ? (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" fill="currentColor" stroke="currentColor" strokeWidth="1.5"/>
      <polyline points="9 12 11 14 15 10" stroke="white" strokeWidth="2" fill="none"/>
    </svg>
  ) : (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/>
    </svg>
  );
}

/* ── Up next: the mid-watch summary for a series ──
   A series you are part-way through is asking one question — what do I watch
   now — and the panel used to answer it only if you scrolled to the episode
   guide and counted. This says it at the top: the episode the pointer is on,
   where it plays, and the two things you might do about it.

   It reads the same pointer the guide does and advances it through the same
   `markEpisodeWatched`, so the card and the list can't disagree. ── */
function UpNextCard({ tvId, details, progress, whereToWatch, onSeriesFinished }) {
  const { watching } = useApp();
  const [episodes, setEpisodes] = useState([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const season = progress?.current_season || 0;
  const episodeNumber = progress?.current_episode || 0;

  useEffect(() => {
    if (!season) return;
    let cancelled = false;
    tmdb.getSeason(tvId, season).then(data => {
      if (!cancelled) setEpisodes(data?.episodes || []);
    });
    return () => { cancelled = true; };
  }, [tvId, season]);

  const episode = episodes.find(e => e.episode_number === episodeNumber);
  if (!season || !episodeNumber) return null;

  const watchedInSeason = Math.max(0, episodeNumber - 1);
  const seasonTotal = episodes.length;
  const offer = whereToWatch.streaming[0] || whereToWatch.rentBuy[0] || null;
  const still = episode?.still_path ? backdropUrl(episode.still_path, 'w300') : null;
  const episodeMinutes = episode?.runtime > 0 ? episode.runtime : fallbackEpisodeRuntime(details);
  const runtime = episodeMinutes ? MEDIA_PANEL.episodeRuntime(episodeMinutes) : '';
  const where = [offer?.providerName, runtime].filter(Boolean).join(' · ');
  const leftCaption = timeLeftCaption(showTimeLeft({
    details,
    season,
    episode: episodeNumber,
    knownEpisodes: episodes.map(item => ({ ...item, season_number: season })),
  }));

  const markWatched = async () => {
    if (pending) return;
    setPending(true);
    setError('');
    const result = await watching.markEpisodeWatched(tvId, { undo: true });
    if (!result?.ok) {
      setError(result?.error || MEDIA_PANEL.couldNotUpdateWatchStatus);
    } else if (isSeriesComplete({
      lastSeason: getLastSeasonNumber(details),
      nextSeason: result.data?.current_season,
      status: details?.status,
    })) {
      track(EVENTS.SERIES_COMPLETED, { tmdb_id: tvId, seasons: getLastSeasonNumber(details) });
      // Undoing only the tick would leave the completion behind.
      clearUndo();
      const finished = await onSeriesFinished?.();
      if (finished && !finished.ok) setError(finished.error || MEDIA_PANEL.couldNotUpdateWatchStatus);
    }
    setPending(false);
  };

  return (
    <section className="panel-card panel-upnext">
      <h3 className="panel-card-title panel-upnext-title">{MEDIA_PANEL.upNext}</h3>
      <div className="panel-upnext-row">
        <div className="panel-upnext-still">
          {still && <img src={still} alt="" />}
        </div>
        <div className="panel-upnext-copy">
          <div className="panel-upnext-kicker">{MEDIA_PANEL.seasonEpisode(season, episodeNumber)}</div>
          <div className="panel-upnext-name">{episode?.name || MEDIA_PANEL.seasonEpisode(season, episodeNumber)}</div>
          {where && <div className="panel-upnext-where">{where}</div>}
        </div>
        <div className="panel-upnext-actions">
          <button className="panel-pill panel-pill--primary" onClick={markWatched} disabled={pending}>
            <CheckIcon />
            <span className="panel-pill-label">{pending ? MEDIA_PANEL.updating : MEDIA.markWatched}</span>
          </button>
        </div>
      </div>
      {seasonTotal > 0 && (
        <div
          className="panel-upnext-progress"
          role="progressbar"
          aria-valuenow={watchedInSeason}
          aria-valuemin={0}
          aria-valuemax={seasonTotal}
          aria-label={MEDIA_PANEL.seasonWatchedCount(watchedInSeason, seasonTotal)}
        >
          <span style={{ width: `${Math.round((watchedInSeason / seasonTotal) * 100)}%` }} />
        </div>
      )}
      {leftCaption && <p className="panel-upnext-left">{leftCaption}</p>}
      {error && <p className="panel-upnext-error" role="alert">{error}</p>}
    </section>
  );
}

/* ── Season selector + episode list ── */
export function EpisodeGuide({ tvId, currentProgress, details, timezone, onSeriesFinished, onSeasonChange }) {
  const { watching, user, screenReadOnly } = useApp();
  const sparse = useEpisodeWatches(user?.id, tvId);
  const specials = useSpecialEpisodeWatches(user?.id, tvId);
  const episodeStates = { ...specials.states, ...sparse.states };
  const seasons = guideSeasons(details, episodeStates);
  const [selSeason, setSelSeason] = useState(currentProgress?.current_season || 1);
  const guideSeason = guideSeasonSelection(seasons, selSeason);
  useEffect(() => { onSeasonChange?.(guideSeason); }, [guideSeason, onSeasonChange]);
  // A boolean, not the season list. The episode callbacks memoize on this.
  const specialsOnly = guideSeason === 0 && !seasons.some(season => Number(season?.season_number) === Number(selSeason));
  const [episodes,  setEpisodes]  = useState([]);
  // The season `episodes` belongs to. A jump from search must wait for this
  // to match, or it targets the same episode number in the old season.
  const [episodesSeason, setEpisodesSeason] = useState(null);
  const [epLoading, setEpLoading] = useState(false);
  const [epError,   setEpError]   = useState(false);
  const progressBlocked = sparse.loading || sparse.refreshing || sparse.error || specials.loading || specials.refreshing || specials.error || epLoading || epError;
  const [checkingEp, setCheckingEp] = useState(null); // ep number being toggled
  const [episodeActionError, setEpisodeActionError] = useState('');
  const [seasonPending, setSeasonPending] = useState(false);
  const [seasonMenuOpen, setSeasonMenuOpen] = useState(false);
  const checkingEpRef = useRef(false); // sync guard to prevent double-tap race

  // Track whether user manually changed season (to suppress auto-follow)
  const userChangedSeason = useRef(false);

  // TVMaze air times keyed by "season-episode"
  const [tvmazeTimes, setTvmazeTimes] = useState({});

  // Title search across every season (issue 1445). Opening a result switches to
  // its season and points at the row, where ticking and rating already work.
  const [episodeQuery, setEpisodeQuery] = useState('');
  const [foundEp, setFoundEp] = useState(null); // { season, episode }
  const listRef = useRef(null);
  const search = useEpisodeSearch({
    tvId,
    seasonNumbers: seasons.map(s => Number(s.season_number)),
    query: episodeQuery,
    progress: {
      currentSeason: currentProgress?.current_season || 0,
      currentEpisode: currentProgress?.current_episode || 0,
      episodeStates,
    },
  });
  const openSearchResult = (result, position) => {
    search.reportOpened(result, position);
    userChangedSeason.current = true;
    setSelSeason(result.season_number);
    setSeasonMenuOpen(false);
    setEpisodeQuery('');
    setFoundEp({ season: result.season_number, episode: result.episode_number });
  };
  const foundHere = foundEp && foundEp.season === guideSeason && episodesSeason === guideSeason && !epLoading ? foundEp.episode : null;
  useEffect(() => {
    if (foundHere == null) return undefined;
    const row = listRef.current?.querySelector(`[data-episode="${foundHere}"]`);
    if (!row) return undefined;
    row.scrollIntoView?.({ block: 'center' });
    const timer = setTimeout(() => setFoundEp(null), 2400);
    return () => clearTimeout(timer);
  }, [foundHere]);

  // Auto-follow to new season when progress advances (e.g. after checking last ep)
  useEffect(() => {
    if (!userChangedSeason.current && currentProgress?.current_season) {
      setSelSeason(currentProgress.current_season);
    }
  }, [currentProgress?.current_season]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- episode fetch toggles local loading/error state
    setEpLoading(true);
    setEpError(false);
    setEpisodeActionError('');
    let cancelled = false;
    tmdb.getSeason(tvId, guideSeason).then(data => {
      if (cancelled) return;
      if (data?.episodes?.length) {
        setEpisodes(data.episodes);
      } else {
        setEpisodes([]);
        setEpError(!data);
      }
      setEpisodesSeason(guideSeason);
      setEpLoading(false);
    }).catch(() => {
      if (cancelled) return;
      setEpisodes([]);
      setEpisodesSeason(guideSeason);
      setEpError(true);
      setEpLoading(false);
    });
    return () => { cancelled = true; };
  }, [tvId, guideSeason]);

  // Fetch episode air times from TVMaze (has airstamp even for streaming shows)
  useEffect(() => {
    const name = details?.name;
    if (!name) return;
    let cancelled = false;
    (async () => {
      try {
        const searchRes = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(name)}`);
        if (!searchRes.ok || cancelled) return;
        const results = await searchRes.json();
        if (!Array.isArray(results) || cancelled) return;

        const { match, reason } = pickBestTvmazeShowMatch(results, details);
        if (!match?.id || cancelled) {
          if (import.meta.env.DEV && reason === 'ambiguous-match') {
            console.debug('[MediaPanel] Skipping ambiguous TVMaze match for', name, details?.first_air_date);
          }
          return;
        }

        const epRes = await fetch(`https://api.tvmaze.com/shows/${match.id}/episodes`);
        if (!epRes.ok || cancelled) return;
        const eps = await epRes.json();
        if (!Array.isArray(eps) || cancelled) return;

        const map = {};
        for (const ep of eps) {
          const stamp = ep.airstamp ?? null;
          if (stamp) map[`${ep.season}-${ep.number}`] = stamp;
        }
        setTvmazeTimes(map);
      } catch { /* silent — times are best-effort */ }
    })();
    return () => { cancelled = true; };
  }, [details]);

  /* ── Determine per-episode watched state ── */
  const currentSeason = currentProgress?.current_season || 0;
  const currentEp     = currentProgress?.current_episode || 0;

  /* ── Finish the series when progress rolls past its final season ──
     Watching the last episode of an ended show's last season is the show
     finishing, so it should stop being "currently watching" and land in your
     history. Without this the pointer parks on a season that will never air
     and the show sits in the watching list forever. Shows still in production
     are left alone: passing their latest season means up to date, not done. */
  const lastSeason = getLastSeasonNumber(details);

  const finishSeriesIfComplete = useCallback(async (nextSeason) => {
    if (!isSeriesComplete({ lastSeason, nextSeason, status: details?.status })) return;
    // The tick that got here offered an undo; reversing only it would leave
    // the completion (history row, stopped watching) behind.
    clearUndo();
    // Finishing a show is the end of the engagement arc worth naming, and it's
    // only knowable here — core sees pointer moves, not the last season.
    track(EVENTS.SERIES_COMPLETED, { tmdb_id: tvId, seasons: lastSeason });
    const result = await onSeriesFinished?.();
    if (result && !result.ok) {
      setEpisodeActionError(result.error || MEDIA_PANEL.couldNotUpdateWatchStatus);
    }
  }, [details?.status, lastSeason, onSeriesFinished, tvId]);

  /* ── Toggle an episode's watched state ── */
  const handleCheckEp = useCallback(async (ep, watched) => {
    if ((!currentProgress && !sparse.hasEpisodes) || progressBlocked || seasonPending || checkingEpRef.current) return;
    checkingEpRef.current = true;
    setCheckingEp(ep.episode_number);
    setEpisodeActionError('');
    const season = specialsOnly ? 0 : selSeason;

    // A special never moves the series pointer, so it stays out of completion.
    if (season === 0) {
      const ok = specials.delegates
        ? await sparse.setWatched(0, [ep.episode_number], !watched)
        : await specials.setWatched([ep.episode_number], !watched);
      if (!ok) setEpisodeActionError(MEDIA_PANEL.couldNotUpdateWatchStatus);
      checkingEpRef.current = false;
      setCheckingEp(null);
      return;
    }

    if (sparse.hasEpisodes) {
      const ok = await sparse.setWatched(season, [ep.episode_number], !watched);
      if (!ok) setEpisodeActionError(MEDIA_PANEL.couldNotUpdateWatchStatus);
      checkingEpRef.current = false;
      setCheckingEp(null);
      return;
    }

    if (!watched) {
      // Mark watched: advance progress past this episode
      if (season === currentSeason && ep.episode_number === currentEp) {
        const result = await watching.markEpisodeWatched(tvId, { undo: true });
        if (!result?.ok) {
          setEpisodeActionError(result?.error || 'Could not update this episode right now. Please try again.');
        } else {
          // markEpisodeWatched handles season rollover internally, so the row
          // it returns is the only reliable read of where the pointer landed.
          await finishSeriesIfComplete(result.data?.current_season);
        }
      } else if (ep.episode_number < episodes.length) {
        await watching.setProgress(tvId, season, ep.episode_number + 1, { undo: true });
      } else {
        // Last episode of season → advance to next season
        const nextSeason = season + 1;
        await watching.setProgress(tvId, nextSeason, 1, { undo: true });
        userChangedSeason.current = false; // allow auto-follow to next season
        await finishSeriesIfComplete(nextSeason);
      }
    } else {
      // Unmark: pull progress back to this episode
      await watching.setProgress(tvId, season, ep.episode_number, { undo: true });
    }

    checkingEpRef.current = false;
    setCheckingEp(null);
  }, [currentEp, currentProgress, currentSeason, watching, tvId, selSeason, specialsOnly, episodes.length, finishSeriesIfComplete, sparse, specials, progressBlocked, seasonPending]);

  /* ── Mark / unmark the whole selected season ── */
  const seasonComplete = getSeasonWatchState({
    currentEpisode: currentEp,
    currentSeason,
    episodeCount: episodes.length,
    episodeNumbers: episodes.map(ep => ep.episode_number),
    episodeStates,
    selectedSeason: guideSeason,
  }).isComplete;

  const handleToggleSeason = async () => {
    if ((!currentProgress && !sparse.hasEpisodes) || progressBlocked || seasonPending || checkingEpRef.current) return;
    if (guideSeason === 0) {
      checkingEpRef.current = true;
      setSeasonPending(true);
      setEpisodeActionError('');
      const numbers = episodes.map(ep => ep.episode_number);
      const ok = specials.delegates
        ? await sparse.setWatched(0, numbers, !seasonComplete)
        : await specials.setWatched(numbers, !seasonComplete);
      if (!ok) setEpisodeActionError(MEDIA_PANEL.couldNotUpdateSeason);
      checkingEpRef.current = false;
      setSeasonPending(false);
      return;
    }
    if (sparse.hasEpisodes) {
      checkingEpRef.current = true;
      setSeasonPending(true);
      setEpisodeActionError('');
      const ok = await sparse.setWatched(guideSeason, episodes.map(ep => ep.episode_number), !seasonComplete);
      if (!ok) setEpisodeActionError(MEDIA_PANEL.couldNotUpdateSeason);
      checkingEpRef.current = false;
      setSeasonPending(false);
      return;
    }
    const target = getSeasonToggleProgress({
      isComplete: seasonComplete,
      selectedSeason: guideSeason,
    });
    if (!target.ok) {
      setEpisodeActionError(target.error);
      return;
    }

    setSeasonPending(true);
    setEpisodeActionError('');
    // Marking rolls progress into the NEXT season, which would trip the
    // auto-follow effect and swap the list out from under the button that was
    // just pressed. Pin the selection so the season you acted on stays on
    // screen and visibly flips to fully watched.
    userChangedSeason.current = true;
    const result = await watching.setProgress(tvId, target.nextSeason, target.nextEpisode, { reason: 'season', undo: true });
    if (!result?.ok) {
      setEpisodeActionError(MEDIA_PANEL.couldNotUpdateSeason);
    } else if (!seasonComplete) {
      await finishSeriesIfComplete(target.nextSeason);
    }
    setSeasonPending(false);
  };

  // No ticks when movies and TV are read-only on their free plan: ticking and
  // unticking both rewrite progress, which the database refuses. What they
  // watched still shows.
  const isTracking = (!!currentProgress || sparse.hasEpisodes) && !screenReadOnly;

  return (
    <div>
      <EpisodeRatingsEntry tvId={tvId} details={details} />
      {seasons.length > 1 && (
        <SearchField
          className="hist-search ep-search"
          value={episodeQuery}
          onChange={setEpisodeQuery}
          onKeyDown={e => { if (e.key === 'Escape' && episodeQuery) { e.stopPropagation(); setEpisodeQuery(''); } }}
          placeholder={MEDIA_PANEL.searchEpisodesPlaceholder}
          ariaLabel={MEDIA_PANEL.searchEpisodesLabel}
        />
      )}
      {search.active ? (
        <EpisodeSearchResults search={search} onOpen={openSearchResult} />
      ) : (<>
      {/* Season picker and the season-level action share one line: the season
          as a pill you open, the bulk action as plain text on the right. The
          chip-per-season strip it replaces grew a row for every season. */}
      <div className="season-row">
        {seasons.length > 1 ? (
          <div className="season-picker" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setSeasonMenuOpen(false); }}>
            <button
              type="button"
              className="panel-pill season-pill"
              onClick={() => setSeasonMenuOpen(v => !v)}
              aria-haspopup="menu"
              aria-expanded={seasonMenuOpen}
            >
              {MEDIA_PANEL.seasonListLabel(guideSeason)}
              <ChevronIcon size={13} />
            </button>
            {seasonMenuOpen && (
              <div className="panel-status-menu season-menu" role="menu" aria-label={MEDIA_PANEL.chooseSeason}>
                {seasons.map(s => (
                  <button
                    key={s.season_number}
                    role="menuitem"
                    className={`panel-status-option${s.season_number === guideSeason ? ' panel-status-option--current' : ''}`}
                    onClick={() => {
                      userChangedSeason.current = true;
                      setSelSeason(s.season_number);
                      setSeasonMenuOpen(false);
                    }}
                  >
                    {MEDIA_PANEL.seasonListLabel(s.season_number)}
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <span className="panel-pill season-pill season-pill--static">{MEDIA_PANEL.seasonListLabel(guideSeason)}</span>
        )}

        {isTracking && episodes.length > 0 && (
          <button
            type="button"
            className="season-bulk-link"
            onClick={handleToggleSeason}
            disabled={seasonPending || progressBlocked || checkingEp !== null}
          >
            {seasonPending
              ? MEDIA_PANEL.updating
              : seasonComplete
                ? (guideSeason === 0 ? MEDIA_PANEL.unmarkSpecialsWatched : MEDIA_PANEL.unmarkSeasonWatched)
                : (guideSeason === 0 ? MEDIA_PANEL.markSpecialsWatched : MEDIA_PANEL.markSeasonWatched)}
          </button>
        )}
      </div>

      {sparse.hasEpisodes && <p className="season-bulk-count">{MEDIA_PANEL.sparseEpisodeProgress}</p>}
      {(sparse.error || specials.error) && (
        <div role="alert">
          <p>{MEDIA_PANEL.episodeProgressLoadError}</p>
          <button className="season-bulk-btn" onClick={() => { sparse.reload(); specials.reload(); }}>{MEDIA_PANEL.retryEpisodeProgress}</button>
        </div>
      )}
      {episodeActionError && (
        <div style={{
          marginBottom: '0.85rem',
          padding: '0.7rem 0.85rem',
          borderRadius: '0.85rem',
          border: '1px solid var(--danger-border)',
          background: 'var(--danger-dim)',
          color: 'var(--danger)',
          fontSize: '0.78rem',
          lineHeight: 1.45,
        }}>
          {episodeActionError}
        </div>
      )}

      {epLoading || sparse.loading || specials.loading ? (
        <LoadingSpinner />
      ) : episodes.length === 0 ? (
        <div style={{ padding: '1rem 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          {epError ? MEDIA_PANEL.episodesLoadError : MEDIA_PANEL.noEpisodesAvailable}
        </div>
      ) : (
        <div className="episode-list" ref={listRef}>
          {episodes.map(ep => {
            const { isActive, isCurrent, isWatched: watched } = getEpisodeGuideState({
              currentEpisode: currentEp,
              currentSeason,
              episodeNumber: ep.episode_number,
              selectedSeason: guideSeason,
              episodeStates,
            });
            const chip       = ep.air_date ? countdownChip(ep.air_date) : null;
            const isUpcoming = chip?.upcoming;
            const airstamp   = isUpcoming ? tvmazeTimes[`${guideSeason}-${ep.episode_number}`] : null;
            const airTime    = airstamp ? fmtAirstamp(airstamp, timezone) : null;
            const isChecking = checkingEp === ep.episode_number;

            return (
              <div
                key={ep.episode_number}
                data-episode={ep.episode_number}
                className={`ep-row${watched ? ' watched' : ''}${isCurrent ? ' ep-current' : ''}${foundHere === ep.episode_number ? ' ep-found' : ''}`}
                onClick={isTracking && !progressBlocked && !seasonPending && !isChecking ? () => handleCheckEp(ep, watched) : undefined}
              >
                <span className="ep-num">E{String(ep.episode_number).padStart(2,'0')}</span>
                <div className="ep-info">
                  <div className="ep-title">{ep.name || `Episode ${ep.episode_number}`}</div>
                  {ep.air_date && (
                    <div className="ep-air">
                      {formatDate(ep.air_date)}
                      {isUpcoming && airTime && (
                        <span style={{ color: 'var(--text-muted)', marginLeft: '0.3rem' }}>· {airTime}</span>
                      )}
                      {isUpcoming && (
                        <Tag tone={chip.tone} label={chip.label} className="ep-air-tag" />
                      )}
                    </div>
                  )}
                </div>

                {/* Check button — only shown when tracking progress */}
                {isTracking && (
                  isChecking ? (
                    <span className="ep-check-btn" aria-hidden="true">
                      <Spinner size={14} ariaHidden />
                    </span>
                  ) : (
                    <button
                      disabled={progressBlocked || seasonPending || checkingEp !== null}
                      className={`ep-check-btn${isActive ? ' checked' : ''}`}
                      onClick={(e) => { e.stopPropagation(); handleCheckEp(ep, watched); }}
                      aria-label={watched ? MEDIA.markUnwatched : MEDIA.markWatched}
                      title={watched ? MEDIA_PANEL.unmarkAsWatched : MEDIA_PANEL.markAsWatched}
                    >
                      <CheckCircleIcon filled={watched} />
                    </button>
                  )
                )}
              </div>
            );
          })}
        </div>
      )}
      </>)}
    </div>
  );
}

/* ── Matches from every season, shown in place of the season list ── */
function EpisodeSearchResults({ search, onOpen }) {
  const { results, loading, searchedSeasons, totalSeasons, failedSeasons } = search;
  return (
    <div className="ep-search-results">
      {loading && (
        <p className="ep-search-note" role="status">{MEDIA_PANEL.episodeSearchProgress(searchedSeasons, totalSeasons)}</p>
      )}
      {results.length > 0 ? (
        <div className="episode-list">
          {results.map((result, index) => {
            const code = MEDIA_PANEL.episodeSearchCode(result.season_number, result.episode_number);
            return (
              <button
                type="button"
                key={`${result.season_number}-${result.episode_number}`}
                className={`ep-row ep-search-row${result.isWatched ? ' watched' : ''}`}
                onClick={() => onOpen(result, index)}
                aria-label={MEDIA_PANEL.openEpisodeResult(code, result.name)}
              >
                <span className="ep-num">{code}</span>
                <span className="ep-info">
                  <span className="ep-title">{result.name}</span>
                  {result.air_date && <span className="ep-air">{formatDate(result.air_date)}</span>}
                </span>
                {result.isWatched && (
                  <span className="ep-search-watched" title={MEDIA.watched}>
                    <CheckCircleIcon filled />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      ) : !loading && (
        <p className="ep-search-note">{MEDIA_PANEL.episodeSearchNoMatches}</p>
      )}
      {results.length >= EPISODE_SEARCH_LIMIT && (
        <p className="ep-search-note">{MEDIA_PANEL.episodeSearchLimit(EPISODE_SEARCH_LIMIT)}</p>
      )}
      {!loading && failedSeasons > 0 && (
        <p className="ep-search-note">{MEDIA_PANEL.episodeSearchSomeFailed}</p>
      )}
    </div>
  );
}

/* ═══════════════════════════════════════
   MediaPanel
═══════════════════════════════════════ */
/* ── Heart icon ── */
function HeartIcon({ filled, size = 15 }) {
  const path = "M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z";
  return (
    <svg viewBox="0 0 24 24" width={size} height={size}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <path d={path}/>
    </svg>
  );
}
function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
      <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
    </svg>
  );
}
function PlaySmallIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="5,3 19,12 5,21"/>
    </svg>
  );
}
function StopSmallIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="4" width="16" height="16" rx="2"/>
    </svg>
  );
}

/* ── Where-to-watch provider chip ── */
// Clickable only for a verified provider offer or the region-specific title page.
// A subscription service the viewer has not picked, with an affiliate program
// (core/signupLinks.js), opens the sign-up pop-up instead.
function ProviderChip({ provider, tmdbId, mediaType, region, justwatchLink, signupLink, onSignup }) {
  const link = buildWatchLink({
    providerUrl: provider.providerUrl,
    justwatchLink,
  });
  const className = `provider-chip${provider.offerType === 'Rent' || provider.offerType === 'Buy' ? ' provider-chip--rentbuy' : ''}${link ? ' provider-chip--link' : ''}`;
  const price = formatOfferPrice(provider.price, provider.currency);
  const inner = (
    <>
      {provider.logoPath && (
        <img src={provider.logoPath.startsWith('http') ? provider.logoPath : logoUrl(provider.logoPath, 'w45')} alt={provider.providerName} />
      )}
      <span>{provider.providerName}</span>
      <span className="provider-chip-offer">{price || provider.offerType}</span>
    </>
  );
  if (signupLink) {
    return (
      <button type="button" className={`${className} provider-chip--link`} onClick={() => onSignup({ link: signupLink, offer: provider })}>
        {inner}
      </button>
    );
  }
  if (!link) return <div className={className}>{inner}</div>;
  return (
    <a
      className={className}
      href={link.url}
      target="_blank"
      rel={link.kind === 'provider' ? 'noopener nofollow sponsored' : 'noopener'}
      onClick={() => {
        track(EVENTS.WATCH_LINK_CLICKED, {
          provider_id: provider.providerId,
          provider_name: provider.providerName,
          tmdb_id: tmdbId,
          media_type: mediaType,
          monetization: provider.offerType.toLowerCase().replaceAll(' ', '_'),
          link_kind: link.kind,
          region,
        });
      }}
    >
      {inner}
    </a>
  );
}

/* ── Full-width pill button, styled like ConfirmModal's dialog buttons ── */
function pillButtonStyle(variant) {
  return {
    width: '100%',
    padding: '0.7rem 1.1rem',
    borderRadius: '9999px',
    border: 'none',
    fontSize: '0.85rem',
    fontWeight: variant === 'solid' ? 600 : 500,
    fontFamily: 'var(--font-sans)',
    cursor: 'pointer',
    transition: 'opacity 0.15s',
    background: variant === 'solid' ? 'var(--accent)' : 'var(--surface-raised)',
    color: variant === 'solid' ? '#fff' : 'var(--text-primary)',
  };
}

/* ── Add to custom list sheet ── */
function AddToCustomListSheet({ details, itemId, itemType, onClose }) {
  const { customLists, topLists, profile, user } = useApp();
  const art = useUserArtwork();
  const { lists, ownedCount, createList, addItem, removeItem, isInList } = customLists;
  // A movie and a show can share a TMDB number: membership is (type, number).
  const listRef = { media_type: itemType, title: details?.title || details?.name };
  const [creatingName, setCreatingName] = useState('');
  const [showCreate,   setShowCreate]   = useState(false);
  const [createError,  setCreateError]  = useState('');
  const [isCreating,   setIsCreating]   = useState(false);
  const [showUpgrade,  setShowUpgrade]  = useState(false);
  const [topOpen,      setTopOpen]      = useState(false);
  const [rankConflict, setRankConflict] = useState(null); // { rank, occupant }
  const [pickingMoveTo, setPickingMoveTo] = useState(false);

  const item = {
    id: itemId,
    media_type: itemType,
    title: details?.title || details?.name || '',
    poster_path: details?.poster_path || null,
  };

  const topListType = itemType === 'tv' ? 'tv' : 'movies';
  const topItems     = topLists?.lists?.[topListType] || [];
  const currentRank  = topItems.find(t => t.tmdb_id === itemId)?.rank;

  const duplicateList = findDuplicateCustomList(lists, creatingName);

  const handleCreate = async () => {
    if (!creatingName.trim() || isCreating) return;
    if (duplicateList) {
      setCreateError(`"${duplicateList.name}" already exists.`);
      return;
    }
    if (!canCreateCustomList(ownedCount ?? lists.length, profile)) {
      track(EVENTS.PREMIUM_GATE_HIT, { feature: 'custom_lists' });
      setShowUpgrade(true);
      return;
    }

    setIsCreating(true);
    setCreateError('');
    try {
      // Undo deletes the list, and the title added to it with it.
      const newList = await createList(creatingName, { undo: true });
      if (!newList) {
        setCreateError(MEDIA.couldNotCreateList);
        return;
      }

      const added = await addItem(newList.id, item);
      if (!added) {
        setCreateError('The list was created, but the title could not be added. Please try again.');
        return;
      }

      setCreatingName('');
      setShowCreate(false);
    } catch (error) {
      if (isCustomListLimitError(error)) setShowUpgrade(true);
      else setCreateError(customListCreationError(error, MEDIA.couldNotCreateList));
    } finally {
      setIsCreating(false);
    }
  };

  const leaveCreate = () => {
    if (isCreating) return;
    setShowCreate(false);
    setCreateError('');
  };

  const footer = !showCreate ? (
    <>
      <button
        type="button"
        className="add-list-new"
        onClick={() => {
          setShowCreate(true);
          setCreateError('');
        }}
      >
        <span aria-hidden="true">+</span>
        Create new list
      </button>
      <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>{COMMON.done}</button>
    </>
  ) : null;

  return (
    <ResponsiveDialog
      title={showCreate ? 'New list' : 'Add to list'}
      onClose={onClose}
      onBack={showCreate ? leaveCreate : undefined}
      contentClassName="responsive-dialog-content--flush"
      surfaceClassName="panel-list-sheet"
      footer={footer}
      zIndex={1100}
    >
      {showCreate ? (
        <form
          className="add-list-create"
          onSubmit={(event) => {
            event.preventDefault();
            handleCreate();
          }}
        >
          <label htmlFor="media-list-name">List name</label>
          <input
            id="media-list-name"
            type="text"
            placeholder="e.g. Rainy Sunday films"
            value={creatingName}
            disabled={isCreating}
            onChange={event => {
              setCreatingName(event.target.value);
              if (createError) setCreateError('');
            }}
            autoFocus
          />
          <p>You can customize the cover and list details after creating it.</p>
          {createError && <div className="add-list-error">{createError}</div>}
          {showUpgrade && <UpgradeSheet reason="lists" onClose={() => setShowUpgrade(false)} />}
          <div className="add-list-create-actions">
            <button type="button" className="btn btn-ghost btn-sm" disabled={isCreating} onClick={leaveCreate}>{COMMON.cancel}</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={!creatingName.trim() || isCreating}>
              {isCreating ? MEDIA_PANEL.creating : 'Create list'}
            </button>
          </div>
        </form>
      ) : (
        <div className="responsive-dialog-picker">
          <div className="add-list-context">
            <span className="add-list-context-poster">
              {(art.path(itemType === 'tv' ? 'tv' : 'movie', itemId, 'poster') || details?.poster_path) && <img src={posterUrl(art.path(itemType === 'tv' ? 'tv' : 'movie', itemId, 'poster') || details?.poster_path, 'w92')} alt="" />}
            </span>
            <span>
              <small>Adding</small>
              <strong>{item.title || MEDIA.unknown}</strong>
            </span>
          </div>
        {TOP_FIVE_ENABLED && !!topLists && (
          <div className={`add-list-top-five${topOpen ? ' open' : ''}`}>
            <button
              type="button"
              onClick={() => setTopOpen(o => !o)}
              aria-expanded={topOpen}
              className="add-list-top-row"
            >
              <span className="add-list-rank-mark">5</span>
              <span className="add-list-copy">
                <strong>
                  {topListType === 'tv' ? MEDIA_PANEL.topFiveTvShows : MEDIA_PANEL.topFiveMovies}
                </strong>
                <small>
                  {currentRank ? MEDIA_PANEL.currentlyRanked(currentRank) : MEDIA_PANEL.notRanked}
                </small>
              </span>
              <span className="add-list-chevron" aria-hidden="true">⌄</span>
            </button>
            {topOpen && (
              <div className="add-list-rank-grid">
                {Array.from({ length: TOP_LIST_SIZE }, (_, i) => i + 1).map(rank => {
                  const occupant = topItems.find(t => t.rank === rank);
                  const isThis = occupant?.tmdb_id === itemId;
                  return (
                    <button
                      key={rank}
                      onClick={() => {
                        if (isThis) { topLists.removeSlot(topListType, itemId); return; }
                        if (occupant) { setRankConflict({ rank, occupant }); return; }
                        topLists.setSlot(topListType, rank, item);
                      }}
                      style={{
                        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                        padding: '0.4rem 0.2rem', minHeight: 48,
                        border: `1px solid ${isThis ? 'var(--accent)' : 'var(--border)'}`,
                        borderRadius: 8,
                        background: isThis ? 'var(--accent)' : 'transparent',
                        color: isThis ? '#fff' : 'var(--text-primary)',
                        cursor: 'pointer', fontSize: '0.72rem',
                      }}
                    >
                      <span style={{ fontWeight: 600 }}>{rank}</span>
                      {occupant && !isThis && (
                        <span style={{
                          color: 'var(--text-muted)', fontSize: '0.6rem',
                          whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%',
                        }}>
                          {occupant.title}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {rankConflict && (
          <div
            onClick={() => { setRankConflict(null); setPickingMoveTo(false); }}
            style={{
              position: 'fixed', inset: 0, zIndex: 1200,
              background: 'rgba(0,0,0,0.5)',
              backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              padding: '1.5rem',
            }}
          >
            <div
              onClick={e => e.stopPropagation()}
              style={{
                width: '100%', maxWidth: 360,
                background: 'var(--surface)', border: '1px solid var(--border)',
                borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-overlay)',
                padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem',
              }}
            >
              {!pickingMoveTo ? (
                <>
                  <p style={{
                    fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 400,
                    color: 'var(--text-primary)', lineHeight: 1.3, margin: '0 0 0.25rem',
                  }}>
                    Replace "{rankConflict.occupant.title}" at #{rankConflict.rank} with "{item.title}"?
                  </p>
                  <button
                    onClick={() => {
                      topLists.setSlot(topListType, rankConflict.rank, item);
                      setRankConflict(null);
                    }}
                    style={pillButtonStyle('solid')}
                  >
                    Replace
                  </button>
                  <button onClick={() => setPickingMoveTo(true)} style={pillButtonStyle('muted')}>
                    Move "{rankConflict.occupant.title}" to another spot first
                  </button>
                  <button onClick={() => { setRankConflict(null); setPickingMoveTo(false); }} style={pillButtonStyle('muted')}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <p style={{
                    fontFamily: 'var(--font-display)', fontSize: '1.15rem', fontWeight: 400,
                    color: 'var(--text-primary)', lineHeight: 1.3, margin: '0 0 0.25rem',
                  }}>
                    Move "{rankConflict.occupant.title}" to which open spot?
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '0.4rem' }}>
                    {Array.from({ length: TOP_LIST_SIZE }, (_, i) => i + 1)
                      .filter(r => r !== rankConflict.rank && !topItems.find(t => t.rank === r))
                      .map(r => (
                        <button
                          key={r}
                          onClick={async () => {
                            await topLists.setSlot(topListType, r, rankConflict.occupant);
                            await topLists.setSlot(topListType, rankConflict.rank, item);
                            setRankConflict(null);
                            setPickingMoveTo(false);
                          }}
                          style={{
                            padding: '0.5rem 0', minHeight: 40,
                            border: '1px solid var(--border)', borderRadius: 8,
                            background: 'transparent', color: 'var(--text-primary)',
                            cursor: 'pointer', fontSize: '0.8rem', fontWeight: 600,
                          }}
                        >
                          {r}
                        </button>
                      ))}
                  </div>
                  {Array.from({ length: TOP_LIST_SIZE }, (_, i) => i + 1).filter(r => r !== rankConflict.rank && !topItems.find(t => t.rank === r)).length === 0 && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No open spots. Every other rank is taken.</div>
                  )}
                  <button onClick={() => setPickingMoveTo(false)} style={pillButtonStyle('muted')}>
                    Back
                  </button>
                </>
              )}
            </div>
          </div>
        )}
        <div className="responsive-dialog-scroll add-list-rows">
          <div className="add-list-section-label">Your lists</div>
          {lists.length === 0 && (
            <EmptyState body={CUSTOM_LISTS.emptyPrompts.lists.title} />
          )}
          {lists.map(list => {
            const checked = isInList(list.id, itemId, listRef);
            return (
              <button
                key={list.id}
                onClick={() => checked ? removeItem(list.id, itemId, { undo: true, mediaType: itemType, title: listRef.title }) : addItem(list.id, item)}
                className={`add-list-row${checked ? ' selected' : ''}`}
              >
                <span className="add-list-cover" aria-hidden="true"><i /><i /><i /></span>
                <span className="add-list-copy">
                  <strong>{list.name}</strong>
                  <small>{MEDIA.titleCount((list.items || []).length)}</small>
                </span>
                {/* Shared lists sit among yours, marked by who is on them (canvas A6). */}
                {SHOW_SHARED_LISTS && isSharedList(list, user?.id) && (
                  <MemberStack people={(list.people || []).filter(p => p.user_id !== user?.id)} />
                )}
                <span className="add-list-check">
                  {checked && <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" style={{ width: 12, height: 12 }}><polyline points="20 6 9 17 4 12"/></svg>}
                </span>
              </button>
            );
          })}
        </div>
        </div>
      )}
    </ResponsiveDialog>
  );
}

export default function MediaPanel({ itemId, itemType, initialListOpen = false, closing, onClose, onBrowse }) {
  const { watchlist, watching, user, profile, favorites, customLists, openPanel, screenReadOnly } = useApp();
  const art = useUserArtwork();
  const followPerson = useFollowPerson();
  const [talentId, setTalentId] = useState(null);
  const [talentPerson, setTalentPerson] = useState(null);
  const [talentCredits, setTalentCredits] = useState(null);
  const [talentError, setTalentError] = useState(false);

  // Breadcrumb trail of every view left behind while clicking through
  // title → cast → title → cast, so "back" always has somewhere to go.
  // Each entry is a full snapshot of what was on screen before that step.
  const [navStack, setNavStack] = useState([]);
  const skipNextResetRef = useRef(false);

  const goToTalent = (personId) => {
    setNavStack(stack => [...stack, { itemId, itemType, talentId }]);
    setTalentId(personId);
  };

  const goToTitle = (id, type, source) => {
    setNavStack(stack => [...stack, { itemId, itemType, talentId }]);
    skipNextResetRef.current = true;
    setTalentId(null);
    openPanel(id, type, source);
  };

  const goBack = () => {
    if (!navStack.length) return;
    const prev = navStack[navStack.length - 1];
    setNavStack(navStack.slice(0, -1));
    if (prev.itemId !== itemId || prev.itemType !== itemType) {
      skipNextResetRef.current = true;
      openPanel(prev.itemId, prev.itemType, 'panel_back');
    }
    setTalentId(prev.talentId);
  };

  // A title opened from *outside* this panel's own click-through chain (e.g. a
  // rail elsewhere in the app while this panel is still open) is a fresh start,
  // not a step in the trail — clear the trail and any cast member being viewed.
  useEffect(() => {
    if (skipNextResetRef.current) {
      skipNextResetRef.current = false;
      return;
    }
    setNavStack([]);
    setTalentId(null);
  }, [itemId]);

  useEffect(() => {
    if (!talentId) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clear stale profile/credits before fetching the newly-selected cast member
    setTalentPerson(null);
    setTalentCredits(null);
    setTalentError(false);
    Promise.all([tmdb.getPersonDetails(talentId), tmdb.getPersonCredits(talentId)]).then(([person, work]) => {
      if (cancelled) return;
      if (!person || !work) { setTalentError(true); return; }
      setTalentPerson(person);
      setTalentCredits(work);
    }).catch(() => { if (!cancelled) setTalentError(true); });
    return () => { cancelled = true; };
  }, [talentId]);
  const timezone = profile?.timezone || null;
  const history = useHistory(user?.id);
  const { shareTitle, copied: shareCopied } = useShareTitle();

  const [details,      setDetails]      = useState(null);
  // Which title has its keywords expanded, so opening another title starts collapsed.
  const [keywordsOpenFor, setKeywordsOpenFor] = useState(null);
  const titleKey = `${itemType}:${itemId}`;
  const keywordsOpen = keywordsOpenFor === titleKey;
  const [whereToWatch, setWhereToWatch] = useState({ streaming: [], rentBuy: [], inCinemas: false, justwatchLink: null, region: null });
  const [loading,      setLoading]      = useState(true);
  const [detailsError, setDetailsError] = useState(false);
  const [criticScore,    setCriticScore]    = useState(null);
  const [audienceQuote,  setAudienceQuote]  = useState(null);

  const [showListSheet,     setShowListSheet]     = useState(initialListOpen);
  const [showStatusDropdown, setShowStatusDropdown] = useState(false);
  // Where to watch opens closed. Its logos answer the question when there are
  // any. A film with no offer in this region opens, so the streaming prompt
  // is on screen. The foot bar owns its own open state, inside TitleFootBar.
  const [watchOpen, setWatchOpen] = useState(false);
  const [statusActionPending, setStatusActionPending] = useState('');
  const [statusActionError, setStatusActionError] = useState('');
  // True while a watched / watching change started from the foot bar is in flight.
  const [footBusy, setFootBusy] = useState(false);
  const [pickedSeason, setPickedSeason] = useState(null);
  const [seasonItemId, setSeasonItemId] = useState(itemId);
  if (seasonItemId !== itemId) {
    setSeasonItemId(itemId);
    setPickedSeason(null);
  }

  const isMovie    = itemType === 'movie';
  const inList     = watchlist.isInList(itemId, { media_type: itemType, title: details?.title || details?.name });
  const isWatching = !isMovie && watching.isWatching(itemId);
  const progress   = watching.getProgress(itemId, itemType);
  const watched    = history.isWatched(itemId, itemType);
  const isFav        = favorites.isFavorite(itemId, { media_type: itemType, title: details?.title || details?.name });
  const fw           = favoriteWords(profile?.region);
  const isInAnyList  = customLists?.lists?.some(list => customLists.isInList(list.id, itemId, { media_type: itemType, title: details?.title || details?.name })) ?? false;
  const watchedEntry = history.entries.find(e => e.tmdb_id === Number(itemId) && e.media_type === itemType);
  // Date watched defaults to the date this title was added to Saved (not
  // today) — most titles are watched a while after being saved, and that's a
  // more honest default than "just now". Falls back to today if it was never
  // saved before being marked watched.
  const watchlistEntry   = watchlist.items?.find(i => i.tmdb_id === Number(itemId));
  const defaultWatchedAt = watchlistEntry?.created_at ? watchlistEntry.created_at.slice(0, 10) : localDateStr();
  const savedRating    = watchedEntry?.rating || 0;
  const savedReview    = watchedEntry?.note || '';
  const savedDnf       = !!watchedEntry?.dnf;
  // watched_at is timestamptz, so Postgres hands back "2026-06-10T00:00:00+00:00".
  // <input type="date"> only accepts yyyy-mm-dd and renders blank for anything
  // else, so it has to be sliced before it reaches the field.
  const savedWatchedAt = watchedEntry?.watched_at ? watchedEntry.watched_at.slice(0, 10) : defaultWatchedAt;
  const hasWatchedEntry = !!watchedEntry;

  /* TitleReview owns the form and its draft state; the panel keeps only the two
     write paths, because they are the part that has to go through `history`.
     Both resolve to a truthy row on success, which is what the child checks. */
  const saveReview = async ({ rating, note, dnf, watchedAt }) => {
    const written = hasWatchedEntry
      ? await history.updateEntry(itemId, {
          rating, note, dnf,
          watched_at: watchedAt || defaultWatchedAt,
        }, itemType)
      : await history.logWatched(
          { ...details, id: itemId, media_type: itemType },
          { rating, note, dnf, watchedAt: watchedAt || defaultWatchedAt },
        );
    return !!written;
  };

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key !== 'Escape') return;

      const action = resolveMediaPanelEscapeAction({ closing, showListSheet });
      if (!action) return;

      event.preventDefault();
      if (action === 'close-list-sheet') {
        setShowListSheet(false);
        return;
      }

      if (navStack.length) {
        goBack();
        return;
      }

      onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [closing, onClose, showListSheet, navStack]); // eslint-disable-line react-hooks/exhaustive-deps -- goBack is a stable closure over local state, re-declaring it every render would thrash this listener

  // Mobile title details open at two-thirds height, can expand to full height,
  // then collapse or dismiss in order. Pointer motion writes straight to the
  // panel transform so a finger drag never waits on a React render.
  const [sheetSnap, setSheetSnap] = useState('collapsed');
  const panelRef = useRef(null);
  const dragStateRef = useRef({ active: false, startY: 0, startTime: 0, snap: 'collapsed' });

  useEffect(() => { setSheetSnap('collapsed'); }, [itemId]); // eslint-disable-line react-hooks/set-state-in-effect -- each newly opened title starts at the preview snap
  const isBottomSheet = () =>
    typeof window !== 'undefined' && window.matchMedia('(hover: none), (pointer: coarse)').matches;

  const handleDragStart = useCallback((e) => {
    if (e.pointerType === 'mouse' || !isBottomSheet()) return;
    dragStateRef.current = { active: true, startY: e.clientY, startTime: performance.now(), snap: sheetSnap };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    panelRef.current?.classList.add('is-dragging');
  }, [sheetSnap]);

  const handleDragMove = useCallback((e) => {
    if (!dragStateRef.current.active || !panelRef.current) return;
    const delta = e.clientY - dragStateRef.current.startY;
    const baseHeight = window.innerHeight * (dragStateRef.current.snap === 'expanded' ? 1 : 0.67);
    if (dragStateRef.current.snap === 'collapsed' && delta > 0) {
      panelRef.current.style.transform = `translate3d(0, ${delta}px, 0)`;
      return;
    }
    panelRef.current.style.height = `${Math.min(window.innerHeight, Math.max(window.innerHeight * 0.5, baseHeight - delta))}px`;
  }, []);

  const endDrag = useCallback((e) => {
    if (!dragStateRef.current.active) return;
    const delta = e.clientY - dragStateRef.current.startY;
    const elapsed = performance.now() - dragStateRef.current.startTime;
    const velocity = delta / Math.max(elapsed, 1);
    const next = nextSheetSnap({ snap: dragStateRef.current.snap, delta, velocity });
    dragStateRef.current.active = false;
    panelRef.current?.classList.remove('is-dragging');
    if (panelRef.current) {
      panelRef.current.style.transform = '';
      panelRef.current.style.height = '';
    }
    if (next === 'dismissed') onClose();
    else setSheetSnap(next);
  }, [onClose]);

  // Which details load is current. A title swap or a close starts or ends a
  // load, so anything that resolves afterwards (the details themselves, the
  // critic score, the review quote) knows it belongs to a title the panel no
  // longer shows and is dropped.
  const latestLoad = useRef({ id: 0 });
  const loadDetails = useCallback(async () => {
    if (!itemId) return;
    const load = ++latestLoad.current.id;
    setLoading(true);
    setDetailsError(false);
    setCriticScore(null);
    setAudienceQuote(null);
    const region = getTmdbRegion();
    const [det, prov] = await Promise.all([
      isMovie ? tmdb.getMovieDetails(itemId) : tmdb.getTVDetails(itemId),
      tmdb.getWatchProviders(itemId, itemType),
    ]);
    // A newer title (or a close) started while this one loaded; its load owns
    // the panel and the loading flag now.
    if (load !== latestLoad.current.id) return;
    if (!det) {
      setDetailsError(true);
    } else {
      setDetails(det);
      const regionData = prov?.results?.[region] || {};
      const offers = offersFromTmdb(regionData);
      const streaming = offers.filter((offer) => ['Subscription', 'Free', 'Free with ads'].includes(offer.offerType));
      const rentBuy = offers.filter((offer) => ['Rent', 'Buy'].includes(offer.offerType));
      // Cinema detection: movie released within last 90 days with no digital availability yet
      let inCinemas = false;
      if (isMovie) {
        const releaseDate = det.release_date ? new Date(det.release_date) : null;
        const daysSinceRelease = releaseDate
          ? (Date.now() - releaseDate.getTime()) / 86400000
          : null;
        const hasDigital = streaming.length > 0 || rentBuy.length > 0;
        inCinemas = (
          det.status === 'Released' &&
          daysSinceRelease !== null &&
          daysSinceRelease >= 0 &&
          daysSinceRelease <= 90 &&
          !hasDigital
        );
      }
      setWhereToWatch({
        streaming,
        rentBuy,
        inCinemas,
        justwatchLink: regionData.link || null,
        region,
      });
      const hasOffers = streaming.length > 0 || rentBuy.length > 0 || inCinemas;
      if (showStreamingArrivalAsk(itemType, hasOffers)) setWatchOpen(true);
      // Critic score + audience quote depend on the imdb_id this same call just
      // returned, so they can't join the Promise.all above. Fire-and-forget
      // rather than block the panel on a third-party lookup.
      const imdbId = det.external_ids?.imdb_id;
      if (imdbId) fetchCriticScore(imdbId).then((result) => {
        if (load !== latestLoad.current.id) return;
        setCriticScore(result);
        reportAwardsShown(result, { tmdbId: itemId, mediaType: itemType });
      });
      tmdb.getReviews(itemType, itemId).then((reviews) => {
        if (load === latestLoad.current.id) setAudienceQuote(pickAudienceQuote(reviews));
      });
    }
    setLoading(false);
  }, [itemId, itemType, isMovie]);

  useEffect(() => {
    const loads = latestLoad.current;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- details loading is encapsulated in the stable callback
    loadDetails();
    return () => { loads.id += 1; };
  }, [loadDetails]);

  const title   = details?.title || details?.name || '';
  const date    = details?.release_date || details?.first_air_date;
  const chip    = date ? countdownChip(date) : null;
  const cast = (details?.credits?.cast || details?.aggregate_credits?.cast || []).slice(0, 12);
  // Directed by (a film) or Created by (a series), under the Cast strip. Ids
  // come straight from the TMDB credits on this response.
  const makers = isMovie
    ? [...new Map((details?.credits?.crew || []).filter(c => c.job === 'Director').map(c => [c.id, c])).values()].slice(0, 3)
    : (details?.created_by || []).slice(0, 3);
  const similar = recommendationsFromDetails(details);

  const audienceScore = audienceScoreFromDetails(details);
  const hasCriticScore = Number.isFinite(criticScore?.criticScore);
  const consensusLine = hasCriticScore
    ? getConsensusLine(criticScore.criticScore, audienceScore, { audienceVoteCount: details?.vote_count, seed: details?.id })
    : null;
  const hasWatchOffers = whereToWatch.streaming.length > 0 || whereToWatch.rentBuy.length > 0 || whereToWatch.inCinemas;
  // The "Sign up for <service>" pop-up a chip opens: { link, offer }. Its
  // "Open" button goes where the chip itself would otherwise go.
  const [signupPrompt, setSignupPrompt] = useState(null);
  const signupFor = (offer) => signupLinkFor({ offer, region: whereToWatch.region });
  const signupPromptWatchLink = signupPrompt
    ? buildWatchLink({ providerUrl: signupPrompt.offer.providerUrl, justwatchLink: whereToWatch.justwatchLink })
    : null;
  const watchNetworks = isMovie ? [] : networksFromDetails(details);

  // ── What this is, in one line under the title ──
  // Year and length for a film, year and season count for a series; the person
  // behind it goes on the line below rather than being squeezed in beside them.
  const year = date ? new Date(date).getFullYear() : '';
  const runtimeText = isMovie
    ? (details?.runtime
        ? (details.runtime >= 60
            ? `${Math.floor(details.runtime / 60)}h ${details.runtime % 60}m`
            : `${details.runtime}m`)
        : '')
    : (details?.number_of_seasons
        ? `${details.number_of_seasons} season${details.number_of_seasons > 1 ? 's' : ''}`
        : '');
  const artworkSubject = isMovie ? 'movie' : 'tv';
  const fromProgress = progress?.current_season;
  const seasonForPoster = isMovie
    ? null
    : (pickedSeason ?? (Number.isInteger(fromProgress) ? fromProgress : null));
  const seasonPoster = seasonForPoster == null ? null : art.path('season', itemId, 'poster', seasonForPoster);
  const posterPath = seasonPoster || art.path(artworkSubject, itemId, 'poster') || details?.poster_path || null;
  const backdropPath = art.path(artworkSubject, itemId, 'backdrop') || details?.backdrop_path || null;
  const logoPath = art.path(artworkSubject, itemId, 'logo');
  const genreChips = (details?.genres || []).slice(0, 2);
  const { visible: keywordChips, hidden: hiddenKeywords } = collapseKeywords(topKeywords(details, itemType), keywordsOpen);
  // Without onBrowse (Storybook) the chips stay plain labels.
  const browse = (kind, id, name, path) => {
    track(EVENTS.BROWSE_TAPPED, browseTapProps({ kind, id, name, mediaType: itemType, source: 'title_panel' }));
    onBrowse(path);
  };

  // ── The logos the collapsed Where to watch card shows in place of its rows ──
  // With no offers anywhere it falls back to the networks, so the card still
  // answers "who has this" at a glance instead of collapsing to a bare heading.
  const stackProviders = (hasWatchOffers
    ? [...whereToWatch.streaming, ...whereToWatch.rentBuy]
    : watchNetworks
  ).filter((p, i, all) => all.findIndex(o => o.providerId === p.providerId) === i);
  const stackShown = stackProviders.slice(0, 3);
  const stackExtra = stackProviders.length - stackShown.length;


  const runStatusAction = useCallback(async (actionLabel, action) => {
    if (statusActionPending) return;
    setStatusActionPending(actionLabel);
    setStatusActionError('');
    try {
      const result = await action();
      if (!result?.ok) {
        setStatusActionError(result?.error || MEDIA_PANEL.couldNotUpdateWatchStatus);
      }
    } finally {
      setStatusActionPending('');
      setShowStatusDropdown(false);
    }
  }, [statusActionPending]);

  const handleWatchingStatus = useCallback(async () => {
    if (isWatching) {
      const stopped = await watching.stopWatching(itemId, { undo: true });
      return stopped
        ? { ok: true }
        : { ok: false, error: 'Could not clear the active watching state. Please try again.' };
    }

    return moveSavedShowToWatching({
      startWatching: () => watching.startWatching({ ...details, id: itemId, media_type: 'tv' }),
      removeFromSaved: () => inList ? watchlist.removeFromList(itemId, { mediaType: itemType, title: details?.title || details?.name }) : Promise.resolve(true),
      rollbackWatching: () => watching.stopWatching(itemId),
    });
  }, [details, inList, isWatching, itemId, itemType, watchlist, watching]);

  // `rating` lets the foot bar log a title as watched and rated in one write, so a
  // star tap on an unwatched title goes through the same save-side effects as
  // the status menu (leaves Want to Watch, stops Watching) instead of around them.
  const handleWatchedStatus = useCallback(async (dnf, { rating } = {}) => {
    const isSameWatchedState = watched && (!!watchedEntry?.dnf === dnf);
    if (isSameWatchedState) {
      const removed = await history.removeEntry(itemId, itemType, { undo: true });
      return removed
        ? { ok: true }
        : { ok: false, error: MEDIA_PANEL.couldNotClearWatchStatus };
    }

    const result = await markMediaAsWatched({
      // dnf is an option, not an item field: baseMediaRow drops anything on
      // the item that isn't identity, so "Didn't finish" used to save as a
      // plain watch. Rating and note are left out so the switch keeps them.
      logWatched: () => history.logWatched(
        { ...details, id: itemId, media_type: itemType },
        { dnf, rating, watchedAt: defaultWatchedAt },
      ),
      clearWatching: () => watching.stopWatching(itemId),
      removeFromSaved: () => watchlist.removeFromList(itemId, { mediaType: itemType, title: details?.title || details?.name }),
      rollbackHistory: () => history.removeEntry(itemId, itemType),
      mediaType: itemType,
      isWatching,
      inList,
    });
    // The driver's message is diagnostic but not English — a network drop
    // reached the banner as "TypeError: Failed to fetch". Report it instead of
    // displaying it: PostHog gets the real cause on every occurrence, which is
    // strictly better than the screenshot this used to depend on, and the user
    // gets the sentence the catalog already has.
    const realError = !result.ok && history.getLastError();
    if (realError) {
      captureException(new Error(realError), { surface: 'media_panel', action: 'watched_status' });
    }
    return result;
  }, [defaultWatchedAt, details, history, inList, isWatching, itemId, itemType, watched, watchedEntry?.dnf, watchlist, watching]);

  /* Watching the final episode of a finished series completes it. Reuses the
     same transition as the Watched status action, so a show finished by
     ticking episodes ends up in exactly the state as one marked watched by
     hand. Already-watched shows are a no-op rather than a toggle-off, since
     this fires from episode ticks, not from a button the user aimed at it. */
  const handleSeriesFinished = useCallback(async () => {
    if (watched) return { ok: true };
    return handleWatchedStatus(false);
  }, [handleWatchedStatus, watched]);

  const handleClearStatus = useCallback(async () => {
    if (isWatching) {
      const stopped = await watching.stopWatching(itemId, { undo: true });
      return stopped
        ? { ok: true }
        : { ok: false, error: MEDIA_PANEL.couldNotClearWatchStatus };
    }
    if (watched) {
      const removed = await history.removeEntry(itemId, itemType, { undo: true });
      return removed
        ? { ok: true }
        : { ok: false, error: MEDIA_PANEL.couldNotClearWatchStatus };
    }
    return { ok: true };
  }, [history, isWatching, itemId, itemType, watched, watching]);

  const handleSaveFromPanel = useCallback(async () => {
    if (!details) return;
    if (inList) {
      await watchlist.removeFromList(itemId, { undo: true, mediaType: itemType, title: details?.title || details?.name });
      return;
    }
    await watchlist.addToList({ ...details, id: itemId, media_type: itemType });
  }, [details, inList, itemId, itemType, watchlist]);

  /* The foot bar's writes. Each resolves to what the bar needs to know: whether
     it worked. A failed status change surfaces in the panel's own banner. */
  const footMarkWatched = useCallback(async (opts) => {
    if (footBusy) return { ok: false };
    setFootBusy(true);
    try {
      const result = await handleWatchedStatus(false, opts);
      if (!result?.ok && result?.error) setStatusActionError(result.error);
      return result;
    } finally {
      setFootBusy(false);
    }
  }, [footBusy, handleWatchedStatus]);

  const footStartWatching = useCallback(async () => {
    if (footBusy || isMovie) return;
    setFootBusy(true);
    try {
      const result = await handleWatchingStatus();
      if (!result?.ok && result?.error) setStatusActionError(result.error);
    } finally {
      setFootBusy(false);
    }
  }, [footBusy, handleWatchingStatus, isMovie]);

  // The bar's own Undo, inside its six seconds: a plain removal. The status
  // menu's removal offers the app's undo toast; this would be a second one.
  const footUndoWatched = useCallback(async () => {
    if (footBusy) return false;
    setFootBusy(true);
    try {
      return !!await history.removeEntry(itemId, itemType);
    } finally {
      setFootBusy(false);
    }
  }, [footBusy, history, itemId, itemType]);

  return (
    <>
      {showListSheet && details && !screenReadOnly && (
        <AddToCustomListSheet
          details={details}
          itemId={itemId}
          itemType={itemType}
          onClose={() => setShowListSheet(false)}
        />
      )}
      <div className={`panel-overlay${closing ? ' closing' : ''}`} onClick={onClose} />
      <div
        ref={panelRef}
        className={`panel panel--mobile-${sheetSnap}${closing ? ' closing' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={details?.title || details?.name || MEDIA_PANEL.titleDetails}
      >
        {navStack.length > 0 ? (
          /* Every step deeper than the title you first opened — cast → title →
             cast → title, etc. — gets this plain back/close bar rather than a
             hero image, so there's always a way back up the trail. A portrait
             stretched into the 16:9 backdrop crop also zooms in on the face
             awkwardly, which this sidesteps entirely. */
          <div className="panel-toolbar">
            <button className="panel-toolbar-btn" onClick={goBack} aria-label="Back">
              <BackIcon />
            </button>
            <button className="panel-toolbar-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
          </div>
        ) : (
          <div className={`panel-header-wrap${backdropPath ? '' : ' panel-header-wrap--no-backdrop'}`}>
            <div
              onPointerDown={handleDragStart}
              onPointerMove={handleDragMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            >
              {backdropPath
                ? <img className="panel-header-img" src={backdropUrl(backdropPath)} alt="" />
                : <div className="panel-header-fallback" />
              }
              {logoPath && <img className="panel-title-logo" src={logoUrl(logoPath, 'w300')} alt="" />}
              <div className="panel-drag-handle" />
            </div>
            <button className="panel-close-btn" onClick={onClose} aria-label="Close">
              <CloseIcon />
            </button>
            {/* Customize artwork sits on the artwork it changes, beside the ✕
                (Nov 19), rather than as a link competing with the title. */}
            {CUSTOM_LOOKS_ENABLED && !talentId && !loading && !detailsError && details && (
              <CustomizeArtwork
                icon
                mediaType={artworkSubject}
                tmdbId={itemId}
                seasonNumber={seasonForPoster == null ? undefined : seasonForPoster}
                defaults={{ poster: details?.poster_path, backdrop: details?.backdrop_path }}
              />
            )}
          </div>
        )}

        {talentId ? (
          <div className="panel-body">
            <TalentPanelView person={talentPerson} credits={talentCredits} error={talentError} onOpenTitle={goToTitle} />
          </div>
        ) : loading ? (
          <div className="panel-body">
            <LoadingSpinner />
          </div>
        ) : detailsError ? (
          <div className="panel-body" style={{ textAlign: 'center', paddingTop: '2rem' }}>
            <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              Couldn't load details. Check your connection and try again.
            </div>
            <button className="btn btn-ghost btn-sm" onClick={loadDetails}>Retry</button>
          </div>
        ) : (
          <div className="panel-body">
            {/* ── Head ──
                The cover is a band rather than a full 16:9 hero, and the poster
                overlaps it, so what this is — kind, title, year, length, who
                made it, genre — is all above the fold instead of below a
                half-panel of artwork. ── */}
            <div className="panel-head">
              {posterPath
                ? <img className="panel-poster" src={posterUrl(posterPath, 'w342')} alt="" />
                : <div className="panel-poster panel-poster--empty" aria-hidden="true" />
              }
              <div className="panel-head-text">
                <div className="panel-kicker-row">
                  <div className="panel-kicker">{isMovie ? MEDIA.movie : MEDIA.series}</div>
                </div>
                <h2 className="panel-title">{title}</h2>
                {/* One facts line: year, length, rating. The director or
                    creator is in the credits below. */}
                <ParentalGuide
                  key={`${itemType}-${itemId}`}
                  facts={[year, runtimeText]}
                  mediaType={isMovie ? 'movie' : 'tv'}
                  tmdbId={itemId}
                  details={details}
                />
                {(genreChips.length > 0 || chip?.upcoming) && (
                  <div className="panel-genres">
                    {chip?.upcoming && <Tag tone={chip.tone} label={chip.label} />}
                    {genreChips.map(g => onBrowse ? (
                      <button type="button" className="panel-tag-link" key={g.id} aria-label={BROWSE.genreLink(g.name)}
                        onClick={() => browse('genre', g.id, g.name, `/home?${new URLSearchParams(genreBrowseParams({ mediaType: itemType, genreId: g.id }))}`)}><Tag tone="genre" label={g.name} /></button>
                    ) : <Tag tone="genre" key={g.id} label={g.name} />)}
                  </div>
                )}
                {/* Keywords sit beside the poster, under the genres. Three show
                    before "+N more" so the column stays about one row deep. */}
                {onBrowse && keywordChips.length > 0 && (
                  <div className="panel-genres panel-keywords" role="group" aria-label={BROWSE.keywordsLabel}>
                    {/* Plain labels while the Browse page is hidden (BROWSE_ENABLED). */}
                    {keywordChips.map(k => BROWSE_ENABLED ? (
                      <button type="button" className="panel-tag-link" key={k.id} aria-label={BROWSE.keywordLink(k.name)}
                        onClick={() => browse('keyword', k.id, k.name, `/browse?${new URLSearchParams(keywordBrowseParams({ mediaType: itemType, keywordId: k.id, name: k.name }))}`)}><Tag label={k.name} /></button>
                    ) : <Tag key={k.id} label={k.name} />)}
                    {(hiddenKeywords > 0 || keywordsOpen) && (
                      <button type="button" className="panel-tag-link" aria-expanded={keywordsOpen} onClick={() => setKeywordsOpenFor(o => (o === titleKey ? null : titleKey))}>
                        <Tag label={keywordsOpen ? BROWSE.fewerKeywords : BROWSE.moreKeywords(hiddenKeywords)} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* ── Actions ──
                The two that carry state keep their labels; favourite, list and
                share are icons. Every one is sized to itself rather than
                stretched to a share of the panel, so the row reads as controls
                rather than as a wall. ── */}
            {/* Movies and TV read-only on their free plan (App.jsx): say so
                once, and keep only what removes (the database refuses the
                rest) and Share. */}
            {screenReadOnly && <p className="panel-read-only">{FREE_PLAN.readOnly.screen}</p>}
            <div className="panel-actions-row">
              {(!screenReadOnly || inList) && <button
                className={`panel-pill${inList ? ' panel-pill--saved' : ''}`}
                onClick={handleSaveFromPanel}
              >
                {inList ? <Icon name="check" size={14} strokeWidth={2.4} /> : <Icon name="bookmark" size={15} />}
                <span className="panel-pill-label" translate="no">{inList ? MEDIA_PANEL.inWatchlist : MEDIA_PANEL.addToWatchlist}</span>
              </button>}

              {(!screenReadOnly || isWatching || watched) && <div className="panel-status" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setShowStatusDropdown(false); }}>
                <button
                  className={`panel-pill panel-pill--status${isWatching ? ' panel-pill--watching' : watched ? ' panel-pill--watched' : ''}`}
                  onClick={() => setShowStatusDropdown(v => !v)}
                  disabled={!!statusActionPending}
                  aria-haspopup="menu"
                  aria-expanded={showStatusDropdown}
                >
                  <StatusIcon size={15} />
                  <span className="panel-pill-label" translate="no">
                    {statusActionPending ? statusActionPending
                      : isWatching ? MEDIA_PANEL.watching
                      : watched && watchedEntry?.dnf ? MEDIA_PANEL.didntFinish
                      : watched ? MEDIA.watched
                      : MEDIA_PANEL.status}
                  </span>
                </button>
                {showStatusDropdown && (
                  <div className="panel-status-menu">
                    {[
                      { label: MEDIA_PANEL.watching, action: () => runStatusAction(MEDIA_PANEL.updating, handleWatchingStatus), hidden: isMovie },
                      { label: MEDIA.watched, action: () => runStatusAction(MEDIA_PANEL.updating, () => handleWatchedStatus(false)) },
                      { label: MEDIA_PANEL.didntFinish, action: () => runStatusAction(MEDIA_PANEL.updating, () => handleWatchedStatus(true)) },
                      { label: MEDIA_PANEL.clearStatus, action: () => runStatusAction(MEDIA_PANEL.clearing, handleClearStatus), hidden: !(isWatching || watched), muted: true, removes: true },
                    ].filter(o => !o.hidden && (!screenReadOnly || o.removes)).map(opt => (
                      <button
                        key={opt.label}
                        className={`panel-status-option${opt.muted ? ' panel-status-option--muted' : ''}`}
                        onClick={opt.action}
                        disabled={!!statusActionPending}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>}

              <div className="panel-icon-group">
              {FAVOURITES_ENABLED && (!screenReadOnly || isFav) && (
                <button
                  className={`panel-icon-btn${isFav ? ' panel-icon-btn--fav' : ''}`}
                  onClick={() => favorites.toggleFavorite({ ...details, id: itemId, media_type: itemType })}
                  aria-label={isFav ? fw.pastTitle : fw.noun}
                  aria-pressed={isFav}
                >
                  <HeartIcon filled={isFav} size={17} />
                </button>
              )}
              {!screenReadOnly && <button
                className={`panel-icon-btn${isInAnyList ? ' panel-icon-btn--on' : ''}`}
                onClick={() => setShowListSheet(true)}
                aria-label={isInAnyList ? MEDIA_PANEL.onList : MEDIA_PANEL.list}
              >
                <ListIcon size={17} />
              </button>}
              <button
                className={`panel-icon-btn${shareCopied ? ' panel-icon-btn--fav' : ''}`}
                onClick={() => shareTitle({ tmdbId: itemId, mediaType: itemType, title })}
                aria-label={shareCopied ? COMMON.copied : COMMON.share}
              >
                <ShareIcon size={17} />
              </button>
              </div>
            </div>

            {statusActionError && (
              <div className="panel-status-error" role="alert">{statusActionError}</div>
            )}

            {/* Episode alerts: the show's new-episode notifications, and while
                they're on, the next episode with Add to calendar. Only for a
                show they follow (saved or watching), since that is who gets them. */}
            {!isMovie && details && (inList || isWatching) && <EpisodeAlertsCard show={details} />}

            {!isMovie && isWatching && details && !screenReadOnly && (
              <UpNextCard
                tvId={itemId}
                details={details}
                progress={progress}
                whereToWatch={whereToWatch}
                onSeriesFinished={handleSeriesFinished}
              />
            )}

            {/* ── Where to watch ──
                First, because it is what the panel is for, and collapsed to its
                provider logos, because that answers the question at a glance.
                Everything it used to sit under — the overview, the cast, the
                trailer, the episode guide — now sits under it. ── */}
            {details && (
              <section className="panel-card panel-watch">
                <button
                  type="button"
                  className="panel-disclosure"
                  aria-expanded={watchOpen}
                  onClick={() => setWatchOpen(v => !v)}
                >
                  <h3 className="panel-card-title">{MEDIA_PANEL.whereToWatch}</h3>
                  {!watchOpen && stackShown.length > 0 && (
                    <span className="panel-logo-stack" aria-hidden="true">
                      {stackShown.map(p => (
                        <img
                          key={p.providerId}
                          src={p.logoPath?.startsWith('http') ? p.logoPath : logoUrl(p.logoPath, 'w45')}
                          alt=""
                        />
                      ))}
                      {stackExtra > 0 && <span className="panel-logo-more">{MEDIA_PANEL.moreProviders(stackExtra)}</span>}
                    </span>
                  )}
                  <ChevronIcon />
                </button>

                {watchOpen && (
                  <div className="panel-watch-body">
                    {hasWatchOffers && (
                      <div className="panel-watch-region">
                        <span>
                          {whereToWatch.region && regionDisplayName(whereToWatch.region)
                            ? MEDIA_PANEL.offersIn(regionDisplayName(whereToWatch.region))
                            : ''}
                        </span>
                      </div>
                    )}
                    {whereToWatch.inCinemas && (
                      <div className="providers-grid">
                        <div className="provider-chip provider-chip--cinema">{MEDIA.inCinemas}</div>
                      </div>
                    )}
                    {whereToWatch.streaming.length > 0 && (
                      <div className="providers-grid">
                        {whereToWatch.streaming.map(p => (
                          <ProviderChip
                            key={`${p.providerId}-${p.offerType}`}
                            provider={p}
                            mediaType={itemType}
                            tmdbId={itemId}
                            region={whereToWatch.region}
                            justwatchLink={whereToWatch.justwatchLink}
                            signupLink={signupFor(p)}
                            onSignup={setSignupPrompt}
                          />
                        ))}
                      </div>
                    )}
                    {whereToWatch.rentBuy.length > 0 && (
                      <>
                        {whereToWatch.streaming.length > 0 && (
                          <div className="providers-sublabel">Rent or Buy</div>
                        )}
                        <div className="providers-grid">
                          {whereToWatch.rentBuy.map(p => (
                            <ProviderChip
                              key={`${p.providerId}-${p.offerType}`}
                              provider={p}
                              mediaType={itemType}
                              tmdbId={itemId}
                              region={whereToWatch.region}
                              justwatchLink={whereToWatch.justwatchLink}
                              signupLink={signupFor(p)}
                              onSignup={setSignupPrompt}
                              />
                          ))}
                        </div>
                      </>
                    )}
                    {!hasWatchOffers && (
                      <>
                        {/* Nothing to buy or stream yet, so the network is a
                            mark rather than an offer: the logo alone, in the
                            same circle the collapsed card stacks. */}
                        {watchNetworks.length > 0 && (
                          <div className="panel-network-row">
                            {watchNetworks.map(network => (
                              <img
                                key={network.providerId}
                                className="panel-network-logo"
                                src={network.logoPath?.startsWith('http') ? network.logoPath : logoUrl(network.logoPath, 'w45')}
                                alt={network.providerName}
                                title={network.providerName}
                              />
                            ))}
                          </div>
                        )}
                        <p className="providers-empty">
                          {whereToWatch.region && regionDisplayName(whereToWatch.region)
                            ? `Not streaming in ${regionDisplayName(whereToWatch.region)} yet.`
                            : 'Not streaming anywhere yet.'}
                          {whereToWatch.justwatchLink && (
                            <> <a href={whereToWatch.justwatchLink} target="_blank" rel="noopener">Check JustWatch</a></>
                          )}
                        </p>
                        {showStreamingArrivalAsk(itemType, hasWatchOffers) && !screenReadOnly && (
                          <StreamingArrivalAsk
                            userId={user?.id}
                            movie={details}
                            inList={inList}
                            onAdd={() => watchlist.addToList(
                              { ...details, id: itemId, media_type: 'movie' },
                              { source: 'streaming_arrival_ask' },
                            )}
                          />
                        )}
                      </>
                    )}
                  </div>
                )}
              </section>
            )}
            {signupPrompt && (
              <ConfirmModal
                title={MEDIA_PANEL.signUpTitle(signupPrompt.link.service, signupPrompt.link.via)}
                message={MEDIA_PANEL.signUpMessage(details?.title || details?.name || '', signupPrompt.link.service, signupPrompt.link.via)}
                confirmLabel={MEDIA_PANEL.signUpConfirm}
                onConfirm={() => {
                  track(EVENTS.SIGNUP_LINK_CLICKED, signupLinkClickProps({ link: signupPrompt.link, tmdbId: itemId, mediaType: itemType, region: whereToWatch.region }));
                  window.open(signupPrompt.link.url, '_blank', 'noopener');
                }}
                secondaryLabel={signupPromptWatchLink ? MEDIA_PANEL.signUpOpen(signupPrompt.link.opens) : null}
                onSecondary={signupPromptWatchLink ? () => {
                  const { offer } = signupPrompt;
                  track(EVENTS.WATCH_LINK_CLICKED, {
                    provider_id: offer.providerId,
                    provider_name: offer.providerName,
                    tmdb_id: itemId,
                    media_type: itemType,
                    monetization: offer.offerType.toLowerCase().replaceAll(' ', '_'),
                    link_kind: signupPromptWatchLink.kind,
                    region: whereToWatch.region,
                  });
                  window.open(signupPromptWatchLink.url, '_blank', 'noopener');
                } : null}
                onClose={() => setSignupPrompt(null)}
              />
            )}

            {/* Premium: a heads-up once every episode of a finished season is
                on the viewer's services. Beside Where to watch, because it is
                the same question asked of the future. */}
            {PERSON_ALERTS_ENABLED && !isMovie && details && <SeasonReadyAlert show={details} />}
            {/* Free: the film equivalent, for a film on the watchlist. The watchlist
                is the opt-in, so this is only a way to mute it. */}
            {isMovie && details && inList && <StreamingAlertsCard movie={details} />}

            {/* ── What everyone else thought ──
                The two numbers read as a pair, with a real audience review in
                the space beside them rather than a consensus sentence on its
                own line. ── */}
            {(hasCriticScore || Number.isFinite(audienceScore)) && (
              <div className="panel-scores">
                {hasCriticScore && (
                  <div className="panel-score">
                    <b>{criticScore.criticScore}%</b>
                    <span>{MEDIA_PANEL.critics}</span>
                  </div>
                )}
                {hasCriticScore && Number.isFinite(audienceScore) && <span className="panel-score-rule" />}
                {Number.isFinite(audienceScore) && (
                  <div className="panel-score">
                    <b>{audienceScore}%</b>
                    <span>{MEDIA_PANEL.audience}</span>
                  </div>
                )}
                {audienceQuote ? (
                  <blockquote className="panel-quote">
                    <p>&ldquo;{audienceQuote.text}&rdquo;</p>
                    <cite>{audienceQuote.author || 'A TMDB audience review'}</cite>
                  </blockquote>
                ) : consensusLine ? (
                  <p className="panel-consensus">{consensusLine}</p>
                ) : null}
              </div>
            )}

            {/* Awards and nominations, as OMDb words them. Hidden when OMDb has none. */}
            {criticScore?.awards && (
              <p className="panel-awards">
                <span>{MEDIA_PANEL.awards}</span>
                {criticScore.awards}
              </p>
            )}

            {/* Overview */}
            {details?.overview && (
              <p className="panel-overview">{details.overview}</p>
            )}


            {cast.length > 0 && (
              <section className="panel-cast-section" aria-labelledby="panel-cast-title">
                <div className="panel-section-title" id="panel-cast-title">Cast</div>
                <div className="panel-cast-rail">
                  {cast.map(person => (
                    <CastFollowCard
                      key={person.id}
                      person={person}
                      following={followPerson.isFollowing(person.id)}
                      busy={followPerson.busyId === person.id}
                      showFollow={followPerson.signedIn}
                      onOpen={TALENT_PAGES_ENABLED ? () => goToTalent(person.id) : undefined}
                      onToggle={() => followPerson.toggle(person)}
                    />
                  ))}
                </div>
              </section>
            )}

            {makers.length > 0 && (
              <section className="panel-cast-section" aria-labelledby="panel-makers-title">
                <div className="panel-section-title" id="panel-makers-title">{isMovie ? PEOPLE.directedBy : PEOPLE.createdBy}</div>
                <div className="crew-follow-list">
                  {makers.map(person => (
                    <CrewFollowRow
                      key={person.id}
                      person={person}
                      roleLabel={isMovie ? PEOPLE.director : PEOPLE.creator}
                      following={followPerson.isFollowing(person.id)}
                      busy={followPerson.busyId === person.id}
                      showFollow={followPerson.signedIn}
                      onOpen={TALENT_PAGES_ENABLED ? () => goToTalent(person.id) : undefined}
                      onToggle={() => followPerson.toggle(person)}
                    />
                  ))}
                </div>
              </section>
            )}
            {followPerson.sheet}

            {/* Trailer */}
            {(() => {
              const videos = details?.videos?.results || [];
              const trailer = videos.find(v => v.site === 'YouTube' && v.type === 'Trailer')
                || videos.find(v => v.site === 'YouTube' && v.type === 'Teaser')
                || videos.find(v => v.site === 'YouTube');
              if (!trailer) return null;
              return (
                <div style={{ marginBottom: '1rem', borderRadius: '0.75rem', overflow: 'hidden', aspectRatio: '16/9' }}>
                  <iframe
                    src={`https://www.youtube.com/embed/${trailer.key}?rel=0`}
                    title={trailer.name || MEDIA_PANEL.trailerFallback}
                    style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              );
            })()}

            {/* Episode guide for TV. Where to watch now leads the panel, so this
                sits with the rest of the title's detail. */}
            {!isMovie && details && (
              <>
                <div className="panel-section-title">Episodes</div>
                <EpisodeGuide
                  tvId={itemId}
                  currentProgress={progress}
                  details={details}
                  timezone={timezone}
                  onSeriesFinished={handleSeriesFinished}
                  onSeasonChange={setPickedSeason}
                />
              </>
            )}

            {/* Recommendations and the franchise card close the panel: everything
                above is about this title, these are where to go next. */}
            {similar.length > 0 && (
              <section className="panel-similar-section" aria-labelledby="panel-similar-title">
                <div className="panel-section-title" id="panel-similar-title">{MEDIA_PANEL.moreLikeThis}</div>
                <div className="panel-similar-rail">
                  {similar.map(item => {
                    const type = mediaType(item);
                    const title = creditTitle(item);
                    return (
                      <button
                        type="button"
                        className="panel-similar-card"
                        key={`${type}-${item.id}`}
                        onClick={() => goToTitle(item.id, type, 'more_like_this')}
                        aria-label={title}
                      >
                        <img src={posterUrl(displayPosterPath(art.apply(item)), 'w185')} alt="" loading="lazy" />
                        <span className="panel-similar-name">{title}</span>
                        <span className="panel-similar-meta">{creditMeta(item, type)}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {isMovie && details && (
              <CollectionCard details={details} itemId={itemId} history={history} onOpenTitle={goToTitle} />
            )}
          </div>
        )}

        {/* Read-only on their free plan: no question for an unwatched title; a
            watched one keeps its rating and review on show, not editable. */}
        {!talentId && !loading && !detailsError && details && (!screenReadOnly || watched) && (
          <TitleFootBar
            key={`${itemType}:${itemId}`}
            itemId={itemId}
            itemType={itemType}
            title={title}
            watched={watched}
            dnf={savedDnf}
            rating={savedRating}
            review={savedReview}
            watchedAt={savedWatchedAt}
            isTv={!isMovie}
            isWatching={isWatching}
            busy={footBusy || !!statusActionPending || screenReadOnly}
            readOnly={screenReadOnly}
            isPublicProfile={!!profile?.is_public}
            hasUser={!!user}
            onMarkWatched={footMarkWatched}
            onStartWatching={footStartWatching}
            onUndoWatched={footUndoWatched}
            onRate={(value) => saveReview({ rating: value || null, note: savedReview || null, dnf: savedDnf, watchedAt: savedWatchedAt })}
            onSaveReview={({ note, watchedAt }) => saveReview({ rating: savedRating || null, note, dnf: savedDnf, watchedAt })}
          />
        )}
      </div>
    </>
  );
}
