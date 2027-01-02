/**
 * Calendar (Figma "Mobile / Calendar"; Stage B). The iPhone counterpart of
 * web's components/stageB/CalendarStageB.jsx and CalendarStageBView.jsx, shown
 * by app/(app)/calendar.tsx in place of the current Calendar while
 * STAGE_B_ENABLED is on. The dates are the ones the current screen builds
 * (useCalendarEvents, on @plot/core/calendar.js); which dates each scope
 * lists, what a row says and the month grid are @plot/core/calendarStageB.js,
 * and the wording is copy/calendarStageB.js, so the two apps agree.
 *
 * One switch (Upcoming, Released, All), the month in a card, then the dates
 * by day. The month sits above the list, as on web's phone layout; picking a
 * day scrolls to the first listed day on or after it.
 *
 * Where it departs from web, because this is a phone: there are no TV-guide
 * reminders (this app has no guide reminders to list).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CALENDAR_SCOPES, calendarDayLabel, calendarDays, calendarRowText, dayOnOrAfter, monthTitle, monthWeeks, shiftMonth,
  type CalendarRow, type CalendarScope,
} from '@plot/core/calendarStageB.js';
import { msUntilNextLocalMidnight } from '@plot/core/calendar.js';
import { localDateStr } from '@plot/core/date.js';
import { titleForView } from '@plot/core/navigation.js';
import { CALENDAR_STAGE_B } from '@plot/core/copy/calendarStageB.js';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { posterUrl, Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import { useCalendarEvents } from '../../hooks/useCalendarEvents';
import Icon from '../Icon';

const C = CALENDAR_STAGE_B;
const WEEKDAYS: string[] = C.weekdays;
const WEEKDAY_NAMES: string[] = C.weekdayNames;
const NO_ROWS: never[] = [];

type Styles = ReturnType<typeof makeStyles>;
type Month = { year: number; month: number };
const monthOf = (dateStr: string): Month => ({ year: Number(dateStr.slice(0, 4)), month: Number(dateStr.slice(5, 7)) - 1 });

export default function CalendarStageB() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { open: openPanel } = useMediaPanel();
  const { watchlist, watching } = useAppData();
  const { loading: eventsLoading, events } = useCalendarEvents(watchlist.items || NO_ROWS, watching.items || NO_ROWS);

  const [todayStr, setTodayStr] = useState(() => localDateStr());
  const [scope, setScope] = useState<CalendarScope>('upcoming');
  const [month, setMonth] = useState<Month>(() => monthOf(todayStr));
  // The day last tapped in the month, ringed until another is tapped.
  const [picked, setPicked] = useState<string | null>(null);

  // "Today" moves on at midnight without the app being reopened.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer = setTimeout(() => { setTodayStr(localDateStr()); schedule(); }, msUntilNextLocalMidnight());
    };
    schedule();
    return () => { if (timer) clearTimeout(timer); };
  }, []);

  const days = useMemo(
    () => calendarDays({ events, watchlist: watchlist.items || NO_ROWS, todayStr, scope }),
    [events, watchlist.items, todayStr, scope],
  );
  const eventDates = useMemo(() => new Set(days.map(day => day.ds)), [days]);
  // Released reads the watchlist alone, so it does not wait for episode dates.
  const loading = scope === 'released' ? !!watchlist.loading : !!watchlist.loading || !!watching.loading || eventsLoading;

  // Where each day sits, so a tap in the month can scroll to it. Written as
  // the list lays out and read only in the tap handler.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const listTop = useRef(0);
  const dayTops = useRef<Record<string, number>>({});
  // An empty day lands on the next day that has something.
  const pickDay = (ds: string) => {
    const target = dayOnOrAfter(days, ds);
    setPicked(ds);
    if (!target) return;
    const top = dayTops.current[target];
    if (top == null) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, listTop.current + top - insets.top - spacing.lg), animated: true });
  };

  const weeks = useMemo(() => monthWeeks(month.year, month.month), [month]);
  const thisMonth = useMemo(() => monthOf(todayStr), [todayStr]);
  const empty = scope === 'released' ? C.releasedEmpty : C.empty;

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.screen}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.heading} accessibilityRole="header">{titleForView('calendar')}</Text>

      <View style={styles.scope} accessibilityRole="radiogroup" accessibilityLabel={C.scopeLabel}>
        {CALENDAR_SCOPES.map(id => {
          const on = scope === id;
          return (
            <TouchableOpacity
              key={id}
              style={[styles.scopeOption, on && styles.scopeOptionOn]}
              activeOpacity={0.75}
              onPress={() => setScope(id)}
              // 30 high in the track; 44 to the finger.
              hitSlop={{ top: 7, bottom: 7 }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.scopeText, on && styles.scopeTextOn]} numberOfLines={1}>{C.scopes[id]}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.month} accessibilityLabel={C.month}>
        <View style={styles.monthHead}>
          <Text style={styles.monthTitle} accessibilityRole="header" accessibilityLiveRegion="polite">{monthTitle(month)}</Text>
          <View style={styles.monthNav}>
            {/* A way back, once another month is showing. */}
            {month.year === thisMonth.year && month.month === thisMonth.month ? null : (
              <TouchableOpacity style={styles.todayBtn} onPress={() => { setMonth(thisMonth); setPicked(null); }} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button">
                <Text style={styles.todayBtnText}>{C.backToToday}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.monthBtn} onPress={() => setMonth(at => shiftMonth(at, -1))} hitSlop={4} accessibilityRole="button" accessibilityLabel={C.previousMonth}>
              <View style={styles.flip}><Icon name="chevronRight" size={18} color={colors.textPrimary} /></View>
            </TouchableOpacity>
            <TouchableOpacity style={styles.monthBtn} onPress={() => setMonth(at => shiftMonth(at, 1))} hitSlop={4} accessibilityRole="button" accessibilityLabel={C.nextMonth}>
              <Icon name="chevronRight" size={18} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.week}>
          {WEEKDAYS.map((letter, i) => (
            <Text key={i} style={styles.weekday} accessibilityLabel={WEEKDAY_NAMES[i]}>{letter}</Text>
          ))}
        </View>
        {weeks.map((week, w) => (
          <View key={w} style={styles.week}>
            {week.map((ds, d) => {
              if (!ds) return <View key={d} style={styles.cell} />;
              const today = ds === todayStr;
              const has = eventDates.has(ds);
              return (
                <View key={d} style={styles.cell}>
                  <TouchableOpacity
                    style={[styles.day, today && styles.dayToday, !today && ds === picked && styles.dayPicked]}
                    activeOpacity={0.7}
                    onPress={() => pickDay(ds)}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityState={{ selected: today || ds === picked }}
                    accessibilityLabel={C.goTo(calendarDayLabel(ds, todayStr))}
                  >
                    <Text style={[styles.dayText, has && styles.dayTextHas, today && styles.dayTextToday]}>{Number(ds.slice(8))}</Text>
                    {/* A dot under a day with something out, so the month reads at a glance. */}
                    {has ? <View style={[styles.dayDot, today && styles.dayDotToday]} /> : null}
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        ))}
      </View>

      <View style={styles.list} onLayout={e => { listTop.current = e.nativeEvent.layout.y; }}>
        {loading ? (
          <View accessible accessibilityRole="progressbar" accessibilityLabel={C.loading}>
            {[0, 1, 2, 3, 4].map(i => (
              <View key={i} style={styles.row}>
                <View style={styles.thumb} />
                <View style={styles.rowText}>
                  <View style={[styles.skeletonLine, styles.skeletonTitle]} />
                  <View style={styles.skeletonLine} />
                </View>
              </View>
            ))}
          </View>
        ) : days.length === 0 ? (
          <View style={styles.empty} accessibilityLiveRegion="polite">
            <Text style={styles.emptyTitle}>{empty.title}</Text>
            <Text style={styles.emptyBody}>{empty.body}</Text>
          </View>
        ) : days.map(day => {
          const label = calendarDayLabel(day.ds, todayStr);
          const today = day.ds === todayStr;
          return (
            <View key={day.ds} style={styles.dayGroup} onLayout={e => { dayTops.current[day.ds] = e.nativeEvent.layout.y; }}>
              <Text style={[styles.dayLabel, today && styles.dayLabelToday]} accessibilityRole="header">
                {(today ? C.today(label) : label).toUpperCase()}
              </Text>
              {day.rows.map(row => (
                <Row key={row.key} row={row} todayStr={todayStr} onOpen={() => { if (row.tmdbId != null) openPanel(row.tmdbId, row.mediaType); }} styles={styles} />
              ))}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

function Row({ row, todayStr, onOpen, styles }: {
  row: CalendarRow; todayStr: string; onOpen: () => void; styles: Styles;
}) {
  const art = useUserArtwork();
  const text = calendarRowText(row, todayStr, C);
  const img = posterUrl((row.tmdbId ? art.path(row.mediaType, row.tmdbId, 'poster') : null) || row.posterPath, 'w92');
  return (
    <TouchableOpacity
      style={styles.row}
      activeOpacity={0.7}
      onPress={onOpen}
      // A date with no title page has nothing to open.
      disabled={row.tmdbId == null}
      accessibilityRole="button"
      accessibilityLabel={[C.open(row.title), text.sub, text.tag].filter(Boolean).join(', ')}
    >
      <View style={styles.thumb}>
        {img ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={2}>{row.title}</Text>
        <Text style={styles.rowSub} numberOfLines={1}>{text.sub}</Text>
      </View>
      {/* One tag, where it is or is coming. The Movie or TV tag above it is gone:
          two stacked tags squeezed the title (Savannah, 26 Dec 2026, "needs finesse"). */}
      <View style={styles.tags}>
        {/* Out now: the sage "available" voice. */}
        <View style={[styles.tag, text.now && styles.tagNow]}>
          <Text style={[styles.tagText, text.now && styles.tagNowText]} numberOfLines={1}>{text.tag.toUpperCase()}</Text>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: spacing.lg, gap: 14 },
  heading: { fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.64, color: colors.textPrimary },

  // ── Upcoming / Released / All ──
  // The same switch as the profile tab's Library / Activity / Insights
  // (YouStageB.tsx; Savannah, 28 Dec 2026): full width, the one that is on is dark.
  scope: { flexDirection: 'row', padding: 3, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  scopeOption: { flex: 1, minHeight: 34, alignItems: 'center', justifyContent: 'center', borderRadius: radii.pill },
  scopeOptionOn: { backgroundColor: colors.textPrimary },
  scopeText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  scopeTextOn: { color: colors.bg },

  // ── The month ──
  month: { padding: 20, borderRadius: radii.lg, backgroundColor: colors.surfaceRaised },
  monthHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, marginBottom: spacing.sm },
  monthTitle: { flexShrink: 1, fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: -0.18, color: colors.textPrimary },
  monthNav: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  todayBtn: { minHeight: 28, justifyContent: 'center', paddingHorizontal: spacing.md, marginRight: 4, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong },
  todayBtnText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  monthBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  flip: { transform: [{ rotate: '180deg' }] },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, paddingVertical: 6, textAlign: 'center', fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  cell: { flex: 1, alignItems: 'center', paddingVertical: 4 },
  day: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  dayToday: { backgroundColor: colors.accentFill },
  dayPicked: { borderWidth: 1.5, borderColor: colors.accentText },
  dayDot: { position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.accentText },
  dayDotToday: { backgroundColor: colors.onAccentFill },
  dayText: { fontFamily: fontFamily.sansTabular, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  dayTextHas: { fontFamily: fontFamily.sansTabularBold },
  dayTextToday: { fontFamily: fontFamily.sansTabularBold, color: colors.onAccentFill },

  // ── The list ──
  list: { gap: spacing.lg },
  dayGroup: { gap: spacing.xs, paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  dayLabel: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, lineHeight: 14, letterSpacing: 1.04, color: colors.textMuted },
  dayLabelToday: { color: colors.accentText },
  // Flush with the day label and the heading above it (the rows were indented 12pt past both).
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  thumb: { width: 44, height: 66, borderRadius: radii.sm, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  rowText: { flex: 1, minWidth: 0, gap: spacing.xs },
  rowTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  rowSub: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  tags: { flexShrink: 0, maxWidth: '46%', alignItems: 'flex-end', gap: 4 },
  tag: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: 3, paddingHorizontal: spacing.sm, borderRadius: radii.badge, backgroundColor: colors.surfaceRaised },
  tagNow: { backgroundColor: colors.accentSecondaryFill },
  tagText: { flexShrink: 1, fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, color: colors.textSecondary },
  tagNowText: { color: colors.onAccentSecondaryFill },
  skeletonLine: { width: '40%', height: 12, borderRadius: 6, backgroundColor: colors.border },
  skeletonTitle: { width: '60%', height: 16 },
  empty: { alignItems: 'center', gap: 4, paddingVertical: 48 },
  emptyTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary, textAlign: 'center' },
  emptyBody: { maxWidth: 320, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },
});
