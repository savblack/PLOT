import { expect, fireEvent, waitFor, within } from 'storybook/test';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CUSTOM_LISTS } from '@plot/core/copy/customLists.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { MEDIA } from '@plot/core/copy/media.js';
import { COMMON } from '@plot/core/copy/common.js';
import { SMART_LISTS } from '@plot/core/copy/smartLists.js';
import { AppContext } from '../hooks/useApp.js';
import MyListsView from '../components/MyListsView.jsx';
import ListPage from '../components/ListPage.jsx';

/* The whole My Lists page with stubbed data, so its layout can be seen
   without a signed-in session. Poster paths are deliberately absent: a TMDB
   path is opaque and must come from a real response, so the cards render
   their title placeholders instead. */

const noop = () => {};
const resolved = () => Promise.resolve(true);

const title = (id, name, media_type = 'movie', extra = {}) => ({
  id: `row-${id}`, tmdb_id: id, title: name, media_type, poster_path: null, ...extra,
});

const watchingItems = [
  { tmdb_id: 1, title: 'Severance', current_season: 2, current_episode: 4, total_episodes: 10 },
  { tmdb_id: 2, title: 'The White Lotus', current_season: 3, current_episode: 1, total_episodes: 8 },
  { tmdb_id: 3, title: 'Slow Horses', current_season: 4, current_episode: 6, total_episodes: 6 },
];

const watchlistItems = [
  title(11, 'Parasomnia'),
  title(12, 'Reacher', 'tv'),
  title(13, 'Wicked: For Good', 'movie', { release_date: '2026-11-20' }),
  title(14, 'The Bear', 'tv', { streaming_date: '2026-09-25' }),
  title(15, 'Dune: Part Three', 'movie', { release_date: '2026-12-18' }),
  title(16, 'Andor', 'tv'),
  title(17, 'A very long movie title that wraps onto two lines and then clips'),
  title(18, 'Heretic'),
];

const favoritesItems = Array.from({ length: 9 }, (_, i) => title(100 + i, ['Aftersun', 'Clueless', 'Scream', 'The Housemaid', 'Love Story', 'Adolescence', 'Past Lives', 'Anora', 'Heat'][i], i % 3 === 0 ? 'tv' : 'movie'));

const customLists = [
  { id: 'l1', name: 'Rainy Sundays', is_public: true,  items: Array.from({ length: 14 }, (_, i) => title(200 + i, `Comfort watch ${i + 1}`)) },
  { id: 'l2', name: 'With Mum',      is_public: false, items: [title(300, 'Paddington 2'), title(301, 'The Holdovers')] },
  { id: 'l3', name: 'Empty list',    is_public: false, items: [] },
];

const topMovies = [
  { rank: 1, tmdb_id: 401, title: 'Heat', media_type: 'movie', poster_path: null },
  { rank: 2, tmdb_id: 402, title: 'Aftersun', media_type: 'movie', poster_path: null },
  { rank: 3, tmdb_id: 403, title: 'Past Lives', media_type: 'movie', poster_path: null },
  { rank: 4, tmdb_id: 404, title: 'Anora', media_type: 'movie', poster_path: null },
];

/* useHistory(undefined) never queries, so the user has no id on purpose and
   the Recently Watched rail shows its empty line here. The history card
   itself is in ListCards.stories.jsx. */
const app = {
  user: { email: 'story@example.com' },
  profile: { region: 'AU' },
  openPanel: noop,
  navigateTo: noop,
  topLists:    { lists: { movies: topMovies, tv: [] }, loading: false, setSlot: resolved, removeSlot: resolved, moveUp: resolved, moveDown: resolved },
  favorites:   { favorites: favoritesItems, loading: false, isFavorite: () => false, toggleFavorite: resolved },
  customLists: { lists: customLists, loading: false, createList: resolved, deleteList: resolved, renameList: resolved, setListVisibility: resolved, addItem: resolved, removeItem: resolved },
  watching:    { items: watchingItems, loading: false, stopWatching: resolved, fetchSeason: async () => null },
  watchlist:   { items: watchlistItems, loading: false, removeFromList: resolved, isInList: () => false, toggle: resolved },
};

