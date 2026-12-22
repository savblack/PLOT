import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { expect, userEvent, within } from 'storybook/test';
import SearchStageBView from '../components/stageB/SearchStageBView.jsx';
import { SEARCH_STAGE_B } from '@plot/core/copy/searchStageB.js';
import { STATE_STAGE_B } from '@plot/core/copy/stateStageB.js';
import { countSearchKinds, filterSearchRows, searchRowMeta, searchRows } from '@plot/core/searchStageB.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { figma } from './figma.js';

// Search as a page. Made-up titles: the ids are negative
// because they are not TMDB ids, and there are no posters, so each cover
// shows its title the way the Figma placeholders do. Nothing is saved and
// nothing is fetched: "searching" here is a plain contains-match.
const S = SEARCH_STAGE_B;
const noArt = () => null;
const movie = (i, title, year = '2023') => ({ id: -i, media_type: 'movie', title, poster_path: null, genre_ids: [18], original_language: 'en', release_date: `${year}-01-01` });
const show = (i, title, year = '2022') => ({ id: -i, media_type: 'tv', title, poster_path: null, genre_ids: [9648], original_language: 'en', first_air_date: `${year}-01-01` });
const anime = (i, title, year = '2021') => ({ id: -i, media_type: 'tv', title, poster_path: null, genre_ids: [16], original_language: 'ja', first_air_date: `${year}-01-01` });
const TITLES = [
  show(1, 'Dark Harbor', '2017'), movie(2, 'The Dark Hour', '2008'), anime(3, 'Darker Skies', '2007'), movie(4, 'Dark Matter Days', '2016'),
  show(5, 'Quiet Days'), movie(6, 'Harbor Lights'), anime(7, 'Paper Lanterns'), show(8, 'Night Shift'), movie(9, 'Past Summers'), show(10, 'Slow Trains'),
];
const GENRES = { 18: 'Drama', 9648: 'Mystery', 16: 'Animation' };

// The typed request ("a funny movie under 2 hours"). Nothing is read or
// counted here: each story hands the view the state it would be in.
const D = S.describe;
const REQUEST = 'a funny movie under 2 hours';
const typed = (over = {}) => ({
  status: 'idle', request: null, phase: 'setup', matches: [], reason: null,
  left: 2, limit: 3, history: [], premiumPath: '/pricing',
  onSubmit: () => {}, onAgain: () => {}, onOpen: () => {}, onSaveSmartList: null,
  ...over,
});

function Preview({ trending = 'ready', startQuery = '', describe = null }) {
  const [query, setQuery] = useState(startQuery);
  const [retries, setRetries] = useState(0);
  const [kind, setKind] = useState('all');
  const [saved, setSaved] = useState(() => new Set([-4]));
  const [watched, setWatched] = useState(() => new Set([-3]));
  const toggle = (item) => setSaved(now => { const next = new Set(now); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; });
  const term = query.trim().toLowerCase();
  const items = TITLES.filter(t => term && t.title.toLowerCase().includes(term)).map(data => ({ kind: 'title', key: `title-${data.id}`, data }));
  const rows = searchRows(items, { isSaved: (id) => saved.has(id), isWatching: (id) => id === -1, isWatched: (id) => watched.has(id) });
  const browse = TITLES.filter(t => kind === 'all' || pickKind(t) === kind);
  return (
    <MemoryRouter>
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <SearchStageBView
        describe={describe}
        query={query}
        onQuery={setQuery}
        kind={kind}
        onKind={setKind}
        trending={{ items: trending === 'ready' ? browse : [], loading: trending === 'loading', failed: trending === 'failed', retry: () => setRetries(n => n + 1) }}
        cards={{ kindOf: pickKind, isSaved: (item) => saved.has(item.id), onOpen: () => {}, onToggleSave: toggle, art: noArt }}
        results={term ? {
          rows: filterSearchRows(rows, kind),
          counts: countSearchKinds(rows),
          loading: false,
          searched: true,
          textFor: (row) => ({ title: row.item.title, meta: searchRowMeta(row, (row.item.genre_ids ?? []).map(id => GENRES[id])) }),
          busyKey: null,
          saveFailed: false,
          actions: { onOpen: () => {}, onOpenOther: () => {}, onToggleSave: toggle, onSeen: (item) => setWatched(now => new Set([...now, item.id])) },
        } : null}
      />
      <p data-testid="retries" style={{ position: 'absolute', left: -9999 }}>{`retries ${retries}`}</p>
    </div>
    </MemoryRouter>
  );
}

export default {
  title: 'Search/Search (Stage B)',
  component: SearchStageBView,
  parameters: { ...figma('SearchStageB'), layout: 'fullscreen' },
};

export const Browse = { render: () => <Preview /> };
export const Results = { render: () => <Preview startQuery="dark" /> };
export const NoResults = { render: () => <Preview startQuery="zzzz" /> };
export const TrendingLoading = { render: () => <Preview trending="loading" /> };
export const TrendingFailed = { render: () => <Preview trending="failed" /> };

