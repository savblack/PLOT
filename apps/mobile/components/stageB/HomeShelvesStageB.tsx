/**
 * The part of the phone's Home page under the Up next cards (Figma "Proposal /
 * Home feed · 4 After the 3, Home page"), for returning accounts: For You,
 * Out this week, Library, Top TV, On this day, Movies of the moment, Top 20,
 * Now on streaming, Calendar, Most anticipated and Top 10 by platform (the
 * "Because you loved" row is not on the returning page: Savannah, 16 Dec 2026).
 * HomeStageB.tsx hands over the cards it already builds (For You, Out this
 * week) and the lists; the discovery shelves load here from the same
 * @plot/core/useDiscover.js and usePlatformCharts.js the current Home uses.
 */
import { ReactNode, useMemo, useState } from 'react';
import { useRouter, type Href } from 'expo-router';
import { useDiscover } from '@plot/core/useDiscover.js';
import { usePlatformCharts } from '@plot/core/usePlatformCharts.js';
import { outThisWeek, weekdayShort } from '@plot/core/homeStageB.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { buildTitleShareUrl } from '@plot/core/sharing.js';
import { shareLink } from '../../lib/share';
import { EVENTS } from '../../lib/analytics';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import { useAppData } from '../../contexts/AppDataContext';
import ReleasesDaySheet from './ReleasesDaySheet';
import { CaughtUpCard, ImageCard, PlatformChartCard, PosterShelf, WeekStrip, type ChartPlatform, type ShelfTile } from './HomeSections';

const P = HOME_STAGE_B.page;

type Row = { tmdbId: number; mediaType: 'movie' | 'tv'; title: string; posterPath: string | null; progress: number; meta: string; source?: string };
type Item = { id: number; media_type: 'movie' | 'tv'; title?: string; name?: string; poster_path?: string | null; backdrop_path?: string | null; release_date?: string; anniversary_years?: number };

type SavedItem = { id: number; tmdb_id?: number; media_type: string; title: string; poster_path?: string | null };

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The seven days of today's week, Monday first. */
function weekDays(todayStr: string, eventDates: Set<string>) {
  const [y, m, d] = todayStr.split('-').map(Number);
  const today = new Date(y, m - 1, d);
  const monday = new Date(y, m - 1, d - ((today.getDay() + 6) % 7));
  return DAY_LETTERS.map((letter, i) => {
    const day = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    return { key, letter, num: day.getDate(), today: key === todayStr, dot: eventDates.has(key), past: key < todayStr, label: `${weekdayShort(key)} ${day.getDate()}` };
  });
}

