import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import HomeStageBView from '../components/stageB/HomeStageBView.jsx';
import HomeShelvesStageBView from '../components/stageB/HomeShelvesStageBView.jsx';
import ReleasesDayDialog from '../components/stageB/ReleasesDayDialog.jsx';
import ReadOnlyLine from '../components/ReadOnlyLine.jsx';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { tmdb } from '@plot/core/tmdb.js';
import { ONBOARDING_FLOW } from '../copy/onboardingFlow.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { FOR_YOU } from '@plot/core/copy/forYou.js';
import { NEWS } from '@plot/core/copy/news.js';
import { STATE_STAGE_B } from '@plot/core/copy/stateStageB.js';
import { deriveHomeSetup } from '@plot/core/homeStageB.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { figma } from './figma.js';

// Stage B Home. Made-up titles: the ids are negative because
// they are not TMDB ids, and there are no posters, so each cover shows its
// title the way the Figma placeholders do. Nothing is saved.
const H = HOME_STAGE_B;
const KINDS = ONBOARDING_FLOW.pick5.kinds;
const noop = () => {};

const movie = (i, title) => ({ id: -i, media_type: 'movie', title, poster_path: null, genre_ids: [18], original_language: 'en' });
const show = (i, title) => ({ id: -i, media_type: 'tv', title, poster_path: null, genre_ids: [18], original_language: 'en' });
const anime = (i, title) => ({ id: -i, media_type: 'tv', title, poster_path: null, genre_ids: [16], original_language: 'ja' });

const row = (key, extra) => ({ key, tmdbId: -Number(key.split(':-')[1]), posterPath: null, season: null, episode: null, runtime: null, progress: 0.2, source: 'saved', ...extra });
const NEW_ROWS = [
  row('tv:-1', { mediaType: 'tv', kind: 'tv', title: 'The Long Winter', season: 1, episode: 1, eyebrow: 'TV · S1 E1', meta: 'Pilot · Service A' }),
  row('movie:-2', { mediaType: 'movie', kind: 'movie', title: 'A Loud Morning', eyebrow: 'Movie · 2h 46m', meta: 'Ready when you are · Service B' }),
  row('tv:-3', { mediaType: 'tv', kind: 'anime', title: 'Tin Robots', season: 1, episode: 1, eyebrow: 'Anime · S1 E1', meta: 'First Light · Service C' }),
];
const RETURNING_ROWS = [
  row('tv:-1', { mediaType: 'tv', kind: 'tv', title: 'The Long Winter', season: 2, episode: 5, progress: 0.6, source: 'watching', eyebrow: 'TV · S2 E5', meta: 'Thaw · 58 min · Service A' }),
  row('tv:-4', { mediaType: 'tv', kind: 'tv', title: 'Kitchen Hours', season: 4, episode: 2, progress: 0.75, source: 'watching', eyebrow: 'TV · S4 E2', meta: 'Next episode · 34 min · Service B' }),
  row('movie:-2', { mediaType: 'movie', kind: 'movie', title: 'A Loud Morning', eyebrow: 'Movie · 2h 46m', meta: 'On your watchlist · Service A' }),
];
// Books, games and anime under way share the one Up next shelf (23 Dec 2026).
// Made-up items with no covers.
const mediaRow = (id, kind, title, status, percent, extra = {}) => ({
  key: `media:${id}`, source: 'media', libraryId: id, mediaItemId: `item-${id}`, kind, title, coverUrl: null,
  eyebrow: { book: 'Book', game: 'Game', anime: 'Anime' }[kind], meta: H.upNext.mediaMeta(status, percent),
  progress: percent == null ? null : percent / 100, readOnly: false, ...extra,
});
const MIXED_ROWS = [
  RETURNING_ROWS[0],
  mediaRow('m1', 'book', 'The Salt Road', 'Reading', 42),
  RETURNING_ROWS[1],
  mediaRow('m2', 'game', 'Lantern Keep', 'Playing', null),
];
const MEDIA_RELEASE = { key: 'media:m3', source: 'media', mediaItemId: 'item-m3', kind: 'game', kindLabel: 'Game', title: 'Glass Harbor', coverUrl: null, meta: 'Game · Fri' };
const RELEASES = [
  { key: 'tv:-41', tmdbId: -41, mediaType: 'tv', kind: 'tv', title: 'Slow Trains', posterPath: null, meta: 'TV · S6 E3 · Thu' },
  { key: 'tv:-42', tmdbId: -42, mediaType: 'tv', kind: 'anime', title: 'Salt and Ink', posterPath: null, meta: 'Anime · E10 · Sat' },
  { key: 'movie:-43', tmdbId: -43, mediaType: 'movie', kind: 'movie', title: 'The Quiet Night', posterPath: null, meta: 'Movie · Wed' },
];
const tile = (item, meta) => ({ item, kind: KINDS[pickKind(item)], meta });
const SHELF = [show(61, 'Quiet Days'), show(62, 'Night Shift'), movie(63, 'Harbor Lights'), anime(64, 'Paper Lanterns'), show(65, 'Late Trains'), movie(66, 'Second Wind')];
const CHART_ROWS = (kind) => SHELF.filter(i => i.media_type === kind).map((i, n) => ({ ...i, _rank: n + 1 }));
const PLATFORMS = [
  { key: 'a', name: 'Service A', logo_path: null, tv: CHART_ROWS('tv'), movies: CHART_ROWS('movie') },
  { key: 'b', name: 'Service B', logo_path: null, tv: CHART_ROWS('tv').slice(0, 2), movies: [] },
];
const WEEK_DAYS = ['Mon 14', 'Tue 15', 'Wed 16', 'Thu 17', 'Fri 18', 'Sat 19', 'Sun 20'].map((label, i) => ({
  key: `d${i}`, label, today: i === 2,
  card: [1, 3, 5].includes(i) ? { tmdbId: -70 - i, mediaType: 'tv', title: ['Slow Trains', 'Salt and Ink', 'Open Water'][[1, 3, 5].indexOf(i)], posterPath: null } : null,
}));
const PICKS = [
  { item: movie(51, 'Past Summers'), reason: H.forYou.because('The Long Winter'), detail: `1h 46m · ${H.forYou.onService('Service A')}` },
  { item: show(52, 'Open Water'), reason: H.forYou.popular, detail: '' },
];

