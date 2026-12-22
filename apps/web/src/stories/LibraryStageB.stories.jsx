import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import LibraryStageBView from '../components/stageB/LibraryStageBView.jsx';
import LibraryStageBFilters from '../components/stageB/LibraryStageBFilters.jsx';
import { COMMON } from '@plot/core/copy/common.js';
import { LIBRARY_STAGE_B } from '@plot/core/copy/libraryStageB.js';
import { STATE_STAGE_B } from '@plot/core/copy/stateStageB.js';
import { titleCount } from '@plot/core/listCollections.js';
import { libraryFilterCount, libraryGenres, libraryListCard, libraryPage, libraryPageUnderPickUp, libraryShelves, NO_LIBRARY_FILTERS } from '@plot/core/libraryStageB.js';
import { figma } from './figma.js';

// The one-page Library. Made-up titles: the ids are negative because they are
// not TMDB ids, and there are no posters, so each cover shows its title the
// way the Figma placeholders do. The genre ids are labels for these stories,
// paired with made-up names. Nothing is saved.
const L = LIBRARY_STAGE_B;
const PG = L.page;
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
const CUSTOM = [{ id: 'a', name: 'Cozy rewatches', items: [{}, {}, {}] }, { id: 'b', name: 'For the long weekend', items: [{}] }];
const PICK_UP = { title: 'The Long Winter', posterPath: null, season: 2, episode: 4, progress: 0.4 };
const INSIGHTS = { artPath: null, typeName: 'The Slow Burner', counts: [[L.tabs.watched, 3], [L.kinds.movie, 3], [L.kinds.tv, 0], [L.kinds.anime, 0]].map(([label, count]) => ({ label, count })) };

function Preview({ empty = false, loading = false, readOnly = false, failed = false, readOnlyKinds = [], start = 'page', insights = false, checking = false, oneInProgress = false }) {
  const [watchlist, setWatchlist] = useState(empty ? [] : WATCHLIST);
  const [showing, setShowing] = useState(start);
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState(NO_LIBRARY_FILTERS);
  const [view, setView] = useState('grid');
  const [sort, setSort] = useState('recent');
  const [panel, setPanel] = useState(false);
  const [note, setNote] = useState('');
  const shelves = libraryShelves({ watchlist, watching: empty ? [] : oneInProgress ? WATCHING.slice(0, 1) : WATCHING, history: empty ? [] : HISTORY });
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
        kind={kind} readOnlyKinds={readOnlyKinds} onKind={setKind}
        query={query} onQuery={setQuery}
        filterCount={libraryFilterCount(filters)}
        filterNames={PG.filterNames(filters, id => GENRES.find(g => g.id === id)?.name)}
        onOpenFilters={() => setPanel(true)}
        onClear={() => { setFilters(NO_LIBRARY_FILTERS); setQuery(''); }}
        page={page}
        saved={{ want: shelves.want.length, watching: shelves.watching.length, watched: shelves.watched.length }}
        lists={lists}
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
export const OneShowInProgress = { render: () => <Preview oneInProgress /> };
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
    await userEvent.click(canvas.getByRole('button', { name: L.open('Kitchen Hours') }));
    await expect(canvas.getByText('opened Kitchen Hours')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: L.openList('Cozy rewatches') }));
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
