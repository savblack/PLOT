// The real page for a book, audiobook, game, anime or manga (MediaItemDetail) over made-up
// rows. Mounted by media-item.jsx for tests/smoke/media-item.spec.js. Nothing
// here reaches a server: each action only changes the row held in this page
// and is written to the log under it.
// ?kind=book|audiobook|game|anime|manga picks the item; ?saved=1 starts with it saved;
// ?readonly=1 draws it for a free plan that keeps something else.
// ?ask=1 draws the question asked when the 14 days are over on top
// (FreePlanChoiceDialog); ?taken=games answers as if Games was already chosen
// elsewhere, and ?fail=1 as if the save failed.
// ?plan=books draws the Free plan row from Settings for someone who keeps
// Books (FreePlanSettingRow); add ?wait=1 for one who changed it recently.
// ?screen=1 draws the shared Save button for two movies (one saved) and a
// card's actions as an account whose free plan makes movies and TV read-only.
import React, { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { PROGRESS_UNITS } from '@plot/core/mediaCatalog.js';
import { MediaItemDetail } from '../../../src/components/MediaItemPage.jsx';
import { FreePlanChoiceDialog } from '../../../src/components/FreePlanChoice.jsx';
import { FreePlanSettingRow } from '../../../src/components/FreePlanSetting.jsx';
import { SaveButton } from '../../../src/components/TitleActions.jsx';
import { cardActions } from '../../../src/components/listCardActions.js';
import { AppContext } from '../../../src/hooks/useApp.js';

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
  anime: {
    id: 'item-anime', kind: 'anime', title: 'A made-up anime', year: 2022, cover_url: picture(200, 300, '#5a7a8f'),
    description: null, genres: ['Made-up genre'], creators: [{ name: 'Studio One', role: 'studio' }],
    media_anime: { format: 'TV', episodes: 12, duration_min: 24, season: 'FALL', season_year: 2022, studios: ['Studio One'] },
  },
  manga: {
    id: 'item-manga', kind: 'manga', title: 'A made-up manga', year: 2019, cover_url: null, description: null, genres: [],
    creators: [{ name: 'Author One', role: 'author' }], media_manga: { format: 'MANGA', chapters: 80, volumes: 9 },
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
  const [asking, setAsking] = useState(query.get('ask') === '1');
  const choose = async (type) => {
    note(`choose ${type}`);
    if (query.get('fail') === '1') return { ok: false, freeType: null, alreadyChosen: false };
    if (query.get('taken')) return { ok: false, freeType: query.get('taken'), alreadyChosen: true };
    setAsking(false);
    return { ok: true, freeType: type, alreadyChosen: false };
  };
  return (
    <MemoryRouter>
      <MediaItemDetail
        item={item}
        row={row}
        signedIn={query.get('out') !== '1'}
        readOnly={query.get('readonly') === '1'}
        detailsPending={query.get('pending') === '1'}
        links={item.kind === 'book' ? LINKS : []}
        onStatus={status => { note(`status ${status}`); setRow(held => ({ ...(held || blank), status })); }}
        onProgress={value => { note(`progress ${value}`); setRow(held => ({ ...held, progress_value: value })); }}
        onRating={rating => { note(`rating ${rating}`); setRow(held => ({ ...held, rating })); }}
        // A note on an item not saved yet saves it as planned, as saveMediaItemNote does.
        onNote={async text => { note(`note ${text ?? 'cleared'}`); setRow(held => (held ? { ...held, note: text } : text ? { ...blank, note: text } : null)); return true; }}
        onRemove={() => { note('remove'); setRow(null); }}
        onOpenTitle={(id, kind) => note(`open ${kind} ${id}`)}
      />
      {query.get('plan') && (
        <FreePlanSettingRow
          freeType={query.get('plan')}
          canChange={query.get('wait') !== '1'}
          canChangeAt="2027-01-12T12:00:00+00:00"
          onChange={choose}
        />
      )}
      {query.get('screen') === '1' && (() => {
        const watchlist = { loading: false, isInList: id => id === 2, toggle: movie => note(`toggle ${movie.id}`) };
        const favorites = { isFavorite: () => false, toggleFavorite: () => note('favourite') };
        const words = { pluralLower: 'favorites' };
        const kept = cardActions({ tmdb_id: 2, title: 'Saved movie' }, favorites, watchlist, words, true);
        const fresh = cardActions({ tmdb_id: 1, title: 'New movie' }, favorites, watchlist, words, true);
        return (
          <AppContext.Provider value={{ screenReadOnly: true }}>
            <div data-testid="screen">
              <SaveButton variant="row" item={{ id: 1, title: 'New movie', media_type: 'movie' }} watchlist={watchlist} />
              <SaveButton variant="row" item={{ id: 2, title: 'Saved movie', media_type: 'movie' }} watchlist={watchlist} />
              <span data-testid="card-actions">{`${Object.keys(fresh).join(',')}|${Object.keys(kept).filter(k => k.startsWith('on')).join(',')}`}</span>
            </div>
          </AppContext.Provider>
        );
      })()}
      {asking && <FreePlanChoiceDialog onChoose={choose} premiumPath="/pricing?from=%2Fmy-lists" />}
      <ol data-testid="log">{log.map((line, i) => <li key={i}>{line}</li>)}</ol>
    </MemoryRouter>
  );
}