function Preview({ mode, titlesCount = 0, servicesCount = 0, alertsOn = false, slots = undefined, look = null, pinned = undefined, readOnly = false, withMedia = false, lockedPick = null, news = undefined, onNewsSeen = undefined }) {
  const [saved, setSaved] = useState(() => new Set());
  const [count, setCount] = useState(titlesCount);
  const [services, setServices] = useState(servicesCount);
  const [alerts, setAlerts] = useState(alertsOn);
  const [dismissed, setDismissed] = useState(false);
  const [rows, setRows] = useState(mode === 'returning' ? (withMedia ? MIXED_ROWS : RETURNING_ROWS) : mode === 'new' ? NEW_ROWS : []);
  const [pickIndex, setPickIndex] = useState(0);
  const key = (item) => `${item.media_type}:${item.id}`;
  const save = (item) => { if (!saved.has(key(item))) { setSaved(new Set([...saved, key(item)])); setCount(c => c + 1); } };
  const toggle = (item) => {
    const next = new Set(saved);
    if (next.has(key(item))) { next.delete(key(item)); setCount(c => c - 1); } else { next.add(key(item)); setCount(c => c + 1); }
    setSaved(next);
  };
  const setup = deriveHomeSetup({ titlesCount: count, servicesCount: services, alertsOn: alerts, servicesStep: false });
  const isNew = mode !== 'returning' && !dismissed && !setup.allDone;
  const pick = PICKS[pickIndex % PICKS.length];
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)' }}>
      <HomeStageBView
        look={look}
        notice={readOnly ? <MemoryRouter><ReadOnlyLine className="read-only-line" text={FREE_PLAN.readOnly.screen} /></MemoryRouter> : null}
        head={{ title: 'Home' }}
        kinds={KINDS}
        setup={isNew ? {
          ...setup,
          alertsBusy: false,
          alertsFailed: false,
          onStep: (id) => { if (id === 'titles') setCount(c => c + 1); else if (id === 'services') setServices(2); else setAlerts(true); },
          onDismiss: () => setDismissed(true),
        } : null}
        upNext={{
          rows,
          sub: isNew ? '' : H.upNext.subReturning,
          seeAll: 'Library',
          onSeeAll: isNew ? undefined : noop,
          onOpen: noop,
          onMark: readOnly ? null : (marked) => setRows(now => now.filter(r => r.key !== marked.key)),
          busyKey: null,
          failed: false,
        }}
        forYou={lockedPick ? {
          pick: lockedPick, saved: false, busy: false, hasNext: true, kindOf: () => 'book', kindLabel: 'Book',
          onWant: null, onLocked: lockedPick.onLocked, onNext: noop, onOpen: noop,
        } : {
          pick, saved: saved.has(key(pick.item)), busy: false, hasNext: true, kindOf: pickKind,
          onWant: readOnly ? null : () => save(pick.item), onNext: () => setPickIndex(i => i + 1), onOpen: noop,
        }}
        releases={{ cards: withMedia ? [RELEASES[0], MEDIA_RELEASE, ...RELEASES.slice(1)] : RELEASES, sub: H.outThisWeek.subServices(['Service A', 'Service B', 'Service C']), seeAll: 'Calendar', onSeeAll: noop, onOpen: noop }}
        shelves={(
          <HomeShelvesStageBView
            library={{ count: 9, posters: [], seeAll: 'Library', onOpen: noop, onShare: noop }}
            shelves={{ topTv: SHELF.map(i => tile(i, 'TV')), cinema: SHELF.map(i => tile(i, 'Movie')), weekly: SHELF.map((i, n) => tile(i, `#${n + 1}`)), streaming: SHELF.map(i => tile(i, 'Movie · Rent or buy')), anticipated: SHELF.map(i => tile(i, 'Jan 16')) }}
            onThisDay={{ title: 'Harbor Lights', sub: '', line: H.page.releasedThisDay(2010), kind: 'Movie', posterPath: null, saved: saved.has('movie:-63'), onOpen: noop, onSave: readOnly ? null : () => save(movie(63, 'Harbor Lights')), onShare: noop }}
            week={{ days: WEEK_DAYS, next: WEEK_DAYS[1].card, nextSaved: false, seeAll: 'Calendar', onOpenCalendar: noop, onAdd: readOnly ? null : noop, onOpen: noop, reminderOn: alerts, reminderBusy: false, status: alerts ? H.page.reminderBody('Slow Trains') : '', onRemind: () => setAlerts(true), onSave: readOnly ? null : noop, onShare: noop }}
            platforms={PLATFORMS}
            cards={{ isSaved: (item) => saved.has(key(item)), onOpen: noop, onToggleSave: readOnly ? null : toggle }}
            onOpenTitle={noop}
            onPickServices={services === 0 ? () => setServices(2) : undefined}
            slots={slots}
            pinned={pinned}
            news={news}
            onNewsSeen={onNewsSeen}
          />
        )}
      />
    </div>
  );
}

