/**
 * Watch history, grouped into one collapsible section per month, newest first.
 *
 * Mobile rendered history as a flat reverse-chronological list on its own
 * screen. Web has never done that: it groups by month inside My Lists, skipping
 * months with nothing in them, and gives each group the same CollapsibleSection
 * treatment as every other list. This is that, ported.
 *
 * Grouping comes from @plot/core/history.js (`groupEntriesByMonth`,
 * `monthLabel`), so the two platforms agree on what a month contains and how it
 * is labelled.
 *
 * The rows are not rendered here. An imported history runs to thousands of
 * entries, and mounting every one inside the screen's ScrollView froze the
 * view. The screen's scroller is a SectionList instead: this component is the
 * part above the months (in the list's header), and useHistoryMonthSections
 * gives the list one section per month, so only the rows near the viewport
 * are mounted.
 */
import { memo, useCallback, useMemo, useState } from 'react';
import { View, StyleSheet, type SectionListData, type SectionListRenderItemInfo } from 'react-native';
import Chip from './Chip';
import CollapsibleSection from './CollapsibleSection';
import HistoryInsights from './HistoryInsights';
import HistoryRow from './HistoryRow';
import { HistoryEntry } from '../hooks/useHistory';
import { useTheme } from '../contexts/ThemeContext';
import { Palette, spacing } from '../lib/tokens';
import { monthLabel } from '@plot/core/history.js';
import { useGenres } from '@plot/core/useGenres.js';
import { DRILLDOWN_STATS, type Drilldown } from '@plot/core/historyDrilldown.js';
import { HISTORY_VIEW as T } from '@plot/core/copy/historyView.js';
import EmptyState from './EmptyState';

export interface MonthGroup {
  key: string;
  year: number;
  month: number;
  entries: HistoryEntry[];
}

/** One month as a SectionList section. A folded month has no rows. */
export interface HistoryMonthSection {
  key: string;
  group: MonthGroup;
  open: boolean;
  data: HistoryEntry[];
}

const NO_SECTIONS: HistoryMonthSection[] = [];
const NO_ROWS: HistoryEntry[] = [];
const NONE_FOLDED: ReadonlySet<string> = new Set<string>();

// The month heading. CollapsibleSection's own bottom margin moves to the
// section footer, so it still falls after the month's rows.
const HistoryMonthHeader = memo(function HistoryMonthHeader({
  group, open, onOpenChange,
}: {
  group: MonthGroup;
  open: boolean;
  onOpenChange: (key: string, next: boolean) => void;
}) {
  return (
    <CollapsibleSection
      id={`history-${group.year}-${group.month}`}
      label={monthLabel(group.year, group.month)}
      count={group.entries.length}
      open={open}
      onOpenChange={(next) => onOpenChange(group.key, next)}
      style={sectionStyles.head}
    />
  );
});

const renderHistoryRow = ({ item }: SectionListRenderItemInfo<HistoryEntry, HistoryMonthSection>) => <HistoryRow entry={item} />;
const renderHistoryMonthFooter = () => <View style={sectionStyles.foot} />;
const historyRowKey = (entry: HistoryEntry) => String(entry.id);

/**
 * The month groups as SectionList props, for the screen that owns the scroller.
 *
 * Month groups appear and disappear as entries change, so they can't be driven
 * by the screen's static `sectionsOpen` map the way the fixed sections are.
 * Every month starts open, and which ones are folded is forgotten when History
 * is left (`active` false), as it was when each group kept its own state and
 * unmounted with the view. The bulk control's signal carries a token so
 * re-applying the same value still registers. Mirrors web's useSignalledOpen.
 */
