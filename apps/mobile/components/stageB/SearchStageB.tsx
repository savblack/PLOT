/**
 * Search (Figma "Mobile / Search", browse and results; Stage B). The iPhone
 * counterpart of web's components/stageB/SearchStageB.jsx and
 * SearchStageBView.jsx, shown by app/(app)/search.tsx in place of the current
 * search while STAGE_B_ENABLED is on. Searching is @plot/core's
 * useUnifiedSearch, the rows and counts are searchStageB.js, "Trending now" is
 * useSearchStageB.js and the wording is copy/searchStageB.js, so the two apps
 * list, count and say the same things.
 *
 * Nothing typed: "Trending now" and "Browse by media". Typing: the results,
 * with a count on each kind chip. It is a tab, so there is no back chevron.
 *
 * When what is typed reads as a request ("80s horror on Netflix"), up to five
 * titles that fit are drawn under "Matches", placed and counted by the same
 * rules as web (core searchMatches.js: useSearchMatches, searchMatchesView).
 * On a phone with Apple Intelligence the phone's own model also reads the
 * sentence; it is never counted, limited or sold, and whatever goes wrong
 * with it the free rules' reading stands.
 *
 * Where it departs from web, because this is a phone: a row has no "..." menu
 * (the frame has none; the Want to watch button saves and removes, and the
 * title's own panel marks it watched), a person opens their page rather than
 * a panel, and the field does not take focus on arrival, so the keyboard does
 * not cover the tab's first view.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRecentSearches } from '@plot/core/useRecentSearches.js';
import { useUnifiedSearch } from '@plot/core/useUnifiedSearch.js';
import { describeSearchResult } from '@plot/core/search.js';
import {
  countSearchKinds, filterSearchRows, searchKindFromParam, searchKindHasTrending, searchRowMeta, searchRows, SEARCH_MEDIA_KINDS,
  type SearchKindFilter, type SearchRow,
} from '@plot/core/searchStageB.js';
import { useSearchTrending } from '@plot/core/useSearchStageB.js';
import { searchMatchesView, useSearchMatches } from '@plot/core/searchMatches.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { pickKind } from '@plot/core/onboardingPick5.js';
import { catalogResultCard } from '@plot/core/mediaShelves.js';
import { useGenres } from '@plot/core/useGenres.js';
import { displayPosterPath } from '@plot/core/artwork.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { titleForView } from '@plot/core/navigation.js';
import { PUBLIC_PROFILES_ENABLED, TALENT_PAGES_ENABLED } from '@plot/core/features.js';
import { SEARCH_STAGE_B } from '@plot/core/copy/searchStageB.js';
import { fillForm, getLanguageModelStatus } from '../../modules/plot-language-model';
import { tmdb } from '../../lib/tmdb';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { useAccessibilityTextSize } from '../../lib/a11y';
import { posterUrl, profileUrl, Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { track, EVENTS } from '../../lib/analytics';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import Icon from '../Icon';
import SearchField from '../SearchField';

const S = SEARCH_STAGE_B;
type Kind = 'movie' | 'tv' | 'anime';
type Chip = SearchKindFilter;
type BrowseKind = Exclude<Chip, 'all'>;
const KIND_ICON: Record<BrowseKind, 'film' | 'tv' | 'bolt' | 'book' | 'game'> = { movie: 'film', tv: 'tv', anime: 'bolt', book: 'book', game: 'game' };
const KIND_NAMES: Record<Kind, string> = S.kindNames;
const CHIP_LABELS: Record<Chip, string> = S.kinds;
// All, Movies, TV, Anime, Books, Games: Books and Games come from the catalog
// search, and Anime holds both kinds of anime (Savannah, 23 Dec 2026).
const CHIPS = SEARCH_MEDIA_KINDS as readonly Chip[];
const BROWSE_KINDS = CHIPS.filter((id): id is BrowseKind => id !== 'all');
const RAIL_COUNT = 8;
const MATCH_COUNT = 5;
const CARD_W = 160;
const NO_ROWS: never[] = [];

type Styles = ReturnType<typeof makeStyles>;
type Title = { id: number; media_type: 'movie' | 'tv'; title: string; poster_path?: string | null; release_date?: string; first_air_date?: string };
type RowText = { title: string; meta: string; kind: string; image: string | null; round: boolean };
type LibrarySource = { tmdb_id?: number; media_type?: string };

/** The viewer's own titles, tagged with where they stand, for useUnifiedSearch. */
function libraryRows(value: unknown, status: 'watching' | 'saved' | 'watched', forceTv = false) {
  if (!Array.isArray(value)) return [];
  return (value as LibrarySource[]).flatMap(row => {
    if (typeof row?.tmdb_id !== 'number') return [];
    return [{ ...row, tmdb_id: row.tmdb_id, media_type: forceTv ? (row.media_type || 'tv') : row.media_type, status }];
  });
}