export default function HomeShelvesStageB({
  hideKids, todayStr, events, upNextRows, forYou, outThisWeekShelf, reminders,
}: {
  hideKids: boolean;
  todayStr: string;
  events: any[];
  upNextRows: Row[];
  /** The For You card, built by Home (it owns the picks). */
  forYou: ReactNode;
  /** The Out this week shelf, built by Home. */
  outThisWeekShelf: ReactNode;
  /** Alerts for new episodes and release days: what "Remind me" turns on. */
  reminders: { on: boolean; busy: boolean; turnOn: () => Promise<boolean>; notify: (message: string) => void };
}) {
  const router = useRouter();
  const { open: openPanel } = useMediaPanel();
  const { watchlist } = useAppData();
  const { data } = useDiscover({ hideKids });
  const [dayOpen, setDayOpen] = useState<{ key: string; label: string } | null>(null);
  const platforms = usePlatformCharts() as ChartPlatform[];
  const open = (id: number, mediaType: 'movie' | 'tv') => openPanel(id, mediaType, { enter: 'right' });
  const share = (id: number, mediaType: string, name: string) => shareLink({
    url: buildTitleShareUrl({ tmdbId: id, mediaType, source: 'home' }),
    title: name,
    text: SHARING.titleText(name),
    event: EVENTS.TITLE_SHARED,
    eventProps: { tmdb_id: id, media_type: mediaType, source: 'home' },
  });

  const tiles = (items: Item[] | undefined, caption: (item: Item) => string, label: (item: Item, i: number) => string): ShelfTile[] =>
    (items ?? []).slice(0, 12).map((item, i) => {
      const title = item.title || item.name || '';
      return { key: `${item.media_type}-${item.id}`, title, posterPath: item.poster_path, label: label(item, i), caption: caption(item), onOpen: () => open(item.id, item.media_type) };
    });
  const kindWord = (item: Item) => (item.media_type === 'tv' ? P.captions.tv : P.captions.movie);

  // Library: what is saved for later (what is in progress is Up next's job). The same
  // words and idea as the web Home's Library panel.
  const saved: SavedItem[] = watchlist.items ?? [];
  const cover = saved.find(item => item.poster_path) ?? null;

  // Calendar: this week's releases from the person's lists.
  const week = useMemo(() => outThisWeek(events, todayStr), [events, todayStr]);
  const days = useMemo(() => weekDays(todayStr, new Set((events ?? []).map(e => e?.date).filter(Boolean))), [events, todayStr]);
  const nextOut = week[0] ?? null;

  const onThisDay = data.onThisDay as Item | null;
  const year = onThisDay?.release_date ? Number(onThisDay.release_date.slice(0, 4)) : null;
  const dayTitle = onThisDay?.title || onThisDay?.name || '';

  const save = (item: { id: number; media_type: string }, title: string, poster: string | null | undefined, source: string) => {
    void watchlist.addToList({ id: item.id, media_type: item.media_type, title, poster_path: poster }, { source });
  };

  return (
    <>
      {upNextRows.length === 0 ? <CaughtUpCard title={P.caughtUp.title} body={P.caughtUp.body} /> : null}
      {forYou}
      {outThisWeekShelf}

      {saved.length ? (
        <ImageCard
          badge={P.badges.library(saved.length)}
          artPath={cover?.poster_path}
          title={P.saved.heading}
          meta={P.saved.body(saved.length)}
          onOpen={() => router.push('/(app)/my-lists' as Href)}
          openLabel={P.saved.open}
          actions={[
            { icon: 'chevronRight', label: P.saved.open, spoken: P.saved.open, onPress: () => router.push('/(app)/my-lists' as Href) },
            { icon: 'upload', label: P.share, spoken: P.share, onPress: () => { void share(saved[0].tmdb_id ?? saved[0].id, saved[0].media_type, saved[0].title); } },
          ]}
        />
      ) : null}

      <PosterShelf title={P.topTv.title} sub={P.topTv.sub} tiles={tiles(data.bingedShows, () => P.captions.tv, () => P.captions.tv)} />

      {onThisDay && dayTitle ? (
        <ImageCard
          badge={P.badges.onThisDay}
          artPath={onThisDay.backdrop_path ?? onThisDay.poster_path}
          backdrop={!!onThisDay.backdrop_path}
          kind={P.captions.movie}
          title={dayTitle}
          meta={onThisDay.anniversary_years && year ? P.releasedThisDay(year) : undefined}
          onOpen={() => open(onThisDay.id, 'movie')}
          openLabel={HOME_STAGE_B.feed.open(dayTitle)}
          actions={[
            { icon: 'bookmark', label: P.save, spoken: HOME_STAGE_B.save(dayTitle), onPress: () => save(onThisDay, dayTitle, onThisDay.poster_path, 'home_on_this_day'), filled: watchlist.isInList(onThisDay.id) },
            { icon: 'more', label: P.details, spoken: P.details, onPress: () => open(onThisDay.id, 'movie') },
            { icon: 'upload', label: P.share, spoken: P.share, onPress: () => { void share(onThisDay.id, 'movie', dayTitle); } },
          ]}
        />
      ) : null}

      <PosterShelf title={P.cinema.title} sub={P.cinema.sub} tiles={tiles(data.cinemaMovies, () => P.captions.movie, () => P.captions.movie)} />
      <PosterShelf title={P.weekly.title} sub={P.weekly.sub} tiles={tiles(data.weekly, kindWord, (_item, i) => `#${i + 1}`)} />
      <PosterShelf title={P.streaming.title} sub={P.streaming.sub} tiles={tiles(data.streamingMovies, () => P.captions.rentOrBuy, () => P.captions.movie)} />

      {nextOut ? (
        <ImageCard
          badge={P.badges.calendar(week.length)}
          artPath={nextOut.posterPath}
          kind={`${nextOut.mediaType === 'tv' ? P.captions.tv : P.captions.movie} · ${weekdayShort(nextOut.date)}`}
          title={nextOut.title}
          meta={nextOut.label || undefined}
          strip={<WeekStrip days={days} onAddDay={setDayOpen} />}
          onOpen={() => open(nextOut.tmdbId, nextOut.mediaType)}
          openLabel={HOME_STAGE_B.feed.open(nextOut.title)}
          actions={[
            {
              icon: 'bell',
              label: reminders.on ? P.reminderSet : P.remind,
              spoken: reminders.on ? P.reminderSet : P.remind,
              filled: reminders.on,
              disabled: reminders.busy,
              onPress: async () => {
                if (!reminders.on && !(await reminders.turnOn())) { reminders.notify(P.reminderError); return; }
                reminders.notify(P.reminderBody(nextOut.title));
              },
            },
            { icon: 'bookmark', label: P.save, spoken: HOME_STAGE_B.save(nextOut.title), onPress: () => save({ id: nextOut.tmdbId, media_type: nextOut.mediaType }, nextOut.title, nextOut.posterPath, 'home_calendar'), filled: watchlist.isInList(nextOut.tmdbId) },
            { icon: 'upload', label: P.share, spoken: P.share, onPress: () => { void share(nextOut.tmdbId, nextOut.mediaType, nextOut.title); } },
          ]}
        />
      ) : null}

      <PosterShelf title={P.anticipated.title} sub={P.anticipated.sub} tiles={tiles(data.anticipatedMovies, () => P.captions.comingSoon, () => P.captions.movie)} />
      <PlatformChartCard platforms={platforms} onOpen={open} />

      {dayOpen ? (
        <ReleasesDaySheet
          day={dayOpen}
          hideKids={hideKids}
          isSaved={item => watchlist.isInList(item.id)}
          onSave={item => save(item, item.title, item.poster_path, 'home_calendar_day')}
          onSearch={() => { setDayOpen(null); router.push('/(app)/search' as Href); }}
          onClose={() => setDayOpen(null)}
        />
      ) : null}
    </>
  );
}
