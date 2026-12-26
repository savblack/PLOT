import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { expect, userEvent, within } from 'storybook/test';
import SearchStageBView from '../components/stageB/SearchStageBView.jsx';
import { SEARCH_STAGE_B } from '@plot/core/copy/searchStageB.js';
import { STATE_STAGE_B } from '@plot/core/copy/stateStageB.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { countSearchKinds, filterSearchRows, searchKindHasTrending, searchRowMeta, searchRows } from '@plot/core/searchStageB.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { searchMatchesPlacement } from '@plot/core/searchMatches.js';
import { figma } from './figma.js';

// Search as a page. Made-up titles: the ids are negative
// because they are not TMDB ids, and there are no posters, so each cover
// shows its title the way the Figma placeholders do. Nothing is saved and
// nothing is fetched: "searching" here is a plain contains-match.
const S = SEARCH_STAGE_B;
// A card or row is named "Open X", then the words it also shows ("Open X, Movie, 2023"; WCAG 2.5.3).
const opens = (title) => new RegExp(`^${S.open(title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(,|$)`);
const noArt = () => null;
const movie = (i, title, year = '2023') => ({ id: -i, media_type: 'movie', title, poster_path: null, genre_ids: [18], original_language: 'en', release_date: `${year}-01-01` });
const show = (i, title, year = '2022') => ({ id: -i, media_type: 'tv', title, poster_path: null, genre_ids: [9648], original_language: 'en', first_air_date: `${year}-01-01` });
const anime = (i, title, year = '2021') => ({ id: -i, media_type: 'tv', title, poster_path: null, genre_ids: [16], original_language: 'ja', first_air_date: `${year}-01-01` });
const TITLES = [
  show(1, 'Dark Harbor', '2017'), movie(2, 'The Dark Hour', '2008'), anime(3, 'Darker Skies', '2007'), movie(4, 'Dark Matter Days', '2016'),
  show(5, 'Quiet Days'), movie(6, 'Harbor Lights'), anime(7, 'Paper Lanterns'), show(8, 'Night Shift'), movie(9, 'Past Summers'), show(10, 'Slow Trains'),
];
const GENRES = { 18: 'Drama', 9648: 'Mystery', 16: 'Animation' };
// What "titles that fit" would come back with. The rule for showing them is
// the real one (@plot/core/searchMatches.js); the titles are made up.
const FITS = [movie(21, 'Two Left Feet'), movie(22, 'The Wrong Wedding'), movie(23, 'Lunch Break'), movie(24, 'Second Cousins'), movie(25, 'Off Season')];
// Found by name, for the sentences below.
const NAMED = [movie(31, 'Scary Movie', '2000'), movie(32, 'Scary Movie 2', '2001'), movie(33, 'American Movie', '1985'), movie(34, 'The Lego Movie', '2014')];
// The launch email's search, "80s horror on Netflix": what fits is horror from
// the 1980s, and the search by name finds anything with "80s" in its name
// (sitcoms, documentaries). Made-up titles of the same shape.
const EIGHTIES = '80s horror on Netflix';
const EIGHTIES_FITS = [movie(41, 'Night Visitors', '1982'), movie(42, 'The Lake House Killer', '1984'), movie(43, 'Basement Tapes', '1986'), movie(44, 'Red Harvest Moon', '1987'), show(45, 'Static', '1989')];
const EIGHTIES_NAMED = [show(51, 'Back to the 80s'), show(52, 'The 80s: A Decade in Song', '2016'), show(53, 'Raised in the 80s', '2019'), show(54, 'Totally 80s Kitchen', '2021'), show(55, 'My 80s Family', '2012'), show(56, 'The 80s Tapes', '2014'), movie(57, '80s Forever', '2018'), movie(58, 'Prom Night 80s', '2020')];

