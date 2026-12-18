/**
 * Insights (Figma "Mobile / Insights"; Stage B). The iPhone counterpart of
 * web's components/stageB/InsightsStageB.jsx and InsightsStageBView.jsx, shown
 * by app/(app)/insights.tsx in place of the current screen while both
 * STAGE_B_ENABLED and INSIGHTS_ENABLED are on. Every figure is
 * @plot/core/insightsStageB.js and every word is copy/insightsStageB.js, so
 * the two apps count and say the same things.
 *
 * Nothing is read or gated in a new way. The history is the app's own
 * (useAppData), TMDB's details come from useHistoryDetails, and the Premium
 * rule, the upgrade sheet (reason "stats", which reports the gate itself) and
 * the events are the current screen's: one INSIGHTS_OPENED per visit, or the
 * activation nudge events on an account with nothing logged.
 *
 * Four tiles, how the watching splits by kind, the genres watched most, and
 * Premium's cards (which days, compared with your usual, hot takes). A Free
 * viewer sees one Premium card in their place; it opens the upgrade sheet.
 *
 * Where it departs from web, because this is a phone: the period pill opens a
 * sheet, "Find a title" opens the search screen, and an import source opens
 * the import sheet the current screen opens.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { activationNudgeSources } from '@plot/core/activationNudge.js';
import { getConfig } from '@plot/core/config.js';
import { IMPORT_ENTRY_POINTS } from '@plot/core/importPipeline.js';
import { FREE_PERIODS, INSIGHT_PERIODS, insightsOpenedProps, periodEntries } from '@plot/core/insights.js';
import { insightPeriodFor, insightsSummary, insightsTypeKey, type InsightBar, type InsightTake, type InsightTile } from '@plot/core/insightsStageB.js';
import { isPremiumProfile } from '@plot/core/premium.js';
import { useGenres } from '@plot/core/useGenres.js';
import { useHistoryDetails } from '@plot/core/useHistoryDetails.js';
import { COMMON } from '@plot/core/copy/common.js';
import { INSIGHTS_STAGE_B } from '@plot/core/copy/insightsStageB.js';
import { writeStorage } from '../../lib/storage';
import { track, EVENTS } from '../../lib/analytics';
import { PREMIUM_SETTINGS_PATH } from '../../lib/premium';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import BottomSheet from '../BottomSheet';
import Icon from '../Icon';
import { IconChevronLeft } from '../icons';
import ImportHistoryModal from '../ImportHistoryModal';
import UpgradeSheet from '../UpgradeSheet';

const I = INSIGHTS_STAGE_B;
type Period = 'month' | 'year' | 'all';
const PERIODS: Period[] = [INSIGHT_PERIODS.MONTH, INSIGHT_PERIODS.YEAR, INSIGHT_PERIODS.ALL];
const TILE_LABELS: Record<InsightTile['id'], string> = I.tiles;
const KIND_LABELS: Record<string, string> = I.kinds;
const HIT = { top: 6, bottom: 6, left: 6, right: 6 };
const NO_ROWS: never[] = [];

type Styles = ReturnType<typeof makeStyles>;
type Genre = { id: number; name: string };
type ImportSource = { id: string; name: string };

/** The catalog words a tile's label in lower case for the current page's sentence; a tile is a label. */
const sentenceCase = (label: string) => label.charAt(0).toUpperCase() + label.slice(1);

function tileValue(tile: InsightTile): string {
  if (tile.value == null) return I.none;
  if (tile.id === 'streak') return I.streakDays(tile.value);
  if (tile.id === 'stars') return I.starsValue(tile.value);
  return String(tile.value);
}

