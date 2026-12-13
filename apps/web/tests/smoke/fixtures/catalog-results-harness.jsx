// The real results list over made-up results, on the app's own route paths.
// Nothing reaches a server: a save only flips the button.
import React, { useState } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { typeAccess } from '@plot/core/freeType.js';
import { CatalogResultsList } from '../../../src/components/CatalogResults.jsx';

// Inline ids stand in for catalog rows; nothing here names a real title.
const RESULTS = [
  { id: 'item-a', kind: 'book', title: 'A made-up book', year: 1965, coverUrl: null, creators: [{ name: 'A Made-up Author' }] },
  { id: 'item-b', kind: 'game', title: 'A made-up game', year: 2025, coverUrl: null, creators: [] },
  { id: null, kind: 'book', title: 'A result with no id' },
];

function Address() {
  const { pathname } = useLocation();
  return <p data-testid="address">{pathname}</p>;
}

/** @param {{ keeps?: string|null }} props  the one thing a free account kept, or nothing for an account with everything */
export default function Harness({ keeps = null }) {
  const [saveState, setSaveState] = useState({});
  const [opened, setOpened] = useState(0);
  const access = typeAccess(keeps ? { freeType: keeps } : {});
  const list = (
    <CatalogResultsList
      results={RESULTS}
      saveState={saveState}
      access={access}
      onSave={item => setSaveState(held => ({ ...held, [item.id]: 'saved' }))}
      onOpen={() => setOpened(n => n + 1)}
    />
  );
  return (
    <MemoryRouter initialEntries={['/']}>
      <Address />
      <p data-testid="opened">{opened}</p>
      <Routes>
        <Route path="/" element={list} />
        <Route path="/media/:itemId" element={<p>The item page</p>} />
      </Routes>
    </MemoryRouter>
  );
}
