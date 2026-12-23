// Stage B Home: the data and the writes behind HomeStageBView.jsx. Rules and
// copy are shared with the iPhone app through @plot/core/homeStageB.js.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { tmdb } from '@plot/core/tmdb.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { useContinueWatching, useRecommendationShelves } from '@plot/core/useHomeShelves.js';
import { ownedKeys } from '@plot/core/recommendations.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { logLastEpisodeSeen } from '@plot/core/watchingProgress.js';
import { IMPORT_ENTRY_POINTS } from '@plot/core/importPipeline.js';
import { titleForView } from '@plot/core/navigation.js';
import {
  countOwnTitles, deriveHomeSetup, episodesOutToday, greetingPart, homeDateLine, homeForYouPicks,
  homeSetupKey, homeStageBMode, homeUpNextRows, outThisWeek, parseHomeSetup, railTitles, runtimeLabel,
  savedSeed, serialiseHomeSetup, serviceForTitle, serviceNames, upNextText, weekdayShort,
  HOME_UP_NEXT_MIXED_LIMIT, homeMediaCount, homeMediaReleases, homeMediaUpNext, homeUpNextMixed, mergeReleases,
} from '@plot/core/homeStageB.js';
import { useMediaLibrary } from '@plot/core/useMediaLibrary.js';
import { useCatalogPicks } from '@plot/core/useCatalogPicks.js';
import { catalogCards, catalogShare, forYouLocked, homeForYouMixed, orderByTaste, seedTitles } from '@plot/core/catalogPicks.js';
import { reasonText } from '@plot/core/forYou.js';
import { saveMediaItem } from '@plot/core/mediaLibrary.js';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import UpgradeSheet from '../UpgradeSheet.jsx';
import { mediaItemPath } from '@plot/core/navigation.js';
import { CATALOG_SEARCH } from '@plot/core/copy/searchPalette.js';
import { useHomeRailSources, useHomeUpNextDetails, useQuickAddSearch } from '@plot/core/useHomeStageB.js';
import { useHomeSetupAlerts } from '@plot/core/useHomeSetupAlerts.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { ONBOARDING_FLOW } from '../../copy/onboardingFlow.js';
import { useApp } from '../../hooks/useApp.js';
import { useCalendar } from '../../hooks/useCalendar.js';
import { localDateStr } from '../../utils/date.js';
import { readStorage, writeStorage } from '../../utils/storage.js';
import { track, EVENTS } from '../../lib/analytics.js';
import ReadOnlyLine from '../ReadOnlyLine.jsx';
import TrialStageBNotice from './TrialStageBNotice.jsx';
import AppHintCard from './AppHintCard.jsx';
import HomeStageBView from './HomeStageBView.jsx';
import HomeShelvesStageB from './HomeShelvesStageB.jsx';
import ServicesDialog from './ServicesDialog.jsx';

const H = HOME_STAGE_B;
const KINDS = ONBOARDING_FLOW.pick5.kinds;
const RECS_STORAGE = { getItem: (k) => readStorage(k), setItem: writeStorage };
const getTitleDetails = (type, id) => (type === 'tv' ? tmdb.getTVDetails(id) : tmdb.getMovieDetails(id));
const getTVDetails = (id) => tmdb.getTVDetails(id);
const NO_SERVICES = [];