export default {
  title: 'Home/Home (Stage B)',
  component: HomeStageBView,
  parameters: { ...figma('HomeStageB'), layout: 'fullscreen' },
};

export const NewUserFiveSaved = { render: () => <Preview mode="new" titlesCount={5} /> };
export const NewUserSkipped = { render: () => <Preview mode="skipped" /> };
export const Returning = { render: () => <Preview mode="returning" titlesCount={12} servicesCount={3} alertsOn /> };
// Movies and TV are read-only on the free plan: nothing on Home saves, and one line says why.
export const ReturningReadOnly = { render: () => <Preview mode="returning" titlesCount={12} servicesCount={3} alertsOn readOnly /> };
export const NewUserReadOnly = { render: () => <Preview mode="new" titlesCount={2} readOnly /> };

// Before Home has loaded, with nothing to show, and after a load failed
// (Figma "States / Home"). Nothing is drawn above the state.
function StatePreview({ kind }) {
  const [pressed, setPressed] = useState(0);
  const press = () => setPressed(n => n + 1);
  const state = kind === 'loading' ? { kind } : kind === 'error' ? { kind, onRetry: press } : { kind, onAction: press };
  return (
    <div style={{ padding: '0 16px', background: 'var(--bg)', minHeight: '100vh' }}>
      <HomeStageBView
        head={{ title: 'Home' }}
        kinds={KINDS}
        setup={null}
        upNext={{ rows: [], sub: '', onOpen: noop, onMark: noop, busyKey: null, failed: false }}
        forYou={null}
        releases={null}
        state={state}
      />
      <p data-testid="pressed" style={{ position: 'absolute', left: -9999 }}>{`pressed ${pressed}`}</p>
    </div>
  );
}
export const Loading = { render: () => <StatePreview kind="loading" /> };
export const Empty = { render: () => <StatePreview kind="empty" /> };
export const LoadError = { render: () => <StatePreview kind="error" /> };

