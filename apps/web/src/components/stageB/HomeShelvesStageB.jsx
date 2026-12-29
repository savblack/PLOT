// The data behind HomeShelvesStageBView.jsx: the discovery shelves, On this
// day, this week's calendar and the platform charts, for returning accounts.
// Loads from the same @plot/core hooks the current Home uses (useDiscover,
// usePlatformCharts); the saved list, the week's events and the alerts choice
// come from HomeStageB.jsx. Mobile: apps/mobile/components/stageB/HomeShelvesStageB.tsx.
import { useMemo, useState } from 'react';
import { outThisWeek } from '@plot/core/homeStageB.js';
import { isDefaultStageBShelves, stageBMoveIndex, stageBShelfOrder, stageBShelfSlots } from '@plot/core/homeLayout.js';
import { useHomeLayout } from '@plot/core/useHomeLayout.js';
import { usePinnedShelves } from '@plot/core/usePinnedShelves.js';
import { pinLabel, pinOptions } from '@plot/core/homePins.js';
import { DISCOVER_VIEW } from '@plot/core/copy/discoverView.js';
import { FOLLOWS_ENABLED } from '@plot/core/features.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { titleForView } from '@plot/core/navigation.js';
import { useNews } from '@plot/core/useNews.js';
import { newsMetaLine, newsOpenedProps } from '@plot/core/news.js';
import { shortDayMonth } from '@plot/core/date.js';
import { track, EVENTS } from '../../lib/analytics.js';
import { useApp } from '../../hooks/useApp.js';
import { usePremium } from '../../hooks/usePremium.js';
import { useDiscover } from '../../hooks/useDiscover.js';
import { chartsForServices, usePlatformCharts } from '../../hooks/usePlatformCharts.js';
import { useShareTitle } from '../../hooks/useShareTitle.js';
import { useShare } from '../../hooks/useShare.js';
import HomeShelvesStageBView from './HomeShelvesStageBView.jsx';
import ReleasesDayDialog from './ReleasesDayDialog.jsx';
import HomeLayoutSheet from '../HomeLayoutSheet.jsx';
import UpgradeSheet from '../UpgradeSheet.jsx';

const P = HOME_STAGE_B.page;
const DAY_LETTERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pad = (n) => String(n).padStart(2, '0');

/** The seven days of today's week, Monday first. */
function weekDays(todayStr) {
  const [y, m, d] = todayStr.split('-').map(Number);
  const today = new Date(y, m - 1, d);
  const monday = new Date(y, m - 1, d - ((today.getDay() + 6) % 7));
  return DAY_LETTERS.map((name, i) => {
    const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const key = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
    return { key, label: `${name} ${day.getDate()}`, today: key === todayStr };
  });
}

/**
 * @param {{
 *   todayStr: string,
 *   events: any[],
 *   kinds: Record<'movie' | 'tv' | 'anime', string>,
 *   hideKids: boolean,
 *   watchlist: any,
 *   reminders: { on: boolean, busy: boolean, turnOn: () => Promise<boolean> },
 *   openPanel: (id: number, type: string, source?: string) => void,
 *   openSearch: () => void,
 *   navigateTo: (view: string) => void,
 * }} props
 */
