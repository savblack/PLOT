import { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { MemoryRouter } from 'react-router-dom';
import ForYouView from '../components/stageB/ForYouView.jsx';
import { ONBOARDING_FLOW } from '../copy/onboardingFlow.js';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { firstSentence, forYouMeta, FOR_YOU_FILTERS } from '@plot/core/forYou.js';
import { useForYou } from '@plot/core/useForYou.js';
import { catalogPickSeeds, catalogPicksRequestKey, catalogPicksStorageKey, serialiseCatalogPicksKeep } from '@plot/core/catalogPicks.js';
import { typeAccess } from '@plot/core/freeType.js';
import { localDateStr } from '@plot/core/date.js';
import { CATALOG_SEARCH } from '@plot/core/copy/searchPalette.js';
import { figma } from './figma.js';

// For You. They run the real feed (useForYou) over made-up
// titles: the ids are negative because they are not TMDB ids, and no artwork
// is fetched, so each pick is a plain dark card the way the Figma
// placeholders are. Nothing is saved.
const F = FOR_YOU;
const KINDS = { ...ONBOARDING_FLOW.pick5.kinds, ...CATALOG_SEARCH.kind };
// A made-up book the day's catalog picks hold (no cover address is fetched).
const BOOK_PICK = { item: { id: 'story-book', kind: 'book', title: 'The Salt Road', coverUrl: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', year: 2019, creators: [{ name: 'A. Writer', role: 'author' }] }, from: 'popular', seed: null };
const noArt = () => null;

const title = (id, name, extra = {}) => ({ id: -id, media_type: 'movie', title: name, poster_path: '/story', genre_ids: [18], original_language: 'en', release_date: '2023-06-01', overview: `${name} is a made-up title. This second sentence never shows.`, ...extra });
const TRENDING = [
  title(1, 'Past Summers', { genre_ids: [10749] }),
  title(2, 'The Long Winter', { media_type: 'tv', first_air_date: '2017-01-01', genre_ids: [9648] }),
  title(3, 'Paper Lanterns', { media_type: 'tv', genre_ids: [16], original_language: 'ja' }),
  title(4, 'Harbor Lights'),
  title(5, 'Night Shift', { media_type: 'tv' }),
];
// What the New chip deals: out in the last few days, so never after "today".
const NEW_RELEASES = {
  movies: [title(21, 'Second Light', { release_date: localDateStr(-3), popularity: 90, _cinema: true }), title(22, 'Cold Harbor', { release_date: localDateStr(-9), popularity: 40 })],
  tv: [
    title(23, 'The Orchard', { media_type: 'tv', name: 'The Orchard', first_air_date: localDateStr(-5), popularity: 60 }),
    // Not English: New leaves it out outside Japan (forYouNewLanguages).
    title(24, 'Kuzey Yolu', { media_type: 'tv', name: 'Kuzey Yolu', first_air_date: localDateStr(-4), popularity: 80, original_language: 'tr' }),
  ],
};
const BECAUSE = { seed: { title: 'Quiet Days' }, items: [title(11, 'Open Water'), title(12, 'Slow Trains', { media_type: 'tv' })] };
const GENRES = [{ id: 18, name: 'Drama' }, { id: 10749, name: 'Romance' }, { id: 9648, name: 'Mystery' }, { id: 16, name: 'Animation' }];
const DETAILS = { runtime: 106, number_of_seasons: 3, number_of_episodes: 24 };

function fakeTmdb(mode) {
  return {
    getTrending: () => (mode === 'error' ? Promise.reject(new Error('offline'))
      : mode === 'loading' ? new Promise(() => {})
        : Promise.resolve({ results: mode === 'empty' ? [title(1, 'Past Summers')] : TRENDING })),
    getGenres: () => Promise.resolve(GENRES),
    getRecommendations: () => Promise.resolve({ results: [] }),
    getDetails: () => Promise.resolve({ ok: true, data: DETAILS }),
    getRecentReleases: () => Promise.resolve(NEW_RELEASES),
  };
}
const memoryStorage = (seed = []) => {
  const map = new Map(seed);
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, v); } };
};

