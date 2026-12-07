// The real page for a book, audiobook or game (MediaItemDetail) over made-up
// rows. Mounted by media-item.jsx for tests/smoke/media-item.spec.js. Nothing
// here reaches a server: each action only changes the row held in this page
// and is written to the log under it.
// ?kind=book|audiobook|game picks the item; ?saved=1 starts with it saved.
import React, { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { PROGRESS_UNITS } from '@plot/core/mediaCatalog.js';
import { MediaItemDetail } from '../../../src/components/MediaItemPage.jsx';

const picture = (w, h, fill) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${fill}"/></svg>`)}`;
const ITEMS = {
  book: {
    id: 'item-book', kind: 'book', title: 'A made-up book', year: 2021, cover_url: picture(200, 300, '#7a8f5a'),
    description: 'A made-up description.', genres: ['Made-up genre'],
    creators: [{ name: 'Author One', role: 'author' }], media_book: { page_count: 476 },
  },
  audiobook: {
    id: 'item-audio', kind: 'audiobook', title: 'A made-up audiobook', year: 2020, cover_url: picture(300, 300, '#c96f8a'),
    description: null, genres: [], creators: [{ name: 'Author One', role: 'author' }],
    media_audiobook: { narrators: ['Reader One'], length_min: 970 },
  },
  game: {
    id: 'item-game', kind: 'game', title: 'A made-up game', year: 2025, cover_url: null, description: null, genres: [],
    creators: [{ name: 'Studio One', role: 'developer' }], media_game: { platforms: ['PC'], developers: ['Studio One'], time_to_beat_main_min: 1320 },
  },
};
const LINKS = [{ kind: 'movie', tmdbId: 1, title: 'A made-up movie', year: 2023, posterPath: null }];

export default function Harness() {
  const query = new URLSearchParams(window.location.search);
  const item = ITEMS[query.get('kind')] || ITEMS.book;
  const blank = { id: 'row-1', media_item_id: item.id, status: 'planned', progress_value: null, progress_unit: PROGRESS_UNITS[item.kind], rating: null, note: null };
  const [row, setRow] = useState(query.get('saved') === '1' ? { ...blank, status: 'in_progress' } : null);
  const [log, setLog] = useState([]);
  const note = (line) => setLog(lines => [...lines, line]);
  return (
    <MemoryRouter>
      <MediaItemDetail
        item={item}
        row={row}
        signedIn={query.get('out') !== '1'}
        detailsPending={query.get('pending') === '1'}
        links={item.kind === 'book' ? LINKS : []}
        onStatus={status => { note(`status ${status}`); setRow(held => ({ ...(held || blank), status })); }}
        onProgress={value => { note(`progress ${value}`); setRow(held => ({ ...held, progress_value: value })); }}
        onRating={rating => { note(`rating ${rating}`); setRow(held => ({ ...held, rating })); }}
        onRemove={() => { note('remove'); setRow(null); }}
        onOpenTitle={(id, kind) => note(`open ${kind} ${id}`)}
      />
      <ol data-testid="log">{log.map((line, i) => <li key={i}>{line}</li>)}</ol>
    </MemoryRouter>
  );
}
