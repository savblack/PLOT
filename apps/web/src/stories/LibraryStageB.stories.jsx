import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import { NEWS } from '@plot/core/copy/news.js';
import LibraryStageBView from '../components/stageB/LibraryStageBView.jsx';
import LibraryStageBFilters from '../components/stageB/LibraryStageBFilters.jsx';
import { COMMON } from '@plot/core/copy/common.js';
import { LIBRARY_STAGE_B } from '@plot/core/copy/libraryStageB.js';
import { STATE_STAGE_B } from '@plot/core/copy/stateStageB.js';
import { titleCount } from '@plot/core/listCollections.js';
import {
  libraryFilterCount, libraryGenres, libraryKinds, libraryListCard, libraryPage, libraryPageUnderPickUp, libraryShelvesWithMedia, NO_LIBRARY_FILTERS,
} from '@plot/core/libraryStageB.js';
import { figma } from './figma.js';

// The one-page Library. Made-up titles: the ids are negative because they are
// not TMDB ids, and there are no posters, so each cover shows its title the
// way the Figma placeholders do. The genre ids are labels for these stories,
// paired with made-up names. Nothing is saved.
const L = LIBRARY_STAGE_B;
const PG = L.page;
// A card or row is named "Open the list X", then the words it also shows ("Open the list X, Movie, 2023"; WCAG 2.5.3).
const opensList = (title) => new RegExp(`^${L.openList(title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(,|$)`);
// A card or row is named "Open X", then the words it also shows ("Open X, Movie, 2023"; WCAG 2.5.3).
const opens = (title) => new RegExp(`^${L.open(title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(,|$)`);
const noArt = () => null;
const GENRES = [{ id: 1, name: 'Drama' }, { id: 2, name: 'Comedy' }];
const saved = (i, title, year, at, extra = {}) => ({ tmdb_id: -i, media_type: 'movie', title, poster_path: null, release_date: `${year}-01-01`, created_at: at, ...extra });
const WATCHLIST = [
  saved(1, 'Past Summers', 2023, '2026-11-01', { genre_ids: [1] }),
  saved(2, 'The Harbor Lights', 2019, '2026-12-01', { genre_ids: [2] }),
  saved(3, 'Quiet Days', 2021, '2026-10-01', { media_type: 'tv', release_date: undefined, first_air_date: '2021-01-01' }),
  saved(4, 'Paper Lanterns', 2024, '2026-09-01', { media_type: 'tv', genre_ids: [16], original_language: 'ja' }),
];
const WATCHING = [
  { tmdb_id: -5, title: 'The Long Winter', poster_path: null, release_date: '2022-01-01', updated_at: '2026-12-10' },
  { tmdb_id: -6, title: 'Kitchen Hours', poster_path: null, release_date: '2016-01-01', updated_at: '2026-12-05' },
];
const HISTORY = [
  saved(7, 'Night Shift', 2018, '2026-08-01', { watched_at: '2026-08-02', rating: 10, genre_ids: [1] }),
  saved(8, 'Slow Trains', 2022, '2026-07-01', { watched_at: '2026-07-02', rating: 6 }),
  saved(9, 'Borrowed Time', 1994, '2026-06-01', { watched_at: '2026-06-02' }),
];
// Saved from the catalog, as loadMediaLibrary returns them. Made-up titles
// and ids, and no covers, so each one shows its title like the rest.
const savedMedia = (n, kind, status, title, year, extra = {}) => ({
  id: `row-${n}`, media_item_id: `item-${n}`, status, rating: null, updated_at: `2026-12-${10 + n}T09:00:00+00:00`,
  media_items: { id: `item-${n}`, kind, title, year, cover_url: null }, ...extra,
});
const MEDIA_ROWS = [
  savedMedia(1, 'book', 'planned', 'The Salt Road', 2021),
  savedMedia(2, 'game', 'in_progress', 'Lantern Keep', 2022),
  savedMedia(3, 'audiobook', 'paused', 'Small Hours', 2019),
  savedMedia(4, 'book', 'finished', 'A Quiet Harvest', 1965, { rating: 4.5 }),
  savedMedia(5, 'manga', 'finished', 'Paper Cranes', 2015),
  savedMedia(6, 'game', 'dropped', 'Left Behind Early', 2020),
];
const CUSTOM = [{ id: 'a', name: 'Cozy rewatches', items: [{}, {}, {}] }, { id: 'b', name: 'For the long weekend', items: [{}] }];
const PICK_UP = { title: 'The Long Winter', posterPath: null, season: 2, episode: 4, progress: 0.4 };
const INSIGHTS = { artPath: null, typeName: 'The Slow Burner', counts: [[L.tabs.watched, 3], [L.kinds.movie, 3], [L.kinds.tv, 0], [L.kinds.anime, 0]].map(([label, count]) => ({ label, count })) };

