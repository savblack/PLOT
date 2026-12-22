// Search: the data and the saves behind SearchStageBView.jsx. Searching is
// the same shared hook the palette uses (@plot/core/useUnifiedSearch.js), so
// the page and the palette return the same results.
//
// The same field takes a described request ("a funny movie under 2 hours").
// Enter sends it through @plot/core/useDescribeSearch.js, which reads it with
// the free rules (no language model on web, on purpose), counts it on the
// account (3 a day on Free) and draws the matches. Typing alone is a title
// search and is neither counted nor kept.
import { useCallback, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { tmdb } from '@plot/core/tmdb.js';
import { useUnifiedSearch } from '@plot/core/useUnifiedSearch.js';
import { describeSearchResult } from '@plot/core/search.js';
import { countSearchKinds, filterSearchRows, searchRowMeta, searchRows } from '@plot/core/searchStageB.js';
import { useSearchTrending } from '@plot/core/useSearchStageB.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { catalogResultCard } from '@plot/core/mediaShelves.js';
import { mediaItemPath } from '@plot/core/navigation.js';
import { PUBLIC_PROFILES_ENABLED } from '@plot/core/features.js';
import { cleanPickerText } from '@plot/core/pickerFromText.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { collectionPath, customListKey } from '@plot/core/listCollections.js';
import { smartListRulesFromPicker } from '@plot/core/smartLists.js';
import { useDescribeSearch } from '@plot/core/useDescribeSearch.js';
import { SEARCH_STAGE_B } from '@plot/core/copy/searchStageB.js';
import { useApp } from '../../hooks/useApp.js';
import { useGenres } from '../../hooks/useGenres.js';
import { posterUrl, profileUrl } from '../../utils/images.js';
import { track, EVENTS } from '../../lib/analytics.js';
import { premiumPlansPath } from '../../utils/premiumExplore.js';
import SearchStageBView from './SearchStageBView.jsx';
import SmartListStageBDialog from './SmartListStageBDialog.jsx';

const S = SEARCH_STAGE_B;

export default function SearchStageB() {
  const { openPanel, watchlist, watching, history, user, profile, customLists } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { genres } = useGenres();
  const [query, setQueryText] = useState('');
  const premium = isPremiumProfile(profile);
  const describe = useDescribeSearch({
    platform: 'web',
    userId: user?.id,
    premium,
    watchlistItems: watchlist.items,
    watchlistReady: !watchlist.loading,
    streamingProviders: profile?.streaming_providers,
    region: profile?.region || DEFAULT_REGION,
  });
  const { picker } = describe;
  // The matches belong to the request as typed: change the words and they go.
  const setQuery = (next) => {
    setQueryText(next);
    // That covers one still being read, a refused one and a missed one.
    if (describe.status !== 'idle' && cleanPickerText(next) !== describe.request) describe.clear();
  };
  const [savingList, setSavingList] = useState(false);
  const [kind, setKind] = useState(/** @type {import('@plot/core/searchStageB.js').SearchKindFilter} */ ('all'));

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
  const { items, loading, searched } = useUnifiedSearch(query, { signedIn: !!user, library, onSearched });
  const typing = query.trim().length > 0;
  const trending = useSearchTrending(tmdb, kind, { enabled: !typing });

  const rows = useMemo(() => searchRows(items, {
    isSaved: (id) => watchlist.isInList(id),
    isWatching: (id) => watching.isWatching(id),
    isWatched: (id, type) => history.isWatched(id, type),
  }), [items, watchlist, watching, history]);
  const counts = useMemo(() => countSearchKinds(rows), [rows]);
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

  // A sentence the rules cannot read is kept to be read later only when it is
  // not a title either; a plain title search is never stored.
  // Enter again on the request already showing is not a second search.
  const submitDescribed = () => {
    if (describe.status === 'ok' && cleanPickerText(query) === describe.request) return;
    void describe.submit(query, { keepMissed: searched && items.length === 0 });
  };
  const runAgain = (text) => { setQueryText(text); void describe.submit(text, { rerun: true }); };
  // Smart list rules cannot hold a typed subject or "like a title", so the
  // button is only offered for a request they can.
  const canSaveList = premium && !!customLists?.createSmartList && !picker.options.subjects?.length && !picker.options.like;
  const createList = async (name, rules) => {
    const created = await customLists.createSmartList(name, rules, { undo: true });
    if (created) {
      setSavingList(false);
      navigate(collectionPath(customListKey(created.id)));
    }
    return created;
  };

  return (
    <>
    <SearchStageBView
      describe={user ? {
        status: describe.status,
        request: describe.request,
        phase: picker.phase,
        matches: picker.results,
        reason: picker.topReason,
        left: describe.left,
        limit: describe.allowance?.limit ?? null,
        history: describe.history,
        premiumPath: premium ? null : premiumPlansPath(`${location.pathname}${location.search}`),
        onSubmit: submitDescribed,
        onAgain: runAgain,
        onOpen: (item) => { picker.openPick(item); onOpen(item); },
        onSaveSmartList: canSaveList ? () => setSavingList(true) : null,
      } : null}
      query={query}
      onQuery={setQuery}
      kind={kind}
      onKind={setKind}
      trending={trending}
      cards={{ kindOf: pickKind, isSaved: (item) => watchlist.isInList(item.id), onOpen, onToggleSave, art: (path, size) => (path ? posterUrl(path, size) : null) }}
      results={typing ? { rows: shown, counts, loading, searched, textFor, busyKey, saveFailed, actions: { onOpen, onOpenOther, onToggleSave, onSeen } } : null}
      autoFocus
    />
    {savingList && (
      <SmartListStageBDialog
        lists={[...(customLists.lists ?? []).filter(list => list.role !== 'member'), ...(customLists.smartLists ?? [])]}
        initialRules={smartListRulesFromPicker(picker.options, { hasServices: picker.hasServices })}
        premium={premium}
        onConfirm={createList}
        onClose={() => setSavingList(false)}
        onPremium={() => setSavingList(false)}
        onLocked={() => setSavingList(false)}
        onLimit={() => setSavingList(false)}
      />
    )}
    </>
  );
}
