import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import HistoryStageBView from '../components/stageB/HistoryStageBView.jsx';
import { HISTORY_STAGE_B } from '@plot/core/copy/historyStageB.js';
import { historyMonths } from '@plot/core/historyStageB.js';
import { figma } from './figma.js';

// History. Made-up titles: the ids are negative because they
// are not TMDB ids, and there are no posters. Nothing is saved.
const H = HISTORY_STAGE_B;
// A card or row is named "Open X", then the words it also shows ("Open X, Movie, 2023"; WCAG 2.5.3).
const opens = (title) => new RegExp(`^${H.open(title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(,|$)`);
const noArt = () => null;
const watched = (i, title, watched_at, rating, extra = {}) => ({ id: `h${i}`, tmdb_id: -i, media_type: 'movie', title, poster_path: null, watched_at, rating, ...extra });
const ENTRIES = [
  watched(1, 'Past Summers', '2026-12-02', 10),
  watched(2, 'The Harbor Lights', '2026-12-01', 8, { media_type: 'tv' }),
  watched(3, 'Hollow Hours', '2026-11-28', 10),
  watched(4, 'Paper Lanterns', '2026-11-20', 7, { media_type: 'tv', genre_ids: [16], original_language: 'ja' }),
  watched(5, 'Kitchen Hours', '2026-11-12', null, { media_type: 'tv', dnf: true }),
  watched(6, 'Night Shift', '2026-11-04', 8),
];
// Eight months, one title each, for the "Show earlier months" step.
const LONG = Array.from({ length: 8 }, (_, i) => watched(20 + i, `Month ${8 - i}`, `2026-${String(8 - i).padStart(2, '0')}-10`, 6));

function Preview({ entries = ENTRIES, loading = false }) {
  const [kind, setKind] = useState('all');
  const [note, setNote] = useState('');
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <HistoryStageBView
        kind={kind} onKind={setKind}
        months={historyMonths(entries, kind)}
        hasAny={entries.length > 0}
        loading={loading}
        onOpen={(row) => setNote(`opened ${row.title}`)}
        onBack={() => setNote('went back')}
        art={noArt}
      />
      <p role="status" style={{ position: 'absolute', left: -9999 }}>{note}</p>
    </div>
  );
}

export default {
  title: 'History/History (Stage B)',
  component: HistoryStageBView,
  parameters: { ...figma('HistoryStageB'), layout: 'fullscreen' },
};

export const Months = { render: () => <Preview /> };
export const Loading = { render: () => <Preview loading /> };
export const Empty = { render: () => <Preview entries={[]} /> };
export const LongHistory = { render: () => <Preview entries={LONG} /> };
// What an import that knows no watch dates leaves (a Letterboxd ratings file): listed last, with no date made up.
const UNDATED = [watched(30, 'Slow Trains', null, 6), watched(31, 'Borrowed Time', null, 6)];
export const NoWatchDate = { render: () => <Preview entries={[...ENTRIES, ...UNDATED]} /> };

const titles = (canvasElement) => [...canvasElement.querySelectorAll('.hs-row-title')].map(el => el.textContent);

/* ── Interaction tests ── */
export const MonthsAndKinds = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: H.title })).toBeInTheDocument();
    // Newest month first; a title left unfinished is not counted as finished.
    await expect(canvas.getByRole('heading', { name: H.monthHeading('December 2026', 2) })).toBeInTheDocument();
    await expect(canvas.getByRole('heading', { name: H.monthHeading('November 2026', 3) })).toBeInTheDocument();
    await expect(titles(canvasElement)).toEqual(['Past Summers', 'The Harbor Lights', 'Hollow Hours', 'Paper Lanterns', 'Kitchen Hours', 'Night Shift']);
    await expect(canvas.getByText(H.watchedOn('Dec 2'))).toBeInTheDocument();
    await expect(canvas.getAllByRole('img', { name: H.stars(5) })).toHaveLength(2);
    await expect(canvas.getByRole('img', { name: H.stars(3.5) })).toBeInTheDocument();
    await expect(canvas.getByText(H.didNotFinish)).toBeInTheDocument();
    // A kind chip narrows the months and drops the ones it empties.
    await userEvent.click(canvas.getByRole('radio', { name: H.kinds.anime }));
    await expect(titles(canvasElement)).toEqual(['Paper Lanterns']);
    await expect(canvas.queryByRole('heading', { name: /December 2026/ })).toBeNull();
    await userEvent.click(canvas.getByRole('radio', { name: H.kinds.tv }));
    await expect(titles(canvasElement)).toEqual(['The Harbor Lights', 'Kitchen Hours']);
    await userEvent.click(canvas.getByRole('button', { name: opens('The Harbor Lights') }));
    await expect(canvas.getByText('opened The Harbor Lights')).toBeInTheDocument();
    // The back arrow is the phone's; a wide window hides it, so it is pressed directly.
    await expect(canvasElement.querySelector('.hs-back')).toHaveAttribute('aria-label', H.back);
    canvasElement.querySelector('.hs-back').click();
    await expect(await canvas.findByText('went back')).toBeInTheDocument();
  },
};

export const EarlierMonths = {
  tags: ['interaction-test'],
  render: () => <Preview entries={LONG} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(titles(canvasElement)).toHaveLength(6);
    await userEvent.click(canvas.getByRole('button', { name: H.showEarlier }));
    await expect(titles(canvasElement)).toHaveLength(8);
    await expect(canvas.queryByRole('button', { name: H.showEarlier })).toBeNull();
  },
};

export const NothingWatched = {
  tags: ['interaction-test'],
  render: () => <Preview entries={[watched(1, 'Past Summers', '2026-12-02', 10)]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Something is logged, but nothing of this kind.
    await userEvent.click(canvas.getByRole('radio', { name: H.kinds.tv }));
    await expect(canvas.getByText(H.kindEmpty.title)).toBeInTheDocument();
    await expect(canvas.getByText(H.kindEmpty.body)).toBeInTheDocument();
  },
};

export const NothingLogged = {
  tags: ['interaction-test'],
  render: () => <Preview entries={[]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(H.empty.title)).toBeInTheDocument();
    await expect(canvasElement.querySelector('.hs-card')).toBeNull();
  },
};

export const TitlesWithNoWatchDate = {
  tags: ['interaction-test'],
  render: () => <Preview entries={UNDATED} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // A history of nothing but undated titles is not empty: they are listed in one card.
    await expect(canvas.queryByText(H.kindEmpty.title)).toBeNull();
    await expect(canvas.getByRole('heading', { name: H.monthHeading(H.undated, 2) })).toBeInTheDocument();
    await expect(titles(canvasElement)).toEqual(['Slow Trains', 'Borrowed Time']);
    // No day is shown, because none is known.
    await expect(canvas.getAllByText(H.watchedOn(''))).toHaveLength(2);
    await userEvent.click(canvas.getByRole('button', { name: opens('Slow Trains') }));
    await expect(canvas.getByText('opened Slow Trains')).toBeInTheDocument();
  },
};