function Preview({ empty = false, loading = false, readOnly = false, failed = false, readOnlyKinds = [], start = 'page', insights = false, checking = false, noFavorites = false, reading = false, oneInProgress = false, media = false }) {
  const [watchlist, setWatchlist] = useState(empty ? [] : WATCHLIST);
  const [showing, setShowing] = useState(start);
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState(NO_LIBRARY_FILTERS);
  const [view, setView] = useState('grid');
  const [sort, setSort] = useState('recent');
  const [panel, setPanel] = useState(false);
  const [note, setNote] = useState('');
  // `media`: books, audiobooks, games and manga on the same shelves, with the Books and Games chips.
  const shelves = libraryShelvesWithMedia({ watchlist, watching: empty ? [] : oneInProgress ? WATCHING.slice(0, 1) : WATCHING, history: empty ? [] : HISTORY, media: media ? MEDIA_ROWS : [] });
  const lists = (empty ? [] : CUSTOM).map(libraryListCard);
  const whole = libraryPage(shelves, { kind, query, filters, sort });
  const narrowed = libraryFilterCount(filters) > 0 || query.trim() !== '';
  const pickUpShown = !(empty || narrowed || showing !== 'page');
  // As LibraryStageB.jsx does: the show on the card is not drawn again as a shelf of one.
  const page = oneInProgress && pickUpShown ? libraryPageUnderPickUp(whole, { tmdbId: WATCHING[0].tmdb_id }) : whole;
  const genres = libraryGenres(shelves, kind, GENRES);
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <LibraryStageBView
        showing={showing} onShow={setShowing}
        kind={kind} kinds={libraryKinds({ mediaCatalog: media })} readOnlyKinds={readOnlyKinds} onKind={setKind}
        query={query} onQuery={setQuery}
        filterCount={libraryFilterCount(filters)}
        filterNames={PG.filterNames(filters, id => GENRES.find(g => g.id === id)?.name)}
        onOpenFilters={() => setPanel(true)}
        onClear={() => { setFilters(NO_LIBRARY_FILTERS); setQuery(''); }}
        page={page}
        saved={{ want: shelves.want.length, watching: shelves.watching.length, watched: shelves.watched.length }}
        lists={lists}
        readingList={reading ? READING : []}
        favorites={noFavorites ? { title: 'Favorites', items: [], none: true } : null}
        pickUp={!pickUpShown ? null : { ...PICK_UP, onOpen: () => setNote('opened pick up'), onShare: () => setNote('shared pick up') }}
        insights={insights ? { ...INSIGHTS, onOpen: () => setNote('opened insights') } : null}
        services={checking ? { checking: false, checked: 40, total: 96, hasMore: true, onMore: () => setNote('checked more') } : null}
        loading={loading}
        view={view} onView={setView}
        onNewList={readOnly ? null : () => setNote('new list')}
        onOpen={(item) => setNote(`opened ${item.title}`)}
        onUnsave={readOnly ? null : (item) => setWatchlist(rows => rows.filter(row => row.tmdb_id !== item.tmdbId))}
        onOpenList={(card) => setNote(`opened list ${card.name}`)}
        onFindTitles={() => setNote('find titles')}
        more={showing === 'watched' ? { label: 'History', onOpen: () => setNote('opened history') } : null}
        failed={failed}
        onRetry={() => setNote('tried again')}
        art={noArt}
      />
      {panel && (
        <LibraryStageBFilters
          sort={sort} onSort={setSort} filters={filters} onFilters={setFilters}
          genres={genres} hasServices={false} total={page.total} onClose={() => setPanel(false)}
        />
      )}
      <p role="status" style={{ position: 'absolute', left: -9999 }}>{note}</p>
    </div>
  );
}