export function useHistoryMonthSections({
  groups, active, expandSignal = null,
}: {
  groups: MonthGroup[];
  /** False while another view is showing: no sections, and folds reset. */
  active: boolean;
  expandSignal?: { token: number; open: boolean } | null;
}) {
  const [folded, setFolded] = useState<ReadonlySet<string>>(NONE_FOLDED);
  const [seenToken, setSeenToken] = useState<number | null>(expandSignal?.token ?? null);
  // State adjusted while rendering (React's documented alternative to an
  // effect), so the list never paints one frame with the old folds.
  if (!active && folded !== NONE_FOLDED) setFolded(NONE_FOLDED);
  if (expandSignal && expandSignal.token !== seenToken) {
    setSeenToken(expandSignal.token);
    setFolded(expandSignal.open ? NONE_FOLDED : new Set(groups.map(g => g.key)));
  }

  const onOpenChange = useCallback((key: string, next: boolean) => {
    setFolded(prev => {
      const copy = new Set(prev);
      if (next) copy.delete(key); else copy.add(key);
      return copy;
    });
  }, []);

  const sections = useMemo(() => (active
    ? groups.map((group): HistoryMonthSection => {
        const open = !folded.has(group.key);
        return { key: group.key, group, open, data: open ? group.entries : NO_ROWS };
      })
    : NO_SECTIONS), [active, groups, folded]);

  const renderSectionHeader = useCallback(
    ({ section }: { section: SectionListData<HistoryEntry, HistoryMonthSection> }) => (
      <HistoryMonthHeader group={section.group} open={section.open} onOpenChange={onOpenChange} />
    ),
    [onOpenChange],
  );

  return {
    sections,
    renderItem: renderHistoryRow,
    renderSectionHeader,
    renderSectionFooter: renderHistoryMonthFooter,
    keyExtractor: historyRowKey,
  };
}

/** Everything above the month groups: insights, the active filter, the empties. */
export default function HistorySection({
  groups, hasAnyEntries, sharePreset = null, onSharePresetUsed,
  drilldown = null, onDrilldown, onClearDrilldown, onUpgrade,
}: {
  groups: MonthGroup[];
  hasAnyEntries: boolean;
  /** Card id from `?share=`, when a link opened this screen on a card. */
  sharePreset?: string | null;
  onSharePresetUsed?: () => void;
  /** Premium only. The filter a stat row set, the setter for one, and its remover. */
  drilldown?: Drilldown | null;
  onDrilldown?: (d: Drilldown) => void;
  onClearDrilldown?: () => void;
  onUpgrade?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { genres } = useGenres();
  const drillLabel = !drilldown ? null
    : drilldown.stat === DRILLDOWN_STATS.GENRE
      ? T.drilldownGenre(genres.find((g: { id: number; name: string }) => g.id === drilldown.genre)?.name ?? '')
      : drilldown.stat === DRILLDOWN_STATS.WEEKDAY
        ? T.drilldownWeekday(['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][drilldown.weekday ?? 0])
        : T.drilldownTitles(drilldown.year);

  // Two different empties, as on web: nothing ever watched reads differently
  // from "your filters excluded everything".
  if (!hasAnyEntries) {
    return (
      <EmptyState title={T.emptyTitle} body={T.emptyBody} />
    );
  }

  return (
    <View>
      <HistoryInsights sharePreset={sharePreset} onSharePresetUsed={onSharePresetUsed} onDrilldown={onDrilldown} onUpgrade={onUpgrade} />
      {drilldown && drillLabel && (
        <Chip selected label={`${drillLabel}  ×`} accessibilityLabel={T.drilldownRemove(drillLabel)} onPress={() => onClearDrilldown?.()} style={styles.chip} />
      )}
      {groups.length === 0 ? (
        <EmptyState title={T.noMatchesTitle} body={T.noMatchesBody} />
      ) : null}
    </View>
  );
}

const sectionStyles = StyleSheet.create({
  head: { marginBottom: 0 },
  foot: { height: spacing.xl },
});

// Takes the palette like every other makeStyles, though nothing here is colored now.
const makeStyles = (_colors: Palette) => StyleSheet.create({
  chip: {
    alignSelf: 'flex-start',
    marginHorizontal: spacing.xl,
    marginBottom: spacing.md,
  },
});