// `found`: what the search by name returns for any typed text, in place of
// the contains-match below (a real search matches single words of a sentence).
function Preview({ trending = 'ready', startQuery = '', titles = TITLES, fits = [], found = null, readOnly = false }) {
  const [query, setQuery] = useState(startQuery);
  const [retries, setRetries] = useState(0);
  const [kind, setKind] = useState('all');
  const [saved, setSaved] = useState(() => new Set([-4]));
  const [watched, setWatched] = useState(() => new Set([-3]));
  const toggle = (item) => setSaved(now => { const next = new Set(now); if (next.has(item.id)) next.delete(item.id); else next.add(item.id); return next; });
  const term = query.trim().toLowerCase();
  // A contains-match, or for a sentence any title sharing a word, which is
  // roughly what a search by name returns for one.
  const words = term.split(' ').filter(w => w.length > 3);
  const items = (found && term ? found : titles.filter(t => term && (t.title.toLowerCase().includes(term) || (words.length > 2 && words.some(w => t.title.toLowerCase().split(' ').includes(w)))))).map(data => ({ kind: 'title', key: `title-${data.id}`, data }));
  const rows = searchRows(items, { isSaved: (id) => saved.has(id), isWatching: (id) => id === -1, isWatched: (id) => watched.has(id) });
  const placement = searchMatchesPlacement(query, items.map(i => i.data.title));
  const browse = searchKindHasTrending(kind) ? TITLES.filter(t => kind === 'all' || pickKind(t) === kind) : [];
  return (
    // The read-only line's "Go Premium" is a router link.
    <MemoryRouter>
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <SearchStageBView
        readOnlyNote={readOnly ? FREE_PLAN.readOnly.screen : null}
        query={query}
        onQuery={setQuery}
        kind={kind}
        onKind={setKind}
        trending={{ items: trending === 'ready' ? browse : [], loading: trending === 'loading', failed: trending === 'failed', retry: () => setRetries(n => n + 1) }}
        cards={{ kindOf: pickKind, isSaved: (item) => saved.has(item.id), onOpen: () => {}, onToggleSave: readOnly ? null : toggle, art: noArt }}
        results={term ? {
          rows: filterSearchRows(rows, kind),
          counts: countSearchKinds(rows),
          loading: false,
          searched: true,
          textFor: (row) => ({ title: row.item.title, meta: searchRowMeta(row, (row.item.genre_ids ?? []).map(id => GENRES[id])) }),
          busyKey: null,
          saveFailed: false,
          actions: { onOpen: () => {}, onOpenOther: () => {}, onToggleSave: readOnly ? null : toggle, onSeen: readOnly ? null : (item) => setWatched(now => new Set([...now, item.id])) },
        } : null}
        matches={term && fits.length && placement !== 'none' ? { lead: placement === 'lead', loading: false, items: fits, onOpen: () => {} } : null}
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

// A sentence that reads as a request: titles that fit it lead, and what the
// search found by name follows.
export const SentenceMatches = { render: () => <Preview titles={NAMED} fits={FITS} startQuery="a funny movie under 2 hours" /> };
// The launch email's search. The chips count the matches, and the titles
// that only share "80s" wait behind one quiet link.
export const LaunchEmailSearch = { render: () => <Preview found={EIGHTIES_NAMED} fits={EIGHTIES_FITS} startQuery={EIGHTIES} /> };

// Movies and TV are read-only on the free plan: no bookmark, no Want to watch, no menu.
export const BrowseReadOnly = { render: () => <Preview readOnly /> };
export const ResultsReadOnly = { render: () => <Preview startQuery="dark" readOnly /> };

/* ── Interaction tests ── */
// Books and Games are chips too. Picked with nothing typed they have no
// trending list, so one line says how to find one.
export const BooksAndGamesChips = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: S.trending })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('radio', { name: S.kinds.book }));
    await expect(canvas.getByText(S.findPrompt.book)).toBeInTheDocument();
    await expect(canvas.queryByRole('heading', { name: S.trending })).toBeNull();
    await userEvent.click(canvas.getByRole('radio', { name: S.kinds.game }));
    await expect(canvas.getByText(S.findPrompt.game)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('radio', { name: S.kinds.all }));
    await expect(canvas.getByRole('heading', { name: S.trending })).toBeInTheDocument();
  },
};

export const ReadOnlyHidesSaving = {
  tags: ['interaction-test'],
  render: () => <Preview readOnly />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: opens('Dark Harbor') })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: S.save('Dark Harbor') })).toBeNull();
    await expect(canvas.getByRole('link', { name: PLANS_PAGE.goPremium.plain })).toBeInTheDocument();
    await userEvent.type(canvas.getByRole('searchbox'), 'dark');
    await expect(canvas.getByRole('button', { name: opens('The Dark Hour') })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: S.wantLabel('The Dark Hour') })).toBeNull();
    await expect(canvas.queryByRole('button', { name: S.more('The Dark Hour') })).toBeNull();
    // What is already watched or in progress still says so.
    await expect(canvas.getByText(S.watching)).toBeInTheDocument();
  },
};