export default function InsightsStageB() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { open: openPanel } = useMediaPanel();
  const { history, profile, userId } = useAppData();
  const { genres } = useGenres();
  const premium = !!isPremiumProfile(profile);
  const today = useMemo(() => new Date(), []);
  const year = today.getFullYear();
  const entries: unknown[] = history.entries || NO_ROWS;
  const loading = !!history.loading;
  const hasAny = entries.length > 0;
  const [chosen, setChosen] = useState<Period>(INSIGHT_PERIODS.YEAR);
  // A Free viewer never sits on All time, even if they lose Premium mid-visit.
  const period: Period = insightPeriodFor(chosen, premium);
  // Details for the period, plus the year the watching type can fall back on.
  const detailRows = useMemo(() => {
    const inPeriod: unknown[] = periodEntries(entries, period, today);
    const inYear: unknown[] = periodEntries(entries, INSIGHT_PERIODS.YEAR, today);
    return [...new Set([...inPeriod, ...inYear])];
  }, [entries, period, today]);
  const { details, loading: working } = useHistoryDetails(detailRows);
  const summary = useMemo(
    () => insightsSummary({
      entries, period, premium, now: today, details,
      genreName: (id: number) => (genres as Genre[]).find(genre => genre.id === id)?.name ?? null,
    }),
    [entries, period, premium, today, details, genres],
  );
  // The Library's Insights card names the type from here (insightsTypeKey).
  const typeName = !working && summary.type ? summary.type.name : null;
  useEffect(() => {
    if (userId && typeName) void writeStorage(insightsTypeKey(userId), typeName);
  }, [userId, typeName]);
  const importSources: ImportSource[] = useMemo(() => activationNudgeSources(getConfig()), []);

  // The upgrade sheet for deeper stats; it reports the gate itself, as on the current screen.
  const [gate, setGate] = useState(false);
  const [picking, setPicking] = useState(false);
  const [importSource, setImportSource] = useState<string | null>(null);

  // One event per visit. An empty account counts as the nudge being shown.
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current || loading) return;
    sent.current = true;
    if (hasAny) track(EVENTS.INSIGHTS_OPENED, insightsOpenedProps({ premium, source: 'mobile' }));
    else track(EVENTS.ACTIVATION_NUDGE_SHOWN, { surface: 'insights' });
  }, [loading, hasAny, premium]);

  const back = () => { if (router.canGoBack()) router.back(); else router.replace('/(app)' as Href); };
  const unlock = () => setGate(true);
  const findTitle = () => {
    if (!hasAny) track(EVENTS.ACTIVATION_NUDGE_ADD_CLICKED, { surface: 'insights' });
    router.push('/(app)/search' as Href);
  };
  const startImport = (id: string) => {
    track(EVENTS.ACTIVATION_NUDGE_IMPORT_CLICKED, { surface: 'insights', source: id });
    setImportSource(id);
  };
  const periodName = (id: Period): string => (id === INSIGHT_PERIODS.YEAR ? I.yearChip(year) : I.periods[id]);
  const locked = (id: Period) => !premium && !FREE_PERIODS.includes(id);
  const choosePeriod = (id: Period) => {
    setPicking(false);
    if (locked(id)) unlock(); else setChosen(id);
  };

  const { taste } = summary;
  const sentence = [taste.finishRate != null ? I.finishRate(taste.finishRate) : null, taste.line].filter(Boolean).join(' ');
  const weekdayBars: InsightBar[] | null = summary.weekdayBars;
  const shifts: string[] | null = summary.shifts;
  const takes: InsightTake[] = summary.takes;

  return (
    <>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.page, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.head}>
          <TouchableOpacity style={styles.back} onPress={back} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={I.back}>
            <IconChevronLeft size={24} color={colors.textPrimary} />
          </TouchableOpacity>
          <Text style={styles.heading} numberOfLines={1} accessibilityRole="header">{I.title}</Text>
          {hasAny && !loading ? (
            <TouchableOpacity
              style={styles.period}
              activeOpacity={0.75}
              onPress={() => setPicking(true)}
              hitSlop={{ top: 7, bottom: 7, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`${I.periodLabel}: ${periodName(period)}`}
            >
              <Text style={styles.periodText} numberOfLines={1}>{periodName(period)}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {loading ? (
          <View style={styles.tiles} accessible accessibilityRole="progressbar" accessibilityLabel={I.loading}>
            {Array.from({ length: 4 }, (_, i) => <View key={i} style={styles.tile} />)}
          </View>
        ) : !hasAny ? (
          <View style={[styles.card, styles.start]}>
            <Text style={styles.cardTitle} accessibilityRole="header">{I.start.title}</Text>
            <View style={styles.actions}>
              <Action label={I.start.findTitle} onPress={findTitle} primary styles={styles} />
              {importSources.map(source => (
                <Action key={source.id} label={source.name} accessibilityLabel={I.start.importFrom(source.name)} onPress={() => startImport(source.id)} styles={styles} />
              ))}
            </View>
          </View>
        ) : (
          <>
            <View style={styles.tiles}>
              {(summary.tiles as InsightTile[]).map(tile => (
                // Four tiles across a phone leave no room for the change on last year, as on web's phone layout.
                <View key={tile.id} style={styles.tile} accessible accessibilityLabel={`${sentenceCase(TILE_LABELS[tile.id])}: ${tileValue(tile)}`}>
                  <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{tileValue(tile)}</Text>
                  <Text style={styles.tileLabel} numberOfLines={2}>{sentenceCase(TILE_LABELS[tile.id])}</Text>
                </View>
              ))}
            </View>
            {working ? <Text style={styles.working} accessibilityLiveRegion="polite">{I.working}</Text> : null}

            {summary.count === 0 ? (
              <View style={[styles.card, styles.start]}>
                <Text style={styles.cardTitle} accessibilityRole="header">{I.periodEmpty(periodName(period))}</Text>
                <View style={styles.actions}>
                  <Action label={I.logMore} onPress={findTitle} primary styles={styles} />
                </View>
              </View>
            ) : (
              <>
                <View style={styles.card}>
                  <Text style={styles.cardTitle} accessibilityRole="header">{I.kindsHeading}</Text>
                  <Bars bars={summary.kindBars} label={id => KIND_LABELS[id]} labelWidth={70} styles={styles} />
                </View>

                <View style={[styles.card, styles.cardTaste]}>
                  <Text style={styles.cardTitle} accessibilityRole="header">{I.tasteHeading}</Text>
                  {taste.genres.length > 0 ? (
                    <View style={styles.tags}>
                      {(taste.genres as Genre[]).map(genre => (
                        // Genres wear the pale tint with charcoal text, never pink type.
                        <View key={genre.id} style={styles.tag}><Text style={styles.tagText} numberOfLines={1}>{genre.name.toUpperCase()}</Text></View>
                      ))}
                    </View>
                  ) : null}
                  <Text style={styles.sentence}>{sentence || I.tasteLocked}</Text>
                </View>

                {!premium ? (
                  <View style={[styles.card, styles.premium]}>
                    <View style={styles.premiumText}>
                      <Text style={styles.premiumTitle} accessibilityRole="header">{I.premium.title}</Text>
                      <Text style={styles.premiumBody}>{I.premium.body}</Text>
                    </View>
                    <TouchableOpacity style={styles.premiumPill} activeOpacity={0.75} onPress={unlock} hitSlop={{ top: 7, bottom: 7, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel={I.premium.open}>
                      <Text style={styles.premiumPillText} numberOfLines={1}>{I.premium.pill}</Text>
                      {/* The sage spark marks Premium. */}
                      <Icon name="spark" size={11} color={colors.accentSecondary} filled />
                    </TouchableOpacity>
                  </View>
                ) : null}

                {shifts ? (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle} accessibilityRole="header">{I.usualHeading}</Text>
                    {shifts.length
                      ? <View style={styles.lines}>{shifts.map(line => <Text key={line} style={styles.sentence}>{line}</Text>)}</View>
                      : <Text style={styles.sentence}>{I.usualSame}</Text>}
                  </View>
                ) : null}

                {takes.length > 0 ? (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle} accessibilityRole="header">{I.hotTakesHeading}</Text>
                    <View style={styles.takes}>
                      {takes.map(take => (
                        <TouchableOpacity key={take.key} style={styles.take} activeOpacity={0.7} onPress={() => openPanel(take.tmdbId, take.mediaType)} accessibilityRole="button" accessibilityLabel={I.open(take.title)}>
                          <Text style={styles.takeTitle} numberOfLines={1}>{take.title}</Text>
                          <Text style={[styles.takeFigure, styles.takeYou]} numberOfLines={1}>{I.hotTakeYou(take.you)}</Text>
                          <Text style={[styles.takeFigure, styles.takeCrowd]} numberOfLines={1}>{I.hotTakeCrowd(take.crowd)}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                ) : null}

                {/* One column on a phone: the frame's cards first, Premium's own after them, as on web. */}
                {weekdayBars ? (
                  <View style={styles.card}>
                    <Text style={styles.cardTitle} accessibilityRole="header">{I.weekdaysHeading}</Text>
                    <Bars bars={weekdayBars} label={id => I.weekdays[Number(id)]} labelWidth={88} styles={styles} />
                  </View>
                ) : null}
              </>
            )}
          </>
        )}
      </ScrollView>

      <BottomSheet visible={picking} onClose={() => setPicking(false)} title={I.periodLabel} closeLabel={COMMON.done}>
        <View accessibilityRole="radiogroup" accessibilityLabel={I.periodLabel}>
          {PERIODS.map(id => {
            const on = period === id;
            return (
              <TouchableOpacity
                key={id}
                style={styles.sheetRow}
                activeOpacity={0.7}
                onPress={() => choosePeriod(id)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={locked(id) ? I.lockedPeriod(periodName(id)) : periodName(id)}
              >
                <Text style={[styles.sheetText, on && styles.sheetTextOn]} numberOfLines={1}>{periodName(id)}</Text>
                {on ? <Icon name="check" size={18} color={colors.accent} /> : null}
                {locked(id) ? <Icon name="spark" size={14} color={colors.accentSecondary} filled /> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomSheet>
      <UpgradeSheet visible={gate} reason="stats" onClose={() => setGate(false)} onCompare={() => router.push(PREMIUM_SETTINGS_PATH as Href)} />
      {importSource && userId ? (
        <ImportHistoryModal userId={userId} entry={IMPORT_ENTRY_POINTS.IMPORT_PAGE} initialPlatform={importSource as never} onClose={() => setImportSource(null)} />
      ) : null}
    </>
  );
}

/** Bars on a plain track: the accent is the chart's one voice. */
function Bars({ bars, label, labelWidth, styles }: { bars: InsightBar[]; label: (id: string) => string; labelWidth: number; styles: Styles }) {
  return (
    <View style={styles.bars}>
      {bars.map(bar => (
        <View key={bar.id} style={styles.bar} accessible accessibilityLabel={I.barCount(label(bar.id), bar.count)}>
          <Text style={[styles.barLabel, { width: labelWidth }]} numberOfLines={1}>{label(bar.id)}</Text>
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${bar.share * 100}%` }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

function Action({ label, accessibilityLabel, onPress, primary = false, styles }: {
  label: string; accessibilityLabel?: string; onPress: () => void; primary?: boolean; styles: Styles;
}) {
  return (
    <TouchableOpacity style={[styles.action, primary && styles.actionPrimary]} activeOpacity={0.75} onPress={onPress} accessibilityRole="button" accessibilityLabel={accessibilityLabel}>
      <Text style={[styles.actionText, primary && styles.actionTextPrimary]} numberOfLines={1}>{label}</Text>
    </TouchableOpacity>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: spacing.lg, gap: 14 },

  // ── Back, the heading and the period pill ──
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  back: { marginLeft: -4, padding: 4 },
  heading: { flex: 1, minWidth: 0, fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.64, color: colors.textPrimary },
  period: { minHeight: 30, justifyContent: 'center', paddingVertical: 5, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill },
  periodText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },

  // ── Tiles ──
  tiles: { flexDirection: 'row', gap: spacing.sm },
  tile: { flex: 1, minWidth: 0, minHeight: 76, alignItems: 'center', gap: 2, paddingVertical: 14, paddingHorizontal: 6, borderRadius: radii.md, backgroundColor: colors.surface },
  tileValue: { maxWidth: '100%', fontFamily: fontFamily.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.44, color: colors.textPrimary },
  tileLabel: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted, textAlign: 'center' },
  working: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },

  // ── Cards ──
  card: { gap: 14, padding: spacing.lg, borderRadius: radii.md, backgroundColor: colors.surface },
  cardTaste: { gap: 10 },
  cardTitle: { fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: -0.18, color: colors.textPrimary },
  bars: { gap: 14 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  barLabel: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  barTrack: { flex: 1, minWidth: 0, height: 8, borderRadius: radii.pill, overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  barFill: { height: 8, borderRadius: radii.pill, backgroundColor: colors.accent },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { paddingVertical: 3, paddingHorizontal: spacing.sm, borderRadius: radii.badge, backgroundColor: colors.accentDim },
  tagText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, color: colors.textPrimary },
  sentence: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  lines: { gap: 6 },
  takes: { marginVertical: -6 },
  take: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.md, paddingVertical: 6 },
  takeTitle: { flex: 1, minWidth: 0, fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  takeFigure: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18 },
  takeYou: { color: colors.rating },
  takeCrowd: { color: colors.textMuted },

  // ── Premium: the sage spark, on a quiet pill ──
  premium: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  premiumText: { flex: 1, minWidth: 0, gap: 2 },
  premiumTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  premiumBody: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  premiumPill: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 30, paddingVertical: 5, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  premiumPillText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },

  // ── Nothing logged ──
  start: { alignItems: 'flex-start' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { minHeight: 36, justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  actionPrimary: { borderColor: colors.accentFill, backgroundColor: colors.accentFill },
  actionText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },
  actionTextPrimary: { fontFamily: fontFamily.sansBold, color: colors.onAccentFill },

  // ── The period sheet ──
  sheetRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, minHeight: 44 },
  sheetText: { flex: 1, minWidth: 0, fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  sheetTextOn: { fontFamily: fontFamily.sansBold },
});
