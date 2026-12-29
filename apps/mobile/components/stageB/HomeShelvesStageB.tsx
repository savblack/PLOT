/**
 * The part of the phone's Home page under the Up next cards (Figma "Proposal /
 * Home feed · 4 After the 3, Home page"), for returning accounts: For You,
 * Out this week, Library, Top TV, On this day, In the news, Movies of the moment, Top 20,
 * Now on streaming, Calendar, Most anticipated and Top 10 by platform (the
 * "Because you loved" row is not on the returning page: Savannah, 16 Dec 2026).
 * HomeStageB.tsx hands over the cards it already builds (For You, Out this
 * week) and the lists; the discovery shelves load here from the same
 * @plot/core/useDiscover.js and usePlatformCharts.js the current Home uses.
 *
 * Customize Home and pinned shelves, as on web's Stage B Home
 * (HomeShelvesStageB.jsx): the same saved layout (@plot/core/useHomeLayout.js)
 * decides which of the four movable shelves (Top 20, Now on streaming, Most
 * anticipated, Top 10 by platform) fill their places and in what order, and a
 * Premium viewer's pinned Want to Watch or lists sit above Library. The
 * Customize link at the foot of the page opens CustomizeHomeSheet.
 */
import { ReactNode, useMemo, useState } from 'react';
import { type Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { stageBShelfSlots } from '@plot/core/homeLayout.js';
import { useHomeLayout } from '@plot/core/useHomeLayout.js';
import { usePinnedShelves } from '@plot/core/usePinnedShelves.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { DISCOVER_VIEW } from '@plot/core/copy/discoverView.js';
import { useDiscover } from '@plot/core/useDiscover.js';
import { chartsForServices, usePlatformCharts } from '@plot/core/usePlatformCharts.js';
import { shortDayMonth } from '@plot/core/date.js';
import { useNews } from '@plot/core/useNews.js';
import { countNewsShelfSeen, newsMetaLine, newsOpenedProps } from '@plot/core/news.js';
import { outThisWeek, weekdayShort } from '@plot/core/homeStageB.js';
import { HOME_STAGE_B } from '@plot/core/copy/homeStageB.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { buildTitleShareUrl } from '@plot/core/sharing.js';
import { shareLink } from '../../lib/share';
import { EVENTS, track } from '../../lib/analytics';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useLinkOutAllowed } from '../../lib/useLinkOutAllowed';
import { PREMIUM_SETTINGS_PATH } from '../../lib/premium';
import { fontFamily, fontSize, spacing } from '../../lib/tokens';
import CustomizeHomeSheet from './CustomizeHomeSheet';
import ReleasesDaySheet from './ReleasesDaySheet';
import { CaughtUpCard, ImageCard, NewsShelf, PlatformChartCard, PosterShelf, WeekStrip, type CardAction, type ChartPlatform, type NewsTile, type ShelfTile } from './HomeSections';

