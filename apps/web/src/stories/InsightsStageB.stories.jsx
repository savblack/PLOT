import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import InsightsStageBView from '../components/stageB/InsightsStageBView.jsx';
import { INSIGHTS_STAGE_B } from '@plot/core/copy/insightsStageB.js';
import { insightPeriodFor, insightsSummary } from '@plot/core/insightsStageB.js';
import { figma } from './figma.js';

// Insights (behind STAGE_B_ENABLED, so these stories are the way to see it
// while the switch is off). Made-up titles: the ids are negative because they
// are not TMDB ids, and the "TMDB details" are made up too. Nothing is saved.
const I = INSIGHTS_STAGE_B;
const NOW = new Date(2026, 11, 15);
const GENRE_NAMES = { 18: 'Drama', 9648: 'Mystery', 878: 'Science Fiction', 35: 'Comedy', 16: 'Animation' };
const genreName = (id) => GENRE_NAMES[id] ?? null;
const watched = (i, title, watched_at, rating, extra = {}) => ({ id: `h${i}`, tmdb_id: -i, media_type: 'movie', title, watched_at, rating, genre_ids: [18], ...extra });
const tv = { media_type: 'tv' };
const anime = { media_type: 'tv', genre_ids: [16], original_language: 'ja' };
const WATCHED = [
  watched(1, 'Past Summers', '2026-12-04', 10, { genre_ids: [18, 9648] }),
  watched(2, 'The Harbor Lights', '2026-12-05', 4, { ...tv, genre_ids: [18, 9648] }),
  watched(3, 'Paper Lanterns', '2026-12-11', 8, anime),
  watched(4, 'Kitchen Hours', '2026-11-06', null, { ...tv, dnf: true, genre_ids: [35] }),
  watched(5, 'Night Shift', '2026-11-13', 8, { genre_ids: [878] }),
  watched(6, 'Slow Trains', '2026-10-02', 6, { ...tv, genre_ids: [18, 878] }),
  watched(7, 'Quiet Days', '2026-09-18', 9, { ...tv }),
  watched(8, 'The Long Winter', '2026-08-07', 7, { ...tv, genre_ids: [9648] }),
  watched(9, 'Hollow Hours', '2026-06-19', 2, { genre_ids: [35] }),
  watched(10, 'Old Maps', '2025-05-02', 8),
];
const DETAILS = new Map([
  ['movie:-1', { runtime: 105, vote_average: 6 }],
  ['tv:-2', { vote_average: 8 }],
  ['movie:-5', { runtime: 128, vote_average: 7.6 }],
  ['movie:-9', { runtime: 94, vote_average: 7 }],
]);
const SOURCES = [{ id: 'letterboxd', name: 'Letterboxd' }, { id: 'trakt', name: 'Trakt' }];

function Preview({ entries = WATCHED, premium = false, loading = false, start = 'year' }) {
  const [period, setPeriod] = useState(start);
  const [note, setNote] = useState('');
  const shown = insightPeriodFor(period, premium);
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <InsightsStageBView
        period={shown} onPeriod={setPeriod}
        year={NOW.getFullYear()}
        premium={premium}
        summary={insightsSummary({ entries, period: shown, premium, now: NOW, details: DETAILS, genreName })}
        hasAny={entries.length > 0}
        loading={loading}
        onUnlock={() => setNote('upgrade sheet')}
        onOpen={(take) => setNote(`opened ${take.title}`)}
        onFindTitle={() => setNote('search')}
        onImport={(id) => setNote(`import ${id}`)}
        importSources={SOURCES}
        onBack={() => setNote('went back')}
      />
      <p role="status" style={{ position: 'absolute', left: -9999 }}>{note}</p>
    </div>
  );
}

export default {
  title: 'Insights/Insights (Stage B)',
  component: InsightsStageBView,
  parameters: { ...figma('InsightsStageB'), layout: 'fullscreen' },
};

export const Free = { render: () => <Preview /> };
export const Premium = { render: () => <Preview premium /> };
export const Loading = { render: () => <Preview loading /> };
export const Empty = { render: () => <Preview entries={[]} /> };
export const NothingThisMonth = { render: () => <Preview entries={WATCHED.slice(3)} start="month" /> };

const tiles = (canvasElement) => [...canvasElement.querySelectorAll('.in-tile')].map(el => [...el.children].map(child => child.textContent));

