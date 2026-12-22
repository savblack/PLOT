import { useEpisodeWatches, useSpecialEpisodeWatches } from '@plot/core/useEpisodeWatches.js';
import { EPISODE_SEARCH_LIMIT, useEpisodeSearch } from '@plot/core/episodeSearch.js';
import SearchField from './SearchField.jsx';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useApp } from '../hooks/useApp.js';
import { countdownChip, formatDate } from '../utils/countdown.js';
import { tmdb } from '@plot/core/tmdb.js';
import { getEpisodeGuideState } from '../utils/episodeProgress.js';
import { pickBestTvmazeShowMatch } from '../utils/tvmaze.js';
import { track, EVENTS } from '../lib/analytics.js';
import {
  getLastSeasonNumber,
  getSeasonToggleProgress,
  getSeasonWatchState,
  guideSeasonSelection,
  guideSeasons,
  isSeriesComplete,
} from '@plot/core/watchingProgress.js';
import LoadingSpinner from './LoadingSpinner.jsx';
import EpisodeRatingsEntry from './EpisodeRatingsSheet.jsx';
import Spinner from './Spinner.jsx';
import { MEDIA } from '../copy/media.js';
import { MEDIA_PANEL } from '../copy/mediaPanel.js';
import { clearUndo } from '@plot/core/undo.js';
import { Tag } from './Chip.jsx';

// The episode guide the title page draws (stageB/TitleStageB.jsx). It used to
// live in the old title panel, MediaPanel.jsx.
function ChevronIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6"/>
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