export default {
  title: 'Library/Library (Stage B)',
  component: LibraryStageBView,
  parameters: { ...figma('LibraryStageB'), layout: 'fullscreen' },
};

export const OnePage = { render: () => <Preview /> };
export const BooksAndGames = { render: () => <Preview media /> };
// A free plan that keeps Movies and TV: books and games stay on the shelves, tagged read-only.
export const BooksAndGamesReadOnly = { render: () => <Preview media readOnlyKinds={['anime', 'book', 'game']} /> };
export const OneShowInProgress = { render: () => <Preview oneInProgress /> };
// Saved news stories. Made-up headlines; example.com stands in for the publication.
const READING = [
  { key: '1', source: 'Example Trade', headline: 'Quiet Days is renewed for a third season before its second has aired', title: 'Quiet Days', meta: 'Quiet Days · 2026 · TV', url: 'https://example.com/story-1', backdropPath: null, posterPath: null, saved: true, onRead: () => {}, onOpenTitle: () => {}, onShare: () => {}, onToggleSave: () => {} },
  { key: '2', source: 'Example Daily', headline: 'Harbor Lights moves its release up two weeks to open in March', title: 'Harbor Lights', meta: 'Harbor Lights · 2027 · Movie', url: 'https://example.com/story-2', backdropPath: null, posterPath: null, saved: true, onRead: () => {}, onOpenTitle: () => {}, onShare: () => {}, onToggleSave: () => {} },
];
export const WithReadingList = {
  tags: ['interaction-test'],
  render: () => <Preview reading />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: NEWS.readingList.title })).toBeInTheDocument();
    await expect(canvas.getByText(NEWS.readingList.sub(2))).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: NEWS.unsave('Harbor Lights moves its release up two weeks to open in March') })).toHaveAttribute('aria-pressed', 'true');
  },
};
export const NoFavoritesYet = {
  tags: ['interaction-test'],
  render: () => <Preview noFavorites />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Favorites' })).toBeInTheDocument();
    await expect(canvas.getByText(PG.favoritesEmpty)).toBeInTheDocument();
  },
};
export const WithInsights = { render: () => <Preview insights /> };
export const WantOpenedWhole = { render: () => <Preview start="want" /> };
export const AllLists = { render: () => <Preview start="lists" /> };
export const CheckingServices = { render: () => <Preview checking /> };
export const Loading = { render: () => <Preview loading /> };
export const Empty = { render: () => <Preview empty /> };
export const LoadError = { render: () => <Preview failed /> };

const rowTitles = (canvasElement, id) => [...canvasElement.querySelectorAll(`[aria-labelledby="lb-shelf-${id}"] .hb-card-title`)].map(el => el.textContent);
const shelfTitles = (canvasElement) => [...canvasElement.querySelectorAll('.lb-card-title, .lb-row-title')].map(el => el.textContent);