// The setup card asks for one thing at a time, and leaves when the last is done.
export const SetupOneStepAtATime = {
  tags: ['interaction-test'],
  render: () => <Preview mode="skipped" />,
  play: async ({ canvasElement }) => {
    const S = H.setup.steps;
    const card = () => within(canvasElement.querySelector('.hb-setup'));
    // One row: what and why, a round button named for the step, and a close. No step count.
    await expect(card().getByRole('heading', { name: S.titles.title })).toBeInTheDocument();
    await expect(card().queryByText(H.setup.stepOf(1, 2))).toBeNull();
    await userEvent.click(card().getByRole('button', { name: S.titles.action }));
    await expect(card().getByRole('heading', { name: S.alerts.title })).toBeInTheDocument();
    await userEvent.click(card().getByRole('button', { name: S.alerts.action }));
    await expect(canvasElement.querySelector('.hb-setup')).toBeNull();
  },
};

// A new account sees the whole Home under the card, not a short one.
export const NewUserSeesFullHome = {
  tags: ['interaction-test'],
  render: () => <Preview mode="new" titlesCount={1} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('.hb-setup')).not.toBeNull();
    await expect(canvas.getByText(H.page.charts.title)).toBeInTheDocument();
    await expect(canvas.getByRole('heading', { name: 'Past Summers' })).toBeInTheDocument();
  },
};

// Services are asked on the Top 10 chart, not the setup card: the line
// under it opens the picker, and leaves once services are picked.
export const ChartAsksForServices = {
  tags: ['interaction-test'],
  render: () => <Preview mode="returning" titlesCount={12} alertsOn />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(H.page.charts.customize.body)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: H.page.charts.customize.action }));
    await expect(canvas.queryByText(H.page.charts.customize.body)).toBeNull();
  },
};

// The check on an Up next card marks it and the card leaves; Next pick deals another.
export const ReturningActions = {
  tags: ['interaction-test'],
  render: () => <Preview mode="returning" titlesCount={12} servicesCount={3} alertsOn />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: H.upNext.markEpisode('The Long Winter', 2, 5) }));
    await expect(canvas.queryByRole('button', { name: H.upNext.markEpisode('The Long Winter', 2, 5) })).toBeNull();
    await expect(canvas.getByRole('heading', { name: 'Past Summers' })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: new RegExp(`${H.forYou.next}|${H.forYou.nextMobile}`) }));
    await expect(canvas.getByRole('heading', { name: 'Open Water' })).toBeInTheDocument();
  },
};

// One Up next shelf for everything under way: a book or game has its own line
// and bar, no check (its progress is changed on its page), and opens its page.
export const MixedUpNext = {
  tags: ['interaction-test'],
  render: () => <Preview mode="returning" titlesCount={12} servicesCount={3} alertsOn withMedia />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('The Salt Road')).toBeInTheDocument();
    await expect(canvas.getByText(H.upNext.mediaMeta('Reading', 42))).toBeInTheDocument();
    await expect(canvas.getByText('Lantern Keep')).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: H.upNext.markWatched('The Salt Road') })).toBeNull();
    await expect(canvasElement.querySelectorAll('.hb-next-list .hb-check').length).toBe(2);
    // A game coming out sits in Out this week with the movies and shows.
    await expect(canvas.getAllByText('Glass Harbor').length).toBeGreaterThan(0);
  },
};

// Read-only: no check, no Want to watch, no save on a card or a panel, no day to add to.
// A free account that keeps Movies and TV sees a popular book with a calm
// Premium button in place of Want; it opens the Premium sheet (wired in HomeStageB).
const LOCKED_BOOK = { item: { id: 'item-b9', title: 'The Salt Road', poster_path: null, coverUrl: null }, reason: 'Popular books right now', detail: '2024 · A. Writer' };
export const LockedCatalogPick = {
  tags: ['interaction-test'],
  args: { onLocked: fn() },
  render: (args) => <Preview mode="returning" titlesCount={12} servicesCount={3} alertsOn lockedPick={{ ...LOCKED_BOOK, onLocked: args.onLocked }} />,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('button', { name: H.forYou.want })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: FOR_YOU.locked.label('The Salt Road') }));
    await expect(args.onLocked).toHaveBeenCalledTimes(1);
  },
};