function Preview({ mode = 'ready', personal = false, showPersonal = false, readOnly = false, keeps = null, onLocked = null, initialFilter = null }) {
  const tmdb = useMemo(() => fakeTmdb(mode), [mode]);
  // `keeps`: the free plan keeps this group, and the day's catalog picks are
  // already on the device, so a book is dealt with no request.
  const storage = useMemo(() => memoryStorage(keeps ? [[catalogPicksStorageKey('story-user'), serialiseCatalogPicksKeep({
    day: localDateStr(), request: catalogPicksRequestKey(catalogPickSeeds({ mediaRows: [], history: [] })), picks: [BOOK_PICK],
  })]] : []), [keeps]);
  const [savedRows, setSavedRows] = useState([]);
  const [entries, setEntries] = useState(personal ? [{ tmdb_id: -90, media_type: 'movie', title: 'Quiet Days', rating: 10, genre_ids: [18, 9648] }] : []);
  const watchlist = {
    // The "empty" story owns the only trending title, so nothing is left to deal.
    items: mode === 'empty' ? [{ tmdb_id: -1, media_type: 'movie', title: 'Past Summers' }] : savedRows,
    loading: false,
    addToList: async (item) => { setSavedRows(rows => [...rows, { tmdb_id: item.id, media_type: item.media_type, title: item.title }]); return { id: 'row' }; },
    removeFromList: async (id) => { setSavedRows(rows => rows.filter(row => row.tmdb_id !== id)); },
  };
  const history = {
    entries,
    loading: false,
    logWatched: async (item) => { setEntries(rows => [...rows, { tmdb_id: item.id, media_type: item.media_type, title: item.title, rating: null }]); return { id: 'row' }; },
    updateEntry: async (id, patch) => { setEntries(rows => rows.map(row => (row.tmdb_id === id ? { ...row, ...patch } : row))); return true; },
  };
  const feed = useForYou({
    tmdb, userId: 'story-user', storage, history, watchlist,
    watching: { items: [], loading: false },
    recs: { because: personal ? BECAUSE : null, forYou: [], loading: false },
    track: () => {},
    media: keeps ? { rows: [], loading: false, active: true } : undefined,
    access: keeps ? typeAccess({ trialEnded: true, freeType: keeps }) : null,
    initialFilter,
  });
  const meta = feed.current ? forYouMeta(feed.current, { details: feed.details, genreNames: feed.genreNames, seasons: F.seasons, episodes: F.episodes }) : [];
  return (
    <div style={{ background: 'var(--bg)', minHeight: '100vh' }}>
      <div className="app-main-inner">
        <ForYouView
          feed={feed}
          kinds={KINDS}
          meta={meta}
          overview={feed.current ? firstSentence(feed.current.item.overview) : ''}
          taste={feed.taste}
          showPersonal={showPersonal}
          onOpen={() => {}}
          onHome={() => {}}
          readOnlyNote={readOnly ? FREE_PLAN.readOnly.screen : null}
          onLocked={onLocked}
          art={noArt}
        />
      </div>
    </div>
  );
}

export default {
  title: 'For You/For You (Stage B)',
  component: ForYouView,
  parameters: { ...figma('ForYou'), layout: 'fullscreen' },
  // The read-only line links to the plans page.
  decorators: [(Story) => <MemoryRouter><Story /></MemoryRouter>],
};

export const FirstSession = { render: () => <Preview /> };
export const Personal = { render: () => <Preview personal showPersonal /> };
// Movies and TV are read-only on the free plan: nothing here saves.
export const ReadOnly = { render: () => <Preview personal readOnly /> };
export const Loading = { render: () => <Preview mode="loading" /> };
export const Empty = { render: () => <Preview mode="empty" /> };
export const LoadError = { render: () => <Preview mode="error" /> };
// Where /new-releases lands: For You with the New chip on.
export const New = { render: () => <Preview initialFilter="new" /> };

const beside = (canvasElement) => within(canvasElement.querySelector('.fy-beside'));

// A free plan that keeps Movies and TV: a book is still dealt, with a calm
// Premium lock in place of its saves.
export const LockedBook = { render: () => <Preview keeps="screen" onLocked={() => {}} /> };

/* ── Interaction tests ── */
export const LockedPickOpensPremium = {
  tags: ['interaction-test'],
  render: () => {
    function Locked() {
      const [opened, setOpened] = useState(0);
      return <><Preview keeps="screen" onLocked={() => setOpened(n => n + 1)} /><p data-testid="opened">{`opened ${opened}`}</p></>;
    }
    return <Locked />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Past Summers' })).toBeInTheDocument());
    // Their own picks lead: three movies and shows, then the locked book.
    for (let i = 0; i < 3; i += 1) await userEvent.click(beside(canvasElement).getByRole('button', { name: F.nextLabel }));
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'The Salt Road' })).toBeInTheDocument());
    await expect(canvas.getByText(F.reason.popular('book'))).toBeInTheDocument();
    await expect(beside(canvasElement).queryByRole('button', { name: F.wantForLabel('book', 'The Salt Road') })).toBeNull();
    await expect(canvas.getAllByText(F.locked.line('books').replace(PLANS_PAGE.goPremium.plain, '').split('.')[0], { exact: false }).length).toBeGreaterThan(0);
    await userEvent.click(beside(canvasElement).getByRole('button', { name: F.locked.label('The Salt Road') }));
    await expect(canvas.getByTestId('opened')).toHaveTextContent('opened 1');
  },
};