const emptyApp = {
  ...app,
  topLists:    { ...app.topLists, lists: { movies: [], tv: [] } },
  favorites:   { ...app.favorites, favorites: [] },
  customLists: { ...app.customLists, lists: [] },
  watching:    { ...app.watching, items: [] },
  watchlist:   { ...app.watchlist, items: [] },
};

export default {
  title: 'Views/MyListsView',
  component: MyListsView,
  parameters: { layout: 'fullscreen', app },
  decorators: [
    (Story, context) => (
      <MemoryRouter initialEntries={[context.parameters.route ?? '/my-lists']}>
        <AppContext.Provider value={context.parameters.app}>
          <div className="app-main-inner" style={{ padding: '1rem 0 3rem' }}>
            <Story />
          </div>
        </AppContext.Provider>
      </MemoryRouter>
    ),
  ],
};

export const Populated = {};

export const AllEmpty = { parameters: { app: emptyApp } };

// Empty custom lists exercise the allowance without fabricated media identities.
const allowanceApp = (count) => ({
  ...emptyApp,
  customLists: {
    ...emptyApp.customLists,
    lists: Array.from({ length: count }, (_, i) => ({ id: `allowance-${i}`, name: `My list ${i + 1}`, items: [] })),
  },
});

export const FourCustomLists = { parameters: { app: allowanceApp(4) } };
export const FiveCustomLists = { parameters: { app: allowanceApp(5) } };

/* A Premium-sized collection: past the column's cap, so the index folds to a
   "View more" row instead of running the column off the page. Twelve custom
   lists plus the two built-ins is fourteen rows; the column shows eight. */
export const ManyLists = {
  parameters: {
    app: {
      ...app,
      customLists: {
        ...app.customLists,
        lists: Array.from({ length: 12 }, (_, i) => ({
          id: `many-${i}`,
          name: `List number ${i + 1}`,
          items: [title(500 + i, `Title ${i + 1}`)],
        })),
      },
    },
  },
};
export const StaleListCount = {
  parameters: {
    app: {
      ...allowanceApp(4),
      customLists: {
        ...allowanceApp(4).customLists,
        createList: async () => { throw Object.assign(new Error('List cap'), { code: 'custom_list_limit_reached' }); },
      },
    },
  },
  tags: ['interaction-test'],
  // The tab thinks it has room, the server says no: the create dialog gives
  // way to the upgrade sheet instead of an inline error.
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    // B1: "New list" asks which kind first.
    fireEvent.click(canvas.getByRole('button', { name: 'Create new list' }));
    fireEvent.click(await body.findByRole('menuitem', { name: new RegExp(`^${SMART_LISTS.kinds.list.title}`) }));
    fireEvent.change(await body.findByLabelText('List name'), { target: { value: 'Sixth' } });
    fireEvent.keyDown(body.getByLabelText('List name'), { key: 'Enter' });
    const sheet = await body.findByRole('dialog', { name: SETTINGS_STAGE_B.paywall.title }, { timeout: 5000 });
    await waitFor(() => expect(sheet).toBeVisible());
    // The create dialog is gone, so closing the sheet returns focus to "Create new list".
    // Wait for the sheet to take focus: that is when its key handling is live.
    await waitFor(() => expect(sheet).toHaveFocus());
    fireEvent.keyDown(sheet, { key: 'Escape' });
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Create new list' })).toHaveFocus());
  },
};

/* A cover, opened: the list page at its route. The shared decorator reads
   `parameters.route` for the router's starting entry. */
const listPage = (route) => ({
  parameters: { route },
  render: () => <Routes><Route path="/my-lists/:key" element={<ListPage />} /></Routes>,
});

export const CustomListPage  = listPage('/my-lists/list-l1');