export const ReadOnlyHidesSaving = {
  tags: ['interaction-test'],
  render: () => <Preview mode="returning" titlesCount={12} servicesCount={3} alertsOn readOnly />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: 'Past Summers' })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: H.upNext.markEpisode('The Long Winter', 2, 5) })).toBeNull();
    await expect(canvas.queryByRole('button', { name: H.forYou.want })).toBeNull();
    await expect(canvasElement.querySelectorAll('.hb-check, .hb-badge, .hs-day-card--empty:not(.hs-day-card--past)').length).toBe(0);
    await expect(canvas.queryAllByRole('button', { name: /^Save / }).length).toBe(0);
    // Opening, sharing and the next pick still work.
    await userEvent.click(canvas.getByRole('button', { name: new RegExp(`${H.forYou.next}|${H.forYou.nextMobile}`) }));
    await expect(canvas.getByRole('heading', { name: 'Open Water' })).toBeInTheDocument();
    await expect(canvas.getByRole('link', { name: PLANS_PAGE.goPremium.plain })).toBeInTheDocument();
  },
};

// The empty and error states each have one button, and it does the one thing.
export const EmptyThenError = {
  tags: ['interaction-test'],
  render: () => <StatePreview kind="empty" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1, name: 'Home' })).toBeInTheDocument();
    await expect(canvas.getByRole('heading', { name: H.states.empty.title })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: H.states.empty.action }));
    await expect(canvas.getByTestId('pressed')).toHaveTextContent('pressed 1');
  },
};

export const LoadErrorRetries = {
  tags: ['interaction-test'],
  render: () => <StatePreview kind="error" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const state = within(canvas.getByRole('alert'));
    await expect(state.getByRole('heading', { name: STATE_STAGE_B.error.title })).toBeInTheDocument();
    await userEvent.click(state.getByRole('button', { name: STATE_STAGE_B.error.retry }));
    await expect(canvas.getByTestId('pressed')).toHaveTextContent('pressed 1');
  },
};

// The returning page's panels (Figma "Proposal / Web Home"): Remind me turns on
// the alert and says so, and the chart's TV / Movies switch changes the rows.
// Home's Look and a pinned shelf: compact posters, then the list style.
export const ReturningCompactPinned = {
  render: () => <Preview mode="returning" titlesCount={12} servicesCount={3} look={{ density: 'compact', cardStyle: 'poster' }} pinned={[{ key: 'list:l1', label: 'Comfort rewatches', empty: 'Nothing here yet.', items: SHELF.slice(0, 4).map(i => tile(i, 'Movie')) }]} />,
};
export const ReturningListStyle = {
  render: () => <Preview mode="returning" titlesCount={12} servicesCount={3} look={{ density: 'comfy', cardStyle: 'list' }} />,
};

// "In the news": a publication's headline and link beside Plot's own artwork.
// Made-up headlines and titles; example.com stands in for the publication.
const newsPost = (key, source, headline, title, meta, handlers = {}) => ({
  key, source, headline, title, meta, url: `https://example.com/story-${key}`,
  backdropPath: null, posterPath: null, onRead: noop, onOpenTitle: noop, onShare: noop, onToggleSave: noop, saved: false, ...handlers,
});
export const ReturningWithNews = {
  tags: ['interaction-test'],
  args: { onRead: fn(), onOpenTitle: fn(), onShare: fn(), onToggleSave: fn(), onNewsSeen: fn() },
  render: (args) => (
    <Preview
      mode="returning" titlesCount={12} servicesCount={3} onNewsSeen={args.onNewsSeen}
      news={[
        newsPost('1', 'Example Trade', 'Quiet Days is renewed for a third season before its second has aired', 'Quiet Days', 'Quiet Days · 2026 · TV', { onRead: args.onRead, onOpenTitle: args.onOpenTitle, onShare: args.onShare, onToggleSave: args.onToggleSave }),
        newsPost('2', 'Example Daily', 'Harbor Lights moves its release up two weeks to open in March', 'Harbor Lights', 'Harbor Lights · 2027 · Movie'),
        newsPost('3', 'Example Trade', 'Night Shift adds three to its cast as filming begins', 'Night Shift', 'Night Shift · 2027 · TV'),
      ]}
    />
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: NEWS.title })).toBeInTheDocument();
    // The story opens at the publication in a new tab, so Home keeps its place.
    const link = canvas.getByRole('link', { name: NEWS.opens('Harbor Lights moves its release up two weeks to open in March', 'Example Daily') });
    await expect(link).toHaveTextContent(NEWS.read);
    await expect(link).toHaveAttribute('href', 'https://example.com/story-2');
    await expect(link).toHaveAttribute('target', '_blank');
    await userEvent.click(canvas.getByRole('link', { name: NEWS.opens('Quiet Days is renewed for a third season before its second has aired', 'Example Trade') }));
    await expect(args.onRead).toHaveBeenCalledTimes(1);
    // The bookmark saves the story to the reading list.
    await userEvent.click(canvas.getByRole('button', { name: NEWS.save('Quiet Days is renewed for a third season before its second has aired') }));
    await expect(args.onToggleSave).toHaveBeenCalledTimes(1);
    // Share sends the story.
    await userEvent.click(canvas.getByRole('button', { name: NEWS.share('Quiet Days is renewed for a third season before its second has aired') }));
    await expect(args.onShare).toHaveBeenCalledTimes(1);
    // The artwork opens the title in Plot, not the story.
    // (Other shelves have a card for the same title, so look inside this one.)
    const shelf = within(canvas.getByRole('region', { name: NEWS.title }));
    await userEvent.click(shelf.getByRole('button', { name: H.feed.open('Quiet Days') }));
    await expect(args.onOpenTitle).toHaveBeenCalledTimes(1);
    // Scrolled on screen, the shelf says it was seen, once.
    canvas.getByRole('region', { name: NEWS.title }).scrollIntoView();
    await waitFor(() => expect(args.onNewsSeen).toHaveBeenCalledTimes(1));
    window.scrollTo(0, 0);
    canvas.getByRole('region', { name: NEWS.title }).scrollIntoView();
    await new Promise(resolve => setTimeout(resolve, 150));
    await expect(args.onNewsSeen).toHaveBeenCalledTimes(1);
  },
};