export const WantThenUndo = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Past Summers' })).toBeInTheDocument());
    await expect(canvas.getByText('2023 · 1h 46m · Romance')).toBeInTheDocument();
    await expect(canvas.getByText('Past Summers is a made-up title.')).toBeInTheDocument();
    await userEvent.click(beside(canvasElement).getByRole('button', { name: F.wantLabel('Past Summers') }));
    await waitFor(() => expect(canvas.getByText(F.savedToast)).toBeInTheDocument());
    await expect(canvas.getByText(F.taste.counts(1, 0, 0))).toBeInTheDocument();
    await userEvent.click(within(canvas.getByRole('status')).getByRole('button', { name: F.undo }));
    await waitFor(() => expect(canvas.queryByText(F.savedToast)).toBeNull());
    await expect(beside(canvasElement).getByRole('button', { name: F.wantLabel('Past Summers') })).toBeInTheDocument();
  },
};

export const SeenThenRate = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Past Summers' })).toBeInTheDocument());
    await userEvent.click(beside(canvasElement).getByRole('button', { name: F.seenLabel('Past Summers') }));
    await waitFor(() => expect(canvas.getByText(F.rate.ask)).toBeInTheDocument());
    await userEvent.click(canvas.getByRole('button', { name: F.rate.star(4) }));
    await expect(canvas.getByText(F.rate.done)).toBeInTheDocument();
    // It moves on by itself after three seconds.
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'The Long Winter' })).toBeInTheDocument(), { timeout: 5000 });
  },
};

export const NotForMe = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Past Summers' })).toBeInTheDocument());
    await userEvent.click(beside(canvasElement).getByRole('button', { name: F.notForMeLabel('Past Summers') }));
    await expect(canvas.getByText(F.hidden.body)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: F.hidden.lessGenre('Romance') }));
    await expect(canvas.getByText(F.hidden.noted)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: F.undo }));
    await expect(canvas.queryByText(F.hidden.noted)).toBeNull();
    await expect(canvas.getByText(F.reason.trending('movie'))).toBeInTheDocument();
  },
};

export const FilterAndMove = {
  tags: ['interaction-test'],
  render: () => <Preview personal />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The pick drawn from the viewer's own titles leads, and says why.
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Open Water' })).toBeInTheDocument());
    await expect(canvas.getByText(F.reason.watched('Quiet Days', 5))).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: F.nextLabel }));
    await expect(canvas.getByRole('heading', { name: 'Slow Trains' })).toBeInTheDocument();
    await userEvent.keyboard('{ArrowUp}');
    await expect(canvas.getByRole('heading', { name: 'Open Water' })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('radio', { name: F.filters.anime }));
    await expect(canvas.getByRole('heading', { name: 'Paper Lanterns' })).toBeInTheDocument();
  },
};

export const NewChipDealsReleases = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Past Summers' })).toBeInTheDocument());
    await userEvent.click(canvas.getByRole('radio', { name: F.filters.new }));
    // Most popular first, with how it came out as the reason.
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Second Light' })).toBeInTheDocument());
    await expect(canvas.getByRole('radio', { name: F.filters.new })).toHaveAttribute('aria-checked', 'true');
    await expect(canvas.getByText(F.reason.new('movie', localDateStr(-3), true))).toBeInTheDocument();
    await userEvent.click(beside(canvasElement).getByRole('button', { name: F.nextLabel }));
    await expect(canvas.getByRole('heading', { name: 'The Orchard' })).toBeInTheDocument();
  },
};

// New deals English-language titles only (outside Japan), under the "Show" label.
export const NewIsEnglish = {
  tags: ['interaction-test'],
  render: () => <Preview initialFilter="new" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Second Light' })).toBeInTheDocument());
    await expect(canvas.getByRole('radiogroup', { name: F.filtersLabel })).toBeInTheDocument();
    await expect(canvas.queryByText('Kuzey Yolu')).toBeNull();
  },
};

// For You offers no Premium controls: the four it once advertised were never built.
export const NoLockedControls = {
  tags: ['interaction-test'],
  render: () => <Preview personal />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Open Water' })).toBeInTheDocument());
    await expect(canvas.queryByText(/Premium/)).toBeNull();
    // All, New, Movies, TV, Anime, Books, Games.
    await expect(canvasElement.querySelectorAll('.fy-side button').length).toBe(FOR_YOU_FILTERS.length);
  },
};

export const ReadOnlyHidesSaving = {
  tags: ['interaction-test'],
  render: () => <Preview readOnly />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('heading', { name: 'Past Summers' })).toBeInTheDocument());
    await expect(canvas.queryByRole('button', { name: F.wantLabel('Past Summers') })).toBeNull();
    await expect(canvas.queryByRole('button', { name: F.seenLabel('Past Summers') })).toBeNull();
    // Hiding a pick is kept on this device, so it stays.
    await expect(beside(canvasElement).getByRole('button', { name: F.notForMeLabel('Past Summers') })).toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: PLANS_PAGE.goPremium.plain })).toBeInTheDocument();
  },
};

export const StatesWithoutPicks = {
  tags: ['interaction-test'],
  render: () => <Preview mode="error" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole('heading', { name: F.error.title })).toBeInTheDocument());
    await expect(canvas.getByRole('button', { name: F.error.retry })).toBeInTheDocument();
  },
};
