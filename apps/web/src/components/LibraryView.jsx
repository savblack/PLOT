import { lazy, Suspense } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import {
  LIBRARY_TABS, LIBRARY_TAB_PARAM, libraryHistoryPath, libraryTabFromParams, titleForView,
} from '@plot/core/navigation.js';
import { loadHistoryView, loadMyListsView } from '../routeChunks.js';
import LoadingSpinner from './LoadingSpinner.jsx';
import Segmented from './Segmented.jsx';

const MyListsView = lazy(loadMyListsView);
const HistoryView = lazy(loadHistoryView);

const TAB_OPTIONS = LIBRARY_TABS.map(tab => ({ value: tab.id, label: tab.label }));

/* Library (/my-lists): everything you have saved and watched in one place
   (Savannah, 4 Dec 2026). It is the two pages that used to be separate menu
   items, My Lists and History, behind one switch. Neither page changed: each
   still owns its own data, filters and empty state. The tab is in the URL
   (?tab=history) so a link, Back and a refresh all land on the same one.
   Mobile parity: app/(app)/my-lists.tsx, where History is in the Show menu.
   `lists` and `history` stand in for the two pages in the smoke test
   (tests/smoke/library.spec.js), which has no session to load them with. */
/** @param {{ lists?: import('react').ReactNode, history?: import('react').ReactNode }} props */
export default function LibraryView({ lists = <MyListsView />, history = <HistoryView /> }) {
  const [params, setParams] = useSearchParams();
  const tab = libraryTabFromParams(params);
  // Leaving History drops its own query (a stat filter, ?share=) with it, so
  // the Lists tab never carries a filter that means nothing there.
  const choose = (next) => setParams(next === 'history' ? { [LIBRARY_TAB_PARAM]: 'history' } : {});
  return (
    <>
      <div className="library-tabs">
        <Segmented options={TAB_OPTIONS} value={tab} onChange={choose} ariaLabel={titleForView('my-lists')} />
      </div>
      <Suspense fallback={<LoadingSpinner />}>
        {tab === 'history' ? history : lists}
      </Suspense>
    </>
  );
}

/* /history is History's old address. It still gets linked (emails, bookmarks,
   shared stat links), so it sends you to the same view inside Library and
   keeps the query it came with. */
export function HistoryRedirect() {
  const { search } = useLocation();
  return <Navigate to={libraryHistoryPath(search)} replace />;
}
