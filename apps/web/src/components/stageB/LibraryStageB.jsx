// Library: the data behind LibraryStageBView.jsx. The shelves are the
// existing lists (useApp), shaped by rules shared with the iPhone app in
// @plot/core/libraryStageB.js. Each custom list still opens its own page
// (/my-lists/:key), and creating one is the live Library's dialog.
import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  filterLibrary, libraryCounts, libraryListCard, libraryPrefsKey, libraryShelves, LIBRARY_KINDS, parseLibraryPrefs, sortLibrary,
} from '@plot/core/libraryStageB.js';
import { collectionPath, customListKey } from '@plot/core/listCollections.js';
import { canTrack } from '@plot/core/freeType.js';
import { canCreateCustomList } from '@plot/core/premium.js';
import { useApp } from '../../hooks/useApp.js';
import { readStorage, writeStorage } from '../../utils/storage.js';
import { track, EVENTS } from '../../lib/analytics.js';
import { CreateListModal } from '../ListSections.jsx';
import UpgradeSheet from '../UpgradeSheet.jsx';
import LibraryStageBView from './LibraryStageBView.jsx';

import { TrialStageBReadOnly } from './TrialStageBNotice.jsx';
import { HISTORY_STAGE_B } from '@plot/core/copy/historyStageB.js';
import { SMART_LIST_STAGE_B } from '@plot/core/copy/smartListStageB.js';

export default function LibraryStageB() {
  const { openPanel, watchlist, watching, history, customLists, profile, user, screenReadOnly, planAccess } = useApp();
  // The kinds their free plan has made read-only get a quiet tag on their chip.
  const readOnlyKinds = LIBRARY_KINDS.filter(id => id !== 'all' && !canTrack(planAccess, id));
  const navigate = useNavigate();
  const userId = user?.id ?? null;
  const [kind, setKind] = useState('all');
  const [tab, setTab] = useState('want');
  const [prefs, setPrefs] = useState(() => parseLibraryPrefs(userId ? readStorage(libraryPrefsKey(userId)) : null));
  const savePrefs = (change) => setPrefs(now => {
    const next = { ...now, ...change };
    if (userId) writeStorage(libraryPrefsKey(userId), JSON.stringify(next));
    return next;
  });

  const shelves = useMemo(
    () => libraryShelves({ watchlist: watchlist.items, watching: watching.items, history: history.entries }),
    [watchlist.items, watching.items, history.entries],
  );
  // Smart lists find their own titles and live on their own pages; these are the lists a person fills.
  const ownLists = customLists.lists;
  const lists = useMemo(() => (ownLists ?? []).map(libraryListCard), [ownLists]);
  const counts = useMemo(() => libraryCounts(shelves, lists.length, kind), [shelves, lists.length, kind]);
  const shelf = tab === 'lists' ? null : shelves[tab];
  const items = useMemo(() => sortLibrary(filterLibrary(shelf ?? [], kind), prefs.sort), [shelf, kind, prefs.sort]);

  // Free accounts have a cap on lists; the database is the authority and this is the friendlier notice.
  const newListRef = useRef(null);
  const [creating, setCreating] = useState(false);
  const [capNotice, setCapNotice] = useState(false);
  const hitCap = () => { track(EVENTS.PREMIUM_GATE_HIT, { feature: 'custom_lists' }); setCreating(false); setCapNotice(true); };
  const requestCreate = () => {
    if (!canCreateCustomList(customLists.ownedCount ?? ownLists.length, profile)) { hitCap(); return; }
    setCreating(true);
  };
  const create = async (name) => {
    const created = await customLists.createList(name, { undo: true });
    if (created) { setCreating(false); setTab('lists'); }
    return created;
  };

  const loading = watchlist.loading || watching.loading || history.loading || customLists.loading;
  return (
    <>
      <TrialStageBReadOnly />
      <LibraryStageBView
        kind={kind}
        readOnlyKinds={readOnlyKinds}
        onKind={setKind}
        tab={tab}
        onTab={setTab}
        counts={counts}
        items={items}
        lists={lists}
        hasAny={(shelf ?? []).length > 0}
        loading={loading}
        view={prefs.view}
        onView={(view) => savePrefs({ view })}
        sort={prefs.sort}
        onSort={(sort) => savePrefs({ sort })}
        onNewList={screenReadOnly ? null : requestCreate}
        newListRef={newListRef}
        onOpen={(item) => openPanel(item.tmdbId, item.mediaType, 'library')}
        onUnsave={screenReadOnly ? null : (item) => watchlist.toggle({ id: item.tmdbId, media_type: item.mediaType, title: item.title, poster_path: item.posterPath }, { source: 'library' })}
        onOpenList={(card) => navigate(collectionPath(customListKey(card.id)))}
        more={tab === 'watched' ? { label: HISTORY_STAGE_B.title, onOpen: () => navigate('/history') }
          : tab === 'lists' ? { label: SMART_LIST_STAGE_B.title, onOpen: () => navigate('/smart-lists') }
          : null}
        onEmptyAction={tab === 'lists' ? (screenReadOnly ? null : requestCreate) : tab === 'want' ? () => navigate('/search') : null}
      />
      {capNotice && <UpgradeSheet reason="lists" onClose={() => setCapNotice(false)} returnFocusRef={newListRef} />}
      {creating && <CreateListModal lists={ownLists} onConfirm={create} onClose={() => setCreating(false)} onLimit={hitCap} />}
    </>
  );
}
