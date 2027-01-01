// Search: the data and the saves behind SearchStageBView.jsx. Searching is
// the same shared hook the palette uses (@plot/core/useUnifiedSearch.js), so
// the page and the palette return the same results.
//
// A sentence that reads as a request ("a funny movie under 2 hours") also
// gets titles that fit it, from @plot/core/searchMatches.js. That is ordinary
// search: nothing typed here is counted, kept or recorded on the account.
// "Describe search" (counted, with a free daily allowance) is on iPhone only
// since 22 Dec 2026 (Savannah).
import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { collectionPath, customListKey } from '@plot/core/listCollections.js';
import { canCreateCustomList } from '@plot/core/premium.js';
import SmartListStageBDialog from './SmartListStageBDialog.jsx';
import UpgradeSheet from '../UpgradeSheet.jsx';
import { tmdb } from '@plot/core/tmdb.js';
import { useRecentSearches } from '@plot/core/useRecentSearches.js';
import { useUnifiedSearch } from '@plot/core/useUnifiedSearch.js';
import { describeSearchResult } from '@plot/core/search.js';
import { countSearchKinds, filterSearchRows, searchKindFromParam, searchRowMeta, searchRows } from '@plot/core/searchStageB.js';
import { useSearchTrending } from '@plot/core/useSearchStageB.js';
import { useSearchMatches } from '@plot/core/searchMatches.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { catalogResultCard } from '@plot/core/mediaShelves.js';
import { mediaItemPath } from '@plot/core/navigation.js';
import { PUBLIC_PROFILES_ENABLED } from '@plot/core/features.js';
import { SEARCH_STAGE_B } from '@plot/core/copy/searchStageB.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { useApp } from '../../hooks/useApp.js';
import { useGenres } from '../../hooks/useGenres.js';
import { posterUrl, profileUrl } from '../../utils/images.js';
import { track, EVENTS } from '../../lib/analytics.js';
import SearchStageBView from './SearchStageBView.jsx';
import { readStorage, writeStorage } from '../../utils/storage.js';

// Recent searches stay on this browser, one list per account (Privacy page:
// "your recent searches on this device"). Module-level so it is stable.
const RECENT_STORAGE = {
  getItem: (/** @type {string} */ key) => readStorage(key),
  setItem: (/** @type {string} */ key, /** @type {string} */ value) => { writeStorage(key, value); },
};

const S = SEARCH_STAGE_B;

