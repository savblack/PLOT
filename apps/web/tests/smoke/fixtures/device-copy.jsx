// Local browser-test entry only. No live auth, media API or user data.
//
// The real watchlist and history hooks against an in-memory database, with
// the web app's real storage for the copy kept on the device. The address
// decides who is signed in (?user=), what the server holds (?server=more) and
// whether its answers are held back until "Let the server answer" is pressed
// (?hold=1), which is how a test can look at the page before any answer.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { configure } from '@plot/core/config.js';
import { flushSnapshots } from '@plot/core/deviceSnapshot.js';
import { useWatchlist } from '@plot/core/useWatchlist.js';
import { useHistory } from '@plot/core/useHistory.js';
import { createInMemorySupabase } from '@plot/core/tests/support/inMemorySupabase.js';
import { snapshotStorage } from '../../../src/utils/snapshotStorage.js';
import { clearCachedSession } from '../../../src/utils/sessionCache.js';

const params = new URLSearchParams(window.location.search);
const userId = params.get('user') || 'ann';
const more = params.get('server') === 'more';

const row = (id, owner, title) => ({ id, user_id: owner, list_id: `list-${owner}`, tmdb_id: Number(id.replace(/\D/g, '')), media_type: 'movie', title, created_at: `2026-12-0${id.replace(/\D/g, '')}T00:00:00Z` });
const client = createInMemorySupabase({
  tables: {
    media_integrations: [],
    lists: [{ id: 'list-ann', user_id: 'ann', name: 'Watchlist' }, { id: 'list-bob', user_id: 'bob', name: 'Watchlist' }],
    list_items: [
      row('i1', 'ann', 'First Saved'),
      row('i2', 'ann', 'Second Saved'),
      ...(more ? [row('i3', 'ann', 'Saved On Another Device')] : []),
      row('i9', 'bob', 'Someone Else Entirely'),
    ],
    history: [{ id: 'h1', user_id: 'ann', tmdb_id: 41, media_type: 'movie', title: 'Watched Once', watched_at: '2026-12-01T00:00:00Z' }],
  },
  unique: { lists: ['user_id', 'name'] },
});

// Hold every answer from the server until released.
let release = () => {};
const gate = params.get('hold') ? new Promise((resolve) => { release = resolve; }) : Promise.resolve();
const from = client.from.bind(client);
client.from = (table) => Object.fromEntries(Object.entries(from(table)).map(([name, start]) => [name, (...args) => {
  const query = start(...args);
  const then = query.then.bind(query);
  query.then = (resolve, reject) => gate.then(() => then(resolve, reject));
  return query;
}]));

configure({ supabaseClient: client, snapshotStorage });

export function Fixture() {
  const watchlist = useWatchlist(userId);
  const history = useHistory(userId);
  const [answered, setAnswered] = useState(!params.get('hold'));
  return (
    <main>
      <p data-testid="server">{answered ? 'answered' : 'held'}</p>
      <p data-testid="watchlist-state">{watchlist.loading ? 'waiting' : 'showing'}</p>
      <ul aria-label="Watchlist">{watchlist.items.map(item => <li key={item.id}>{item.title}</li>)}</ul>
      <p data-testid="history-state">{history.loading ? 'waiting' : 'showing'}</p>
      <ul aria-label="History">{history.entries.map(entry => <li key={entry.id}>{entry.title}</li>)}</ul>
      <button onClick={() => { release(); setAnswered(true); }}>Let the server answer</button>
      <button onClick={() => flushSnapshots()}>Store the copy now</button>
      <button onClick={() => clearCachedSession()}>Sign out</button>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Fixture />);
