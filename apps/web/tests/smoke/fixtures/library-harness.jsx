// The real Library switch and the real /history redirect around two stand-in
// pages, on the app's own route paths. Signed out: nothing reaches a server.
import React from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import LibraryView, { HistoryRedirect } from '../../../src/components/LibraryView.jsx';

function Address() {
  const { pathname, search } = useLocation();
  return <p data-testid="address">{pathname}{search}</p>;
}

/** @param {{ start: string }} props  where the app "opens", so a test can start on an old link */
export default function Harness({ start }) {
  return (
    <MemoryRouter initialEntries={[start]}>
      <Address />
      <Routes>
        <Route path="/history" element={<HistoryRedirect />} />
        <Route path="/my-lists" element={<LibraryView lists={<p>Every list</p>} history={<p>Everything watched</p>} />} />
      </Routes>
    </MemoryRouter>
  );
}