// One search: a name gets its titles, a request also gets titles that fit,
// and nothing on the page names, counts or sells any of it.
export const NameOrRequest = {
  tags: ['interaction-test'],
  render: () => <Preview titles={NAMED} fits={FITS} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByRole('searchbox');
    const type = async (text) => { await userEvent.clear(box); await userEvent.type(box, text); };

    // A title: its results, and nothing else.
    await type('the lego movie');
    await expect(canvas.getByRole('button', { name: opens('The Lego Movie') })).toBeInTheDocument();
    await expect(canvas.queryByRole('heading', { name: S.matches })).toBeNull();

    // A title that also reads as a request ("a scary movie"): the title wins.
    await type('Scary Movie');
    await expect(canvas.getByRole('button', { name: opens('Scary Movie') })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: opens('Scary Movie 2') })).toBeInTheDocument();
    await expect(canvas.queryByRole('heading', { name: S.matches })).toBeNull();

    // A full sentence: the titles that fit go first, the name results after,
    // behind one link.
    await type('a funny movie under 2 hours');
    await expect(canvas.queryByRole('heading', { name: S.byName })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: S.titlesNamed('a funny movie under 2 hours') }));
    const matches = canvas.getByRole('heading', { name: S.matches });
    const byName = canvas.getByRole('heading', { name: S.byName });
    await expect(matches.compareDocumentPosition(byName) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(canvas.getByRole('button', { name: opens('Two Left Feet') })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: opens('American Movie') })).toBeInTheDocument();

    // A vague sentence the rules cannot read enough of: nothing extra, and no
    // line saying so.
    await type('a cozy show to fall asleep to');
    await expect(canvas.queryByRole('heading', { name: S.matches })).toBeNull();
    await expect(canvas.getByRole('heading', { name: S.noMatches('a cozy show to fall asleep to') })).toBeInTheDocument();
    await expect(canvasElement.textContent).not.toMatch(/Premium|left today|Describe/);
  },
};

// "80s horror on Netflix" (the launch email): the chips count the matches and
// filter them, and the titles that only share "80s" wait behind the link.
export const LaunchEmailSearchChips = {
  tags: ['interaction-test'],
  render: () => <Preview found={EIGHTIES_NAMED} fits={EIGHTIES_FITS} startQuery={EIGHTIES} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: S.matches })).toBeInTheDocument();
    await expect(canvas.getByRole('radio', { name: S.kindCount(S.kinds.all, 5) })).toBeChecked();
    await expect(canvas.queryByRole('heading', { name: S.byName })).toBeNull();
    await expect(canvas.queryByRole('button', { name: opens('Back to the 80s') })).toBeNull();
    // A chip filters the matches it counts.
    await userEvent.click(canvas.getByRole('radio', { name: S.kindCount(S.kinds.tv, 1) }));
    await expect(canvas.getByRole('button', { name: opens('Static') })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: opens('Night Visitors') })).toBeNull();
    await userEvent.click(canvas.getByRole('radio', { name: S.kindCount(S.kinds.all, 5) }));
    // Opened, the results by name are shown and counted too.
    const link = canvas.getByRole('button', { name: S.titlesNamed(EIGHTIES) });
    await expect(link).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(link);
    await expect(link).toHaveAttribute('aria-expanded', 'true');
    await expect(canvas.getByRole('heading', { name: S.byName })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: opens('Back to the 80s') })).toBeInTheDocument();
    await expect(canvas.getByRole('radio', { name: S.kindCount(S.kinds.all, 13) })).toBeChecked();
  },
};

export const BrowseByKind = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: S.trending })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: opens('Dark Harbor') })).toBeInTheDocument();
    // The chips pick the media; there are no "Browse by media" tiles repeating them.
    await expect(canvas.queryByRole('heading', { name: S.browse })).toBeNull();
    await userEvent.click(canvas.getByRole('radio', { name: S.kinds.anime }));
    await expect(canvas.getByRole('radio', { name: S.kinds.anime })).toBeChecked();
    await expect(canvas.queryByRole('button', { name: opens('Dark Harbor') })).toBeNull();
    await expect(canvas.getByRole('button', { name: opens('Paper Lanterns') })).toBeInTheDocument();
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
    // A media with nothing found has no chip once the counts are in.
    await expect(canvas.queryByRole('radio', { name: S.kindCount(S.kinds.book, 0) })).toBeNull();
    await expect(canvas.getByText('2017 · Mystery')).toBeInTheDocument();
    await expect(canvas.getByText(S.watching)).toBeInTheDocument();
    await expect(canvas.getByText(S.watched)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: S.wantLabel('The Dark Hour'), pressed: false }));
    await expect(canvas.getByRole('button', { name: S.wantLabel('The Dark Hour') })).toHaveAttribute('aria-pressed', 'true');
    // The menu marks a title as seen.
    await userEvent.click(canvas.getByRole('button', { name: S.more('The Dark Hour') }));
    await userEvent.click(canvas.getByRole('button', { name: S.seen }));
    await expect(canvas.getAllByText(S.watched)).toHaveLength(2);
    await userEvent.click(canvas.getByRole('radio', { name: S.kindCount(S.kinds.anime, 1) }));
    await expect(canvas.queryByRole('button', { name: opens('The Dark Hour') })).toBeNull();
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
