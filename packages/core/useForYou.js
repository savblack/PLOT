import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EVENTS } from './analyticsEvents.js';
import { oncePerSession } from './oncePerSession.js';
import { ownedKeys } from './recommendations.js';
import { starsToRating } from './ratings.js';
import { loadLibraryRow, removeMediaItem, saveMediaItem, updateMediaItem } from './mediaLibrary.js';
import { catalogCards, catalogShare, forYouGroup, forYouLocked, orderByTaste, seedTitles } from './catalogPicks.js';
import { useCatalogPicks } from './useCatalogPicks.js';
import { localDateStr } from './date.js';
import { getTmdbRegion } from './tmdb.js';
import {
  buildForYouDeck, buildForYouFeed, buildForYouNewCards, passedToBack, COMING_UP_COUNT, emptyForYouPrefs, filterForYou, forYouFilterFrom,
  forYouPrefsKey, FOR_YOU_NEW_DAYS, hideCard, isPersonalPick,
  noteMove, notForMeChips, parseForYouPrefs, RATE_LINGER_MS, serialiseForYouPrefs, showFewerKind, showLessGenre,
  showSwipeHint, starsByTitle, tasteTags, unhideCard,
} from './forYou.js';

/**
 * @typedef {{
 *   getItem: (key: string) => string | null | Promise<string | null>,
 *   setItem: (key: string, value: string) => unknown,
 * }} ForYouStorage
 */

/** How many watchlist titles to ask TMDB about before there is any history. */
const SAVED_SEEDS = 2;

/**
 * The For You feed: what to show, and what each button does. Shared by web
 * and iPhone so both deal the same picks and count the same actions once
 * (`track` is the app's analytics function).
 *
 * The deck is dealt once, when its sources have loaded. A pick the viewer
 * acts on stays where it is with its new state (saved, rated, hidden), so
 * "previous" finds it again and Undo has something to undo.
 *
 * @param {{
 *   tmdb: any,
 *   userId: string | null | undefined,
 *   storage: ForYouStorage,
 *   history: { entries: any[], loading: boolean, logWatched: Function, updateEntry: Function },
 *   watchlist: { items: any[], loading: boolean, addToList: Function, removeFromList: Function },
 *   watching: { items: any[], loading: boolean },
 *   recs: { because: { seed: { title: string }, items: any[] } | null, forYou: any[], loading: boolean },
 *   track: (event: string, props?: Record<string, unknown>) => void,
 *   media?: { rows: any[], loading: boolean, active: boolean },
 *   access?: import('./freeType.js').TypeAccess | null,
 *   initialFilter?: string | null,
 *   region?: string | null,
 * }} args `storage` and `tmdb` must be stable across renders. `recs` is
 *   useRecommendationShelves' result. `media` is useMediaLibrary's answer:
 *   with it, books, games and anime are dealt in (catalogPicks.js). `access`
 *   is the free plan's (freeType.js typeAccess): what it cannot save is
 *   locked, never hidden (Savannah, 23 Dec 2026). `initialFilter` is the chip a
 *   link asked for (`/for-you?filter=new`, where the old New Releases page
 *   now sends people); an unknown one is All. `region` picks the languages New
 *   keeps (forYouNewLanguages); left out, it is the region both apps give TMDB
 *   from profiles.region at sign-in (getTmdbRegion).
 */
