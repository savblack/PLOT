/**
 * Library (Figma "Proposal / Library + Profile · Option 1"; Stage B). Shown by
 * app/(app)/my-lists.tsx in place of the current Library while
 * STAGE_B_ENABLED is on. The shelves, the kind chips, the search, the filters,
 * the sort and the counts are @plot/core/libraryStageB.js and the wording is
 * copy/libraryStageB.js. The lists themselves come from the hooks the current
 * screen uses (useAppData), unchanged.
 *
 * One page in the style of Home: your picture (it opens your profile), Sort
 * and filter, New list and Search at the top; the kind chips; the show to pick
 * up; then a row of covers per shelf (In progress, Want, Finished, Lists).
 * The chips, the search box and the filters apply to every row at once, and
 * while a filter is on the button carries how many and a line under the chips
 * says what is on. A row's arrow opens that shelf whole, as a grid or as rows,
 * and a list opens here too, because the phone has no page per list.
 *
 * Favorites and Insights have a row each in the mockup. Both are behind their
 * own switches in @plot/core/features.js (FAVOURITES_ENABLED,
 * INSIGHTS_ENABLED) and appear here when those are on. The Insights card names
 * the watching type the Insights page last worked out (insightsTypeKey).
 *
 * "Only on my services" looks each title up live, a batch at a time
 * (@plot/core/useLibraryAvailability.js): where a title streams is not kept
 * with it. While it is on, Finished is empty and a line under the chips says
 * how far the lookup has got. Renaming, sharing and deleting a list are not on
 * this screen yet.
 *
 * Pinned shelves (Premium, as on web): an open list, or Want to Watch opened
 * whole, has a "more" button in its header, and a list's card a long press,
 * that offer Pin to Home or Unpin from Home in the system action sheet. The
 * pin is saved in the same Home layout web reads (@plot/core/useHomeLayout.js).
 * A Free viewer is offered the paywall instead, only where the storefront
 * allows a link to buy; elsewhere the button is not drawn.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { HISTORY_STAGE_B } from '@plot/core/copy/historyStageB.js';
import { SMART_LIST_STAGE_B } from '@plot/core/copy/smartListStageB.js';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  libraryFavorites, libraryFilterCount, libraryFiltersAppliedProps, libraryGenres, libraryItem, libraryKinds, libraryListCard, libraryPage, libraryPrefsKey,
  libraryServiceCandidates, libraryShelvesWithMedia, sameLibraryFilters,
  parseLibraryPrefs, LIBRARY_DECADES, LIBRARY_RATINGS, LIBRARY_SORTS, LIBRARY_VIEWS, NO_LIBRARY_FILTERS,
  type LibraryDecade, type LibraryEntry, type LibraryFilters, type LibraryItem, type LibraryKind, type LibraryMediaItem, type LibraryRating, type LibrarySort,
  type LibraryViewMode,
} from '@plot/core/libraryStageB.js';
import { useMediaLibrary } from '@plot/core/useMediaLibrary.js';
import { coverThumbUrl } from '@plot/core/mediaCatalog.js';
import { useContinueWatching } from '@plot/core/useHomeShelves.js';
import { useLibraryAvailability } from '@plot/core/useLibraryAvailability.js';
import { useGenres } from '@plot/core/useGenres.js';
import { pickerProviderIds } from '@plot/core/tonightPicker.js';
import { DEFAULT_REGION } from '@plot/core/regions.js';
import { insightsTypeKey } from '@plot/core/insights.js';
import { FAVOURITES_ENABLED, INSIGHTS_ENABLED, MEDIA_CATALOG_ENABLED } from '@plot/core/features.js';
import { buildTitleShareUrl } from '@plot/core/sharing.js';
import { SHARING } from '@plot/core/copy/sharing.js';
import { titleCount } from '@plot/core/listCollections.js';
import { canCreateCustomList } from '@plot/core/premium.js';
import { MAX_HOME_PINS, WATCHLIST_PIN_ID, canPinMore, homePinKey } from '@plot/core/homeLayout.js';
import { useHomeLayout } from '@plot/core/useHomeLayout.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { CUSTOM_LOOKS_ENABLED } from '@plot/core/features.js';
import { DISCOVER_VIEW } from '@plot/core/copy/discoverView.js';
import { customListCreationError, isCustomListLimitError } from '@plot/core/customListCreation.js';
import { LIBRARY_STAGE_B } from '@plot/core/copy/libraryStageB.js';
import { canTrack } from '@plot/core/freeType.js';
import { COMMON } from '@plot/core/copy/common.js';
import { MEDIA } from '@plot/core/copy/media.js';
import { MEDIA_PANEL } from '@plot/core/copy/mediaPanel.js';
import { SMART_LISTS } from '@plot/core/copy/smartLists.js';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { PREMIUM_SETTINGS_PATH } from '../../lib/premium';
import { readStorage, writeStorage } from '../../lib/storage';
import { shareLink } from '../../lib/share';
import { favoriteWords } from '../../lib/spelling';
import { posterUrl, Palette, fontFamily, fontSize, palettes, radii, spacing } from '../../lib/tokens';
import { track, EVENTS } from '../../lib/analytics';
import { chooseAction } from '../../lib/actionSheet';
import { useLinkOutAllowed } from '../../lib/useLinkOutAllowed';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import BottomSheet from '../BottomSheet';
import Button, { TextLink } from '../Button';
import Icon from '../Icon';
import { IconChevronLeft } from '../icons';
import SearchField from '../SearchField';
import { TextInput } from '../TextInput';
import { fetchContinueWatchingTv } from '../people/HomeShelves';
import { ImageCard, NewsShelf, PosterShelf, type ShelfTile } from './HomeSections';
import { useNewsTiles } from './newsTiles';
import { NEWS } from '@plot/core/copy/news.js';
import UpgradeSheet from '../UpgradeSheet';

const L = LIBRARY_STAGE_B;
type Empty = { title: string; body: string; action?: string };
// Books and Games chips join once the catalog is on, as on web (#2099).
const KINDS = libraryKinds({ mediaCatalog: MEDIA_CATALOG_ENABLED }) as LibraryKind[];
const CHIP_LABELS: Record<LibraryKind, string> = L.kinds;
const KIND_NAMES: Record<LibraryEntry['kind'], string> = L.kindNames;
/** A book, audiobook, game, anime or manga saved from the catalog, not a TMDB title. */
const isCatalog = (item: LibraryEntry): item is LibraryMediaItem => 'mediaItemId' in item && Boolean(item.mediaItemId);
const PG = L.page;
type Shelf = 'watching' | 'want' | 'watched';
const SHELVES: Shelf[] = ['watching', 'want', 'watched'];
const SHELF_LABELS: Record<Shelf, string> = PG.shelves;
const SHELF_SUBS: Record<Shelf | 'lists', (n: number) => string> = PG.subs;
const DECADES: LibraryDecade[] = ['any', ...LIBRARY_DECADES];
const RATINGS: LibraryRating[] = ['any', ...LIBRARY_RATINGS];
const DECADE_LABELS: Record<LibraryDecade, string> = PG.decades;
const RATING_LABELS: Record<LibraryRating, string> = PG.ratings;
// How many covers a row shows before its arrow.
const ROW_LIMIT = 12;
const LIST_W = 220;
const VIEW_LABELS: Record<LibraryViewMode, string> = L.views;
const SORT_LABELS: Record<LibrarySort, string> = L.sorts;
const EMPTY: Record<'want' | 'watching' | 'watched' | 'lists' | 'kind', Empty> = L.empty;
const COLUMNS = 3;
// The ink colour behind a button on artwork, in both themes.
const ON_ART = palettes.light.imageChip;
const NO_ROWS: never[] = [];
type Genre = { id: number; name: string };
const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