// A Free account: the hint under the field says how many are left today.
export const DescribeFreeCount = { render: () => <Preview describe={typed()} /> };
// The matches for a request, above any title that matches by name.
export const DescribeMatches = {
  render: () => <Preview startQuery={REQUEST} describe={typed({ status: 'ok', request: REQUEST, phase: 'results', matches: TITLES.filter(t => t.media_type === 'movie'), reason: 'You asked for funny, under 2 hours.', left: 1 })} />,
};
// The day's three are used: one calm block, and the existing Go Premium link.
export const DescribeLimit = { render: () => <Preview startQuery={REQUEST} describe={typed({ status: 'limit', left: 0 })} /> };
// Premium: no count, recent searches to run again, and Save as smart list on the matches.
const PREMIUM = { left: null, limit: null, premiumPath: null, history: [REQUEST, 'a scary show from the 90s', 'something tense on my services', 'a documentary under 90 minutes'] };
export const DescribePremiumRecent = { render: () => <Preview describe={typed(PREMIUM)} /> };
export const DescribePremiumMatches = {
  render: () => <Preview startQuery={REQUEST} describe={typed({ ...PREMIUM, status: 'ok', request: REQUEST, phase: 'results', matches: TITLES.filter(t => t.media_type === 'movie'), reason: 'You asked for funny, under 2 hours.', onSaveSmartList: () => {} })} />,
};

/* ── Interaction tests ── */
export const BrowseByKind = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: S.trending })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: S.open('Dark Harbor') })).toBeInTheDocument();
    // A "Browse by media" tile is the same choice as its chip.
    await userEvent.click(canvas.getByRole('button', { name: S.kinds.anime, pressed: false }));
    await expect(canvas.getByRole('radio', { name: S.kinds.anime })).toBeChecked();
    await expect(canvas.queryByRole('button', { name: S.open('Dark Harbor') })).toBeNull();
    await expect(canvas.getByRole('button', { name: S.open('Paper Lanterns') })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: S.save('Paper Lanterns') }));
    await expect(canvas.getByRole('button', { name: S.unsave('Paper Lanterns') })).toHaveAttribute('aria-pressed', 'true');
  },
};

export const SearchAndSave = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('searchbox'), 'dark');
    // Chips count what each would show; the rows say where the viewer stands.
    await expect(canvas.getByRole('radio', { name: S.kindCount(S.kinds.all, 4) })).toBeChecked();
    await expect(canvas.getByRole('radio', { name: S.kindCount(S.kinds.movie, 2) })).toBeInTheDocument();
    await expect(canvas.getByText('2017 · Mystery')).toBeInTheDocument();
    await expect(canvas.getByText(S.watching)).toBeInTheDocument();
    await expect(canvas.getByText(S.watched)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: S.save('The Dark Hour') }));
    await expect(canvas.getByRole('button', { name: S.unsave('The Dark Hour') })).toBeInTheDocument();
    // The menu marks a title as seen.
    await userEvent.click(canvas.getByRole('button', { name: S.more('The Dark Hour') }));
    await userEvent.click(canvas.getByRole('button', { name: S.seen }));
    await expect(canvas.getAllByText(S.watched)).toHaveLength(2);
    await userEvent.click(canvas.getByRole('radio', { name: S.kindCount(S.kinds.anime, 1) }));
    await expect(canvas.queryByRole('button', { name: S.open('The Dark Hour') })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: S.clear }));
    await expect(canvas.getByRole('heading', { name: S.trending })).toBeInTheDocument();
  },
};

export const NothingFound = {
  tags: ['interaction-test'],
  render: () => <Preview startQuery="zzzz" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // One state: what was typed, a hint, and a way back to browsing.
    const state = within(canvas.getByRole('status'));
    await expect(state.getByRole('heading', { name: S.noMatches('zzzz') })).toBeInTheDocument();
    await expect(state.getByText(S.noMatchesBody)).toBeInTheDocument();
    await userEvent.click(state.getByRole('button', { name: S.clear }));
    await expect(canvas.getByRole('heading', { name: S.trending })).toBeInTheDocument();
  },
};

// Trending did not load: the shared error state, and Try again asks again.
export const TrendingFailedRetries = {
  tags: ['interaction-test'],
  render: () => <Preview trending="failed" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const state = within(canvas.getByRole('alert'));
    await expect(state.getByRole('heading', { name: STATE_STAGE_B.error.title })).toBeInTheDocument();
    await expect(canvas.queryByRole('heading', { name: S.trending })).toBeNull();
    await userEvent.click(state.getByRole('button', { name: STATE_STAGE_B.error.retry }));
    await expect(canvas.getByTestId('retries')).toHaveTextContent('retries 1');
  },
};

// The day's allowance is used: the count, one calm block, and a link to Premium. No pop-up.
export const DescribeLimitReached = {
  tags: ['interaction-test'],
  render: () => <Preview startQuery={REQUEST} describe={typed({ status: 'limit', left: 0 })} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(D.left(0, 3))).toBeInTheDocument();
    await expect(canvas.getByRole('heading', { name: D.limitTitle(3) })).toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: D.goPremium })).toHaveAttribute('href', '/pricing');
    await expect(within(document.body).queryByRole('dialog')).toBeNull();
  },
};

// Premium sees no count, and its recent searches run again on a press.
export const DescribePremiumHistory = {
  tags: ['interaction-test'],
  render: () => <Preview describe={typed(PREMIUM)} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: D.recent })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: D.again(REQUEST) })).toBeInTheDocument();
    await expect(canvas.queryByText(/described searches left today/)).toBeNull();
  },
};
