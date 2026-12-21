import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import LibraryStageBView from '../components/stageB/LibraryStageBView.jsx';
import { LIBRARY_STAGE_B } from '@plot/core/copy/libraryStageB.js';
import { STATE_STAGE_B } from '@plot/core/copy/stateStageB.js';
import { filterLibrary, libraryCounts, libraryListCard, libraryShelves, sortLibrary } from '@plot/core/libraryStageB.js';
import { figma } from './figma.js';

// Library (behind STAGE_B_ENABLED, so these stories are the way to see it
// while the switch is off). Made-up titles: the ids are negative because they
// are not TMDB ids, and there are no posters, so each cover shows its title
// the way the Figma placeholders do. Nothing is saved.
const L = LIBRARY_STAGE_B;
const noArt = () => null;
const saved = (i, title, year, at, extra = {}) => ({ tmdb_id: -i, media_type: 'movie', title, poster_path: null, release_date: `${year}-01-01`, created_at: at, ...extra });
const WATCHLIST = [
  saved(1, 'Past Summers', 2023, '2026-11-01'),
  saved(2, 'The Harbor Lights', 2019, '2026-12-01'),
  saved(3, 'Quiet Days', 2021, '2026-10-01', { media_type: 'tv', release_date: undefined, first_air_date: '2021-01-01' }),
  saved(4, 'Paper Lanterns', 2024, '2026-09-01', { media_type: 'tv', genre_ids: [16], original_language: 'ja' }),
];
const WATCHING = [{ tmdb_id: -5, title: 'The Long Winter', poster_path: null }, { tmdb_id: -6, title: 'Kitchen Hours', poster_path: null }];
const HISTORY = [saved(7, 'Night Shift', 2018, '2026-08-01', { watched_at: '2026-08-02' }), saved(8, 'Slow Trains', 2022, '2026-07-01', { watched_at: '2026-07-02' })];
const CUSTOM = [{ id: 'a', name: 'Cozy rewatches', items: [{}, {}, {}] }, { id: 'b', name: 'For the long weekend', items: [{}] }];

function Preview({ empty = false, loading = false, readOnly = false, failed = false, readOnlyKinds = [] }) {
  const [watchlist, setWatchlist] = useState(empty ? [] : WATCHLIST);
  const [kind, setKind] = useState('all');
  const [tab, setTab] = useState('want');
  const [view, setView] = useState('grid');
  const [sort, setSort] = useState('recent');
  const [note, setNote] = useState('');
  const shelves = libraryShelves({ watchlist, watching: empty ? [] : WATCHING, history: empty ? [] : HISTORY });
  const lists = (empty ? [] : CUSTOM).map(libraryListCard);
  const shelf = tab === 'lists' ? [] : shelves[tab];
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <LibraryStageBView
        kind={kind} readOnlyKinds={readOnlyKinds} onKind={setKind} tab={tab} onTab={setTab}
        counts={libraryCounts(shelves, lists.length, kind)}
        items={sortLibrary(filterLibrary(shelf, kind), sort)}
        lists={lists}
        hasAny={shelf.length > 0}
        loading={loading}
        view={view} onView={setView} sort={sort} onSort={setSort}
        onNewList={readOnly ? null : () => setNote('new list')}
        onOpen={(item) => setNote(`opened ${item.title}`)}
        onUnsave={readOnly ? null : (item) => setWatchlist(rows => rows.filter(row => row.tmdb_id !== item.tmdbId))}
        onOpenList={(card) => setNote(`opened list ${card.name}`)}
        onEmptyAction={() => setNote('empty action')}
        failed={failed}
        onRetry={() => setNote('tried again')}
        art={noArt}
      />
      <p role="status" style={{ position: 'absolute', left: -9999 }}>{note}</p>
    </div>
  );
}

export default {
  title: 'Library/Library (Stage B)',
  component: LibraryStageBView,
  parameters: { ...figma('LibraryStageB'), layout: 'fullscreen' },
};

export const WantToWatch = { render: () => <Preview /> };
export const Loading = { render: () => <Preview loading /> };
export const Empty = { render: () => <Preview empty /> };
export const LoadError = { render: () => <Preview failed /> };

const titles = (canvasElement) => [...canvasElement.querySelectorAll('.lb-card-title, .lb-row-title')].map(el => el.textContent);

/* ── Interaction tests ── */
export const ShelvesAndKinds = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('tab', { name: L.tabCount(L.tabs.want, 4) })).toHaveAttribute('aria-selected', 'true');
    await expect(titles(canvasElement)).toEqual(['The Harbor Lights', 'Past Summers', 'Quiet Days', 'Paper Lanterns']);
    // A kind chip narrows the shelf and its count.
    await userEvent.click(canvas.getByRole('radio', { name: L.kinds.anime }));
    await expect(canvas.getByRole('tab', { name: L.tabCount(L.tabs.want, 1) })).toBeInTheDocument();
    await expect(titles(canvasElement)).toEqual(['Paper Lanterns']);
    await userEvent.click(canvas.getByRole('tab', { name: L.tabCount(L.tabs.watched, 0) }));
    await expect(canvas.getByText(L.empty.kind.title)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('radio', { name: L.kinds.all }));
    await userEvent.click(canvas.getByRole('tab', { name: L.tabCount(L.tabs.watching, 2) }));
    await userEvent.click(canvas.getByRole('button', { name: L.open('The Long Winter') }));
    await expect(canvas.getByText('opened The Long Winter')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('tab', { name: L.tabCount(L.tabs.lists, 2) }));
    await userEvent.click(canvas.getByRole('button', { name: L.openList('Cozy rewatches') }));
    await expect(canvas.getByText('opened list Cozy rewatches')).toBeInTheDocument();
  },
};

export const SortLayoutAndRemove = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: L.sortBy }));
    await userEvent.click(canvas.getByRole('menuitemradio', { name: new RegExp(L.sorts.title) }));
    await expect(titles(canvasElement)).toEqual(['The Harbor Lights', 'Paper Lanterns', 'Past Summers', 'Quiet Days']);
    await userEvent.click(canvas.getByRole('tab', { name: L.views.list }));
    await expect(canvasElement.querySelector('.lb-rows')).not.toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: L.unsave('Past Summers') }));
    await expect(canvas.getByRole('tab', { name: L.tabCount(L.tabs.want, 3) })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: L.newList }));
    await expect(canvas.getByText('new list')).toBeInTheDocument();
  },
};

export const NothingSaved = {
  tags: ['interaction-test'],
  render: () => <Preview empty />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(L.empty.want.title)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: L.empty.want.action }));
    await expect(canvas.getByText('empty action')).toBeInTheDocument();
  },
};

// Loading is rows of placeholders under the shelves; a load that failed is the
// shared error state, and Try again asks again.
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
  },
};