const P = HOME_STAGE_B.page;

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
  hideKids, todayStr, events, upNextRows, forYou, outThisWeekShelf, reminders, onPickServices, scrollY,
}: {
  /** Home's scroll position, so the news shelf can tell when it has come on screen. */
  scrollY?: Animated.Value;
  /** Opens the services picker, from the Top 10 chart's banner. */
  onPickServices: () => void;
  hideKids: boolean;
  todayStr: string;
  events: any[];
  /** Only counted: the caught-up card shows when nothing is up next. */
  upNextRows: readonly unknown[];
  /** The For You card, built by Home (it owns the picks). */
  forYou: ReactNode;
  /** The Out this week shelf, built by Home. */
  outThisWeekShelf: ReactNode;
  /** Alerts for new episodes and release days: what "Remind me" turns on. */
  reminders: { on: boolean; busy: boolean; turnOn: () => Promise<boolean>; notify: (message: string) => void };
}) {
  const router = useRouter();
  const { open: openPanel } = useMediaPanel();
  const { colors } = useTheme();
  const { watchlist, watching, customLists, profile, userId, refreshProfile, screenReadOnly } = useAppData();
  const { data } = useDiscover({ hideKids });
  // Customize Home: the saved layout web reads too. One hook for the page and the sheet.
  const homeLayout = useHomeLayout({ userId, saved: profile?.home_layout, onPersisted: refreshProfile });
  const [customizing, setCustomizing] = useState(false);
  const premium = profile != null && isPremiumProfile(profile);
  // Only a Free viewer is ever shown a way to Premium, and only where a link to buy is allowed.
  const canUpgrade = useLinkOutAllowed(!premium && !!userId);
  const lists: { id: string; name?: string }[] = customLists?.lists ?? [];
  const pinned = usePinnedShelves({
    userId,
    layout: homeLayout.layout,
    premium,
    watchlistItems: watchlist.items ?? [],
    watchingItems: watching?.items ?? [],
    lists,
    region: profile?.region || DEFAULT_REGION,
    today: todayStr,
  });
  const [dayOpen, setDayOpen] = useState<{ key: string; label: string } | null>(null);
  // The default platforms until services are picked, then theirs.
  const services: { name?: string }[] = profile?.streaming_providers ?? [];
  const platforms = chartsForServices(usePlatformCharts() as ChartPlatform[], services);
  const open = (id: number, mediaType: 'movie' | 'tv') => openPanel(id, mediaType, { enter: 'right' });
  // In the news (off until NEWS_ENABLED: useNews returns nothing). The article
  // opens in the system's in-app browser, over Home, so closing it returns to
  // the same place on the page.
  const newsPosts = useNews({ userId });
  const news: NewsTile[] = newsPosts.map(post => ({
    key: String(post.id),
    source: post.source_name,
    headline: post.headline,
    meta: newsMetaLine(post),
    title: post.media_title,
    backdropPath: post.backdrop_path,
    posterPath: post.poster_path,
    onRead: () => {
      void WebBrowser.openBrowserAsync(post.url).then(
        () => track(EVENTS.NEWS_POST_OPENED, newsOpenedProps(post)),
        () => { /* no browser could open: nothing was read, nothing is counted */ },
      );
    },
    onOpenTitle: () => open(post.tmdb_id, post.media_type),
  }));
  const share = (id: number, mediaType: string, name: string) => shareLink({
    url: buildTitleShareUrl({ tmdbId: id, mediaType, source: 'home' }),
    title: name,
    text: SHARING.titleText(name),
    event: EVENTS.TITLE_SHARED,
    eventProps: { tmdb_id: id, media_type: mediaType, source: 'home' },
  });

  // `label` is the poster's top-left corner, and only a rank goes there now: the
  // Movie or TV tag said what the caption under the poster already says (Savannah, 26 Dec 2026).
  const tiles = (items: Item[] | undefined, caption: (item: Item) => string, label?: (item: Item, i: number) => string): ShelfTile[] =>
    (items ?? []).slice(0, 12).map((item, i) => {
      const title = item.title || item.name || '';
      return {
        key: `${item.media_type}-${item.id}`, title, posterPath: item.poster_path, label: label?.(item, i), caption: caption(item), onOpen: () => open(item.id, item.media_type), artworkOf: { id: item.id, mediaType: item.media_type },
        // A bookmark on every poster (Savannah, 28 Dec 2026). Not on a read-only account.
        saved: watchlist.isInList(item.id),
        onToggleSave: screenReadOnly ? undefined : () => { void watchlist.toggle({ id: item.id, media_type: item.media_type, title, poster_path: item.poster_path }, { source: 'home_shelf' }); },
      };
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

  // Which movable shelf fills each of the four places, null for a hidden one.
  const slots = stageBShelfSlots(homeLayout.layout);
  const movable: Record<string, ReactNode> = {
    weekly: <PosterShelf key="weekly" title={P.weekly.title} sub={P.weekly.sub} tiles={tiles(data.weekly, kindWord, (_item, i) => `#${i + 1}`)} />,
    streaming: <PosterShelf key="streaming" title={P.streaming.title} sub={P.streaming.sub} tiles={tiles(data.streamingMovies, () => P.captions.rentOrBuy)} />,
    anticipated: <PosterShelf key="anticipated" title={P.anticipated.title} sub={P.anticipated.sub} note={P.anticipated.note} tiles={tiles(data.anticipatedMovies, item => shortDayMonth(item.release_date ?? '') || P.captions.movie)} />,
    platforms: <PlatformChartCard key="platforms" platforms={platforms} onOpen={open} onCustomize={services.length === 0 ? onPickServices : undefined}
      isSaved={row => watchlist.isInList(row.id)}
      onToggleSave={screenReadOnly ? undefined : row => { void watchlist.toggle({ id: row.id, media_type: row.media_type, title: row.title, poster_path: row.poster_path }, { source: 'home_shelf' }); }} />,
  };
  const at = (i: number) => (slots[i] ? movable[slots[i] as string] ?? null : null);
  const shelfLabels: Record<string, string> = { weekly: P.weekly.title, streaming: P.streaming.title, anticipated: P.anticipated.title, platforms: P.charts.title };
  // People pins need Follows, which is off: no person shelf is drawn.
  const pinnedShelves = pinned.shelves.filter(shelf => shelf.kind !== 'person');

  return (
    <>
      {upNextRows.length === 0 ? <CaughtUpCard title={P.caughtUp.title} body={P.caughtUp.body} /> : null}
      {forYou}
      {outThisWeekShelf}

      {pinnedShelves.map(shelf => (shelf.titles.length ? (
        <PosterShelf key={shelf.key} title={shelf.label} tiles={tiles(shelf.titles as Item[], kindWord)} />
      ) : (
        <View key={shelf.key} style={styles.pinnedEmpty}>
          <Text style={[styles.pinnedTitle, { color: colors.textPrimary }]} accessibilityRole="header" numberOfLines={2}>{shelf.label}</Text>
          <Text style={[styles.pinnedNote, { color: colors.textSecondary }]}>{DISCOVER_VIEW.customize.pinnedListEmpty}</Text>
        </View>
      )))}

      {saved.length ? (
        <ImageCard
          badge={P.badges.library(saved.length)}
          artPath={cover?.poster_path}
          artworkOf={cover ? { id: cover.tmdb_id ?? cover.id, mediaType: cover.media_type === 'tv' ? 'tv' : 'movie' } : undefined}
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

      <PosterShelf title={P.topTv.title} sub={P.topTv.sub} tiles={tiles(data.bingedShows, () => P.captions.tv)} />

      <PosterShelf title={P.cinema.title} sub={P.cinema.sub} tiles={tiles(data.cinemaMovies, () => P.captions.movie)} />
      {/* On this day sits just above the Top 20, and has no Details button: a tap on the card opens the title (Savannah, 26 Dec 2026). */}
      {onThisDay && dayTitle ? (
        <ImageCard
          badge={P.badges.onThisDay}
          artPath={onThisDay.backdrop_path ?? onThisDay.poster_path}
          artworkOf={{ id: onThisDay.id, mediaType: 'movie' }}
          backdrop={!!onThisDay.backdrop_path}
          kind={P.captions.movie}
          title={dayTitle}
          meta={onThisDay.anniversary_years && year ? P.releasedThisDay(year) : undefined}
          onOpen={() => open(onThisDay.id, 'movie')}
          openLabel={HOME_STAGE_B.feed.open(dayTitle)}
          actions={[
            // Movies and TV are read-only on this free plan (core freeType.js
            // screenReadOnly): no Save, as on web (#2104).
            ...(screenReadOnly ? [] : [
              { icon: 'bookmark', label: P.save, spoken: HOME_STAGE_B.save(dayTitle), onPress: () => save(onThisDay, dayTitle, onThisDay.poster_path, 'home_on_this_day'), filled: watchlist.isInList(onThisDay.id) },
            ] satisfies CardAction[]),
            { icon: 'upload', label: P.share, spoken: P.share, onPress: () => { void share(onThisDay.id, 'movie', dayTitle); } },
          ]}
        />
      ) : null}

      <NewsShelf posts={news} scrollY={scrollY} onSeen={() => countNewsShelfSeen({ userId, posts: newsPosts, track })} />
      {at(0)}
      {at(1)}

      {nextOut ? (
        <ImageCard
          badge={P.badges.calendar(week.length)}
          artPath={nextOut.posterPath}
          artworkOf={{ id: nextOut.tmdbId, mediaType: nextOut.mediaType }}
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
            ...(screenReadOnly ? [] : [
              { icon: 'bookmark', label: P.save, spoken: HOME_STAGE_B.save(nextOut.title), onPress: () => save({ id: nextOut.tmdbId, media_type: nextOut.mediaType }, nextOut.title, nextOut.posterPath, 'home_calendar'), filled: watchlist.isInList(nextOut.tmdbId) },
            ] satisfies CardAction[]),
            { icon: 'upload', label: P.share, spoken: P.share, onPress: () => { void share(nextOut.tmdbId, nextOut.mediaType, nextOut.title); } },
          ]}
        />
      ) : null}

      {at(2)}
      {at(3)}

      {userId ? (
        <TouchableOpacity
          style={styles.customize}
          activeOpacity={0.7}
          onPress={() => setCustomizing(true)}
          hitSlop={{ top: 8, bottom: 8 }}
          accessibilityRole="button"
          accessibilityLabel={DISCOVER_VIEW.customize.title}
        >
          <Text style={[styles.customizeText, { color: colors.textSecondary }]}>{DISCOVER_VIEW.customize.title}</Text>
        </TouchableOpacity>
      ) : null}
      <CustomizeHomeSheet
        visible={customizing}
        onClose={() => setCustomizing(false)}
        homeLayout={homeLayout}
        shelfLabels={shelfLabels}
        premium={premium}
        canUpgrade={canUpgrade}
        lists={lists}
        onCompare={() => { setCustomizing(false); router.push(PREMIUM_SETTINGS_PATH as Href); }}
      />

      {dayOpen ? (
        <ReleasesDaySheet
          day={dayOpen}
          hideKids={hideKids}
          isSaved={item => watchlist.isInList(item.id)}
          onSave={screenReadOnly ? undefined : item => save(item, item.title, item.poster_path, 'home_calendar_day')}
          onSearch={() => { setDayOpen(null); router.push('/(app)/search' as Href); }}
          onClose={() => setDayOpen(null)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  pinnedEmpty: { gap: 4 },
  pinnedTitle: { fontFamily: fontFamily.displaySemi, fontSize: 22, lineHeight: 26, letterSpacing: -0.33 },
  pinnedNote: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18 },
  customize: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md },
  customizeText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm },
});
