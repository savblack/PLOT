import { lazy, Suspense } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import {
  LIBRARY_TABS, LIBRARY_TAB_PARAM, libraryHistoryPath, libraryTabFromParams, titleForView,
} from '@plot/core/navigation.js';
import { loadHistoryView, loadMediaLibraryView, loadMyListsView } from '../routeChunks.js';
import LoadingSpinner from './LoadingSpinner.jsx';
import Segmented from './Segmented.jsx';

const MyListsView = lazy(loadMyListsView);
const HistoryView = lazy(loadHistoryView);
const MediaLibraryView = lazy(loadMediaLibraryView);

/* Library (/my-lists): everything you have saved and watched in one place
   (Savannah, 4 Dec 2026). It is the two pages that used to be separate menu
   items, My Lists and History, behind one switch. Neither page changed: each
   still owns its own data, filters and empty state. The tab is in the URL
   (?tab=history) so a link, Back and a refresh all land on the same one.
   Mobile parity: app/(app)/my-lists.tsx, where History is in the Show menu.
   Books, audiobooks, games and anime are a third tab (?tab=media), which is only in
   LIBRARY_TABS while MEDIA_CATALOG_ENABLED is on; off, the address falls back
   to Lists. Mobile has no screen for it yet.
   `lists`, `history` and `media` stand in for the pages in the smoke test
   (tests/smoke/library.spec.js), which has no session to load them with. */
/** @param {{ lists?: import('react').ReactNode, history?: import('react').ReactNode, media?: import('react').ReactNode, tabs?: typeof LIBRARY_TABS }} props */
export default function LibraryView({ lists = <MyListsView />, history = <HistoryView />, media = <MediaLibraryView />, tabs = LIBRARY_TABS }) {
  const [params, setParams] = useSearchParams();
  const tab = libraryTabFromParams(params, tabs);
  // Leaving History drops its own query (a stat filter, ?share=) with it, so
  // the other tabs never carry a filter that means nothing there.
  const choose = (next) => setParams(next === 'lists' ? {} : { [LIBRARY_TAB_PARAM]: next });
  const options = tabs.map(t => ({ value: t.id, label: t.label }));
  return (
    <>
      <div className="library-tabs">
        <Segmented options={options} value={tab} onChange={choose} ariaLabel={titleForView('my-lists')} />
      </div>
      <Suspense fallback={<LoadingSpinner />}>
        {tab === 'history' ? history : tab === 'media' ? media : lists}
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