export default function SearchStageB() {
  const { openPanel, watchlist, watching, history, user, profile, customLists, screenReadOnly, premiumExtras } = useApp();
  const navigate = useNavigate();
  const { genres } = useGenres();
  const [savingRules, setSavingRules] = useState(null);
  const [atCap, setAtCap] = useState(false);
  const hitCap = () => { setSavingRules(null); setAtCap(true); };
  const [query, setQuery] = useState('');
  // `/search?kind=book` opens on Books (the "Add a book or game" tip on Home).
  const [params] = useSearchParams();
  const [kind, setKind] = useState(() => searchKindFromParam(params.get('kind')));

  // The viewer's own titles lead the list, as they do in the palette.
  const library = useMemo(() => [
    ...(watching.items || []).map(r => ({ ...r, media_type: r.media_type || 'tv', status: 'watching' })),
    ...(watchlist.items || []).map(r => ({ ...r, status: 'saved' })),
    ...(history.entries || []).map(r => ({ ...r, status: 'watched' })),
  ], [watching.items, watchlist.items, history.entries]);
  const onSearched = useCallback(({ scope, term, resultCount }) => {
    // Never the raw query (PII): length only.
    track(EVENTS.SEARCH_PERFORMED, { mode: scope, query_length: term.length, result_count: resultCount });
  }, []);
  const { items, loading, catalogLoading, searched } = useUnifiedSearch(query, { signedIn: !!user, library, onSearched });
  const recent = useRecentSearches(user?.id, query, searched && !loading, setQuery, RECENT_STORAGE);
  const typing = query.trim().length > 0;
  const trending = useSearchTrending(tmdb, kind, { enabled: !typing });

  const rows = useMemo(() => searchRows(items, {
    isSaved: (id) => watchlist.isInList(id),
    isWatching: (id) => watching.isWatching(id),
    isWatched: (id, type) => history.isWatched(id, type),
  }), [items, watchlist, watching, history]);
  const counts = useMemo(() => countSearchKinds(rows, { catalogLoading }), [rows, catalogLoading]);
  const shown = useMemo(() => filterSearchRows(rows, kind), [rows, kind]);

  const textFor = useCallback((row) => {
    const data = row.item;
    if (row.type === 'title') return { title: data.title, meta: searchRowMeta(row, describeSearchResult(data, genres).genres) };
    if (row.type === 'person') {
      const knownFor = (data.known_for || []).map(k => k.title || k.name).filter(Boolean).slice(0, 2).join(', ');
      return { title: data.name, meta: [data.known_for_department, knownFor].filter(Boolean).join(' · '), kind: S.rowKind.person, image: profileUrl(data.profile_path, 'w185'), round: true };
    }
    if (row.type === 'friend') return { title: data.display_name || data.username, meta: `@${data.username}`, kind: S.rowKind.friend, image: data.avatar_url || null, round: true };
    if (row.type === 'catalog') {
      const card = catalogResultCard(data);
      return { title: card.title, meta: card.meta, kind: card.kindLabel, image: card.coverUrl };
    }
    return { title: data.name, meta: '', kind: S.rowKind.collection, image: posterUrl(data.poster_path, 'w92') };
  }, [genres]);

  // The names the search found, for the "is this a title or a request" rule.
  const names = useMemo(() => items.map(item => item.data?.title || item.data?.name || null), [items]);
  const fits = useSearchMatches({
    query,
    titles: names,
    settled: searched && !loading,
    enabled: !!user,
    userId: user?.id,
    watchlistItems: watchlist.items,
    watchlistReady: !watchlist.loading,
    streamingProviders: profile?.streaming_providers,
    region: profile?.region || DEFAULT_REGION,
  });

  const [busyKey, setBusyKey] = useState(/** @type {string | null} */ (null));
  const [saveFailed, setSaveFailed] = useState(false);
  const rowKey = (item) => rows.find(row => row.type === 'title' && row.item.id === item.id && row.item.media_type === item.media_type)?.key ?? null;
  const onToggleSave = useCallback(async (item) => {
    setSaveFailed(false);
    await watchlist.toggle(item, { source: 'search' });
  }, [watchlist]);
  const onSeen = async (item) => {
    setBusyKey(rowKey(item));
    setSaveFailed(false);
    const data = await history.logWatched(item);
    setBusyKey(null);
    if (!data) setSaveFailed(true);
  };
  const onOpen = useCallback((item) => openPanel(item.id, item.media_type, 'search'), [openPanel]);
  const onOpenOther = (row) => {
    if (row.type === 'collection') openPanel(row.item.id, 'collection', 'search');
    else if (row.type === 'person') openPanel(row.item.id, 'person', 'search');
    else if (row.type === 'friend' && PUBLIC_PROFILES_ENABLED) navigate(`/u/${row.item.username}`);
    else if (row.type === 'catalog') navigate(mediaItemPath(row.item.id));
  };

  return (
    <>
    <SearchStageBView
      query={query}
      recent={recent}
      onQuery={setQuery}
      kind={kind}
      onKind={setKind}
      trending={trending}
      // Movies and TV read-only on the free plan (core/freeType.js screenReadOnly):
      // no save or seen button on a title, and one line that says why.
      readOnlyNote={screenReadOnly ? FREE_PLAN.readOnly.screen : null}
      cards={{ kindOf: pickKind, isSaved: (item) => watchlist.isInList(item.id), onOpen, onToggleSave: screenReadOnly ? null : onToggleSave, art: (path, size) => (path ? posterUrl(path, size) : null) }}
      results={typing ? { rows: shown, counts, loading, searched, textFor, busyKey, saveFailed, actions: { onOpen, onOpenOther, onToggleSave: screenReadOnly ? null : onToggleSave, onSeen: screenReadOnly ? null : onSeen } } : null}
      matches={typing && fits.placement !== 'none' ? { lead: fits.placement === 'lead', loading: fits.loading, items: fits.items, onCreate: !screenReadOnly && fits.rules ? () => setSavingRules(fits.rules) : null, onOpen: (item) => { fits.open(item); onOpen(item); } } : null}
      autoFocus
    />
    {savingRules && (
      <SmartListStageBDialog
        lists={[...customLists.lists.filter(list => list.role !== 'member'), ...customLists.smartLists]}
        initialRules={savingRules}
        canCreate={canCreateCustomList(customLists.ownedCount, premiumExtras)}
        onConfirm={async (name, rules) => {
          const created = await customLists.createSmartList(name, rules, { undo: true });
          if (created) {
            setSavingRules(null);
            navigate(collectionPath(customListKey(created.id)));
          }
          return created;
        }}
        onClose={() => setSavingRules(null)}
        onPremium={hitCap}
        onLocked={hitCap}
        onLimit={hitCap}
      />
    )}
    {atCap && <UpgradeSheet reason="lists" onClose={() => setAtCap(false)} />}
    </>
  );
}