/* ── Interaction tests ── */
export const FreeYear = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: I.title })).toBeInTheDocument();
    await expect(tiles(canvasElement)).toEqual([
      ['9', I.tiles.watched],
      ['5h 27m', I.tiles.movies],
      ['Friday', I.tiles.night],
      [I.streakDays(2), I.tiles.streak],
    ]);
    // Titles per kind, most first.
    await expect(canvas.getByRole('listitem', { name: I.barCount(I.kinds.tv, 5) })).toBeInTheDocument();
    await expect(canvas.getByRole('listitem', { name: I.barCount(I.kinds.movie, 3) })).toBeInTheDocument();
    await expect(canvas.getByRole('listitem', { name: I.barCount(I.kinds.anime, 1) })).toBeInTheDocument();
    await expect([...canvasElement.querySelectorAll('.in-tag')].map(el => el.textContent)).toEqual(['Drama', 'Mystery', 'Comedy', 'Science Fiction', 'Animation']);
    await expect(canvas.getByText(new RegExp(I.finishRate(9).replace('.', '\\.')))).toBeInTheDocument();
    // Premium's cards are not drawn for a Free viewer; one card opens the upgrade sheet.
    await expect(canvas.queryByRole('heading', { name: I.hotTakesHeading })).toBeNull();
    await expect(canvas.queryByRole('heading', { name: I.weekdaysHeading })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: I.premium.open }));
    await expect(canvas.getByText('upgrade sheet')).toBeInTheDocument();
    // The back arrow is the phone's; a wide window hides it, so it is pressed directly.
    await expect(canvasElement.querySelector('.in-back')).toHaveAttribute('aria-label', I.back);
    canvasElement.querySelector('.in-back').click();
    await expect(await canvas.findByText('went back')).toBeInTheDocument();
  },
};

export const FreePeriods = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pill = () => canvasElement.querySelector('.in-period');
    await expect(pill()).toHaveTextContent('2026');
    // All time is Premium's: the pill stays on the year and the sheet opens.
    await userEvent.click(pill());
    await userEvent.click(canvas.getByRole('menuitemradio', { name: new RegExp(I.periods.all) }));
    await expect(canvas.getByText('upgrade sheet')).toBeInTheDocument();
    await expect(pill()).toHaveTextContent('2026');
    await userEvent.click(pill());
    await userEvent.click(canvas.getByRole('menuitemradio', { name: new RegExp(I.periods.month) }));
    await expect(pill()).toHaveTextContent(I.periods.month);
    await expect(tiles(canvasElement)[0]).toEqual(['3', I.tiles.watched]);
  },
};

export const PremiumCards = {
  tags: ['interaction-test'],
  render: () => <Preview premium />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: I.premium.open })).toBeNull();
    // The average, and the change on the same stretch last year, stand where the streak was.
    await expect(tiles(canvasElement)[0]).toEqual(['9', I.tiles.watched, I.deltaTitles(8)]);
    await expect(tiles(canvasElement)[3].slice(0, 2)).toEqual([I.starsValue(3.5), I.tiles.stars]);
    await expect(canvas.getByRole('heading', { name: I.weekdaysHeading })).toBeInTheDocument();
    await expect(canvas.getByRole('listitem', { name: I.barCount(I.weekdays[5], 8) })).toBeInTheDocument();
    await expect(canvas.getByRole('heading', { name: I.hotTakesHeading })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: I.open('Hollow Hours') }));
    await expect(canvas.getByText('opened Hollow Hours')).toBeInTheDocument();
    await userEvent.click(canvasElement.querySelector('.in-period'));
    await userEvent.click(canvas.getByRole('menuitemradio', { name: new RegExp(I.periods.all) }));
    await expect(tiles(canvasElement)[0][0]).toBe('10');
  },
};

export const NothingLogged = {
  tags: ['interaction-test'],
  render: () => <Preview entries={[]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: I.start.title })).toBeInTheDocument();
    await expect(canvasElement.querySelector('.in-period')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: I.start.findTitle }));
    await expect(canvas.getByText('search')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: I.start.importFrom('Trakt') }));
    await expect(canvas.getByText('import trakt')).toBeInTheDocument();
  },
};

export const EmptyPeriod = {
  tags: ['interaction-test'],
  render: () => <Preview entries={WATCHED.slice(3)} start="month" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: I.periodEmpty(I.periods.month) })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: I.logMore }));
    await expect(canvas.getByText('search')).toBeInTheDocument();
  },
};
