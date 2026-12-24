import { useState } from 'react';
import { expect, userEvent, within } from 'storybook/test';
import CalendarStageBView from '../components/stageB/CalendarStageBView.jsx';
import { CALENDAR_STAGE_B } from '@plot/core/copy/calendarStageB.js';
import { STATE_STAGE_B } from '@plot/core/copy/stateStageB.js';
import { calendarDayLabel, calendarDays, monthTitle, shiftMonth } from '@plot/core/calendarStageB.js';
import { figma } from './figma.js';

// Calendar. Made-up titles: the ids are negative because they
// are not TMDB ids, and no artwork is fetched. "Today" is fixed so the page
// reads the same every day.
const C = CALENDAR_STAGE_B;
// A card or row is named "Open X", then the words it also shows ("Open X, Movie, 2023"; WCAG 2.5.3).
const opens = (title) => new RegExp(`^${C.open(title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(,|$)`);
const TODAY = '2026-12-04';
const noArt = () => null;
const episode = (id, title, date, s, e, place, extra = {}) => ({ date, type: 'episode', label: `S${s} E${e}`, item: { tmdb_id: -id, media_type: 'tv', title, poster_path: null, network_name: place, episode: { season_number: s, episode_number: e }, ...extra } });
const DATES = [
  episode(1, 'The Long Winter', TODAY, 2, 5, 'Service A'),
  episode(2, 'Kitchen Hours', TODAY, 4, 2, 'Service B'),
  episode(3, 'Paper Lanterns', '2026-12-08', 2, 1, 'Service C', { genre_ids: [16], original_language: 'ja' }),
  { date: '2026-12-18', type: 'cinema', label: 'Theaters', item: { tmdb_id: -4, media_type: 'movie', title: 'Harbor Lights', poster_path: null } },
  episode(1, 'The Long Winter', '2027-01-12', 2, 6, 'Service A'),
];
const WATCHLIST = [{ tmdb_id: -5, media_type: 'movie', title: 'Past Summers', poster_path: null, release_date: '2026-11-20' }];

function Preview({ events = DATES, watchlist = WATCHLIST, loading = false, failed = false }) {
  const [scope, setScope] = useState('upcoming');
  const [month, setMonth] = useState({ year: 2026, month: 11 });
  const [opened, setOpened] = useState('');
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <CalendarStageBView
        scope={scope}
        onScope={setScope}
        days={calendarDays({ events, watchlist, todayStr: TODAY, scope })}
        loading={loading}
        todayStr={TODAY}
        month={month}
        onShiftMonth={(step) => setMonth(at => shiftMonth(at, step))}
        onOpen={(row) => setOpened(row.title)}
        onEmptyAction={() => setOpened('what is coming')}
        failed={failed}
        onRetry={() => setOpened('again')}
        art={noArt}
      />
      <p role="status" style={{ position: 'absolute', left: -9999 }}>{opened && `opened ${opened}`}</p>
    </div>
  );
}

export default {
  title: 'Calendar/Calendar (Stage B)',
  component: CalendarStageBView,
  parameters: { ...figma('CalendarStageB'), layout: 'fullscreen' },
};

export const Upcoming = { render: () => <Preview /> };
export const Loading = { render: () => <Preview loading /> };
export const Empty = { render: () => <Preview events={[]} watchlist={[]} /> };
export const LoadError = { render: () => <Preview failed /> };

/* ── Interaction tests ── */
export const ScopesAndRows = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: C.today(calendarDayLabel(TODAY, TODAY)) })).toBeInTheDocument();
    await expect(canvas.getByText(C.episode(2, 5))).toBeInTheDocument();
    // Out today says where it is; a later date says where it is coming.
    await expect(canvas.getByText(C.on('Service A'))).toBeInTheDocument();
    await expect(canvas.getByText(C.comingTo('Service C'))).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: opens('Harbor Lights') }));
    await expect(canvas.getByText('opened Harbor Lights')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('tab', { name: C.scopes.released }));
    await expect(canvas.getByRole('button', { name: opens('Past Summers') })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: opens('Harbor Lights') })).toBeNull();
    await userEvent.click(canvas.getByRole('tab', { name: C.scopes.all }));
    await expect(canvas.getByRole('button', { name: opens('Past Summers') })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: opens('Harbor Lights') })).toBeInTheDocument();
  },
};

export const MonthGrid = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: monthTitle({ year: 2026, month: 11 }) })).toBeInTheDocument();
    await expect(canvas.getByRole('button', { name: C.goTo(calendarDayLabel(TODAY, TODAY)) })).toHaveAttribute('aria-current', 'date');
    // An empty day lands on the next day with something on it.
    await userEvent.click(canvas.getByRole('button', { name: C.goTo(calendarDayLabel('2026-12-06', TODAY)) }));
    await expect(canvasElement.querySelector('[data-day="2026-12-08"]')).toHaveFocus();
    await userEvent.click(canvas.getByRole('button', { name: C.nextMonth }));
    await expect(canvas.getByRole('heading', { name: monthTitle({ year: 2027, month: 0 }) })).toBeInTheDocument();
  },
};

export const NothingComingUp = {
  tags: ['interaction-test'],
  render: () => <Preview events={[]} watchlist={[]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(C.empty.title)).toBeInTheDocument();
    // Upcoming offers a way on; Released has nowhere to send them.
    await userEvent.click(canvas.getByRole('button', { name: C.emptyAction }));
    await expect(canvas.getByText('opened what is coming')).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('tab', { name: C.scopes.released }));
    await expect(canvas.getByText(C.releasedEmpty.title)).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: C.emptyAction })).toBeNull();
  },
};

// A load that failed is the shared error state, and Try again asks again.
export const LoadErrorRetries = {
  tags: ['interaction-test'],
  render: () => <Preview failed />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const state = within(canvas.getByRole('alert'));
    await expect(state.getByRole('heading', { name: STATE_STAGE_B.error.title })).toBeInTheDocument();
    await userEvent.click(state.getByRole('button', { name: STATE_STAGE_B.error.retry }));
    await expect(canvas.getByText('opened again')).toBeInTheDocument();
  },
};
