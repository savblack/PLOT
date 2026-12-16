// The real Library switch and the real /history redirect around two stand-in
// pages, on the app's own route paths. Signed out: nothing reaches a server.
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { libraryTabs } from '@plot/core/navigation.js';
import LibraryView, { HistoryRedirect } from '../../../src/components/LibraryView.jsx';
import { MediaLibraryGrid } from '../../../src/components/MediaLibraryView.jsx';

// The harness names its tabs itself, so both states are tested whichever way
// the app's own switch (MEDIA_CATALOG_ENABLED) points: with books, games and anime
// (?catalog=1) and without. It draws the real grid over made-up rows. The covers are inline pictures: one tall, one
// square (an audiobook), one missing.
const picture = (w, h, fill) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${fill}"/></svg>`)}`;
const row = (id, kind, status, title, cover_url, fields = {}) => ({
  id, media_item_id: `item-${id}`, status, progress_value: null, progress_unit: null, rating: null, note: null,
  media_items: { id: `item-${id}`, kind, title, cover_url }, ...fields,
});
const MEDIA_ROWS = [
  row('a', 'book', 'in_progress', 'A made-up book', picture(200, 300, '#7a8f5a'), { progress_value: 45, progress_unit: 'percent' }),
  row('b', 'audiobook', 'planned', 'A made-up audiobook', picture(300, 300, '#c96f8a')),
  row('c', 'game', 'finished', 'A made-up game', null),
  row('d', 'anime', 'in_progress', 'A made-up anime', picture(200, 300, '#5a7a8f')),
  row('e', 'manga', 'planned', 'A made-up manga', null),
];
const TABS_WITH_MEDIA = libraryTabs({ mediaCatalog: true });
const TABS_WITHOUT_MEDIA = libraryTabs({ mediaCatalog: false });

function Address() {
  const { pathname, search } = useLocation();
  return <p data-testid="address">{pathname}{search}</p>;
}

/** @param {{ start: string, catalog?: boolean }} props  where the app "opens", so a test can start on an old link; `catalog` is the app with books, games and anime on */
export default function Harness({ start, catalog = false }) {
  return (
    <MemoryRouter initialEntries={[start]}>
      <Address />
      <Routes>
        <Route path="/history" element={<HistoryRedirect />} />
        <Route path="/my-lists" element={<LibraryView lists={<p>Every list</p>} history={<p>Everything watched</p>} media={<MediaLibraryGrid rows={MEDIA_ROWS} />} tabs={catalog ? TABS_WITH_MEDIA : TABS_WITHOUT_MEDIA} />} />
      </Routes>
    </MemoryRouter>
  );
}