/* A custom list takes the same Show and Genre filters as Want to Watch and
   Favourites. It used to render no filter column at all, and ListPage handed
   the section ALL_TYPES and no genres, so there was nothing to narrow. */
const mixedApp = {
  ...app,
  customLists: {
    ...app.customLists,
    lists: [{ id: 'mixed', name: 'Mixed', is_public: false, items: [title(310, 'Paddington 2'), title(311, 'Bluey', 'tv')] }],
  },
};
export const CustomListPageFilters = {
  ...listPage('/my-lists/list-mixed'),
  parameters: { route: '/my-lists/list-mixed', app: mixedApp },
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryAllByText('Bluey').length).toBeGreaterThan(0);

    // A short list has no side rail: its filters open from the toolbar's
    // Filters button. That dropdown is display:none below 1024px, so look past
    // that: this asserts the filter drives the list, not the breakpoint.
    fireEvent.click(canvasElement.querySelector('.list-page-toolbar .guide-filter-btn'));
    const menu = await waitFor(() => {
      const el = canvasElement.querySelector('.list-page-toolbar .guide-filter-menu');
      if (!el) throw new Error('filter menu not open');
      return el;
    });
    await expect(canvasElement.querySelector('.list-page-side')).toBeNull();
    await fireEvent.click(within(menu).getByRole('checkbox', { name: MEDIA.tv, hidden: true }));
    await waitFor(() => expect(canvas.queryAllByText('Bluey')).toHaveLength(0));
    await expect(canvas.queryAllByText('Paddington 2').length).toBeGreaterThan(0);
  },
};
export const WantToWatchPage = listPage('/my-lists/want');
/* Select several titles: the toolbar's Select button, a tap per title, Select
   all on the bar, then Remove. The stub removes succeed, so the bar closes and
   focus goes back to Select. */
export const CustomListSelecting = {
  ...listPage('/my-lists/list-l2'),
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const S = CUSTOM_LISTS.selection;
    const toggle = canvas.getByRole('button', { name: S.start });
    fireEvent.click(toggle);
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    const bar = await canvas.findByRole('region', { name: S.bar });
    await expect(within(bar).getByText(S.hint)).toBeVisible();

    // Grid and rows both render; CSS shows one per width.
    fireEvent.click(canvas.getAllByRole('button', { name: 'Select Paddington 2', hidden: true })[0]);
    await expect(within(bar).getByText(S.count(1))).toBeVisible();
    fireEvent.click(within(bar).getByRole('button', { name: S.selectAll }));
    await expect(within(bar).getByText(S.count(2))).toBeVisible();

    fireEvent.click(within(bar).getByRole('button', { name: COMMON.remove }));
    await waitFor(() => expect(canvas.queryByRole('region', { name: S.bar })).toBeNull());
    await waitFor(() => expect(toggle).toHaveFocus());
  },
};
export const FavoritesPage   = listPage('/my-lists/favorites');

/* Smart lists (Premium). A watchlist rule set with only type and genre rules
   needs no details calls, so the page renders from the stub watchlist alone.
   Genre ids are TMDB's published genre list ids, not title ids. */
const DRAMA = 18;
const smartWatchlist = watchlistItems.map((item, i) => ({ ...item, genre_ids: i % 2 ? [DRAMA] : [35] }));
const smartLists = [
  { id: 's1', name: 'Dramas I saved', rules: { v: 1, source: 'watchlist', mediaType: 'any', genreIds: [DRAMA], era: 'any', minScore: null, maxRuntime: null, onlyServices: false, minMyRating: null, hideWatched: false } },
  { id: 's2', name: 'New 2010s films', rules: { v: 1, source: 'discover', mediaType: 'movie', genreIds: [], era: '2010s', minScore: 7, maxRuntime: 120, onlyServices: false, minMyRating: null, hideWatched: true } },
];
const smartApp = (premium) => ({
  ...app,
  profile: { region: 'AU', is_premium: premium },
  watchlist: { ...app.watchlist, items: smartWatchlist },
  customLists: { ...app.customLists, smartLists, createSmartList: async (name) => ({ id: 's3', name }), updateSmartList: resolved },
});