export default function HomeShelvesStageB({ todayStr, events, kinds, hideKids, watchlist, reminders, openPanel, openSearch, navigateTo, onPickServices = undefined, canSave = true }) {
  const { data } = useDiscover();
  const { user, profile, refreshProfile, uiPrefs, customLists, watching } = useApp();
  const premium = usePremium(profile);
  // Customize Home: the saved layout is the one the iPhone app reads. Only the
  // four movable shelves are offered here, so a move is counted among them.
  const homeLayout = useHomeLayout({ userId: user?.id, saved: profile?.home_layout, onPersisted: refreshProfile });
  const [customizing, setCustomizing] = useState(false);
  const [pinUpgrade, setPinUpgrade] = useState(false);
  // Pinned shelves (Premium): the viewer's own lists, drawn above the other shelves.
  const pinned = usePinnedShelves({
    userId: user?.id,
    layout: homeLayout.layout,
    premium: premium.isPremium,
    watchlistItems: watchlist.items ?? [],
    watchingItems: watching?.items ?? [],
    lists: customLists?.lists ?? [],
    region: profile?.region || DEFAULT_REGION,
    today: todayStr,
  });
  // People pins need Follows, which is off: no person shelf is offered or drawn.
  const follows = FOLLOWS_ENABLED ? pinned.follows : [];
  const shelfLabels = { weekly: P.weekly.title, streaming: P.streaming.title, anticipated: P.anticipated.title, platforms: P.charts.title };
  const customizable = stageBShelfOrder(homeLayout.layout).map(id => ({ id, label: shelfLabels[id] }));
  const moveShelf = (id, toIndex) => { const to = stageBMoveIndex(homeLayout.layout, id, toIndex); if (to >= 0) homeLayout.move(id, to); };
  // The default set of charts until services are picked, then only theirs
  // (Savannah, 27 Dec 2026; the same rule as iPhone).
  const services = profile?.streaming_providers ?? [];
  const platforms = chartsForServices(usePlatformCharts(), services);
  // In the news (off until NEWS_ENABLED: useNews returns nothing).
  const newsPosts = useNews({ userId: user?.id });
  const { shareTitle } = useShareTitle();
  const { share } = useShare();
  const [status, setStatus] = useState('');
  const [dayOpen, setDayOpen] = useState(/** @type {{ key: string, label: string } | null} */ (null));

  const open = (item, source = 'home_shelf') => openPanel(item.id, item.media_type, source);
  const typeOf = (item) => item.media_type || 'movie';
  const tiles = (items, caption) => (items ?? []).slice(0, 12).map(item => {
    const mediaItem = { ...item, media_type: typeOf(item) };
    return { item: mediaItem, kind: kinds[pickKind(mediaItem)], meta: caption(mediaItem) };
  });
  const kindWord = (item) => (item.media_type === 'tv' ? P.captions.tv : P.captions.movie);
  const shelves = {
    topTv: tiles(data.bingedShows, () => P.captions.tv),
    cinema: tiles(data.cinemaMovies, () => P.captions.movie),
    weekly: tiles(data.weekly, kindWord),
    streaming: tiles(data.streamingMovies, () => P.captions.rentOrBuy),
    // The day each one opens: the shelf is all movies, so the kind says nothing.
    anticipated: tiles(data.anticipatedMovies, (item) => shortDayMonth(item.release_date) || P.captions.movie),
  };

  const news = newsPosts.map(post => ({
    key: String(post.id),
    source: post.source_name,
    headline: post.headline,
    meta: newsMetaLine(post),
    url: post.url,
    title: post.media_title,
    backdropPath: post.backdrop_path,
    posterPath: post.poster_path,
    // The link is a real link and opens by itself; this only counts the open.
    onRead: () => track(EVENTS.NEWS_POST_OPENED, newsOpenedProps(post)),
    onOpenTitle: () => openPanel(post.tmdb_id, post.media_type, 'home_news'),
    // The publication's own link and headline, nothing of Plot's added.
    onShare: () => share({ url: post.url, title: post.headline, event: EVENTS.NEWS_POST_SHARED, eventProps: newsOpenedProps(post) }),
    saved: watchlist.isInList(post.tmdb_id),
    onToggleSave: canSave ? () => watchlist.toggle({ id: post.tmdb_id, media_type: post.media_type, title: post.media_title, poster_path: post.poster_path }, { source: 'home_shelf', undo: true }) : null,
  }));

  const pinnedShelves = pinned.shelves.filter(shelf => shelf.kind !== 'person').map(shelf => ({
    key: shelf.key,
    label: shelf.label,
    empty: DISCOVER_VIEW.customize.pinnedListEmpty,
    items: tiles(shelf.titles, kindWord),
  }));

  // Library: what is saved for later (what is in progress is Up next's job).
  const saved = watchlist.items ?? [];
  const library = saved.length ? {
    count: saved.length,
    posters: saved.map(item => item.poster_path).filter(Boolean).slice(0, 3),
    seeAll: titleForView('my-lists'),
    onOpen: () => navigateTo('my-lists'),
    onShare: () => shareTitle({ tmdbId: saved[0].tmdb_id ?? saved[0].id, mediaType: saved[0].media_type, title: saved[0].title, source: 'home_library' }),
  } : null;

  // On this day.
  const day = data.onThisDay;
  const dayTitle = day?.title || day?.name || '';
  const year = day?.release_date ? Number(day.release_date.slice(0, 4)) : null;
  const onThisDay = day && dayTitle ? {
    title: dayTitle,
    sub: '',
    line: day.anniversary_years && year ? P.releasedThisDay(year) : '',
    kind: kinds.movie,
    posterPath: day.poster_path ?? null,
    saved: watchlist.isInList(day.id),
    onOpen: () => openPanel(day.id, 'movie', 'home_on_this_day'),
    onSave: canSave ? () => watchlist.addToList({ ...day, media_type: 'movie' }, { source: 'home_on_this_day' }) : null,
    onShare: () => shareTitle({ tmdbId: day.id, mediaType: 'movie', title: dayTitle, source: 'home_on_this_day' }),
  } : null;

  // This week: a poster for each day that has a release.
  const cards = useMemo(() => outThisWeek(events, todayStr, { limit: 50 }), [events, todayStr]);
  const days = useMemo(() => {
    const byDate = new Map();
    for (const card of cards) if (!byDate.has(card.date)) byDate.set(card.date, card);
    return weekDays(todayStr).map(d => ({ ...d, past: d.key < todayStr, card: byDate.get(d.key) ?? null }));
  }, [cards, todayStr]);
  const next = cards[0] ?? null;
  const week = {
    days,
    next,
    nextSaved: next ? watchlist.isInList(next.tmdbId) : false,
    seeAll: titleForView('calendar'),
    onOpenCalendar: () => navigateTo('calendar'),
    onAdd: canSave ? (day) => setDayOpen({ key: day.key, label: day.label }) : null,
    onOpen: (card) => openPanel(card.tmdbId, card.mediaType, 'home_calendar'),
    reminderOn: reminders.on,
    reminderBusy: reminders.busy,
    status,
    onRemind: async () => {
      if (!reminders.on && !(await reminders.turnOn())) { setStatus(P.reminderError); return; }
      setStatus(next ? P.reminderBody(next.title) : P.reminderSet);
    },
    onSave: canSave ? () => next && watchlist.addToList({ id: next.tmdbId, media_type: next.mediaType, title: next.title, poster_path: next.posterPath }, { source: 'home_calendar' }) : null,
    onShare: () => next && shareTitle({ tmdbId: next.tmdbId, mediaType: next.mediaType, title: next.title, source: 'home_calendar' }),
  };

  const itemCards = useMemo(() => ({
    isSaved: (item) => watchlist.isInList(item.id),
    onOpen: (item) => open(item),
    onToggleSave: canSave ? (item) => watchlist.toggle(item, { source: 'home_shelf', undo: true }) : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- open only closes over openPanel
  }), [watchlist, openPanel, canSave]);

  return (
    <>
    <HomeShelvesStageBView
      library={library}
      shelves={shelves}
      onThisDay={onThisDay}
      week={week}
      platforms={platforms}
      cards={itemCards}
      onOpenTitle={(item) => openPanel(item.id, item.media_type, 'home_chart')}
      onPickServices={services.length === 0 ? onPickServices : undefined}
      slots={stageBShelfSlots(homeLayout.layout)}
      pinned={pinnedShelves}
      news={news}
      onCustomize={user ? () => setCustomizing(true) : undefined}
    />
    {customizing && (
      <HomeLayoutSheet
        sections={customizable}
        layout={homeLayout.layout}
        isDefault={isDefaultStageBShelves(homeLayout.layout)}
        error={homeLayout.error}
        onMove={moveShelf}
        onNudge={(id, delta) => moveShelf(id, customizable.findIndex(s => s.id === id) + delta)}
        onToggle={(id) => homeLayout.setVisible(id)}
        onReset={homeLayout.resetShelves}
        onClose={() => setCustomizing(false)}
        prefs={uiPrefs.prefs}
        onDensity={uiPrefs.chooseDensity}
        onCardStyle={uiPrefs.chooseCardStyle}
        premium={premium.isPremium}
        pins={homeLayout.layout.pins.filter(pin => FOLLOWS_ENABLED || pin.kind !== 'person').map(pin => ({
          key: `${pin.kind}:${pin.id}`,
          pin,
          label: pinLabel(pin, { lists: customLists?.lists ?? [], follows }) ?? DISCOVER_VIEW.customize.pinGone,
        }))}
        pinGroups={pinOptions({ layout: homeLayout.layout, lists: customLists?.lists ?? [], follows })}
        onPin={homeLayout.pin}
        onUnpin={homeLayout.unpin}
        onNudgePin={homeLayout.nudgePin}
        onUpgrade={() => setPinUpgrade(true)}
      />
    )}
    {pinUpgrade && <UpgradeSheet reason="pins" onClose={() => setPinUpgrade(false)} />}
    {dayOpen && (
      <ReleasesDayDialog
        day={dayOpen}
        kinds={kinds}
        hideKids={hideKids}
        isSaved={(item) => watchlist.isInList(item.id)}
        onSave={(item) => watchlist.addToList(item, { source: 'home_calendar_day' })}
        onSearch={() => { setDayOpen(null); openSearch(); }}
        onClose={() => setDayOpen(null)}
      />
    )}
    </>
  );
}
