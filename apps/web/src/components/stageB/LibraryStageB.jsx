// Library: the data behind LibraryStageBView.jsx and LibraryStageBFilters.jsx.
// The shelves are the existing lists (useApp), shaped by rules shared with the
// iPhone app in @plot/core/libraryStageB.js: the chips, the search box, the
// filters and the sort apply to every shelf at once (libraryPage). Each custom
// list still opens its own page (/my-lists/:key), and creating one is the
// same dialog as before.
//
// Saved books, audiobooks, games, anime and manga are on the same shelves
// (useMediaLibrary, libraryShelvesWithMedia). They went missing when the old
// Library's "Books, games and anime" tab was removed and this page was never
// given them. One opens its own page (/media/:id), where its status is changed.
//
// Which shelf is open whole is in the address (/my-lists?shelf=want), so the
// browser's Back returns to the page of rows.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  libraryFavorites, libraryFilterCount, libraryFiltersAppliedProps, libraryGenres, libraryKinds, libraryListCard, libraryPage, libraryPageUnderPickUp, libraryPrefsKey,
  libraryServiceCandidates, libraryShelvesWithMedia, parseLibraryPrefs, sameLibraryFilters, LIBRARY_TABS_B, NO_LIBRARY_FILTERS,
} from '@plot/core/libraryStageB.js';
import { collectionPath, customListKey } from '@plot/core/listCollections.js';
import { canTrack } from '@plot/core/freeType.js';
import { canCreateCustomList } from '@plot/core/premium.js';
import { FAVOURITES_ENABLED, INSIGHTS_ENABLED, MEDIA_CATALOG_ENABLED } from '@plot/core/features.js';
import { favoriteWords } from '@plot/core/spelling.js';
import { useNewsCards } from './useNewsCards.js';
import { insightsTypeKey } from '@plot/core/insights.js';
import { mediaItemPath } from '@plot/core/navigation.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { pickerProviderIds } from '@plot/core/tonightPicker.js';
import { useGenres } from '@plot/core/useGenres.js';
import { useContinueWatching } from '@plot/core/useHomeShelves.js';
import { useLibraryAvailability } from '@plot/core/useLibraryAvailability.js';
import { useMediaLibrary } from '@plot/core/useMediaLibrary.js';
import { tmdb } from '@plot/core/tmdb.js';
import { HISTORY_STAGE_B } from '@plot/core/copy/historyStageB.js';
import { LIBRARY_STAGE_B } from '@plot/core/copy/libraryStageB.js';
import { SMART_LIST_STAGE_B } from '@plot/core/copy/smartListStageB.js';
import { useApp } from '../../hooks/useApp.js';
import { useShareTitle } from '../../hooks/useShareTitle.js';
import { readStorage, writeStorage } from '../../utils/storage.js';
import { track, EVENTS } from '../../lib/analytics.js';
import { CreateListModal } from '../ListSections.jsx';
import UpgradeSheet from '../UpgradeSheet.jsx';
import LibraryStageBFilters from './LibraryStageBFilters.jsx';
import LibraryStageBView from './LibraryStageBView.jsx';
import { TrialStageBReadOnly } from './TrialStageBNotice.jsx';

const L = LIBRARY_STAGE_B;
const PG = L.page;
const NO_ROWS = [];
const getTVDetails = (id) => tmdb.getTVDetails(id);
// Books and Games get a chip only while the catalog is on.
const KINDS = libraryKinds({ mediaCatalog: MEDIA_CATALOG_ENABLED });