export function useForYou({ tmdb, userId, storage, history, watchlist, watching, recs, track, media = undefined, access = null, initialFilter = null, region = null }) {
  /* ── What this device has learned ── */
  const [prefs, setPrefs] = useState(/** @type {{ userId: string | null, value: import('./forYou.js').ForYouPrefs }} */ ({ userId: null, value: emptyForYouPrefs() }));
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    Promise.resolve().then(() => storage.getItem(forYouPrefsKey(userId))).catch(() => null)
      .then(raw => { if (active) setPrefs({ userId, value: parseForYouPrefs(raw) }); });
    return () => { active = false; };
    // storage is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);
  const prefsReady = !!userId && prefs.userId === userId;
  const updatePrefs = useCallback((/** @type {(p: import('./forYou.js').ForYouPrefs) => import('./forYou.js').ForYouPrefs} */ change) => {
    setPrefs(now => {
      const value = change(now.value);
      if (value !== now.value && now.userId) {
        Promise.resolve().then(() => storage.setItem(forYouPrefsKey(now.userId), serialiseForYouPrefs(value))).catch(() => {});
      }
      return { ...now, value };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Sources ── */
  const [attempt, setAttempt] = useState(0);
  const [trending, setTrending] = useState(/** @type {{ attempt: number, ok: boolean, items: any[] } | null} */ (null));
  useEffect(() => {
    let active = true;
    tmdb.getTrending('all', 'week', [1, 2])
      .then(data => { if (active) setTrending({ attempt, ok: Array.isArray(data?.results) && data.results.length > 0, items: data?.results ?? [] }); })
      .catch(() => { if (active) setTrending({ attempt, ok: false, items: [] }); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  const [genreNames, setGenreNames] = useState(/** @type {Map<number, string>} */ (new Map()));
  useEffect(() => {
    let active = true;
    tmdb.getGenres()
      .then(list => { if (active) setGenreNames(new Map((list ?? []).map(g => [g.id, g.name]))); })
      .catch(() => {});
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const listsReady = !history.loading && !watchlist.loading && !watching.loading && !recs.loading;
  // Before there is history to learn from, the watchlist is the taste signal.
  const savedSeeds = useMemo(() => {
    if (!listsReady || recs.because || recs.forYou.length) return [];
    return (watchlist.items ?? []).slice(0, SAVED_SEEDS).map(row => ({
      id: Number(row.tmdb_id ?? row.id),
      media_type: row.media_type === 'movie' ? 'movie' : 'tv',
      title: row.title || row.name || '',
    })).filter(seed => seed.id);
    // Read once, when the lists settle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listsReady]);
  const savedKey = savedSeeds.map(s => `${s.media_type}:${s.id}`).join(',');
  const [saved, setSaved] = useState(/** @type {{ key: string, value: { titles: string[], items: any[] } | null }} */ ({ key: '', value: null }));
  useEffect(() => {
    if (!savedKey) return undefined;
    let active = true;
    Promise.all(savedSeeds.map(seed => tmdb.getRecommendations(seed.media_type, seed.id)
      .then(data => (data?.results ?? []).map(item => ({ ...item, media_type: item.media_type || seed.media_type })))
      .catch(() => [])))
      .then(lists => {
        if (!active) return;
        // One from each in turn, so both saved titles shape the first picks.
        const items = [];
        const longest = Math.max(0, ...lists.map(list => list.length));
        for (let i = 0; i < longest; i += 1) for (const list of lists) if (list[i]) items.push(list[i]);
        setSaved({ key: savedKey, value: items.length ? { titles: savedSeeds.map(s => s.title).filter(Boolean), items } : null });
      });
    return () => { active = false; };
    // savedSeeds is captured through savedKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  const savedReady = !savedKey || saved.key === savedKey;

  /* ── Books, games and anime ── */
  const mediaReady = !media?.active || !media.loading;
  const catalog = useCatalogPicks({
    userId,
    mediaRows: media?.rows ?? [],
    history: history.entries ?? [],
    ready: Boolean(media?.active) && mediaReady && !history.loading,
    today: localDateStr(),
    storage,
  });

  /* ── The deck ── */
  const sourcesReady = prefsReady && listsReady && savedReady && trending?.attempt === attempt && mediaReady && !catalog.loading;
  // The picks a refresh has moved on from, for this visit.
  const passedRef = useRef(/** @type {Set<string>} */ (new Set()));
  const [deck, setDeck] = useState(/** @type {{ attempt: number, cards: import('./forYou.js').ForYouCard[] } | null} */ (null));
  useEffect(() => {
    if (!sourcesReady || deck?.attempt === attempt) return;
    const rows = media?.rows ?? [];
    const books = orderByTaste(catalogCards(catalog.picks, {
      titles: seedTitles({ mediaRows: rows, history: history.entries }),
      owned: new Set(rows.map(row => row?.media_item_id).filter(Boolean)),
      hidden: new Set(prefs.value.hidden),
    }), rows);
    const owned = ownedKeys(history.entries, watchlist.items, watching.items);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- dealt once per load, when every source has answered
    setDeck({
      attempt,
      cards: passedToBack(buildForYouDeck({
        screenCards: buildForYouFeed({
          forYou: recs.forYou,
          because: recs.because,
          saved: saved.value,
          trending: trending?.items ?? [],
          owned,
          prefs: prefs.value,
          starsByTitle: starsByTitle(history.entries),
        }),
        catalogCards: books,
        share: catalogShare({ mediaCount: rows.length, screenCount: owned.size }),
        prefs: prefs.value,
        access,
      }), passedRef.current),
    });
    // Dealt from what the sources held when they settled.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourcesReady, attempt]);
  const loading = !deck || deck.attempt !== attempt;
  const failed = !loading && deck.cards.length === 0 && trending?.ok === false;

  const [filter, setFilterState] = useState(() => forYouFilterFrom(initialFilter));
  const filterRef = useRef(filter);

  /* ── New: the old New Releases page, loaded only once New is chosen ── */
  // Three TMDB requests through the proxy (getRecentReleases), nothing on Supabase.
  const wantsNew = filter === 'new';
  const newRegion = region ?? getTmdbRegion();
  const [fresh, setFresh] = useState(/** @type {{ attempt: number, region: string, cards: import('./forYou.js').ForYouCard[] } | null} */ (null));
  const freshReady = fresh?.attempt === attempt && fresh.region === newRegion;
  useEffect(() => {
    if (!wantsNew || !prefsReady || !listsReady || freshReady) return undefined;
    let active = true;
    const owned = ownedKeys(history.entries, watchlist.items, watching.items);
    tmdb.getRecentReleases(FOR_YOU_NEW_DAYS)
      .catch(() => null)
      .then(data => {
        if (!active) return;
        setFresh({
          attempt,
          region: newRegion,
          cards: passedToBack(buildForYouNewCards({ movies: data?.movies ?? [], tv: data?.tv ?? [], owned, prefs: prefs.value, today: localDateStr(), access, region: newRegion }), passedRef.current),
        });
      });
    return () => { active = false; };
    // Dealt once per load, from what the lists held when New was first chosen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantsNew, prefsReady, listsReady, attempt, newRegion]);
  const newLoading = wantsNew && !freshReady;
  const [index, setIndex] = useState(0);
  /** @type {[Record<string, { saved?: boolean, seen?: boolean, stars?: number, hidden?: boolean, less?: { genre?: number, kind?: import('./forYou.js').ForYouKind } }>, Function]} */
  const [acted, setActed] = useState({});
  const [busy, setBusy] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [toast, setToast] = useState(/** @type {string | null} */ (null));

  const cards = useMemo(
    () => (filter === 'new' ? (freshReady ? fresh.cards : []) : filterForYou(deck?.cards ?? [], filter)),
    [deck, filter, fresh, freshReady],
  );
  const current = cards[index] ?? null;
  const state = current ? acted[current.key] ?? {} : {};
  // The free plan keeps something else: the pick shows, its saves are locked.
  const locked = current ? forYouLocked(current, access) : false;
  const patch = useCallback((key, change) => setActed(now => ({ ...now, [key]: { ...now[key], ...change } })), []);

  useEffect(() => {
    if (loading || !deck?.cards.length) return;
    oncePerSession(`for-you-viewed:${userId}`, () => track(EVENTS.FOR_YOU_VIEWED, { personal: isPersonalPick(deck.cards[0]), count: deck.cards.length }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  /* ── Details for the pick on screen ── */
  const [details, setDetails] = useState(/** @type {{ key: string, data: any }} */ ({ key: '', data: null }));
  const currentKey = current?.key ?? '';
  useEffect(() => {
    // A book, game or anime carries what its card shows: there is nothing to ask TMDB.
    if (!current || current.catalog) return undefined;
    let active = true;
    tmdb.getDetails(current.item.media_type, current.item.id)
      .then(result => { if (active) setDetails({ key: currentKey, data: result?.ok ? result.data : null }); })
      .catch(() => {});
    return () => { active = false; };
    // current is captured through currentKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentKey]);

  /* ── Moving ── */
  const lingerRef = useRef(/** @type {ReturnType<typeof setTimeout> | null} */ (null));
  const clearLinger = () => { if (lingerRef.current) { clearTimeout(lingerRef.current); lingerRef.current = null; } };
  useEffect(() => clearLinger, []);
  const move = useCallback((step) => {
    clearLinger();
    setToast(null);
    setSaveFailed(false);
    setIndex(now => Math.max(0, Math.min(cards.length, now + step)));
    if (step > 0) updatePrefs(noteMove);
  }, [cards.length, updatePrefs]);
  const next = useCallback(() => move(1), [move]);
  const previous = useCallback(() => move(-1), [move]);
  const setFilter = useCallback((value) => {
    clearLinger();
    setToast(null);
    setIndex(0);
    // Counted once per real change, never from inside a state updater (which React may run twice).
    if (filterRef.current !== value) track(EVENTS.FOR_YOU_FILTER_CHANGED, { filter: value });
    filterRef.current = value;
    setFilterState(value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const reload = useCallback(() => { clearLinger(); setIndex(0); setActed({}); setAttempt(n => n + 1); }, []);
  // Pull down for new picks: everything shown so far goes to the back of the
  // next deal (passedToBack), then the sources are read again.
  const refresh = useCallback(() => {
    const shown = cards.slice(0, index + 1);
    for (const card of shown) passedRef.current.add(card.key);
    track(EVENTS.FOR_YOU_REFRESHED, { filter: filterRef.current, passed: shown.length });
    setToast(null);
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards, index, reload]);

  /* ── Actions ── */
  // A book, game or anime is saved to the library (saveMediaItem reports its
  // own media_item_saved, with source for_you); a movie or show to the lists.
  const want = useCallback(async () => {
    if (!current || busy || state.saved || locked) return;
    setBusy(true);
    setSaveFailed(false);
    const ok = current.catalog
      ? (await saveMediaItem(current.item, 'planned', { source: 'for_you' })).ok
      : !!(await watchlist.addToList(current.item, { source: 'for_you' }));
    setBusy(false);
    if (!ok) { setSaveFailed(true); return; }
    patch(current.key, { saved: true });
    setToast(current.key);
  }, [current, busy, state.saved, locked, watchlist, patch]);

  const undoWant = useCallback(async () => {
    if (!current || !state.saved) return;
    setToast(null);
    if (current.catalog) {
      const { row } = await loadLibraryRow(current.item.id);
      if (row) await removeMediaItem(row.id, { source: 'for_you' });
    } else {
      await watchlist.removeFromList(current.item.id);
    }
    patch(current.key, { saved: false });
  }, [current, state.saved, watchlist, patch]);

  const seen = useCallback(async () => {
    if (!current || busy || state.seen || locked) return;
    setBusy(true);
    setSaveFailed(false);
    const ok = current.catalog
      ? (await saveMediaItem(current.item, 'finished', { source: 'for_you' })).ok
      : !!(await history.logWatched(current.item));
    setBusy(false);
    if (!ok) { setSaveFailed(true); return; }
    setToast(null);
    patch(current.key, { seen: true });
  }, [current, busy, state.seen, locked, history, patch]);

  const rate = useCallback(async (stars) => {
    if (!current || !state.seen) return;
    patch(current.key, { stars });
    clearLinger();
    if (current.catalog) {
      const { row } = await loadLibraryRow(current.item.id);
      if (row) await updateMediaItem(row, { rating: stars }, { source: 'for_you' });
    } else {
      await history.updateEntry(current.item.id, { rating: starsToRating(stars) }, current.item.media_type);
    }
    // "Moves on after 3 seconds": long enough to change the answer.
    lingerRef.current = setTimeout(() => { lingerRef.current = null; setIndex(now => Math.min(cards.length, now + 1)); }, RATE_LINGER_MS);
  }, [current, state.seen, history, patch, cards.length]);

  const notForMe = useCallback(() => {
    if (!current || state.hidden) return;
    setToast(null);
    patch(current.key, { hidden: true, less: {} });
    updatePrefs(p => hideCard(p, current.key));
    track(EVENTS.FOR_YOU_DISMISSED, { media_type: current.item.media_type, kind: current.kind, reason_type: current.reason.type });
  }, [current, state.hidden, patch, updatePrefs, track]);

  const undoNotForMe = useCallback(() => {
    if (!current || !state.hidden) return;
    const less = state.less ?? {};
    patch(current.key, { hidden: false, less: {} });
    updatePrefs(p => unhideCard(p, current.key, { genre: less.genre ?? null, kind: less.kind ?? null }));
  }, [current, state.hidden, state.less, patch, updatePrefs]);

  const chips = useMemo(() => (current ? notForMeChips(current, genreNames) : null), [current, genreNames]);
  const askLess = useCallback((/** @type {'genre' | 'kind'} */ ask) => {
    if (!current || !state.hidden || !chips) return;
    if (ask === 'genre' && chips.genre) {
      const id = chips.genre.id;
      patch(current.key, { less: { ...state.less, genre: id } });
      updatePrefs(p => showLessGenre(p, id));
    } else if (ask === 'kind') {
      patch(current.key, { less: { ...state.less, kind: chips.kind } });
      updatePrefs(p => showFewerKind(p, chips.kind));
    } else return;
    track(EVENTS.FOR_YOU_LESS_ASKED, { ask });
  }, [current, state.hidden, state.less, chips, patch, updatePrefs, track]);

  // "Your taste so far": what the viewer has watched, plus what they saved here.
  const taste = useMemo(() => {
    const savedHere = (deck?.cards ?? []).filter(card => acted[card.key]?.saved).map(card => card.item);
    return {
      tags: tasteTags([...(history.entries ?? []), ...savedHere], genreNames),
      saved: (watchlist.items ?? []).length,
      rated: (history.entries ?? []).filter(row => Number(row?.rating) > 0).length,
      skipped: prefs.value.hidden.length,
    };
  }, [deck, acted, history.entries, watchlist.items, genreNames, prefs.value.hidden.length]);

  return {
    loading,
    failed,
    filter,
    setFilter,
    cards,
    index,
    current,
    /** The deck ran out: the viewer moved past the last pick. */
    finished: !loading && !current && cards.length > 0,
    /** Nothing of this kind (or nothing at all) to show. */
    empty: !loading && !failed && !newLoading && cards.length === 0,
    /** New was chosen and its releases are still on the way. */
    filterLoading: !loading && newLoading,
    details: details.key === currentKey ? details.data : null,
    genreNames,
    comingUp: cards.slice(index + 1, index + 1 + COMING_UP_COUNT),
    state,
    /** The free plan keeps something else: show the Premium lock instead of the saves. */
    locked,
    /** The free-plan group the pick belongs to (FREE_PLAN.names), for the locked line. */
    lockedGroup: locked && current ? forYouGroup(current) : null,
    chips,
    toast: !!current && toast === current.key,
    busy,
    saveFailed,
    swipeHint: prefsReady && showSwipeHint(prefs.value),
    taste,
    hasPrevious: index > 0,
    hasNext: index < cards.length,
    next,
    previous,
    want,
    undoWant,
    seen,
    rate,
    notForMe,
    undoNotForMe,
    askLess,
    reload,
    refresh,
  };
}