/* ── Interaction tests ── */
export const RowsAndKinds = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: PG.heading })).toBeInTheDocument();
    // Every shelf is a row on the one page, newest first, with how many under its name.
    await expect(rowTitles(canvasElement, 'watching')).toEqual(['The Long Winter', 'Kitchen Hours']);
    await expect(rowTitles(canvasElement, 'want')).toEqual(['The Harbor Lights', 'Past Summers', 'Quiet Days', 'Paper Lanterns']);
    await expect(rowTitles(canvasElement, 'watched')).toEqual(['Night Shift', 'Slow Trains', 'Borrowed Time']);
    await expect(canvas.getByText(PG.subs.want(4))).toBeInTheDocument();
    await expect(canvas.getByText(PG.pickUp)).toBeInTheDocument();
    // A chip narrows every row at once; a row left with nothing is not drawn.
    await userEvent.click(canvas.getByRole('radio', { name: L.kinds.anime }));
    await expect(rowTitles(canvasElement, 'want')).toEqual(['Paper Lanterns']);
    await expect(canvas.queryByRole('heading', { name: PG.shelves.watched })).toBeNull();
    await userEvent.click(canvas.getByRole('radio', { name: L.kinds.all }));
    await userEvent.click(canvas.getByRole('button', { name: opens('Kitchen Hours') }));
    await expect(canvas.getByText('opened Kitchen Hours')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: opensList('Cozy rewatches') }));
    await expect(canvas.getByText('opened list Cozy rewatches')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: L.newList }));
    await expect(canvas.getByText('new list')).toBeInTheDocument();
  },
};

export const SearchAndFilters = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    // The search box matches any part of a title, on every row, and the line under the chips counts them.
    await userEvent.type(canvas.getByRole('searchbox', { name: PG.search }), 'ni');
    await expect(rowTitles(canvasElement, 'watched')).toEqual(['Night Shift']);
    await expect(canvas.getByText(PG.filtersLine(1, []))).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: PG.clear }));
    await expect(rowTitles(canvasElement, 'want')).toHaveLength(4);

    // The panel: a sort, then two filters. The button carries how many are on.
    await userEvent.click(canvas.getByRole('button', { name: PG.sortAndFilter }));
    const dialog = within(body.getByRole('dialog', { name: PG.sortAndFilter }));
    await userEvent.click(within(dialog.getByRole('radiogroup', { name: L.sortBy })).getByRole('radio', { name: L.sorts.title }));
    await expect(rowTitles(canvasElement, 'want')).toEqual(['The Harbor Lights', 'Paper Lanterns', 'Past Summers', 'Quiet Days']);
    await userEvent.click(within(dialog.getByRole('radiogroup', { name: PG.genre })).getByRole('radio', { name: 'Drama' }));
    await userEvent.click(within(dialog.getByRole('radiogroup', { name: PG.released })).getByRole('radio', { name: PG.decades['2020s'] }));
    await userEvent.click(dialog.getByRole('button', { name: PG.show(1) }));
    await expect(body.queryByRole('dialog')).toBeNull();
    await expect(canvas.getByRole('button', { name: PG.filtersOn(2) })).toBeInTheDocument();
    await expect(canvas.getByText(PG.filtersLine(1, [PG.decades['2020s'], 'Drama']))).toBeInTheDocument();
    await expect(rowTitles(canvasElement, 'want')).toEqual(['Past Summers']);

    // A rating belongs to something finished: only Finished has titles, and nothing here is both.
    await userEvent.click(canvas.getByRole('button', { name: PG.filtersOn(2) }));
    const again = within(body.getByRole('dialog', { name: PG.sortAndFilter }));
    await userEvent.click(within(again.getByRole('radiogroup', { name: PG.rating })).getByRole('radio', { name: PG.ratings[5] }));
    await userEvent.click(again.getByRole('button', { name: COMMON.done }));
    await expect(canvas.getByText(PG.noMatches.title)).toBeInTheDocument();
    await userEvent.click(canvas.getAllByRole('button', { name: PG.clear })[0]);
    await expect(canvas.getByRole('button', { name: PG.sortAndFilter })).toBeInTheDocument();
    await expect(rowTitles(canvasElement, 'want')).toHaveLength(4);
  },
};