export default function LibraryStageB() {
  const { openPanel, watchlist, watching, history, favorites, customLists, profile, user, screenReadOnly, planAccess, premiumExtras } = useApp();
  // The kinds their free plan has made read-only get a quiet tag on their chip.
  const readOnlyKinds = KINDS.filter(id => id !== 'all' && !canTrack(planAccess, id));
  const navigate = useNavigate();
  const userId = user?.id ?? null;

  // The page of rows, one shelf whole, or every list.
  const [params, setParams] = useSearchParams();
  const asked = params.get('shelf');
  const showing = LIBRARY_TABS_B.includes(asked) ? asked : 'page';
  const show = (next) => {
    setParams(now => {
      const out = new URLSearchParams(now);
      if (next === 'page') out.delete('shelf'); else out.set('shelf', next);
      return out;
    });
  };
  // A shelf opens at its top, not wherever the page of rows was scrolled to (the app scrolls inside .app-main).
  const shown = useRef(showing);
  useEffect(() => {
    if (shown.current === showing) return;
    shown.current = showing;
    document.querySelector('.app-main')?.scrollTo(0, 0);
  }, [showing]);

  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState(NO_LIBRARY_FILTERS);
  // Grid / List and the sort are remembered on this device.
  const [prefs, setPrefs] = useState(() => parseLibraryPrefs(userId ? readStorage(libraryPrefsKey(userId)) : null));
  const savePrefs = (change) => setPrefs(now => {
    const next = { ...now, ...change };
    if (userId) writeStorage(libraryPrefsKey(userId), JSON.stringify(next));
    return next;
  });

  // What is saved from the catalog. It is read again each time the page opens,
  // so a status changed on a book's own page shows on the way back.
  // Shared with Home's read (useMediaLibrary userId): Home then the Library is one request.
  const media = useMediaLibrary({ signedIn: Boolean(userId), userId });
  const shelves = useMemo(
    () => libraryShelvesWithMedia({ watchlist: watchlist.items, watching: watching.items, history: history.entries, media: media.rows }),
    [watchlist.items, watching.items, history.entries, media.rows],
  );
  // "Only on my services": each title in In progress and Want is looked up live, a batch at a time.
  const providerIds = useMemo(() => pickerProviderIds(profile?.streaming_providers), [profile?.streaming_providers]);
  const candidates = useMemo(
    () => libraryServiceCandidates(shelves, { kind, query, filters, sort: prefs.sort }),
    [shelves, kind, query, filters, prefs.sort],
  );
  const services = useLibraryAvailability({
    enabled: filters.services, items: candidates, region: profile?.region || DEFAULT_REGION, providerIds,
  });
  // Every shelf after the chip, the search box, the filters and the sort.
  const page = useMemo(
    () => libraryPage(shelves, { kind, query, filters, sort: prefs.sort, available: services.available }),
    [shelves, kind, query, filters, prefs.sort, services.available],
  );
  const { toCard, readingList } = useNewsCards({ userId: user?.id, openPanel, source: 'reading_list' });
  // The Favorites shelf: the same chip, search, filters and sort, without the services lookup.
  const favoriteItems = useMemo(
    () => (FAVOURITES_ENABLED ? libraryFavorites(favorites?.favorites, { kind, query, filters, sort: prefs.sort }) : []),
    [favorites?.favorites, kind, query, filters, prefs.sort],
  );
  // The Genre filter offers only genres a title here carries.
  const { genres } = useGenres();
  const genreOptions = useMemo(() => libraryGenres(shelves, kind, genres), [shelves, kind, genres]);
  // While "only on my services" still has titles to look up, the count is not settled.
  const settling = filters.services && (services.checking || services.hasMore);
  // A genre is dropped when the kind picked has no title in it: its chip would be gone from the panel.
  const chooseKind = (id) => {
    setKind(id);
    if (filters.genre !== 'any' && !libraryGenres(shelves, id, genres).some(g => g.id === filters.genre)) {
      setFilters({ ...filters, genre: 'any' });
    }
  };
  const filterCount = libraryFilterCount(filters);
  const narrowed = filterCount > 0 || query.trim() !== '';
  // Smart lists find their own titles and live on their own pages; these are the lists a person fills.
  const ownLists = customLists.lists;
  const lists = useMemo(() => (ownLists ?? []).map(libraryListCard), [ownLists]);

  // The show to pick up: the newest one with an episode out and unwatched.
  const { items: continueItems } = useContinueWatching(watching.items ?? NO_ROWS, getTVDetails);
  const { shareTitle } = useShareTitle();
  const next = showing === 'page' && !narrowed && (kind === 'all' || kind === 'tv') ? continueItems[0] ?? null : null;
  const pickUp = next && {
    title: next.title, posterPath: next.posterPath, season: next.season, episode: next.episode, progress: next.progress,
    onOpen: () => openPanel(next.tmdbId, 'tv', 'library'),
    onShare: () => shareTitle({ tmdbId: next.tmdbId, mediaType: 'tv', title: next.title, source: 'library' }),
  };

  // One show in progress, and it is the one on the card above: it is not drawn a second time.
  const pickUpId = next?.tmdbId ?? null;
  const shownPage = useMemo(() => libraryPageUnderPickUp(page, pickUpId == null ? null : { tmdbId: pickUpId }), [page, pickUpId]);

  // The Insights card names the watching type the Insights page last worked out on this device.
  // Insights is about watching, so its card counts movies and shows only.
  const watchedOnScreen = useMemo(() => shelves.watched.filter(item => item.tmdbId != null), [shelves.watched]);
  const insights = INSIGHTS_ENABLED && watchedOnScreen.length > 0 ? {
    artPath: watchedOnScreen[0]?.posterPath ?? null,
    typeName: (userId && readStorage(insightsTypeKey(userId))) || null,
    counts: [['all', L.tabs.watched], ['movie', L.kinds.movie], ['tv', L.kinds.tv], ['anime', L.kinds.anime]].map(([id, label]) => ({
      label, count: id === 'all' ? watchedOnScreen.length : watchedOnScreen.filter(item => item.kind === id).length,
    })),
    onOpen: () => navigate('/insights'),
  } : null;

  // Free accounts have a cap on lists; the database is the authority and this is the friendlier notice.
  const newListRef = useRef(null);
  const [creating, setCreating] = useState(false);
  const [capNotice, setCapNotice] = useState(false);
  const hitCap = () => { track(EVENTS.PREMIUM_GATE_HIT, { feature: 'custom_lists' }); setCreating(false); setCapNotice(true); };
  const requestCreate = () => {
    if (!canCreateCustomList(customLists.ownedCount ?? ownLists.length, premiumExtras)) { hitCap(); return; }
    setCreating(true);
  };
  const create = async (name) => {
    const created = await customLists.createList(name, { undo: true });
    if (created) { setCreating(false); show('lists'); }
    return created;
  };

  // One event when the panel closes with a filter on; closing it as it was opened is not one.
  const filtersRef = useRef(null);
  const filtersAtOpen = useRef(NO_LIBRARY_FILTERS);
  const [panel, setPanel] = useState(false);
  const openPanelOfFilters = () => { filtersAtOpen.current = filters; setPanel(true); };
  const closePanelOfFilters = () => {
    setPanel(false);
    if (sameLibraryFilters(filters, filtersAtOpen.current)) return;
    const props = libraryFiltersAppliedProps({ filters, sort: prefs.sort, kind, matches: settling ? null : page.total });
    if (props) track(EVENTS.LIBRARY_FILTERS_APPLIED, props);
  };

  // A second read of the catalog rows keeps the page up; only the first one waits.
  const loading = watchlist.loading || watching.loading || history.loading || customLists.loading || (media.loading && media.rows.length === 0);
  return (
    <>
      <TrialStageBReadOnly />
      <LibraryStageBView
        showing={showing}
        onShow={show}
        kind={kind}
        kinds={KINDS}
        readOnlyKinds={readOnlyKinds}
        onKind={chooseKind}
        query={query}
        onQuery={setQuery}
        filterCount={filterCount}
        filterNames={PG.filterNames(filters, id => genreOptions.find(g => g.id === id)?.name)}
        onOpenFilters={openPanelOfFilters}
        filtersRef={filtersRef}
        onClear={() => { setFilters(NO_LIBRARY_FILTERS); setQuery(''); }}
        page={shownPage}
        saved={{ want: shelves.want.length, watching: shelves.watching.length, watched: shelves.watched.length }}
        readingList={readingList.map(toCard)}
        favorites={FAVOURITES_ENABLED ? { title: favoriteWords(profile?.region).plural, items: favoriteItems, none: !screenReadOnly && favorites?.loading === false && (favorites?.favorites?.length ?? 0) === 0 } : null}
        lists={lists}
        pickUp={pickUp}
        insights={insights}
        services={settling ? { checking: services.checking, checked: services.checked, total: services.total, hasMore: services.hasMore, onMore: services.more } : null}
        loading={loading}
        view={prefs.view}
        onView={(view) => savePrefs({ view })}
        onNewList={screenReadOnly ? null : requestCreate}
        newListRef={newListRef}
        onOpen={(item) => (item.mediaItemId ? navigate(mediaItemPath(item.mediaItemId)) : openPanel(item.tmdbId, item.mediaType, 'library'))}
        onUnsave={screenReadOnly ? null : (item) => watchlist.toggle({ id: item.tmdbId, media_type: item.mediaType, title: item.title, poster_path: item.posterPath }, { source: 'library' })}
        onOpenList={(card) => navigate(collectionPath(customListKey(card.id)))}
        onFindTitles={() => navigate('/search')}
        more={showing === 'watched' ? { label: HISTORY_STAGE_B.title, onOpen: () => navigate('/history') }
          : showing === 'lists' ? { label: SMART_LIST_STAGE_B.title, onOpen: () => navigate('/smart-lists') }
          : null}
      />
      {panel && (
        <LibraryStageBFilters
          sort={prefs.sort}
          onSort={(sort) => savePrefs({ sort })}
          filters={filters}
          onFilters={setFilters}
          genres={genreOptions}
          hasServices={providerIds.length > 0}
          total={settling ? null : page.total}
          onClose={closePanelOfFilters}
          returnFocusRef={filtersRef}
        />
      )}
      {capNotice && <UpgradeSheet reason="lists" onClose={() => setCapNotice(false)} returnFocusRef={newListRef} />}
      {creating && <CreateListModal lists={ownLists} onConfirm={create} onClose={() => setCreating(false)} onLimit={hitCap} />}
    </>
  );
}
