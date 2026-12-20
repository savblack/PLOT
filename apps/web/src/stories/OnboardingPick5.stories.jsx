import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import OnboardingPick5 from '../pages/OnboardingPick5.jsx';
import { ONBOARDING_FLOW } from '../copy/onboardingFlow.js';
import { filterPickTab, pickProgress, removePick, setPick } from '@plot/core/onboardingPick5.js';
import { figma } from './figma.js';

// Stage B onboarding, step 1 (behind STAGE_B_ENABLED, so this story is the
// way to see it while the switch is off). Made-up titles: the ids are negative
// because they are not TMDB ids, and there are no posters, so each cover shows
// its title the way the Figma placeholders do. Nothing is saved or uploaded.
const P = ONBOARDING_FLOW.pick5;
const noop = () => {};

const movie = (i, title) => ({ id: -i, media_type: 'movie', title, poster_path: null, genre_ids: [18], original_language: 'en' });
const show = (i, name) => ({ id: -i, media_type: 'tv', name, poster_path: null, genre_ids: [18], original_language: 'en' });
const anime = (i, name) => ({ id: -i, media_type: 'tv', name, poster_path: null, genre_ids: [16], original_language: 'ja' });
const TITLES = [
  movie(1, 'The Quiet Night'), show(2, 'Quiet Days'), movie(3, 'A Loud Morning'), anime(4, 'Paper Lanterns'),
  show(5, 'Rainy Sunday'), show(6, 'Night Shift'), movie(7, 'The Long Way Home'), anime(8, 'Tin Robots'),
];

const importStart = {
  source: null, phase: 'pick', busy: false, error: null, jobs: [], current: null, connectedIds: [], pill: null,
  pick: noop, close: noop, attachFiles: noop, upload: noop, connect: noop, startJob: noop, addAnother: noop,
};

// The next stretch of the list, handed over once when the grid asks for more.
const MORE_TITLES = [movie(9, 'Second Wind'), show(10, 'Late Trains'), anime(11, 'Salt and Ink'), movie(12, 'Harbor Lights')];

function Preview({ initialPicks = [], loading = false, loadFailed = false, endless = false }) {
  const [picks, setPicks] = useState(initialPicks);
  const [all, setAll] = useState(TITLES);
  const [tab, setTab] = useState('all');
  const [query, setQuery] = useState('');
  const hasQuery = !!query.trim();
  const shown = filterPickTab(all, tab).filter(t => !hasQuery || (t.title || t.name).toLowerCase().includes(query.trim().toLowerCase()));
  const titles = {
    tab, setTab, query, setQuery, hasQuery, items: loading || loadFailed ? [] : shown,
    loading, loadFailed, retryLoad: noop, searching: false, searchFailed: false, retrySearch: noop,
    hasMore: endless && all.length === TITLES.length, loadMore: () => setAll([...TITLES, ...MORE_TITLES]), loadingMore: false,
  };
  return (
    <OnboardingPick5
      saving={false}
      saveError={null}
      onSkip={noop}
      onContinue={noop}
      titles={titles}
      picks={picks}
      progress={pickProgress(picks)}
      onPick={(item, status) => setPicks(prev => setPick(prev, item, status))}
      onRemove={(item) => setPicks(prev => removePick(prev, item))}
      importStart={importStart}
    />
  );
}

export default {
  title: 'Onboarding/Pick 5 (Stage B)',
  component: OnboardingPick5,
  parameters: { ...figma('GridTile'), layout: 'fullscreen' },
};

export const Empty = { render: () => <Preview /> };

export const ThreePicked = {
  render: () => (
    <Preview initialPicks={[
      { item: TITLES[0], status: 'seen' }, { item: TITLES[1], status: 'want' }, { item: TITLES[2], status: 'seen' },
    ]} />
  ),
};

export const Loading = { render: () => <Preview loading /> };
export const LoadFailed = { render: () => <Preview loadFailed /> };

// Five answers unlock Continue; taking one back locks it again.
export const UnlocksAtFive = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // One of the two is drawn at a time: the side box on desktop, the foot bar on phones.
    const continueButton = () => canvas.getByRole('button', { name: /more to go|^Continue$/ });
    await expect(continueButton()).toBeDisabled();
    for (const title of ['The Quiet Night', 'Quiet Days', 'A Loud Morning', 'Paper Lanterns']) {
      await userEvent.click(canvas.getByRole('button', { name: P.wantLabel(title), pressed: false }));
    }
    await expect(continueButton()).toHaveTextContent(P.moreToGo(1));
    await userEvent.click(canvas.getByRole('button', { name: P.seenLabel('Rainy Sunday') }));
    await expect(continueButton()).toBeEnabled();
    await expect(continueButton()).toHaveTextContent(P.continue);
    // The same answer again takes the pick back.
    await userEvent.click(canvas.getByRole('button', { name: P.seenLabel('Rainy Sunday') }));
    await expect(continueButton()).toBeDisabled();
  },
};

// The grid scrolls on: with its end in view it asks for the next stretch.
export const LoadsMore = {
  tags: ['interaction-test'],
  render: () => <Preview endless />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByText(P.caption('Harbor Lights', P.kinds.movie))).toBeInTheDocument());
    await expect(canvas.getByText(P.caption('The Quiet Night', P.kinds.movie))).toBeInTheDocument();
  },
};

// A tab narrows the grid to its kind.
export const AnimeTab = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('radio', { name: P.tabs.anime }));
    await expect(canvas.getByText(P.caption('Paper Lanterns', P.kinds.anime))).toBeVisible();
    await expect(canvas.queryByText(P.caption('The Quiet Night', P.kinds.movie))).toBeNull();
  },
};