export const WithSmartLists = { parameters: { app: smartApp(true) } };

export const SmartListPage = {
  ...listPage('/my-lists/list-s1'),
  parameters: { route: '/my-lists/list-s1', app: smartApp(true) },
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Only the saved dramas: every other stub title is a comedy.
    await waitFor(() => expect(canvas.getAllByText('Reacher').length).toBeGreaterThan(0));
    await expect(canvas.queryAllByText('Parasomnia')).toHaveLength(0);
  },
};

export const SmartListLocked = {
  ...listPage('/my-lists/list-s1'),
  parameters: { route: '/my-lists/list-s1', app: smartApp(false) },
};

/* B5: a Free viewer builds the rules and sees the count; Create opens the
   paywall (the Stage B sheet has one message: it no longer says the rules are kept). */
export const NewSmartListFree = {
  parameters: { app: smartApp(false) },
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    fireEvent.click(canvas.getByRole('button', { name: 'Create new list' }));
    fireEvent.click(await body.findByRole('menuitem', { name: new RegExp(`^${SMART_LISTS.kinds.smart.title}`) }));
    await body.findByRole('dialog', { name: SMART_LISTS.newSmartList });
    fireEvent.click(body.getByRole('button', { name: SMART_LISTS.create }));
    const paywall = await body.findByRole('dialog', { name: SETTINGS_STAGE_B.paywall.title }, { timeout: 5000 });
    await waitFor(() => expect(paywall).toBeVisible());
  },
};

export const NewSmartListPremium = {
  parameters: { app: smartApp(true) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(document.body);
    fireEvent.click(canvas.getByRole('button', { name: 'Create new list' }));
    fireEvent.click(await body.findByRole('menuitem', { name: new RegExp(`^${SMART_LISTS.kinds.smart.title}`) }));
    await body.findByRole('dialog', { name: SMART_LISTS.newSmartList });
  },
};

/* A section's heading folds it shut, and Customize puts the sections in the
   viewer's order. The story has no saved prefs, so the page keeps both on
   local state with the same rules. */
export const FoldAndReorderSections = {
  parameters: { app: emptyApp },
  tags: ['interaction-test'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Empty Watching offers the dashed tile, not a line of text.
    const tile = await canvas.findByRole('button', { name: CUSTOM_LISTS.watchingEmptyTile });
    // The page fades in, so the tile is in the tree a moment before it shows.
    await waitFor(() => expect(tile).toBeVisible());
    const smart = canvas.getByRole('button', { name: SMART_LISTS.section, expanded: true });
    await fireEvent.click(smart);
    await expect(smart).toHaveAttribute('aria-expanded', 'false');
    await expect(canvasElement.querySelector('.mylists-stream [aria-label="' + SMART_LISTS.newSmartList + '"]')).toBeNull();
    await fireEvent.click(smart);
    await expect(smart).toHaveAttribute('aria-expanded', 'true');

    const headings = () => [...canvasElement.querySelectorAll('.mylists-stream .discover-section-title')].map(h => h.textContent);
    const before = headings();
    // One way in at every width: Customize at the foot of the page.
    await fireEvent.click(canvas.getByRole('button', { name: 'Customize' }));
    const sheet = within(document.body.querySelector('.home-layout-sheet'));
    await fireEvent.click(sheet.getByRole('button', { name: CUSTOM_LISTS.sections.moveUp(SMART_LISTS.section) }));
    await waitFor(() => expect(headings().indexOf(SMART_LISTS.section)).toBe(before.indexOf(SMART_LISTS.section) - 1));
    await fireEvent.click(sheet.getByRole('button', { name: CUSTOM_LISTS.sections.reset }));
    await waitFor(() => expect(headings()).toEqual(before));
  },
};