export const ShelfOpenedWhole = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: PG.seeAll(PG.shelves.want) }));
    await expect(canvas.getByRole('heading', { level: 1, name: PG.shelves.want })).toBeInTheDocument();
    await expect(canvas.getByText(titleCount(4))).toBeInTheDocument();
    await expect(shelfTitles(canvasElement)).toEqual(['The Harbor Lights', 'Past Summers', 'Quiet Days', 'Paper Lanterns']);
    await userEvent.click(canvas.getByRole('tab', { name: L.views.list }));
    await expect(canvasElement.querySelector('.lb-rows')).not.toBeNull();
    // Only the Want shelf takes a title off.
    await userEvent.click(canvas.getByRole('button', { name: L.unsave('Past Summers') }));
    await expect(canvas.getByText(titleCount(3))).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: COMMON.back }));
    await expect(canvas.getByRole('heading', { level: 1, name: PG.heading })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: PG.seeAll(PG.shelves.watched) }));
    await expect(canvas.queryByRole('button', { name: L.unsave('Night Shift') })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: /History/ }));
    await expect(canvas.getByText('opened history')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: COMMON.back }));
    await userEvent.click(canvas.getByRole('button', { name: PG.seeAll(L.tabs.lists) }));
    await expect(canvas.getByRole('heading', { level: 1, name: L.tabs.lists })).toBeInTheDocument();
    await expect(canvas.queryByRole('searchbox')).toBeNull();
  },
};

export const NothingSaved = {
  tags: ['interaction-test'],
  render: () => <Preview empty />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(L.empty.want.title)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: L.empty.want.action }));
    await expect(canvas.getByText('find titles')).toBeInTheDocument();
  },
};

// A load that failed is the shared error state, and Try again asks again.
export const LoadingThenError = {
  tags: ['interaction-test'],
  render: () => <Preview failed />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const state = within(canvas.getByRole('alert'));
    await expect(state.getByRole('heading', { name: STATE_STAGE_B.error.title })).toBeInTheDocument();
    await expect(state.getByText(STATE_STAGE_B.error.body)).toBeInTheDocument();
    await userEvent.click(state.getByRole('button', { name: STATE_STAGE_B.error.retry }));
    await expect(canvas.getByText('tried again')).toBeInTheDocument();
  },
};

export const ReadOnlyKinds = {
  tags: ['interaction-test'],
  render: () => <Preview readOnly readOnlyKinds={['anime']} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The kind their free plan has made read-only says so on its chip; the others do not.
    await expect(canvas.getByRole('radio', { name: new RegExp(`${L.kinds.anime}.*${L.readOnlyTag}`) })).toBeInTheDocument();
    await expect(canvas.getByRole('radio', { name: L.kinds.movie })).toBeInTheDocument();
    await expect(canvas.queryAllByText(L.readOnlyTag)).toHaveLength(1);
    // A read-only account cannot make a list or take a title off.
    await expect(canvas.queryByRole('button', { name: L.newList })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: PG.seeAll(PG.shelves.want) }));
    await expect(canvas.queryByRole('button', { name: L.unsave('Past Summers') })).toBeNull();
  },
};

export const InsightsAndServices = {
  tags: ['interaction-test'],
  render: () => <Preview insights checking />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('The Slow Burner')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: PG.insights.open }));
    await expect(canvas.getByText('opened insights')).toBeInTheDocument();
    await expect(canvas.getByText(PG.checked(40, 96))).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: PG.checkMore }));
    await expect(canvas.getByText('checked more')).toBeInTheDocument();
  },
};