type Styles = ReturnType<typeof makeStyles>;
type Prefs = { view: LibraryViewMode; sort: LibrarySort };
type ListRow = { id: string | number; name?: string; items?: unknown[] };
type ListCardData = { id: string; name: string; count: number; covers: string[] };
/** The page of rows, one shelf whole, or every list. */
type Showing = 'page' | Shelf | 'lists';
type ContinueItem = { tmdbId: number; title: string; posterPath: string | null; season: number; episode: number; progress: number };

/**
 * `embedded`: shown inside the profile tab (YouStageB), which draws your
 * picture, your name and the Library / Activity / Insights switch above it.
 * `onSubView` tells that shell when a shelf or a list is open, so it steps aside.
 */
export default function LibraryStageB({ embedded = false, onSubView }: { embedded?: boolean; onSubView?: (open: boolean) => void } = {}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { open: openPanel } = useMediaPanel();
  const { userId, user, watchlist, watching, history, favorites, customLists, profile, screenReadOnly, planAccess, refreshProfile, premiumExtras } = useAppData();
  // The kinds their free plan has made read-only get a quiet tag on their chip.
  const readOnlyKinds = KINDS.filter(id => id !== 'all' && !canTrack(planAccess, id));
  const [kind, setKind] = useState<LibraryKind>('all');
  const [view, setView] = useState<Showing>('page');
  const [openListId, setOpenListId] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<LibraryFilters>(NO_LIBRARY_FILTERS);

  // Grid / List and the sort are remembered on this device, as on web.
  const [prefs, setPrefs] = useState<Prefs>(() => parseLibraryPrefs(null));
  useEffect(() => {
    if (!userId) return;
    let active = true;
    readStorage(libraryPrefsKey(userId)).then(stored => { if (active) setPrefs(parseLibraryPrefs(stored)); });
    return () => { active = false; };
  }, [userId]);
  const savePrefs = (change: Partial<Prefs>) => {
    const next = { ...prefs, ...change };
    setPrefs(next);
    if (userId) void writeStorage(libraryPrefsKey(userId), JSON.stringify(next));
  };

  // What is saved from the catalog (books, audiobooks, games, anime, manga)
  // sits on the same shelves as movies and TV, the shared rule web uses
  // (libraryShelvesWithMedia). It is read again each time the tab comes back
  // into view, so a status changed on a book's own page shows on return.
  // Shared with Home's read (useMediaLibrary userId).
  const media = useMediaLibrary({ enabled: MEDIA_CATALOG_ENABLED, signedIn: Boolean(userId), userId });
  const reloadMedia = media.reload;
  useFocusEffect(useCallback(() => { reloadMedia(); }, [reloadMedia]));
  const shelves = useMemo(
    () => libraryShelvesWithMedia({ watchlist: watchlist.items || NO_ROWS, watching: watching.items || NO_ROWS, history: history.entries || NO_ROWS, media: media.rows }),
    [watchlist.items, watching.items, history.entries, media.rows],
  );
  // "Only on my services": each title in Watching and Want is looked up live, a batch at a time.
  const providerIds: number[] = useMemo(() => pickerProviderIds(profile?.streaming_providers), [profile?.streaming_providers]);
  const candidates: LibraryItem[] = useMemo(
    () => libraryServiceCandidates(shelves, { kind, query, filters, sort: prefs.sort }),
    [shelves, kind, query, filters, prefs.sort],
  );
  const services = useLibraryAvailability({
    enabled: filters.services, items: candidates, region: profile?.region || DEFAULT_REGION, providerIds,
  });
  // Every shelf after the chip, the search box, the filters and the sort.
  const page = useMemo(
    () => libraryPage(shelves, { kind, query, filters, sort: prefs.sort, available: services.available }),
    [shelves, kind, query, filters, prefs.sort, services.available],
  );
  // The Genre filter offers only genres a title here carries.
  const { genres } = useGenres();
  const genreOptions: Genre[] = useMemo(() => libraryGenres(shelves, kind, genres as Genre[]), [shelves, kind, genres]);
  const genreLabels: Record<string, string> = useMemo(
    () => Object.fromEntries([['any', PG.anyGenre], ...genreOptions.map(g => [String(g.id), g.name])]),
    [genreOptions],
  );
  // While "only on my services" still has titles to look up, the count is not settled.
  const settling = filters.services && (services.checking || services.hasMore);
  // A genre is dropped when the kind picked has no title in it: its chip would be gone from the panel.
  const chooseKind = (id: LibraryKind) => {
    setKind(id);
    if (filters.genre !== 'any' && !libraryGenres(shelves, id, genres as Genre[]).some(g => g.id === filters.genre)) {
      setFilters({ ...filters, genre: 'any' });
    }
  };
  const filterCount = libraryFilterCount(filters);
  const narrowed = filterCount > 0 || query.trim() !== '';
  // Smart lists find their own titles and live on their own screens; these are the lists a person fills.
  const ownLists: ListRow[] = customLists.lists || NO_ROWS;
  const lists: ListCardData[] = useMemo(() => ownLists.map(libraryListCard), [ownLists]);

  const openList = openListId ? ownLists.find(list => String(list.id) === openListId) ?? null : null;
  // A list's titles, shaped like a shelf's so they draw the same way. A list is shown in its own order, whole.
  const listItems: LibraryItem[] = useMemo(() => {
    if (!openList) return NO_ROWS;
    const seen = new Set<string>();
    return (openList.items || NO_ROWS).flatMap(row => {
      const item = libraryItem(row);
      if (!item || seen.has(item.key)) return [];
      seen.add(item.key);
      return [item];
    });
  }, [openList]);
  const shelfView: Shelf | null = view === 'page' || view === 'lists' ? null : view;
  const items: LibraryEntry[] = openList ? listItems : shelfView ? page[shelfView] : NO_ROWS;

  // ── Pin to Home (Premium) ──
  const homeLayout = useHomeLayout({ userId, saved: profile?.home_layout, onPersisted: refreshProfile });
  // A Premium extra: members and the 14 days (core freeType.js premiumExtrasOn).
  const premium = premiumExtras === true;
  const canUpgrade = useLinkOutAllowed(CUSTOM_LOOKS_ENABLED && !premium && !!userId);
  const [pinUpgrade, setPinUpgrade] = useState(false);
  const pinOffered = CUSTOM_LOOKS_ENABLED && !!userId && (premium || canUpgrade);
  const pinMenu = async (pin: { kind: 'watchlist' | 'list'; id: string }, name: string) => {
    const pinned = homeLayout.layout.pins.some((p: { kind: string; id: string }) => homePinKey(p) === homePinKey(pin));
    const picked = await chooseAction({
      title: name,
      options: [pinned ? { label: DISCOVER_VIEW.customize.unpinFromHome, destructive: true } : { label: DISCOVER_VIEW.customize.pinToHome }],
    });
    if (picked !== 0) return;
    if (pinned) { homeLayout.unpin(pin); return; }
    if (!premium) { setPinUpgrade(true); return; }
    if (!canPinMore(homeLayout.layout)) { Alert.alert(DISCOVER_VIEW.customize.pinToHome, DISCOVER_VIEW.customize.pinLimit(MAX_HOME_PINS)); return; }
    homeLayout.pin(pin);
  };
  const headerPin: { pin: { kind: 'watchlist' | 'list'; id: string }; name: string } | null = !pinOffered ? null
    : openList ? { pin: { kind: 'list', id: String(openList.id) }, name: openList.name || '' }
      : shelfView === 'want' ? { pin: { kind: 'watchlist', id: WATCHLIST_PIN_ID }, name: SHELF_LABELS.want }
        : null;
  const listLongPress = (card: ListCardData) => (pinOffered ? () => { void pinMenu({ kind: 'list', id: String(card.id) }, card.name); } : undefined);

  // The show to pick up: the newest one with an episode out and unwatched.
  const { items: continueItems } = useContinueWatching(watching.items ?? NO_ROWS, fetchContinueWatchingTv) as { items: ContinueItem[] };
  const pickUp = !narrowed && (kind === 'all' || kind === 'tv') ? continueItems[0] ?? null : null;

  const { toTile, readingList } = useNewsTiles({ userId, openTitle: (id, mediaType) => openPanel(id, mediaType, { enter: 'right' }) });

  const favoriteItems: LibraryItem[] = useMemo(() => {
    if (!FAVOURITES_ENABLED) return NO_ROWS;
    return libraryFavorites(favorites?.favorites, { kind, query, filters, sort: prefs.sort }) as LibraryItem[];
  }, [favorites?.favorites, kind, query, filters, prefs.sort]);

  // The watching type the Insights page last worked out, for the Insights card.
  // Read each time the tab comes back into view: the Library stays mounted under the Insights page.
  const [typeName, setTypeName] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    if (!INSIGHTS_ENABLED || !userId) return;
    let active = true;
    readStorage(insightsTypeKey(userId)).then(stored => { if (active) setTypeName(stored || null); });
    return () => { active = false; };
  }, [userId]));

  // Free accounts have a cap on lists; the database is the authority and this is the friendlier notice.
  const [creating, setCreating] = useState(false);
  const [capNotice, setCapNotice] = useState(false);
  const [sheet, setSheet] = useState(false);
  const hitCap = () => { track(EVENTS.PREMIUM_GATE_HIT, { feature: 'custom_lists' }); setCreating(false); setCapNotice(true); };
  const ownedCount = typeof customLists.ownedCount === 'number' ? customLists.ownedCount : ownLists.length;
  const requestCreate = () => {
    if (!canCreateCustomList(ownedCount, premiumExtras)) { hitCap(); return; }
    setCreating(true);
  };
  const create = async (name: string) => {
    const created = await customLists.createList(name);
    if (created) { setOpenListId(null); setView('lists'); }
    return created;
  };

  // One event when the panel closes with a filter on; closing it as it was opened is not one.
  const filtersAtOpen = useRef<LibraryFilters>(NO_LIBRARY_FILTERS);
  const openSheet = () => { filtersAtOpen.current = filters; setSheet(true); };
  const closeSheet = () => {
    setSheet(false);
    if (sameLibraryFilters(filters, filtersAtOpen.current)) return;
    const props = libraryFiltersAppliedProps({ filters, sort: prefs.sort, kind, matches: settling ? null : page.total });
    if (props) track(EVENTS.LIBRARY_FILTERS_APPLIED, props);
  };
  const clearAll = () => { setFilters(NO_LIBRARY_FILTERS); setQuery(''); };
  const searchRef = useRef<TextInput>(null);
  const toggleSearch = () => {
    if (searching) { setSearching(false); setQuery(''); } else setSearching(true);
  };

  const loading = !!watchlist.loading || !!watching.loading || !!history.loading || !!customLists.loading;
  const canUnsave = shelfView === 'want' && !openList && !screenReadOnly;
  const unsave = (item: LibraryItem) => {
    void watchlist.toggle({ id: item.tmdbId, media_type: item.mediaType, title: item.title, poster_path: item.posterPath }, { source: 'library' });
  };
  // A book, game, anime or manga has no TMDB id: it opens its own page.
  const open = (item: LibraryEntry) => {
    if (isCatalog(item)) router.push({ pathname: '/(app)/media/[id]', params: { id: item.mediaItemId } } as unknown as Href);
    else openPanel(item.tmdbId, item.mediaType);
  };
  // Only a movie or show has the bookmark here; a catalog title is changed on its own page.
  const unsaveFor = (item: LibraryEntry) => (canUnsave && !isCatalog(item) ? () => unsave(item) : null);
  const tiles = (rows: LibraryEntry[]): ShelfTile[] => rows.slice(0, ROW_LIMIT).map(item => ({
    key: item.key,
    title: item.title,
    posterPath: item.posterPath,
    artUri: isCatalog(item) ? item.coverUrl : undefined,
    label: KIND_NAMES[item.kind],
    caption: PG.caption(KIND_NAMES[item.kind], item.year),
    onOpen: () => open(item),
    artworkOf: isCatalog(item) ? undefined : { id: item.tmdbId, mediaType: item.mediaType },
  }));

  const cardWidth = Math.floor((width - spacing.lg * 2 - spacing.md * (COLUMNS - 1)) / COLUMNS);
  const listCardWidth = Math.floor((width - spacing.lg * 2 - spacing.md) / 2);
  const initial = (profile?.first_name || profile?.username || user?.email || '?').charAt(0).toUpperCase();
  const filterNames = PG.filterNames(filters, id => genreLabels[String(id)]);
  const insightsArt = posterUrl(shelves.watched[0]?.posterPath, 'w780');
  const nothingSaved = !narrowed && kind === 'all' && page.total === 0 && lists.length === 0 && readingList.length === 0;
  const back = () => { if (openList) setOpenListId(null); else setView('page'); };
  const onPage = view === 'page' && !openList;
  useEffect(() => { onSubView?.(!onPage); }, [onPage, onSubView]);

  // How far "only on my services" has got, while there is more to look up.
  const servicesLine = settling ? (
    <View style={styles.filtersLine} accessibilityLiveRegion="polite">
      <Text style={styles.filtersText} numberOfLines={1}>
        {services.checking ? PG.checking : PG.checked(services.checked, services.total)}
      </Text>
      {services.hasMore ? <TextLink label={PG.checkMore} onPress={services.more} quiet /> : null}
    </View>
  ) : null;

  const tools = (
    <View style={styles.tools}>
      <TouchableOpacity
        style={styles.tool}
        onPress={openSheet}
        accessibilityRole="button"
        accessibilityLabel={filterCount > 0 ? PG.filtersOn(filterCount) : PG.sortAndFilter}
      >
        <Icon name="sort" size={20} color={colors.textPrimary} />
        {filterCount > 0 ? (
          <View style={styles.toolBadge} pointerEvents="none">
            <Text style={styles.toolBadgeText}>{filterCount}</Text>
          </View>
        ) : null}
      </TouchableOpacity>
      {screenReadOnly ? null : (
        <TouchableOpacity style={styles.tool} onPress={requestCreate} accessibilityRole="button" accessibilityLabel={L.newList}>
          <Icon name="plus" size={20} color={colors.textPrimary} />
        </TouchableOpacity>
      )}
      <TouchableOpacity
        style={styles.tool}
        onPress={toggleSearch}
        accessibilityRole="button"
        accessibilityLabel={PG.search}
        accessibilityState={{ expanded: searching }}
      >
        <Icon name={searching ? 'close' : 'search'} size={20} color={colors.textPrimary} />
      </TouchableOpacity>
    </View>
  );
  const chips = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={embedded ? styles.bleedStart : styles.bleed}
      contentContainerStyle={embedded ? styles.chipsEmbedded : styles.chips}
      accessibilityRole="radiogroup"
      accessibilityLabel={L.kindsLabel}
    >
      {KINDS.map(id => {
        const on = kind === id;
        return (
          <TouchableOpacity
            key={id}
            style={[styles.chip, on && styles.chipOn]}
            activeOpacity={0.75}
            onPress={() => chooseKind(id)}
            hitSlop={{ top: 7, bottom: 7 }}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
              {CHIP_LABELS[id]}
              {readOnlyKinds.includes(id) ? <Text style={styles.chipTag}>{`  ${L.readOnlyTag}`}</Text> : null}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );

  return (
    <>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.page, { paddingTop: (embedded && onPage ? 0 : insets.top) + spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {onPage ? (
          <View style={styles.top}>
            {/* Inside the profile tab your picture is already above this, so the
                tools sit at the end of the chips row, not on a row alone (Savannah, 27 Dec 2026). */}
            {embedded ? null : (
            <View style={styles.head}>
              {(
                <TouchableOpacity
                  style={styles.avatar}
                  activeOpacity={0.8}
                  onPress={() => router.push('/(app)/profile' as Href)}
                  hitSlop={HIT}
                  accessibilityRole="button"
                  accessibilityLabel={PG.openProfile}
                >
                  {profile?.avatar_url
                    ? <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
                    : <Text style={styles.avatarInitial}>{initial}</Text>}
                </TouchableOpacity>
              )}
              {tools}
            </View>
            )}
            {embedded ? null : <Text style={styles.heading} numberOfLines={1} accessibilityRole="header">{PG.heading}</Text>}
            {searching ? (
              <SearchField
                value={query}
                onChangeText={setQuery}
                inputRef={searchRef}
                placeholder={PG.search}
                accessibilityLabel={PG.search}
                autoFocus
                autoCorrect={false}
                returnKeyType="search"
              />
            ) : null}
            {embedded ? (
              <View style={styles.chipsRow}>
                <View style={styles.chipsFill}>{chips}</View>
                {tools}
              </View>
            ) : chips}
            {narrowed ? (
              <View style={styles.filtersLine} accessibilityLiveRegion="polite">
                <Text style={styles.filtersText} numberOfLines={1}>{PG.filtersLine(page.total, filterNames)}</Text>
                <TextLink label={PG.clear} onPress={clearAll} quiet />
              </View>
            ) : null}
            {servicesLine}
          </View>
        ) : (
          <View style={styles.top}>
            <View style={styles.head}>
              <TouchableOpacity style={styles.back} onPress={back} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={COMMON.back}>
                <IconChevronLeft size={24} color={colors.textPrimary} />
              </TouchableOpacity>
              <Text style={[styles.heading, styles.headingIn]} numberOfLines={1} accessibilityRole="header">
                {openList ? openList.name || '' : shelfView ? SHELF_LABELS[shelfView] : L.tabs.lists}
              </Text>
              {headerPin ? (
                <TouchableOpacity
                  style={styles.tool}
                  onPress={() => { void pinMenu(headerPin.pin, headerPin.name); }}
                  accessibilityRole="button"
                  accessibilityLabel={DISCOVER_VIEW.customize.listActions(headerPin.name)}
                >
                  <Icon name="more" size={20} color={colors.textPrimary} />
                </TouchableOpacity>
              ) : null}
            </View>
            {shelfView && !openList ? chips : null}
            {shelfView && !openList ? servicesLine : null}
          </View>
        )}

        {loading ? (
          <View style={styles.grid} accessible accessibilityRole="progressbar" accessibilityLabel={L.loading}>
            {Array.from({ length: 6 }, (_, i) => <View key={i} style={[styles.cover, { width: cardWidth }]} />)}
          </View>
        ) : onPage ? (
          nothingSaved ? (
            <EmptyNote empty={EMPTY.want} onAction={() => router.push('/(app)/search' as Href)} styles={styles} />
          ) : (
            <>
              {pickUp ? (
                <ImageCard
                  badge={PG.pickUp}
                  artPath={pickUp.posterPath}
                  kind={`${KIND_NAMES.tv} · ${PG.episode(pickUp.season, pickUp.episode)}`}
                  title={pickUp.title}
                  line={PG.percentWatched(Math.round(Math.max(0, Math.min(1, pickUp.progress)) * 100))}
                  progress={pickUp.progress}
                  onOpen={() => openPanel(pickUp.tmdbId, 'tv')}
                  openLabel={L.open(pickUp.title)}
                  actions={[
                    { icon: 'more', label: PG.details, spoken: L.open(pickUp.title), onPress: () => openPanel(pickUp.tmdbId, 'tv') },
                    {
                      icon: 'upload', label: PG.share, spoken: PG.share,
                      onPress: () => {
                        void shareLink({
                          url: buildTitleShareUrl({ tmdbId: pickUp.tmdbId, mediaType: 'tv', source: 'library' }),
                          title: pickUp.title,
                          text: SHARING.titleText(pickUp.title),
                          event: EVENTS.TITLE_SHARED,
                          eventProps: { tmdb_id: pickUp.tmdbId, media_type: 'tv', source: 'library' },
                        });
                      },
                    },
                  ]}
                />
              ) : null}

              {page.total === 0 && !settling ? (
                narrowed
                  ? <EmptyNote empty={PG.noMatches} styles={styles} />
                  : kind === 'all'
                    ? <EmptyNote empty={EMPTY.want} onAction={() => router.push('/(app)/search' as Href)} styles={styles} />
                    : <EmptyNote empty={EMPTY.kind} styles={styles} />
              ) : null}

              {SHELVES.map(id => (
                <PosterShelf
                  key={id}
                  title={SHELF_LABELS[id]}
                  sub={SHELF_SUBS[id](page[id].length)}
                  tiles={tiles(page[id])}
                  onSeeAll={() => setView(id)}
                  seeAllLabel={PG.seeAll(SHELF_LABELS[id])}
                />
              ))}

              {/* Inside the profile tab Insights is its own view, one tap away. */}
              {INSIGHTS_ENABLED && !embedded && shelves.watched.length > 0 && !narrowed ? (
                <View style={styles.section}>
                  <SectionHead title={PG.insights.title} sub={PG.insights.sub} onOpen={() => router.push('/(app)/insights' as Href)} openLabel={PG.insights.open} styles={styles} colors={colors} />
                  <TouchableOpacity style={styles.insights} activeOpacity={0.9} onPress={() => router.push('/(app)/insights' as Href)} accessibilityRole="button" accessibilityLabel={PG.insights.open}>
                    {/* Artwork from the title finished last, under a scrim so the words read. */}
                    {insightsArt ? <Image source={{ uri: insightsArt }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
                    <View style={[StyleSheet.absoluteFill, styles.insightsScrim]} pointerEvents="none" />
                    <View style={styles.insightsBadge}><Text style={styles.insightsBadgeText} numberOfLines={1}>{PG.insights.title.toUpperCase()}</Text></View>
                    <View style={styles.insightsWords}>
                      <Text style={styles.insightsLabel} numberOfLines={1}>{PG.insights.typeLabel.toUpperCase()}</Text>
                      <Text style={styles.insightsName} numberOfLines={2}>{typeName ?? PG.insights.typeUnknown}</Text>
                    </View>
                    <View style={styles.insightsTiles}>
                      {([['all', L.tabs.watched], ['movie', CHIP_LABELS.movie], ['tv', CHIP_LABELS.tv], ['anime', CHIP_LABELS.anime]] as [LibraryKind, string][]).map(([id, label]) => (
                        <View key={id} style={styles.insightsTile}>
                          <Text style={styles.insightsNumber} numberOfLines={1}>{id === 'all' ? shelves.watched.length : shelves.watched.filter(item => item.kind === id).length}</Text>
                          <Text style={styles.insightsTileLabel} numberOfLines={1}>{label}</Text>
                        </View>
                      ))}
                    </View>
                  </TouchableOpacity>
                </View>
              ) : null}

              {/* No favorites at all yet: the heading and one line saying how, so the
                  shelf is not a secret until the first one (Savannah, 29 Dec 2026). */}
              {FAVOURITES_ENABLED && !narrowed && !screenReadOnly && favorites?.loading === false && (favorites?.favorites?.length ?? 0) === 0 ? (
                <View style={styles.section}>
                  <Text style={styles.sectionTitle} accessibilityRole="header" numberOfLines={1}>{favoriteWords(profile?.region).plural as string}</Text>
                  <View style={styles.favoritesHint}>
                    {/* The same pink circle the heart is on a title page, so the line shows what to look for. */}
                    <View style={styles.favoritesHeart}><Icon name="heart" size={14} color={colors.onAccentFill} filled /></View>
                    <Text style={styles.favoritesHintText}>{PG.favoritesEmpty}</Text>
                  </View>
                </View>
              ) : null}

              {FAVOURITES_ENABLED ? (
                <PosterShelf
                  title={favoriteWords(profile?.region).plural as string}
                  tiles={tiles(favoriteItems)}
                />
              ) : null}

              {/* The news stories saved from Home. Not narrowed by the chips or search: those are about titles. */}
              {!narrowed ? <NewsShelf posts={readingList.map(toTile)} title={NEWS.readingList.title} sub={NEWS.readingList.sub(readingList.length)} /> : null}

              {lists.length > 0 && !narrowed ? (
                <View style={styles.section}>
                  <SectionHead title={L.tabs.lists} sub={SHELF_SUBS.lists(lists.length)} onOpen={() => setView('lists')} openLabel={PG.seeAll(L.tabs.lists)} styles={styles} colors={colors} />
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bleed} contentContainerStyle={styles.listRail}>
                    {lists.map(card => <ListCard key={card.id} card={card} width={LIST_W} onOpen={() => setOpenListId(card.id)} onLongPress={listLongPress(card)} styles={styles} />)}
                  </ScrollView>
                </View>
              ) : null}
            </>
          )
        ) : view === 'lists' && !openList ? (
          lists.length === 0 ? (
            <EmptyNote empty={EMPTY.lists} onAction={screenReadOnly ? null : requestCreate} styles={styles} />
          ) : (
            <View style={styles.grid}>
              {lists.map(card => <ListCard key={card.id} card={card} width={listCardWidth} onOpen={() => setOpenListId(card.id)} onLongPress={listLongPress(card)} styles={styles} />)}
            </View>
          )
        ) : (
          <>
            <View style={styles.bar}>
              <Text style={styles.count} numberOfLines={1}>{titleCount(items.length)}</Text>
              <View style={styles.views} accessibilityRole="radiogroup" accessibilityLabel={L.viewLabel}>
                {LIBRARY_VIEWS.map(id => {
                  const on = prefs.view === id;
                  return (
                    <TouchableOpacity
                      key={id}
                      style={[styles.viewOption, on && styles.viewOptionOn]}
                      activeOpacity={0.75}
                      onPress={() => savePrefs({ view: id })}
                      hitSlop={{ top: 7, bottom: 7 }}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={VIEW_LABELS[id]}
                    >
                      {/* Icons, not the words Grid and List (Savannah, 27 Dec 2026); the words are still spoken. */}
                      <Icon name={id} size={18} color={on ? colors.textPrimary : colors.textMuted} />
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            {items.length === 0 ? (
              openList ? null : (
                <EmptyNote
                  empty={shelfView && shelves[shelfView].length > 0 ? (narrowed ? PG.noMatches : EMPTY.kind) : EMPTY[shelfView ?? 'want']}
                  onAction={shelfView === 'want' ? () => router.push('/(app)/search' as Href) : null}
                  styles={styles}
                />
              )
            ) : prefs.view === 'grid' ? (
              <View style={styles.grid}>
                {items.map(item => (
                  <GridCard key={item.key} item={item} width={cardWidth} onOpen={() => open(item)} onUnsave={unsaveFor(item)} styles={styles} colors={colors} />
                ))}
              </View>
            ) : (
              <View>
                {items.map(item => (
                  <Row key={item.key} item={item} onOpen={() => open(item)} onUnsave={unsaveFor(item)} styles={styles} colors={colors} />
                ))}
              </View>
            )}
          </>
        )}
        {/* The fuller page behind a shelf: History behind Finished, Smart lists behind Lists. */}
        {!loading && !openList && (view === 'watched' || view === 'lists') ? (
          <TouchableOpacity
            style={styles.more}
            activeOpacity={0.7}
            onPress={() => router.push((view === 'watched' ? '/(app)/history' : '/(app)/smart-lists') as Href)}
            accessibilityRole="link"
          >
            <Text style={styles.moreText} numberOfLines={1}>{view === 'watched' ? HISTORY_STAGE_B.title : SMART_LIST_STAGE_B.title}</Text>
            <Icon name="chevronRight" size={14} color={colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      <BottomSheet
        visible={sheet}
        onClose={closeSheet}
        title={PG.sortAndFilter}
        closeLabel={COMMON.done}
        footer={(
          <View style={styles.sheetFoot}>
            <TextLink label={PG.clearAll} onPress={() => setFilters(NO_LIBRARY_FILTERS)} disabled={filterCount === 0} quiet />
            <Button variant="primary" label={settling ? COMMON.done : PG.show(page.total)} onPress={closeSheet} />
          </View>
        )}
      >
        <View style={styles.sheetBody}>
          <Choice label={L.sortBy} options={LIBRARY_SORTS as readonly LibrarySort[]} labels={SORT_LABELS} value={prefs.sort} onPick={sort => savePrefs({ sort })} styles={styles} />
          {genreOptions.length > 0 ? (
            <Choice
              label={PG.genre}
              options={['any', ...genreOptions.map(g => String(g.id))]}
              labels={genreLabels}
              value={String(filters.genre)}
              onPick={id => setFilters({ ...filters, genre: id === 'any' ? 'any' : Number(id) })}
              styles={styles}
            />
          ) : null}
          <Choice label={PG.released} options={DECADES} labels={DECADE_LABELS} value={filters.decade} onPick={decade => setFilters({ ...filters, decade })} styles={styles} />
          <Choice label={PG.rating} options={RATINGS} labels={RATING_LABELS} value={filters.rating} onPick={rating => setFilters({ ...filters, rating })} styles={styles} />
          <View style={styles.switchRow}>
            <View style={styles.switchText}>
              <Text style={styles.switchLabel}>{PG.services}</Text>
              <Text style={styles.switchNote}>{providerIds.length ? PG.servicesNote : PG.servicesMissing}</Text>
            </View>
            <Switch
              value={filters.services}
              onValueChange={on => setFilters({ ...filters, services: on })}
              disabled={!providerIds.length && !filters.services}
              trackColor={{ true: colors.accent, false: colors.borderStrong }}
              accessibilityLabel={PG.services}
            />
          </View>
        </View>
      </BottomSheet>
      <UpgradeSheet visible={capNotice} reason="lists" onClose={() => setCapNotice(false)} onCompare={() => router.push(PREMIUM_SETTINGS_PATH as Href)} />
      <UpgradeSheet visible={pinUpgrade} reason="pins" onClose={() => setPinUpgrade(false)} onCompare={() => router.push(PREMIUM_SETTINGS_PATH as Href)} />
      {creating ? <NewListSheet onConfirm={create} onClose={() => setCreating(false)} onLimit={hitCap} styles={styles} colors={colors} /> : null}
    </>
  );
}

/** One question in the Sort and filter panel: a label and its answers as chips, one chosen. */
function Choice<T extends string>({ label, options, labels, value, onPick, styles }: {
  label: string; options: readonly T[]; labels: Record<T, string>; value: T; onPick: (id: T) => void; styles: Styles;
}) {
  return (
    <View style={styles.choice}>
      <Text style={styles.choiceLabel}>{label}</Text>
      <View style={styles.choiceChips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map(id => {
          const on = value === id;
          return (
            <TouchableOpacity
              key={id}
              style={[styles.chip, on && styles.chipOn]}
              activeOpacity={0.75}
              onPress={() => onPick(id)}
              hitSlop={{ top: 7, bottom: 7 }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{labels[id]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

/** A row's heading in Home's style: the name, a quiet line under it, and the arrow that opens it. */
function SectionHead({ title, sub, onOpen, openLabel, styles, colors }: {
  title: string; sub: string; onOpen: () => void; openLabel: string; styles: Styles; colors: Palette;
}) {
  return (
    <View style={styles.sectionHead}>
      <View style={styles.sectionTitles}>
        <Text style={styles.sectionTitle} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        <Text style={styles.sectionSub} numberOfLines={1}>{sub}</Text>
      </View>
      <TouchableOpacity onPress={onOpen} hitSlop={{ top: 8, bottom: 8, left: 12, right: 8 }} accessibilityRole="button" accessibilityLabel={openLabel}>
        <Icon name="chevronRight" size={20} color={colors.textPrimary} />
      </TouchableOpacity>
    </View>
  );
}

function EmptyNote({ empty, onAction, styles }: { empty: Empty; onAction?: (() => void) | null; styles: Styles }) {
  return (
    <View style={styles.empty} accessibilityLiveRegion="polite">
      <Text style={styles.emptyTitle}>{empty.title}</Text>
      <Text style={styles.emptyBody}>{empty.body}</Text>
      {empty.action && onAction ? (
        <TouchableOpacity style={styles.emptyAction} activeOpacity={0.75} onPress={onAction} accessibilityRole="button">
          <Text style={styles.emptyActionText} numberOfLines={1}>{empty.action}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

// A catalog title's cover is a whole address (coverUrl), not a TMDB path.
// `chosen`: a Premium viewer's own poster for a movie or show (custom artwork).
const coverOf = (item: LibraryEntry, small: boolean, chosen: string | null = null) => (isCatalog(item)
  ? (small ? coverThumbUrl(item.coverUrl) : item.coverUrl) || null
  : posterUrl(chosen || item.posterPath, small ? 'w92' : 'w342'));

function GridCard({ item, width, onOpen, onUnsave, styles, colors }: {
  item: LibraryEntry; width: number; onOpen: () => void; onUnsave: (() => void) | null; styles: Styles; colors: Palette;
}) {
  const art = useUserArtwork();
  const img = coverOf(item, false, isCatalog(item) ? null : art.path(item.mediaType, item.tmdbId, 'poster'));
  return (
    <View style={{ width }}>
      <View>
        <TouchableOpacity activeOpacity={0.85} onPress={onOpen} accessibilityRole="button" accessibilityLabel={L.open(item.title)}>
          <View style={[styles.cover, { width }]}>
            {/* A real poster carries its own title; only a bare cover prints one. */}
            {img
              ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              : <Text style={styles.coverTitle} numberOfLines={4}>{item.title}</Text>}
          </View>
        </TouchableOpacity>
        {onUnsave ? (
          <TouchableOpacity style={[styles.save, styles.saveOnArt]} onPress={onUnsave} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel={L.unsave(item.title)}>
            <Icon name="bookmark" size={16} color={colors.onAccentFill} filled />
          </TouchableOpacity>
        ) : null}
      </View>
      <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
      <Text style={styles.cardMeta} numberOfLines={1}>{L.cardMeta(item.year, KIND_NAMES[item.kind])}</Text>
    </View>
  );
}

function Row({ item, onOpen, onUnsave, styles, colors }: {
  item: LibraryEntry; onOpen: () => void; onUnsave: (() => void) | null; styles: Styles; colors: Palette;
}) {
  const art = useUserArtwork();
  const img = coverOf(item, true, isCatalog(item) ? null : art.path(item.mediaType, item.tmdbId, 'poster'));
  return (
    <View style={styles.row}>
      <TouchableOpacity style={styles.rowMain} activeOpacity={0.7} onPress={onOpen} accessibilityRole="button" accessibilityLabel={L.open(item.title)}>
        <View style={styles.thumb}>
          {img ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
        </View>
        <View style={styles.rowText}>
          <Text style={styles.rowTitle} numberOfLines={2}>{item.title}</Text>
          <Text style={styles.rowMeta} numberOfLines={1}>{L.cardMeta(item.year, KIND_NAMES[item.kind])}</Text>
        </View>
      </TouchableOpacity>
      {onUnsave ? (
        <TouchableOpacity style={[styles.save, styles.saveInRow]} onPress={onUnsave} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel={L.unsave(item.title)}>
          <Icon name="bookmark" size={16} color={colors.textPrimary} filled />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function ListCard({ card, width, onOpen, onLongPress, styles }: { card: ListCardData; width: number; onOpen: () => void; onLongPress?: () => void; styles: Styles }) {
  return (
    <TouchableOpacity
      style={{ width }}
      activeOpacity={0.8}
      onPress={onOpen}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={L.openList(card.name)}
      accessibilityActions={onLongPress ? [{ name: 'longpress', label: DISCOVER_VIEW.customize.listActions(card.name) }] : undefined}
      onAccessibilityAction={onLongPress ? () => onLongPress() : undefined}
    >
      <View style={styles.listCovers}>
        {[0, 1, 2].map(i => {
          const img = posterUrl(card.covers[i], 'w185');
          return (
            <View key={i} style={styles.listCover}>
              {img ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
            </View>
          );
        })}
      </View>
      <Text style={styles.cardTitle} numberOfLines={1}>{card.name}</Text>
      <Text style={styles.cardMeta} numberOfLines={1}>{L.listCount(card.count)}</Text>
    </TouchableOpacity>
  );
}

/** Name a new list: the same save, cap and error wording as the current Library's sheet. */
function NewListSheet({ onConfirm, onClose, onLimit, styles, colors }: {
  onConfirm: (name: string) => Promise<unknown>; onClose: () => void; onLimit: () => void; styles: Styles; colors: Palette;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await onConfirm(name.trim());
      if (created) onClose();
      else setError(MEDIA.couldNotCreateList);
    } catch (failure) {
      if (isCustomListLimitError(failure)) { onLimit(); return; }
      setError(customListCreationError(failure, MEDIA.couldNotCreateList));
    } finally {
      setBusy(false);
    }
  };
  return (
    <BottomSheet
      visible
      onClose={onClose}
      title={L.newList}
      footer={<Button variant="primary" label={MEDIA_PANEL.create} onPress={submit} disabled={busy || !name.trim()} busy={busy} />}
    >
      <TextInput
        style={styles.nameInput}
        placeholder={SMART_LISTS.namePlaceholder}
        placeholderTextColor={colors.textMuted}
        value={name}
        onChangeText={setName}
        autoFocus
        returnKeyType="done"
        editable={!busy}
        onSubmitEditing={submit}
      />
      {error ? <Text accessibilityRole="alert" style={styles.nameError}>{error}</Text> : null}
    </BottomSheet>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  // Rows sit as far apart as Home's; the top of the page is one tighter group.
  page: { paddingHorizontal: spacing.lg, gap: 32 },
  top: { gap: 14 },
  // A sideways row runs to the screen's edges; its first item lines up with the page.
  bleed: { flexGrow: 0, marginHorizontal: -spacing.lg },
  bleedStart: { flexGrow: 0, marginLeft: -spacing.lg },
  chipsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginRight: -spacing.sm },
  chipsFill: { flex: 1, minWidth: 0 },
  chipsEmbedded: { flexDirection: 'row', gap: spacing.sm, paddingLeft: spacing.lg, paddingRight: spacing.sm },

  // ── Your picture, then Sort and filter, New list and Search ──
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 44 },
  avatar: { width: 36, height: 36, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentFill },
  avatarImage: { width: 36, height: 36 },
  avatarInitial: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.onAccentFill },
  headingIn: { flex: 1, minWidth: 0 },
  // How many filters are on, over the button's top right.
  toolBadge: { position: 'absolute', top: 4, right: 2, minWidth: 18, minHeight: 18, paddingHorizontal: 5, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  toolBadgeText: { fontFamily: fontFamily.sansBold, fontSize: 11, lineHeight: 14, color: colors.imageTextPrimary },
  filtersLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  filtersText: { flex: 1, minWidth: 0, fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  back: { marginLeft: -4, padding: 4 },
  heading: { fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.64, color: colors.textPrimary },
  tools: { flexDirection: 'row' },
  tool: { width: 44, height: 44, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },

  // ── Kind chips ──
  chips: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg },
  chip: { minHeight: 30, justifyContent: 'center', paddingVertical: 5, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill },
  chipOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipTag: { fontSize: fontSize.xs, color: colors.textMuted },
  chipText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  chipTextOn: { color: colors.bg },

  // ── The shelf's count, with Grid / List ──
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  more: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, minHeight: 44, marginTop: spacing.md },
  moreText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textSecondary },
  count: { flexShrink: 1, fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  views: { flexDirection: 'row', gap: spacing.xs, padding: spacing.xs, borderRadius: radii.pill, backgroundColor: colors.surface },
  viewOption: { width: 36, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill },
  viewOptionOn: { backgroundColor: colors.surfaceRaised },
  viewText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  viewTextOn: { color: colors.textPrimary },

  // ── Grid ──
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: 20 },
  cover: { aspectRatio: 2 / 3, borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  coverTitle: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.md, fontFamily: fontFamily.displaySemi, fontSize: 16, lineHeight: 22, color: colors.textPrimary },
  save: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  // Everything on this shelf is saved, so it is the pink circle with the solid glyph (Savannah, 28 Dec 2026).
  saveOnArt: { position: 'absolute', top: spacing.sm, right: spacing.sm, backgroundColor: colors.accentFill },
  saveInRow: { backgroundColor: colors.surfaceRaised },
  cardTitle: { marginTop: spacing.sm, fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  cardMeta: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },

  // ── Rows ──
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10, paddingHorizontal: spacing.md },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumb: { width: 48, height: 72, borderRadius: radii.badge, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  rowText: { flex: 1, minWidth: 0, gap: spacing.xs },
  rowTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  rowMeta: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },

  // ── Lists ──
  listCovers: { flexDirection: 'row', gap: 2, aspectRatio: 2, borderRadius: radii.md, overflow: 'hidden' },
  listCover: { flex: 1, backgroundColor: colors.surfaceSunken },

  empty: { alignItems: 'center', gap: 4, paddingVertical: 48 },
  emptyTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary, textAlign: 'center' },
  emptyBody: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },
  emptyAction: { minHeight: 36, justifyContent: 'center', marginTop: spacing.md, paddingVertical: 6, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  emptyActionText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },

  // ── A row's heading, the Lists row and the Insights card ──
  section: { gap: 14 },
  favoritesHint: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  favoritesHeart: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentFill },
  favoritesHintText: { flex: 1, fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: spacing.md },
  sectionTitles: { flex: 1, minWidth: 0, gap: 2 },
  sectionTitle: { fontFamily: fontFamily.displaySemi, fontSize: 24, lineHeight: 28, color: colors.textPrimary },
  sectionSub: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  listRail: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg },
  insights: { minHeight: 300, justifyContent: 'space-between', gap: spacing.lg, padding: spacing.lg, borderRadius: radii.lg, overflow: 'hidden', backgroundColor: colors.textPrimary },
  insightsScrim: { backgroundColor: colors.imageScrim },
  insightsBadge: { alignSelf: 'flex-start', paddingVertical: 5, paddingHorizontal: 10, borderRadius: radii.pill, backgroundColor: ON_ART },
  insightsBadgeText: { fontFamily: fontFamily.sansBold, fontSize: 11, lineHeight: 14, letterSpacing: 0.8, color: colors.imageTextPrimary },
  insightsWords: { gap: 4 },
  insightsLabel: { fontFamily: fontFamily.sansBold, fontSize: 11, lineHeight: 14, letterSpacing: 0.8, color: colors.imageTextPrimary, opacity: 0.8 },
  insightsName: { fontFamily: fontFamily.display, fontSize: 28, lineHeight: 32, color: colors.imageTextPrimary },
  insightsTiles: { flexDirection: 'row', gap: spacing.sm },
  insightsTile: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2, paddingVertical: spacing.md, borderRadius: radii.md, backgroundColor: ON_ART },
  insightsNumber: { fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, color: colors.imageTextPrimary },
  insightsTileLabel: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.imageTextPrimary, opacity: 0.8 },

  // ── Sheets ──
  sheetBody: { gap: spacing.xl },
  sheetFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  choice: { gap: 10 },
  choiceLabel: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  choiceChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  switchText: { flex: 1, minWidth: 0, gap: 2 },
  switchLabel: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  switchNote: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  nameInput: { backgroundColor: colors.surface, borderRadius: radii.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textPrimary, borderWidth: 1, borderColor: colors.border },
  nameError: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
});