export default function SearchStageB() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { open: openPanel } = useMediaPanel();
  const { userId, profile, watchlist, watching, history, screenReadOnly } = useAppData();
  const { genres } = useGenres();
  const art = useUserArtwork();
  const [query, setQuery] = useState('');
  // `/(app)/search?kind=book` opens on Books (the "Add a book or game" tip).
  const params = useLocalSearchParams<{ kind?: string }>();
  const [kind, setKind] = useState<Chip>(() => searchKindFromParam(typeof params.kind === 'string' ? params.kind : null));
  const [all, setAll] = useState(false);

  // The viewer's own titles lead the list, as they do on web.
  const library = useMemo(() => [
    ...libraryRows(watching.items, 'watching', true),
    ...libraryRows(watchlist.items, 'saved'),
    ...libraryRows(history.entries, 'watched'),
  ], [watching.items, watchlist.items, history.entries]);
  const onSearched = useCallback(({ scope, term, resultCount }: { scope: string; term: string; resultCount: number }) => {
    // Never the raw query (PII): length only.
    track(EVENTS.SEARCH_PERFORMED, { mode: scope, query_length: term.length, result_count: resultCount });
  }, []);
  const { items, loading, catalogLoading, searched } = useUnifiedSearch(query, { signedIn: !!userId, library, onSearched });
  const recent = useRecentSearches(userId, query, searched && !loading, setQuery, AsyncStorage);
  const typing = query.trim().length > 0;
  const trending = useSearchTrending(tmdb, kind, { enabled: !typing });

  const rows = useMemo(() => searchRows(items, {
    isSaved: (id: number) => watchlist.isInList(id),
    isWatching: (id: number) => watching.isWatching(id),
    isWatched: (id: number, type: string) => history.isWatched(id, type),
  }), [items, watchlist, watching, history]);
  // Books and Games are null while the catalog is still answering: no number, not a 0.
  const counts: Record<Chip, number | null> = useMemo(() => countSearchKinds(rows, { catalogLoading }), [rows, catalogLoading]);
  const shown = useMemo(() => filterSearchRows(rows, kind), [rows, kind]);

  // Whether the phone's own model (Apple Intelligence) can read the sentence.
  // Until it says, and wherever it cannot, the free rules read it alone.
  const [modelReady, setModelReady] = useState(false);
  useEffect(() => {
    let alive = true;
    getLanguageModelStatus().then(status => { if (alive) setModelReady(status === 'available'); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  // The names the search found, for the "is this a title or a request" rule.
  const names = useMemo(() => items.map(item => item.data?.title || item.data?.name || null), [items]);
  const fits = useSearchMatches({
    query,
    titles: names,
    settled: searched && !loading,
    enabled: !!userId,
    askModel: modelReady ? fillForm : null,
    userId,
    watchlistItems: watchlist.items,
    watchlistReady: !watchlist.loading,
    streamingProviders: profile?.streaming_providers,
    region: profile?.region || DEFAULT_REGION,
  });
  const matches = typing && fits.placement !== 'none' ? fits : null;
  const lead = !!matches && matches.placement === 'lead';
  // Shown, or on its way and going first: the "No matches" line stays out of it.
  const answered = !!matches && (matches.loading ? lead : matches.items.length > 0);
  // "Titles named …" opened, for this text only: new words close it again.
  const typed = query.trim();
  const [byNameFor, setByNameFor] = useState<string | null>(null);
  const view = searchMatchesView(
    matches && { placement: matches.placement, loading: matches.loading, items: matches.items },
    { byName: counts, byNameOpen: byNameFor === typed, kindOf: pickKind },
  );
  const chipCounts = view.counts as Record<Chip, number | null> | null;
  const byNameLink = view.matchesFirst && (counts.all ?? 0) > 0;

  const textFor = (row: SearchRow): RowText => {
    const data = row.item;
    if (row.type === 'title') {
      return {
        title: data.title,
        meta: searchRowMeta(row, describeSearchResult(data, genres || NO_ROWS).genres),
        kind: row.kind ? KIND_NAMES[row.kind] : '',
        image: posterUrl(displayPosterPath(art.apply(data)), 'w92'),
        round: false,
      };
    }
    if (row.type === 'person') {
      const knownFor = ((data.known_for || []) as { title?: string; name?: string }[]).map(k => k.title || k.name).filter(Boolean).slice(0, 2).join(', ');
      return {
        title: data.name || '',
        meta: [data.known_for_department, knownFor].filter(Boolean).join(' · '),
        kind: S.rowKind.person,
        image: profileUrl(art.path('person', data.id, 'profile') || data.profile_path, 'w185'),
        round: true,
      };
    }
    if (row.type === 'friend') {
      return { title: data.display_name || data.username || '', meta: data.username ? `@${data.username}` : '', kind: S.rowKind.friend, image: data.avatar_url || null, round: true };
    }
    if (row.type === 'catalog') {
      const card = catalogResultCard(data);
      return { title: card.title || '', meta: card.meta, kind: card.kindLabel, image: card.coverUrl || null, round: false };
    }
    return { title: data.name || '', meta: '', kind: S.rowKind.collection, image: posterUrl(data.poster_path, 'w92'), round: false };
  };

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const toggleSave = async (item: Title, key: string | null = null) => {
    setBusyKey(key);
    await watchlist.toggle(item, { source: 'search' });
    setBusyKey(null);
  };
  const openTitle = (item: Title) => openPanel(item.id, item.media_type);
  // A franchise, a person, a friend, a book or a game opens what the current
  // search opens for it. People and accounts are not searched while their
  // pages are hidden (useUnifiedSearch); the guards stop a stray row.
  const openOther = (row: SearchRow) => {
    const data = row.item;
    if (row.type === 'collection') {
      const id = Number(data.id);
      if (Number.isFinite(id)) openPanel(id, 'collection');
    } else if (row.type === 'person') {
      if (TALENT_PAGES_ENABLED && data.id != null) router.push(`/(app)/person/${data.id}` as Href);
    } else if (row.type === 'friend') {
      if (PUBLIC_PROFILES_ENABLED && data.username) router.push(`/(app)/u/${data.username}` as Href);
    } else if (row.type === 'catalog' && data.id != null) {
      router.push({ pathname: '/(app)/media/[id]', params: { id: String(data.id) } } as unknown as Href);
    }
  };

  const showCounts = typing && searched && chipCounts !== null;
  const railItems: Title[] = all ? trending.items : trending.items.slice(0, RAIL_COUNT);
  // "See all" lays the same cards out two across, and the tiles sit two across too.
  const half = Math.floor((width - spacing.lg * 2 - spacing.md) / 2);

  const card = (item: Title, cardWidth: number) => (
    <TrendingCard
      key={`${item.media_type}-${item.id}`}
      item={item}
      kind={KIND_NAMES[pickKind(item) as Kind]}
      width={cardWidth}
      saved={watchlist.isInList(item.id)}
      onOpen={() => openTitle(item)}
      // Movies and TV read-only on this free plan (core freeType.js screenReadOnly): no save, as on web (#2104).
      onToggleSave={screenReadOnly ? undefined : () => { void toggleSave(item); }}
      styles={styles}
      colors={colors}
    />
  );

  // The matches, filtered by the kind chip. Still loading is drawn only where
  // the block goes first, so nothing under the results appears and then goes away.
  const matchItems: Title[] = !matches ? NO_ROWS : kind === 'all' ? matches.items : matches.items.filter((item: Title) => pickKind(item) === kind);
  const waiting = !!matches && matches.loading && lead;
  const block = !matches || (!waiting && matchItems.length === 0) ? null : (
    <View style={styles.section} accessibilityLabel={S.matches}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{S.matches}</Text>
      {waiting ? (
        <View style={styles.skeletonRail} accessible accessibilityRole="progressbar" accessibilityLabel={S.loading}>
          {Array.from({ length: MATCH_COUNT }, (_, i) => <View key={i} style={[styles.cover, { width: CARD_W }]} />)}
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.bleed} contentContainerStyle={styles.rail}>
          {matchItems.map(item => (
            <TrendingCard
              key={`${item.media_type}-${item.id}`}
              item={item}
              kind={KIND_NAMES[pickKind(item) as Kind]}
              width={CARD_W}
              saved={watchlist.isInList(item.id)}
              onOpen={() => { fits.open(item); openTitle(item); }}
              onToggleSave={screenReadOnly ? undefined : () => { void toggleSave(item); }}
              styles={styles}
              colors={colors}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
    >
      {/* With results on screen the field leads, as in the frame. */}
      {typing ? null : <Text style={styles.heading} accessibilityRole="header">{titleForView('search')}</Text>}
      <SearchField value={query} onChangeText={setQuery} placeholder={S.placeholder} autoComplete="off" />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={styles.bleed}
        contentContainerStyle={styles.chips}
        accessibilityRole="radiogroup"
        accessibilityLabel={S.kindsLabel}
      >
        {CHIPS.map(id => {
          const on = kind === id;
          return (
            <TouchableOpacity
              key={id}
              style={[styles.chip, showCounts && styles.chipSmall, on && styles.chipOn]}
              activeOpacity={0.75}
              onPress={() => setKind(id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.chipText, showCounts && styles.chipTextSmall, on && styles.chipTextOn]} numberOfLines={1}>
                {showCounts && chipCounts && chipCounts[id] != null ? S.kindCount(CHIP_LABELS[id], chipCounts[id]) : CHIP_LABELS[id]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      {!typing && recent.items.length > 0 && (
        <View>
          <View style={[styles.sectionHead, styles.recentHead]}>
            <Text style={styles.chipText} accessibilityRole="header">{S.recent}</Text>
            <TouchableOpacity style={styles.seeAll} onPress={recent.clear} hitSlop={{ top: 8, bottom: 8, left: 12, right: 8 }} accessibilityRole="button" accessibilityLabel={S.clearRecentLabel}>
              <Text style={styles.seeAllText} numberOfLines={1}>{S.clearRecent}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView horizontal keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
            {recent.items.map(text => (
              <TouchableOpacity key={text} accessibilityRole="button" style={styles.chip} onPress={() => recent.open(text)}>
                <Text style={styles.chipText} numberOfLines={1}>{text}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {!typing ? (
        <>
          {!searchKindHasTrending(kind) ? (
            // Books and Games have no trending list: one line says how to find one.
            <Text style={styles.noteText}>{S.findPrompt[kind as 'book' | 'game']}</Text>
          ) : (
          <View style={styles.section}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle} accessibilityRole="header">{S.trending}</Text>
              {trending.items.length > RAIL_COUNT ? (
                <TouchableOpacity style={styles.seeAll} onPress={() => setAll(v => !v)} hitSlop={{ top: 8, bottom: 8, left: 12, right: 8 }} accessibilityRole="button" accessibilityState={{ expanded: all }}>
                  <Text style={styles.seeAllText} numberOfLines={1}>{all ? S.showLess : S.seeAll}</Text>
                  <Icon name="chevronRight" size={16} color={colors.textSecondary} />
                </TouchableOpacity>
              ) : null}
            </View>
            {trending.loading ? (
              <View style={styles.skeletonRail} accessible accessibilityRole="progressbar" accessibilityLabel={S.loading}>
                {[0, 1, 2].map(i => <View key={i} style={[styles.cover, { width: CARD_W }]} />)}
              </View>
            ) : trending.failed ? (
              <View style={styles.note}>
                <Text style={styles.noteText}>{S.trendingError}</Text>
                <TouchableOpacity onPress={trending.retry} hitSlop={12} accessibilityRole="button">
                  <Text style={styles.link} numberOfLines={1}>{S.retry}</Text>
                </TouchableOpacity>
              </View>
            ) : all ? (
              <View style={styles.grid}>{railItems.map(item => card(item, half))}</View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.bleed} contentContainerStyle={styles.rail}>
                {railItems.map(item => card(item, CARD_W))}
              </ScrollView>
            )}
          </View>
          )}

          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">{S.browse}</Text>
            <View style={styles.grid}>
              {BROWSE_KINDS.map(id => {
                const on = kind === id;
                return (
                  <TouchableOpacity
                    key={id}
                    style={[styles.tile, { width: half }, on && styles.tileOn]}
                    activeOpacity={0.75}
                    onPress={() => setKind(id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                  >
                    <Icon name={KIND_ICON[id]} size={22} color={colors.textSecondary} />
                    <Text style={styles.tileText} numberOfLines={1}>{CHIP_LABELS[id]}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </>
      ) : (
        <>
          {lead && block}
          {byNameLink ? (
            <TouchableOpacity
              style={[styles.seeAll, styles.byNameLink]}
              onPress={() => setByNameFor(view.byNameHidden ? typed : null)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityState={{ expanded: !view.byNameHidden }}
            >
              <Text style={[styles.seeAllText, styles.linkShrink]} numberOfLines={1}>{S.titlesNamed(typed)}</Text>
              <Icon name="chevronRight" size={16} color={colors.textSecondary} />
            </TouchableOpacity>
          ) : null}
          {view.byNameHidden || (answered && shown.length === 0) ? null : shown.length > 0 ? (
            <View style={styles.list} accessibilityLabel={S.results}>
              {lead ? <Text style={styles.sectionTitle} accessibilityRole="header">{S.byName}</Text> : null}
              {shown.map(row => (
                <ResultRow
                  key={row.key}
                  row={row}
                  text={textFor(row)}
                  busy={busyKey === row.key}
                  onOpen={() => (row.type === 'title' ? openTitle(row.item) : openOther(row))}
                  onToggleSave={screenReadOnly ? undefined : () => { void toggleSave(row.item, row.key); }}
                  styles={styles}
                  colors={colors}
                />
              ))}
            </View>
          ) : loading || !searched ? (
            <Text style={styles.noteText} accessibilityLiveRegion="polite">{S.loading}</Text>
          ) : (
            <View style={styles.empty} accessibilityLiveRegion="polite">
              <Text style={styles.emptyTitle}>{(counts.all ?? 0) > 0 ? S.noneOfKind : S.noResults}</Text>
              {counts.all === 0 ? <Text style={styles.emptyBody}>{S.noResultsBody}</Text> : null}
            </View>
          )}
          {!lead && block}
        </>
      )}
    </ScrollView>
  );
}

function TrendingCard({ item, kind, width, saved, onOpen, onToggleSave, styles, colors }: {
  item: Title; kind: string; width: number; saved: boolean; onOpen: () => void; onToggleSave?: () => void; styles: Styles; colors: Palette;
}) {
  const art = useUserArtwork();
  const img = posterUrl(art.path(item.media_type, item.id, 'poster') || item.poster_path, 'w342');
  const year = String(item.release_date || item.first_air_date || '').slice(0, 4);
  return (
    <View style={{ width }}>
      <View>
        <TouchableOpacity activeOpacity={0.85} onPress={onOpen} accessibilityRole="button" accessibilityLabel={S.open(item.title)}>
          <View style={[styles.cover, { width }]}>
            {/* A real poster carries its own title; only a bare cover prints one. */}
            {img
              ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              : <Text style={styles.coverTitle} numberOfLines={3}>{item.title}</Text>}
            {/* No kind label on the artwork (Savannah, 27 Dec 2026): the line under the title says it. */}
          </View>
        </TouchableOpacity>
        {onToggleSave ? (
          <TouchableOpacity
            style={[styles.cardSave, saved && styles.cardSaveOn]}
            onPress={onToggleSave}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityState={{ selected: saved }}
            accessibilityLabel={saved ? S.unsave(item.title) : S.save(item.title)}
          >
            <Icon name="bookmark" size={16} color={saved ? colors.onAccentFill : colors.imageTextPrimary} filled={saved} />
          </TouchableOpacity>
        ) : null}
      </View>
      <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
      <Text style={styles.cardMeta} numberOfLines={1}>{S.cardMeta(year, kind)}</Text>
    </View>
  );
}

function ResultRow({ row, text, busy, onOpen, onToggleSave, styles, colors }: {
  row: SearchRow; text: RowText; busy: boolean; onOpen: () => void; onToggleSave?: () => void; styles: Styles; colors: Palette;
}) {
  const isTitle = row.type === 'title';
  // At the accessibility text sizes the status button moves under the title, so
  // the title keeps the row's width instead of being squeezed to nothing.
  const large = useAccessibilityTextSize();
  const under = large && styles.statusUnder;
  return (
    <View style={[styles.row, large && styles.rowStacked]}>
      <TouchableOpacity
        style={[styles.rowMain, large && styles.rowMainStacked]}
        activeOpacity={0.7}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={isTitle ? S.open(text.title) : `${text.title}, ${text.kind}`}
      >
        <View style={[styles.thumb, text.round && styles.thumbRound]}>
          {text.image
            ? <Image source={{ uri: text.image }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            : <Text style={styles.thumbInitial}>{(text.title || '?').charAt(0).toUpperCase()}</Text>}
        </View>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={large ? 3 : 1}>{text.title}</Text>
          <View style={[styles.rowMeta, large && styles.rowMetaWraps]}>
            {/* No kind chip (Savannah, 27 Dec 2026): the kind is plain text in the line under the title. */}
            {text.kind || text.meta ? <Text style={styles.rowMetaText} numberOfLines={large ? undefined : 1}>{[text.kind, text.meta].filter(Boolean).join(' · ')}</Text> : null}
          </View>
        </View>
      </TouchableOpacity>
      {!isTitle ? null : row.status === 'watched' ? (
        <View style={[styles.status, styles.statusWatched, under]}>
          <Icon name="check" size={14} color={colors.accentSecondary} />
          <Text style={[styles.statusText, styles.statusWatchedText]} numberOfLines={1}>{S.watched}</Text>
        </View>
      ) : row.status === 'watching' ? (
        <View style={[styles.status, styles.statusWatching, under]}>
          <Icon name="play" size={12} color={colors.accentText} filled />
          <Text style={[styles.statusText, styles.statusWatchingText]} numberOfLines={1}>{S.watching}</Text>
        </View>
      ) : !onToggleSave ? null : (
        <TouchableOpacity
          style={[styles.status, styles.statusWant, busy && styles.off, under]}
          activeOpacity={0.75}
          onPress={onToggleSave}
          disabled={busy}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          accessibilityRole="button"
          accessibilityState={{ selected: row.status === 'want', disabled: busy }}
          accessibilityLabel={row.status === 'want' ? S.unsave(text.title) : S.save(text.title)}
        >
          {/* No bookmark on a Want to watch button; a tick once it is saved (Savannah, 26 Dec 2026). */}
          {row.status === 'want' ? <Icon name="check" size={14} color={colors.textPrimary} strokeWidth={2.25} /> : null}
          <Text style={styles.statusText} numberOfLines={1}>{S.want}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: spacing.lg, gap: 20 },
  heading: { fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.64, color: colors.textPrimary },
  // A sideways row runs to the screen's edges; its first item lines up with the page.
  bleed: { flexGrow: 0, marginHorizontal: -spacing.lg },

  // ── Kind chips ──
  chips: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg },
  chip: { minHeight: 32, justifyContent: 'center', paddingVertical: 4, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill },
  chipSmall: { minHeight: 30, paddingHorizontal: spacing.md },
  chipOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  chipTextSmall: { fontSize: fontSize.sm },
  chipTextOn: { color: colors.bg },

  // ── Sections ──
  section: { gap: spacing.lg },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.lg },
  recentHead: { paddingHorizontal: spacing.lg },
  sectionTitle: { flexShrink: 1, fontFamily: fontFamily.displaySemi, fontSize: 22, lineHeight: 28, letterSpacing: -0.44, color: colors.textPrimary },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
  seeAllText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },

  // ── Trending now ──
  rail: { paddingHorizontal: spacing.lg, gap: spacing.md },
  skeletonRail: { flexDirection: 'row', gap: spacing.md, overflow: 'hidden' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.lg },
  cover: { aspectRatio: 2 / 3, borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  coverTitle: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.md, fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, color: colors.textPrimary },
  cardSave: { position: 'absolute', top: spacing.sm, right: spacing.sm, width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.imageScrim },
  cardSaveOn: { backgroundColor: colors.accentFill },
  cardTitle: { marginTop: spacing.sm, fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  cardMeta: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },

  // ── Browse by media ──
  tile: { minHeight: 84, alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md, padding: spacing.lg, borderWidth: 1, borderColor: 'transparent', borderRadius: radii.md, backgroundColor: colors.surfaceRaised },
  tileOn: { borderColor: colors.accent },
  tileText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },

  // ── Results ──
  list: { gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowStacked: { flexWrap: 'wrap' },
  rowMainStacked: { flexBasis: '100%' },
  rowMetaWraps: { flexWrap: 'wrap' },
  thumb: { width: 48, height: 72, borderRadius: radii.badge, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSunken },
  thumbRound: { height: 48, borderRadius: 24 },
  thumbInitial: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.textSecondary },
  rowText: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowMetaText: { flexShrink: 1, fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28, paddingVertical: 4, paddingHorizontal: 10, borderRadius: radii.pill },
  // Lines the moved button up with the title: the thumbnail's width plus the gap.
  statusUnder: { marginLeft: 48 + spacing.md, flexShrink: 1 },
  statusText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  statusWant: { backgroundColor: colors.surfaceRaised },
  statusWatching: { backgroundColor: colors.accentDim },
  statusWatchingText: { color: colors.accentText },
  statusWatched: { backgroundColor: colors.accentSecondaryDim },
  statusWatchedText: { color: colors.accentSecondary },
  off: { opacity: 0.6 },

  note: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  noteText: { flexShrink: 1, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  linkShrink: { flexShrink: 1 },
  byNameLink: { alignSelf: 'flex-start', maxWidth: '100%' },
  link: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.accentText },
  empty: { alignItems: 'center', gap: 4, paddingVertical: 48 },
  emptyTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary, textAlign: 'center' },
  emptyBody: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },
});