export default function HomeStageB() {
  const { openPanel, openSearch, watchlist, watching, reminders, history, profile, user, refreshProfile, navigateTo, uiPrefs, screenReadOnly, planAccess } = useApp();
  // Movies and TV are read-only on this person's free plan (core/freeType.js
  // hidesTrackControls, through the app's own read): every button here that
  // saves or marks one is left out, and one line says why.
  const canSave = !screenReadOnly;
  const navigate = useNavigate();
  const userId = user?.id ?? null;
  const region = profile?.region || DEFAULT_REGION;
  const services = profile?.streaming_providers ?? NO_SERVICES;
  const todayStr = localDateStr();
  const listsReady = !watchlist.loading && !watching.loading && !reminders.loading;

  /* ── Get set up ── */
  const [setupState, setSetupState] = useState(() => parseHomeSetup(userId ? readStorage(homeSetupKey(userId)) : null));
  const alerts = useHomeSetupAlerts(userId);
  const titlesCount = useMemo(() => countOwnTitles(watchlist.items, watching.items, history.entries), [watchlist.items, watching.items, history.entries]);
  const setup = useMemo(() => deriveHomeSetup({ titlesCount, servicesCount: services.length, alertsOn: alerts.on }), [titlesCount, services.length, alerts.on]);
  // Until the lists and the alerts choice have loaded nobody is "new": the
  // card would flash for someone who finished it long ago.
  const settled = listsReady && !history.loading && !alerts.loading;
  const mode = settled ? homeStageBMode({ setup, state: setupState, titlesCount, readOnly: screenReadOnly }) : 'returning';
  const isNew = mode !== 'returning';
  const [servicesOpen, setServicesOpen] = useState(false);

  const dismissSetup = useCallback(() => {
    const next = { dismissed: true };
    setSetupState(next);
    if (userId) writeStorage(homeSetupKey(userId), serialiseHomeSetup(next));
    track(EVENTS.HOME_SETUP_DISMISSED, { done_count: setup.doneCount });
  }, [userId, setup.doneCount]);

  const onStep = useCallback(async (id) => {
    if (id === 'titles') {
      // Desktop adds from the search on the card. The phone card has no
      // search of its own, so its first step opens Search.
      const field = document.getElementById('hb-quick-add');
      if (field?.offsetParent) field.focus(); else openSearch();
      return;
    }
    if (id === 'services') { setServicesOpen(true); return; }
    if (id === 'alerts') {
      const ok = await alerts.turnOn();
      if (ok) track(EVENTS.HOME_SETUP_STEP_COMPLETED, { step: 'alerts' });
    }
  }, [alerts, openSearch]);

  const [query, setQuery] = useState('');
  const search = useQuickAddSearch(tmdb, query);
  const [addBusy, setAddBusy] = useState(/** @type {string | null} */ (null));
  const isSaved = useCallback((item) => watchlist.isInList(item.id) || watching.isWatching(item.id), [watchlist, watching]);
  const addTitle = useCallback(async (item) => {
    setAddBusy(`${item.media_type}-${item.id}`);
    await watchlist.addToList(item, { source: 'home_setup' });
    setAddBusy(null);
  }, [watchlist]);

  /* ── Books, games and anime ── */
  // The same read the Library makes, shared with it (useMediaLibrary userId),
  // so opening Home then the Library is one request.
  const media = useMediaLibrary({ signedIn: Boolean(userId), userId });

  /* ── Up next ── */
  const { events } = useCalendar(watchlist.items, watching.items, watching.fetchSeason, reminders.reminders, { ready: listsReady });
  const { items: continueItems } = useContinueWatching(watching.items, getTVDetails);
  // One shelf for everything under way (Savannah, 23 Dec 2026): shows, and
  // books, games and anime taking turns, then what is saved and not started.
  const upNextMixed = useMemo(() => homeUpNextMixed({
    screenRows: homeUpNextRows({ continueItems, watching: watching.items, watchlist: watchlist.items, limit: HOME_UP_NEXT_MIXED_LIMIT }),
    mediaRows: homeMediaUpNext(media.rows, { access: planAccess }),
    access: planAccess,
  }), [continueItems, watching.items, watchlist.items, media.rows, planAccess]);
  // Only the movie and TV rows on the shelf have TMDB details to fetch.
  const upNextBase = useMemo(() => upNextMixed.filter(row => row.source !== 'media'), [upNextMixed]);
  const upNextDetails = useHomeUpNextDetails(upNextBase, { tmdb, region, services });
  const upNextRows = useMemo(() => upNextMixed.map(row => (row.source === 'media'
    ? { ...row, eyebrow: row.kindLabel, meta: H.upNext.mediaMeta(row.status, row.percent), progress: row.percent == null ? null : row.percent / 100 }
    : { ...row, ...upNextText(row, upNextDetails.get(row.key), { isNew, kinds: KINDS, copy: H.upNext }) })), [upNextMixed, upNextDetails, isNew]);
  const [markBusy, setMarkBusy] = useState(/** @type {string | null} */ (null));
  const [markFailed, setMarkFailed] = useState(false);
  const markRow = useCallback(async (row) => {
    setMarkBusy(row.key);
    setMarkFailed(false);
    const run = async () => {
      if (row.mediaType === 'movie') {
        return !!(await history.logWatched({ id: row.tmdbId, media_type: 'movie', title: row.title, poster_path: row.posterPath }));
      }
      if (row.source === 'watching') {
        return (await watching.markEpisodeWatched(row.tmdbId, { undo: true }))?.ok !== false;
      }
      // A saved show not started yet: the tick is its first episode.
      const season = await watching.fetchSeason(row.tmdbId, 1);
      const episodeCount = season?.episodes?.length ?? 0;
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
  const owned = useMemo(() => ownedKeys(history.entries, watchlist.items, watching.items), [history.entries, watchlist.items, watching.items]);
  const seed = useMemo(() => (isNew ? savedSeed(watchlist.items) : null), [isNew, watchlist.items]);
  const sources = useHomeRailSources({ tmdb, seed, popular: true });
  const recs = useRecommendationShelves({
    history: history.entries,
    watchlist: watchlist.items,
    watching: watching.items,
    fetchDetails: getTitleDetails,
    today: todayStr,
    enabled: settled && !isNew,
    userId,
    storage: RECS_STORAGE,
  });

  // The rails keep a title in place after it is saved (the + turns into a
  // check), so only what was owned when the rail was built is left out.
  const [railOwned, setRailOwned] = useState(/** @type {Set<string> | null} */ (null));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- frozen once, when the lists first settle
    if (settled && !railOwned) setRailOwned(owned);
  }, [settled, railOwned, owned]);
  const rails = useMemo(() => {
    if (!railOwned) return [];
    if (mode === 'skipped') return [{ id: 'popular', title: H.popular.title, sub: H.popular.sub, items: railTitles(sources.popular, { owned: railOwned }) }];
    if (mode === 'new') {
      const similar = railTitles(sources.similar, { owned: railOwned, fallbackType: seed?.media_type ?? 'tv' });
      return similar.length && seed
        ? [{ id: 'because-saved', title: H.becauseSaved.title(seed.title), sub: H.becauseSaved.sub, items: similar }]
        : [{ id: 'popular', title: H.popular.title, sub: H.popular.sub, items: railTitles(sources.popular, { owned: railOwned }) }];
    }
    // Returning accounts: the For You banner and the shelves under Out this week (HomeShelvesStageB)
    // carry the page. The "Because you loved" row is not on it (Savannah, 16 Dec 2026).
    return [];
  }, [railOwned, mode, sources.popular, sources.similar, seed]);

  // The day's books, games and anime picks, the same keep For You reads, so
  // Home adds no request of its own once For You has asked (or the other way).
  const catalogPicks = useCatalogPicks({
    userId,
    mediaRows: media.rows,
    history: history.entries,
    ready: media.active && !media.loading && !history.loading && mode === 'returning',
    today: todayStr,
    storage: RECS_STORAGE,
  });
  const picks = useMemo(() => {
    if (mode !== 'returning' || !railOwned) return [];
    const catalog = orderByTaste(catalogCards(catalogPicks.picks, {
      titles: seedTitles({ mediaRows: media.rows, history: history.entries }),
      owned: new Set(media.rows.map(row => row.media_item_id)),
    }), media.rows);
    return homeForYouMixed({
      picks: homeForYouPicks({ forYou: recs.forYou, because: recs.because, popular: sources.popular, owned: railOwned }),
      catalog,
      share: catalogShare({ mediaCount: media.rows.length, screenCount: railOwned.size }),
      access: planAccess,
    });
  }, [mode, railOwned, recs.forYou, recs.because, sources.popular, catalogPicks.picks, media.rows, history.entries, planAccess]);
  const [pickIndex, setPickIndex] = useState(0);
  const pick = picks.length ? picks[pickIndex % picks.length] : null;
  const pickKey = pick ? pick.key : '';
  const [pickDetails, setPickDetails] = useState(/** @type {{ key: string, details: any }} */ ({ key: '', details: null }));
  // Books, games and anime saved from the card, this visit.
  const [savedMedia, setSavedMedia] = useState(() => new Set());
  const [lockOpen, setLockOpen] = useState(false);
  useEffect(() => {
    if (!pick || pick.catalog) return;
    let active = true;
    getTitleDetails(pick.item.media_type, pick.item.id)
      .then(details => { if (active) setPickDetails({ key: pickKey, details }); })
      .catch(() => {});
    return () => { active = false; };
    // pick is captured through pickKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickKey]);
  const nextPick = useCallback(() => setPickIndex(i => i + 1), []);
  const hasNext = picks.length > 1;
  useEffect(() => {
    if (!hasNext) return undefined;
    const onKey = (event) => {
      if (event.key !== 'ArrowRight' || event.metaKey || event.ctrlKey || event.altKey) return;
      const el = /** @type {HTMLElement | null} */ (event.target);
      if (el?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      nextPick();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasNext, nextPick]);
  const [wantBusy, setWantBusy] = useState(false);
  const forYou = useMemo(() => {
    if (!pick) return null;
    // A pick the free plan does not keep: a Premium lock in place of Want.
    const locked = forYouLocked(/** @type {any} */ (pick), planAccess);
    if (pick.catalog) {
      const item = pick.item;
      return {
        pick: { item, reason: reasonText(pick.reason, FOR_YOU.reason), detail: [item.year, item.creator].filter(Boolean).join(' · ') },
        saved: savedMedia.has(item.id),
        busy: wantBusy,
        hasNext,
        kindOf: () => item.kind,
        kindLabel: CATALOG_SEARCH.kind[item.kind],
        wantLabel: FOR_YOU.wantFor(item.kind),
        onWant: locked ? null : async () => {
          setWantBusy(true);
          const { ok } = await saveMediaItem(item, 'planned', { source: 'home_for_you' });
          setWantBusy(false);
          if (ok) setSavedMedia(now => new Set([...now, item.id]));
        },
        onLocked: locked ? () => setLockOpen(true) : null,
        onNext: nextPick,
        onOpen: () => navigate(mediaItemPath(item.id)),
      };
    }
    const details = pickDetails.key === pickKey ? pickDetails.details : null;
    const service = serviceForTitle(details, region, services);
    const length = pick.item.media_type === 'movie' ? runtimeLabel(details?.runtime) : '';
    const detail = [length, service ? H.forYou.onService(service) : ''].filter(Boolean).join(' · ');
    return {
      pick: { item: pick.item, reason: pick.because ? H.forYou.because(pick.because) : H.forYou.popular, detail },
      saved: watchlist.isInList(pick.item.id),
      busy: wantBusy,
      hasNext,
      kindOf: pickKind,
      onWant: canSave && !locked ? async () => {
        setWantBusy(true);
        await watchlist.addToList(pick.item, { source: 'home_for_you' });
        setWantBusy(false);
      } : null,
      onLocked: locked ? () => setLockOpen(true) : null,
      onNext: nextPick,
      onOpen: (item) => openPanel(item.id, item.media_type, 'home_for_you'),
    };
  }, [pick, pickKey, pickDetails, region, services, watchlist, wantBusy, hasNext, nextPick, openPanel, canSave, planAccess, savedMedia, navigate]);

  /* ── Out this week ── */
  const releases = useMemo(() => {
    if (mode !== 'returning') return null;
    const names = serviceNames(services);
    // Saved books, games and anime out this week sit with the movies and shows, by day.
    const cards = mergeReleases(outThisWeek(events, todayStr), homeMediaReleases(media.rows, todayStr));
    return {
      cards: cards.map(card => (card.source === 'media'
        ? { ...card, kindLabel: CATALOG_SEARCH.kind[card.kind], meta: H.outThisWeek.meta(CATALOG_SEARCH.kind[card.kind], '', weekdayShort(card.date)) }
        : { ...card, kindLabel: KINDS[card.kind], meta: H.outThisWeek.meta(KINDS[card.kind], card.label, weekdayShort(card.date)) })),
      sub: names.length ? H.outThisWeek.subServices(names) : H.outThisWeek.subPlain,
      seeAll: titleForView('calendar'),
      onSeeAll: () => navigateTo('calendar'),
      onOpen: (card) => (card.source === 'media' ? navigate(mediaItemPath(card.mediaItemId)) : openPanel(card.tmdbId, card.mediaType, 'home_out_this_week')),
    };
  }, [mode, services, events, todayStr, media.rows, navigate, navigateTo, openPanel]);

  /* ── Greeting ── */
  const head = useMemo(() => {
    // A new account is greeted like everyone else. The mockup's headline
    // ("Everything you watch, read, play and listen to.") is not used: Plot
    // holds movies and TV only, and Savannah asked for the earlier greeting.
    const now = new Date();
    const title = H.greeting[greetingPart(now)](profile?.first_name || '');
    if (mode === 'skipped') return { eyebrow: H.welcomeEyebrow, title, sub: H.skippedLine };
    if (mode === 'new') return { eyebrow: H.welcomeEyebrow, title, sub: H.addedLine(titlesCount) };
    const tonight = episodesOutToday(events, todayStr);
    return {
      eyebrow: homeDateLine(now),
      title,
      sub: tonight > 0 ? H.episodesTonight(tonight) : H.nothingTonight,
    };
  }, [mode, titlesCount, events, todayStr, profile?.first_name]);

  const cards = useMemo(() => ({
    kindOf: pickKind,
    isSaved: (item) => watchlist.isInList(item.id),
    onOpen: (item) => openPanel(item.id, item.media_type, 'home_rail'),
    onToggleSave: canSave ? (item) => watchlist.toggle(item, { source: 'home_rail', undo: true }) : null,
  }), [watchlist, openPanel, canSave]);

  return (
    <>
      <HomeStageBView
        mode={mode}
        look={uiPrefs?.prefs}
        state={settled ? null : { kind: 'loading' }}
        notice={<>
          <TrialStageBNotice />
          {screenReadOnly && <ReadOnlyLine className="read-only-line" text={FREE_PLAN.readOnly.screen} />}
          <AppHintCard settled={settled} titlesCount={titlesCount} mediaCount={homeMediaCount(media)} setupShowing={isNew} alerts={alerts} />
        </>}
        head={head}
        kinds={KINDS}
        setup={isNew ? {
          ...setup,
          servicesCount: services.length,
          shelfBelow: rails.some(rail => rail.items.length > 0),
          alertsBusy: alerts.busy,
          alertsFailed: alerts.failed,
          onStep,
          onDismiss: dismissSetup,
          onImport: canSave ? () => navigate(`/import?from=${IMPORT_ENTRY_POINTS.FINISHING_TOUCHES}`) : null,
          quickAdd: !canSave ? null : { query, onQuery: setQuery, ...search, isSaved, onAdd: addTitle, busyKey: addBusy, kindOf: pickKind },
        } : null}
        upNext={{
          rows: upNextRows,
          sub: isNew ? H.upNext.subNew(titlesCount) : H.upNext.subReturning,
          seeAll: titleForView('my-lists'),
          onSeeAll: isNew ? undefined : () => navigateTo('my-lists'),
          onOpen: (row) => (row.source === 'media' ? navigate(mediaItemPath(row.mediaItemId)) : openPanel(row.tmdbId, row.mediaType, 'home_up_next')),
          onMark: canSave ? markRow : null,
          busyKey: markBusy,
          failed: markFailed,
        }}
        forYou={forYou}
        releases={releases}
        rails={rails}
        cards={cards}
        shelves={mode === 'returning' ? (
          <HomeShelvesStageB
            todayStr={todayStr}
            events={events}
            kinds={KINDS}
            hideKids={!(profile?.include_kids_content ?? true)}
            watchlist={watchlist}
            canSave={canSave}
            reminders={{ on: alerts.on, busy: alerts.busy, turnOn: alerts.turnOn }}
            openPanel={openPanel}
            openSearch={openSearch}
            navigateTo={navigateTo}
          />
        ) : null}
      />
      {lockOpen && <UpgradeSheet reason="allMedia" onClose={() => setLockOpen(false)} />}
      {servicesOpen && userId && (
        <ServicesDialog
          userId={userId}
          region={region}
          selected={services}
          onClose={() => setServicesOpen(false)}
          onSaved={(count) => {
            setServicesOpen(false);
            track(EVENTS.HOME_SETUP_STEP_COMPLETED, { step: 'services', services_added: count });
            refreshProfile?.();
          }}
        />
      )}
    </>
  );
}