export const BooksAndGamesOnTheShelves = {
  tags: ['interaction-test'],
  render: () => <Preview media />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // What is saved from the catalog sits on the shelf its status names, newest first among the rest.
    await expect(rowTitles(canvasElement, 'watching')).toEqual(['Small Hours', 'Lantern Keep', 'The Long Winter', 'Kitchen Hours']);
    await expect(rowTitles(canvasElement, 'want')).toEqual(['The Salt Road', 'The Harbor Lights', 'Past Summers', 'Quiet Days', 'Paper Lanterns']);
    await expect(rowTitles(canvasElement, 'watched')).toEqual(['Paper Cranes', 'A Quiet Harvest', 'Night Shift', 'Slow Trains', 'Borrowed Time']);
    // A dropped game is on no shelf.
    await expect(canvas.queryByText('Left Behind Early')).toBeNull();
    // Under a cover: what it is, then its year.
    await expect(canvas.getByText(PG.caption(L.kindNames.audiobook, '2019'))).toBeInTheDocument();

    // Books holds audiobooks; Games is games; Anime holds manga.
    await userEvent.click(canvas.getByRole('radio', { name: L.kinds.book }));
    await expect(rowTitles(canvasElement, 'watching')).toEqual(['Small Hours']);
    await expect(rowTitles(canvasElement, 'want')).toEqual(['The Salt Road']);
    await expect(rowTitles(canvasElement, 'watched')).toEqual(['A Quiet Harvest']);
    await userEvent.click(canvas.getByRole('radio', { name: L.kinds.game }));
    await expect(rowTitles(canvasElement, 'watching')).toEqual(['Lantern Keep']);
    await expect(canvas.queryByRole('heading', { name: PG.shelves.want })).toBeNull();
    await userEvent.click(canvas.getByRole('radio', { name: L.kinds.anime }));
    await expect(rowTitles(canvasElement, 'watched')).toEqual(['Paper Cranes']);
    await expect(rowTitles(canvasElement, 'want')).toEqual(['Paper Lanterns']);
    await userEvent.click(canvas.getByRole('radio', { name: L.kinds.all }));

    // The search box finds a book by any part of its title.
    await userEvent.type(canvas.getByRole('searchbox', { name: PG.search }), 'salt');
    await expect(rowTitles(canvasElement, 'want')).toEqual(['The Salt Road']);
    await expect(canvas.getByText(PG.filtersLine(1, []))).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: opens('The Salt Road') }));
    await expect(canvas.getByText('opened The Salt Road')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: PG.clear }));

    // The shelf opened whole: a movie keeps its bookmark, a book has none (its status is changed on its own page).
    await userEvent.click(canvas.getByRole('button', { name: PG.seeAll(PG.shelves.want) }));
    await expect(shelfTitles(canvasElement)).toEqual(['The Salt Road', 'The Harbor Lights', 'Past Summers', 'Quiet Days', 'Paper Lanterns']);
    await expect(canvas.getByRole('button', { name: L.unsave('Past Summers') })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: L.unsave('The Salt Road') })).toBeNull();
  },
};

export const BooksAndGamesStayWhenReadOnly = {
  tags: ['interaction-test'],
  // The free plan that keeps Movies and TV: those stay writable, so the page is not read-only as a whole.
  render: () => <Preview media readOnlyKinds={['anime', 'book', 'game']} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Read-only hides nothing: the chips carry the tag and the shelves keep every title.
    for (const id of ['book', 'game']) {
      await expect(within(canvas.getByRole('radio', { name: new RegExp(`^${L.kinds[id]}`) })).getByText(L.readOnlyTag)).toBeInTheDocument();
    }
    await expect(within(canvas.getByRole('radio', { name: L.kinds.movie })).queryByText(L.readOnlyTag)).toBeNull();
    await expect(rowTitles(canvasElement, 'want')).toContain('The Salt Road');
    await userEvent.click(canvas.getByRole('radio', { name: new RegExp(`^${L.kinds.game}`) }));
    await expect(rowTitles(canvasElement, 'watching')).toEqual(['Lantern Keep']);
    // Nothing on the page writes to a book or a game.
    await userEvent.click(canvas.getByRole('radio', { name: L.kinds.all }));
    await userEvent.click(canvas.getByRole('button', { name: PG.seeAll(PG.shelves.want) }));
    await expect(canvas.queryByRole('button', { name: L.unsave('The Salt Road') })).toBeNull();
    await expect(canvas.getByRole('button', { name: L.unsave('Past Summers') })).toBeInTheDocument();
  },
};
