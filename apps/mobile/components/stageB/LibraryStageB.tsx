/**
 * Library (Figma "Mobile / Library"; Stage B). The iPhone counterpart of
 * web's components/stageB/LibraryStageB.jsx and LibraryStageBView.jsx, shown
 * by app/(app)/my-lists.tsx in place of the current Library while
 * STAGE_B_ENABLED is on. The shelves, the kind chips, the sort and the counts
 * are @plot/core/libraryStageB.js and the wording is copy/libraryStageB.js, so
 * the two apps list, count and say the same things. The lists themselves come
 * from the hooks the current screen uses (useAppData), unchanged.
 *
 * Kind chips, then one tab per shelf with its count (Want to watch, Watching,
 * Watched, Lists), as a grid of covers or as rows. It is a tab, so there is no
 * back chevron.
 *
 * Where it departs from web, because this is a phone: Sort and New list are
 * icon buttons beside the heading and Grid / List sits under the tabs beside
 * the shelf's count (as the frame draws them); Sort opens a sheet; and a list
 * opens here, in place, because the phone has no page per list (the current
 * Library opens a list in place too). Renaming, sharing and deleting a list
 * are not on this screen yet.
 */
import { useEffect, useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { HISTORY_STAGE_B } from '@plot/core/copy/historyStageB.js';
import { SMART_LIST_STAGE_B } from '@plot/core/copy/smartListStageB.js';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  filterLibrary, libraryItem, libraryListCard, libraryPrefsKey, libraryShelves, parseLibraryPrefs, sortLibrary,
  LIBRARY_KINDS, LIBRARY_SORTS, LIBRARY_TABS_B, LIBRARY_VIEWS,
  type LibraryItem, type LibraryKind, type LibrarySort, type LibraryTab, type LibraryViewMode,
} from '@plot/core/libraryStageB.js';
import { titleCount } from '@plot/core/listCollections.js';
import { canCreateCustomList } from '@plot/core/premium.js';
import { customListCreationError, isCustomListLimitError } from '@plot/core/customListCreation.js';
import { titleForView } from '@plot/core/navigation.js';
import { LIBRARY_STAGE_B } from '@plot/core/copy/libraryStageB.js';
import { COMMON } from '@plot/core/copy/common.js';
import { MEDIA } from '@plot/core/copy/media.js';
import { MEDIA_PANEL } from '@plot/core/copy/mediaPanel.js';
import { SMART_LISTS } from '@plot/core/copy/smartLists.js';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { PREMIUM_SETTINGS_PATH } from '../../lib/premium';
import { readStorage, writeStorage } from '../../lib/storage';
import { posterUrl, Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { track, EVENTS } from '../../lib/analytics';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import BottomSheet from '../BottomSheet';
import Button from '../Button';
import Icon from '../Icon';
import { IconChevronLeft } from '../icons';
import { TextInput } from '../TextInput';
import UpgradeSheet from '../UpgradeSheet';

const L = LIBRARY_STAGE_B;
type Empty = { title: string; body: string; action?: string };
const KINDS = LIBRARY_KINDS as LibraryKind[];
const CHIP_LABELS: Record<LibraryKind, string> = L.kinds;
const KIND_NAMES: Record<LibraryItem['kind'], string> = L.kindNames;
const TAB_LABELS: Record<LibraryTab, string> = L.tabs;
const VIEW_LABELS: Record<LibraryViewMode, string> = L.views;
const SORT_LABELS: Record<LibrarySort, string> = L.sorts;
const EMPTY: Record<LibraryTab | 'kind', Empty> = L.empty;
const COLUMNS = 3;
// The ink colour behind a button on artwork, in both themes.
const ON_ART = 'rgba(41,41,36,0.72)';
const NO_ROWS: never[] = [];
const HIT = { top: 8, bottom: 8, left: 8, right: 8 };

type Styles = ReturnType<typeof makeStyles>;
type Prefs = { view: LibraryViewMode; sort: LibrarySort };
type ListRow = { id: string | number; name?: string; items?: unknown[] };
type ListCardData = { id: string; name: string; count: number; covers: string[] };

export default function LibraryStageB() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { open: openPanel } = useMediaPanel();
  const { userId, watchlist, watching, history, customLists, profile, screenReadOnly } = useAppData();
  const [kind, setKind] = useState<LibraryKind>('all');
  const [tab, setTab] = useState<LibraryTab>('want');
  const [openListId, setOpenListId] = useState<string | null>(null);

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

  const shelves = useMemo(
    () => libraryShelves({ watchlist: watchlist.items || NO_ROWS, watching: watching.items || NO_ROWS, history: history.entries || NO_ROWS }),
    [watchlist.items, watching.items, history.entries],
  );
  // Smart lists find their own titles and live on their own screens; these are the lists a person fills.
  const ownLists: ListRow[] = customLists.lists || NO_ROWS;
  const lists: ListCardData[] = useMemo(() => ownLists.map(libraryListCard), [ownLists]);

  const openList = openListId ? ownLists.find(list => String(list.id) === openListId) ?? null : null;
  const onLists = tab === 'lists' && !openList;
  const shelf: LibraryItem[] = useMemo(() => {
    if (openList) {
      // A list's titles, shaped like a shelf's so they draw the same way.
      const seen = new Set<string>();
      return (openList.items || NO_ROWS).flatMap(row => {
        const item = libraryItem(row);
        if (!item || seen.has(item.key)) return [];
        seen.add(item.key);
        return [item];
      });
    }
    return tab === 'lists' ? NO_ROWS : shelves[tab];
  }, [openList, tab, shelves]);
  // A list is shown in its own order, whole: the chips and the sort belong to the shelves.
  const items = useMemo(
    () => (openList ? shelf : sortLibrary(filterLibrary(shelf, kind), prefs.sort)),
    [openList, shelf, kind, prefs.sort],
  );

  // Free accounts have a cap on lists; the database is the authority and this is the friendlier notice.
  const [creating, setCreating] = useState(false);
  const [capNotice, setCapNotice] = useState(false);
  const [sorting, setSorting] = useState(false);
  const hitCap = () => { track(EVENTS.PREMIUM_GATE_HIT, { feature: 'custom_lists' }); setCreating(false); setCapNotice(true); };
  const ownedCount = typeof customLists.ownedCount === 'number' ? customLists.ownedCount : ownLists.length;
  const requestCreate = () => {
    if (!canCreateCustomList(ownedCount, profile)) { hitCap(); return; }
    setCreating(true);
  };
  const create = async (name: string) => {
    const created = await customLists.createList(name);
    if (created) { setOpenListId(null); setTab('lists'); }
    return created;
  };

  const loading = !!watchlist.loading || !!watching.loading || !!history.loading || !!customLists.loading;
  const canUnsave = tab === 'want' && !openList && !screenReadOnly;
  const unsave = (item: LibraryItem) => {
    void watchlist.toggle({ id: item.tmdbId, media_type: item.mediaType, title: item.title, poster_path: item.posterPath }, { source: 'library' });
  };
  const open = (item: LibraryItem) => openPanel(item.tmdbId, item.mediaType);

  const empty = onLists ? EMPTY.lists : shelf.length > 0 ? EMPTY.kind : EMPTY[tab];
  const onEmptyAction = onLists
    ? (screenReadOnly ? null : requestCreate)
    : tab === 'want' ? () => router.push('/(app)/search' as Href) : null;
  const count = onLists ? lists.length : items.length;
  const cardWidth = Math.floor((width - spacing.lg * 2 - spacing.md * (COLUMNS - 1)) / COLUMNS);
  const listCardWidth = Math.floor((width - spacing.lg * 2 - spacing.md) / 2);

  return (
    <>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.page, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.head}>
          {openList ? (
            <TouchableOpacity style={styles.back} onPress={() => setOpenListId(null)} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={COMMON.back}>
              <IconChevronLeft size={24} color={colors.textPrimary} />
            </TouchableOpacity>
          ) : null}
          <Text style={styles.heading} numberOfLines={1} accessibilityRole="header">{openList ? openList.name || '' : titleForView('my-lists')}</Text>
          {openList ? null : (
            <View style={styles.tools}>
              {onLists ? null : (
                <TouchableOpacity style={styles.tool} onPress={() => setSorting(true)} accessibilityRole="button" accessibilityLabel={L.sortBy}>
                  <Icon name="sort" size={20} color={colors.textPrimary} />
                </TouchableOpacity>
              )}
              {screenReadOnly ? null : (
                <TouchableOpacity style={styles.tool} onPress={requestCreate} accessibilityRole="button" accessibilityLabel={L.newList}>
                  <Icon name="plus" size={20} color={colors.textPrimary} />
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        {openList ? null : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.bleed}
              contentContainerStyle={styles.chips}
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
                    onPress={() => setKind(id)}
                    hitSlop={{ top: 7, bottom: 7 }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{CHIP_LABELS[id]}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={[styles.bleed, styles.tabsWrap]}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.tabs}
                accessibilityRole="tablist"
                accessibilityLabel={L.tabsLabel}
              >
                {LIBRARY_TABS_B.map(id => {
                  const on = tab === id;
                  return (
                    <TouchableOpacity
                      key={id}
                      style={styles.tab}
                      activeOpacity={0.7}
                      onPress={() => setTab(id)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                    >
                      <Text style={[styles.tabText, on && styles.tabTextOn]} numberOfLines={1}>
                        {/* Phone tabs carry no count (Figma 129:19699): the line under them has it. */}
                        {TAB_LABELS[id]}
                      </Text>
                      <View style={[styles.tabLine, on && styles.tabLineOn]} />
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          </>
        )}

        {onLists || loading ? null : (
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
                  >
                    <Text style={[styles.viewText, on && styles.viewTextOn]} numberOfLines={1}>{VIEW_LABELS[id]}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {loading ? (
          <View style={styles.grid} accessible accessibilityRole="progressbar" accessibilityLabel={L.loading}>
            {Array.from({ length: 6 }, (_, i) => <View key={i} style={[styles.cover, { width: cardWidth }]} />)}
          </View>
        ) : count === 0 ? (
          openList ? null : (
            <View style={styles.empty} accessibilityLiveRegion="polite">
              <Text style={styles.emptyTitle}>{empty.title}</Text>
              <Text style={styles.emptyBody}>{empty.body}</Text>
              {empty.action && onEmptyAction ? (
                <TouchableOpacity style={styles.emptyAction} activeOpacity={0.75} onPress={onEmptyAction} accessibilityRole="button">
                  <Text style={styles.emptyActionText} numberOfLines={1}>{empty.action}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )
        ) : onLists ? (
          <View style={styles.grid}>
            {lists.map(card => <ListCard key={card.id} card={card} width={listCardWidth} onOpen={() => setOpenListId(card.id)} styles={styles} />)}
          </View>
        ) : prefs.view === 'grid' ? (
          <View style={styles.grid}>
            {items.map(item => (
              <GridCard key={item.key} item={item} width={cardWidth} onOpen={() => open(item)} onUnsave={canUnsave ? () => unsave(item) : null} styles={styles} colors={colors} />
            ))}
          </View>
        ) : (
          <View>
            {items.map(item => (
              <Row key={item.key} item={item} onOpen={() => open(item)} onUnsave={canUnsave ? () => unsave(item) : null} styles={styles} colors={colors} />
            ))}
          </View>
        )}
        {/* The fuller page behind this shelf, as on web: History behind Watched, Smart lists behind Lists. */}
        {!loading && !openList && (tab === 'watched' || tab === 'lists') ? (
          <TouchableOpacity
            style={styles.more}
            activeOpacity={0.7}
            onPress={() => router.push((tab === 'watched' ? '/(app)/history' : '/(app)/smart-lists') as Href)}
            accessibilityRole="link"
          >
            <Text style={styles.moreText} numberOfLines={1}>{tab === 'watched' ? HISTORY_STAGE_B.title : SMART_LIST_STAGE_B.title}</Text>
            <Icon name="chevronRight" size={14} color={colors.textSecondary} />
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      <BottomSheet visible={sorting} onClose={() => setSorting(false)} title={L.sortBy} closeLabel={COMMON.done}>
        <View accessibilityRole="radiogroup" accessibilityLabel={L.sortBy}>
          {LIBRARY_SORTS.map(id => {
            const on = prefs.sort === id;
            return (
              <TouchableOpacity
                key={id}
                style={styles.sortRow}
                activeOpacity={0.7}
                onPress={() => { savePrefs({ sort: id }); setSorting(false); }}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.sortText, on && styles.sortTextOn]} numberOfLines={1}>{SORT_LABELS[id]}</Text>
                {on ? <Icon name="check" size={18} color={colors.accent} /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomSheet>
      <UpgradeSheet visible={capNotice} reason="lists" onClose={() => setCapNotice(false)} onCompare={() => router.push(PREMIUM_SETTINGS_PATH as Href)} />
      {creating ? <NewListSheet onConfirm={create} onClose={() => setCreating(false)} onLimit={hitCap} styles={styles} colors={colors} /> : null}
    </>
  );
}

function GridCard({ item, width, onOpen, onUnsave, styles, colors }: {
  item: LibraryItem; width: number; onOpen: () => void; onUnsave: (() => void) | null; styles: Styles; colors: Palette;
}) {
  const img = posterUrl(item.posterPath, 'w342');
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
            <Icon name="bookmark" size={16} color={colors.imageTextPrimary} filled />
          </TouchableOpacity>
        ) : null}
      </View>
      <Text style={styles.cardTitle} numberOfLines={2}>{item.title}</Text>
      <Text style={styles.cardMeta} numberOfLines={1}>{L.cardMeta(item.year, KIND_NAMES[item.kind])}</Text>
    </View>
  );
}

function Row({ item, onOpen, onUnsave, styles, colors }: {
  item: LibraryItem; onOpen: () => void; onUnsave: (() => void) | null; styles: Styles; colors: Palette;
}) {
  const img = posterUrl(item.posterPath, 'w92');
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

function ListCard({ card, width, onOpen, styles }: { card: ListCardData; width: number; onOpen: () => void; styles: Styles }) {
  return (
    <TouchableOpacity style={{ width }} activeOpacity={0.8} onPress={onOpen} accessibilityRole="button" accessibilityLabel={L.openList(card.name)}>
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
  page: { paddingHorizontal: spacing.lg, gap: 14 },
  // A sideways row runs to the screen's edges; its first item lines up with the page.
  bleed: { flexGrow: 0, marginHorizontal: -spacing.lg },

  // ── Heading, with Sort and New list ──
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  back: { marginLeft: -4, padding: 4 },
  heading: { flex: 1, minWidth: 0, fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.64, color: colors.textPrimary },
  tools: { flexDirection: 'row', gap: spacing.xs },
  tool: { width: 44, height: 44, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center' },

  // ── Kind chips ──
  chips: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg },
  chip: { minHeight: 30, justifyContent: 'center', paddingVertical: 5, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill },
  chipOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  chipTextOn: { color: colors.bg },

  // ── Shelf tabs: the chosen one is underlined in the accent ──
  tabsWrap: { borderBottomWidth: 1, borderBottomColor: colors.border },
  tabs: { flexDirection: 'row', gap: spacing.lg, paddingHorizontal: spacing.lg },
  tab: { alignItems: 'center', gap: spacing.sm, paddingTop: 10, paddingHorizontal: spacing.xs },
  tabText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  tabTextOn: { color: colors.textPrimary },
  tabLine: { alignSelf: 'stretch', height: 2, borderRadius: 1, backgroundColor: 'transparent' },
  tabLineOn: { backgroundColor: colors.accent },

  // ── The shelf's count, with Grid / List ──
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  more: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, minHeight: 44, marginTop: spacing.md },
  moreText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textSecondary },
  count: { flexShrink: 1, fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  views: { flexDirection: 'row', gap: spacing.xs, padding: spacing.xs, borderRadius: radii.pill, backgroundColor: colors.surface },
  viewOption: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: radii.pill },
  viewOptionOn: { backgroundColor: colors.surfaceRaised },
  viewText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  viewTextOn: { color: colors.textPrimary },

  // ── Grid ──
  grid: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: 20 },
  cover: { aspectRatio: 2 / 3, borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  coverTitle: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.md, fontFamily: fontFamily.displaySemi, fontSize: 16, lineHeight: 22, color: colors.textPrimary },
  save: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  saveOnArt: { position: 'absolute', top: spacing.sm, right: spacing.sm, backgroundColor: ON_ART },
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

  // ── Sheets ──
  sortRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 44 },
  sortText: { flexShrink: 1, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  sortTextOn: { fontFamily: fontFamily.sansBold },
  nameInput: { backgroundColor: colors.surface, borderRadius: radii.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, fontFamily: fontFamily.sans, fontSize: fontSize.md, color: colors.textPrimary, borderWidth: 1, borderColor: colors.border },
  nameError: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
});