// With no stories the shelf is not drawn at all.
export const ReturningNoNews = {
  tags: ['interaction-test'],
  render: () => <Preview mode="returning" titlesCount={12} servicesCount={3} news={[]} />,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('heading', { name: NEWS.title })).toBeNull();
  },
};

// The viewer's Customize Home choices: Top 10 by platform first, Top 20 hidden.
export const ReturningCustomized = {
  tags: ['interaction-test'],
  render: () => <Preview mode="returning" titlesCount={12} servicesCount={3} slots={['platforms', null, 'streaming', 'anticipated']} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Customize Home is opened from Settings now, not from a button here.
    await expect(canvas.queryByRole('button', { name: 'Customize Home' })).toBeNull();
    await expect(canvas.queryByText(H.page.weekly.title)).toBeNull();
    await expect(canvas.getByText(H.page.charts.title)).toBeInTheDocument();
  },
};

export const ReturningPanels = {
  tags: ['interaction-test'],
  render: () => <Preview mode="returning" titlesCount={12} servicesCount={3} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: H.page.remind }));
    await expect(canvas.getByRole('status')).toHaveTextContent(H.page.reminderBody('Slow Trains'));
    await expect(canvas.getByRole('tab', { name: H.page.charts.tv })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(canvas.getByRole('tab', { name: H.page.charts.movies }));
    await expect(canvas.getByRole('tab', { name: H.page.charts.movies })).toHaveAttribute('aria-selected', 'true');
  },
};

// "Add a release" on an empty calendar day opens what is coming out that day
// (made-up titles; the day lookup is stubbed so no network is needed).
// Runs as a story loader (before render): the dialog reads this day's releases from tmdb.
function stubReleases(empty) {
  tmdb.getReleasesOnDate = async () => (empty ? { movies: [], shows: [] } : {
    movies: [{ id: -81, title: 'Harbor Lights', poster_path: '/none.jpg', popularity: 40, genre_ids: [18] }, { id: -82, title: 'Second Wind', poster_path: '/none.jpg', popularity: 12, genre_ids: [18] }],
    shows: [{ id: -83, name: 'Open Water', poster_path: '/none.jpg', popularity: 25, genre_ids: [18] }],
  });
}
function DayPreview() {
  const [saved, setSaved] = useState(() => new Set());
  return (
    <ReleasesDayDialog
      day={{ key: '2026-12-16', label: 'Wed 16' }}
      kinds={KINDS}
      hideKids={false}
      isSaved={(item) => saved.has(item.id)}
      onSave={(item) => setSaved(new Set([...saved, item.id]))}
      onSearch={noop}
      onClose={noop}
    />
  );
}
export const ReleasesOnADay = {
  tags: ['interaction-test'],
  loaders: [() => stubReleases(false)],
  render: () => <DayPreview />,
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await userEvent.click(await screen.findByRole('button', { name: HOME_STAGE_B.save('Harbor Lights') }));
    await expect(screen.getByText(H.page.week.onDay.saved)).toBeInTheDocument();
  },
};
export const NothingOnThatDay = { loaders: [() => stubReleases(true)], render: () => <DayPreview /> };
