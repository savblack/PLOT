/**
 * History (Figma "Mobile / History"; Stage B). The iPhone counterpart of
 * web's components/stageB/HistoryStageB.jsx and HistoryStageBView.jsx, shown
 * by app/(app)/history.tsx while STAGE_B_ENABLED is on (with it off that
 * address still hands over to Library). The months, the kind chips, the day
 * and the stars are @plot/core/historyStageB.js and the wording is
 * copy/historyStageB.js, so the two apps group and say the same things. The
 * rows are the watch history the app already holds (useAppData().history).
 *
 * Kind chips, then one card per month, newest first. A row is a title, what
 * kind it is, the day it was watched and the stars it was given. Stars are
 * shown, not set: rating happens on the title's own panel, which a row opens.
 *
 * Where it departs from web: an account with nothing logged sees the plain
 * empty message, not the "add your first title" card, because the phone's
 * card (components/ActivationNudge.tsx) reports itself as Home's.
 */
import { useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Polygon } from 'react-native-svg';
import { displayPosterPath } from '@plot/core/artwork.js';
import {
  historyMonths, historyStarFills, HISTORY_KINDS, HISTORY_MONTHS_STEP,
  type HistoryKind, type HistoryMonth, type HistoryRow,
} from '@plot/core/historyStageB.js';
import { ratingToStars } from '@plot/core/ratings.js';
import { useUserArtwork } from '@plot/core/useUserArtwork.js';
import { HISTORY_STAGE_B } from '@plot/core/copy/historyStageB.js';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { posterUrl, Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useMediaPanel } from '../../contexts/MediaPanelContext';
import Icon from '../Icon';
import { IconChevronLeft } from '../icons';

const H = HISTORY_STAGE_B;
const KINDS = HISTORY_KINDS as readonly HistoryKind[];
const CHIP_LABELS: Record<HistoryKind, string> = H.kinds;
const KIND_NAMES: Record<HistoryRow['kind'], string> = H.kindNames;
const KIND_ICONS = { movie: 'film', tv: 'tv', anime: 'bolt' } as const;
const STAR = '12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2';
const STAR_SIZE = 14;
const HIT = { top: 6, bottom: 6, left: 6, right: 6 };
const NO_ROWS: never[] = [];

type Styles = ReturnType<typeof makeStyles>;

export default function HistoryStageB() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { open: openPanel } = useMediaPanel();
  const { history } = useAppData();
  const artwork = useUserArtwork();
  const entries: unknown[] = history.entries || NO_ROWS;
  const loading = !!history.loading;
  const [kind, setKind] = useState<HistoryKind>('all');
  // A long history opens on its newest months; the rest are one press away.
  const [shown, setShown] = useState(HISTORY_MONTHS_STEP);
  const months: HistoryMonth[] = useMemo(() => historyMonths(entries, kind), [entries, kind]);
  const empty = entries.length > 0 ? H.kindEmpty : H.empty;

  const back = () => { if (router.canGoBack()) router.back(); else router.replace('/(app)/my-lists' as Href); };
  const art = (row: HistoryRow) => posterUrl(displayPosterPath(artwork.apply(row.entry)), 'w92');

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.page, { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xl }]}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.head}>
        <TouchableOpacity style={styles.back} onPress={back} hitSlop={HIT} accessibilityRole="button" accessibilityLabel={H.back}>
          <IconChevronLeft size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.heading} numberOfLines={1} accessibilityRole="header">{H.title}</Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.bleed}
        contentContainerStyle={styles.chips}
        accessibilityRole="radiogroup"
        accessibilityLabel={H.kindsLabel}
      >
        {KINDS.map(id => {
          const on = kind === id;
          return (
            <TouchableOpacity
              key={id}
              style={[styles.chip, on && styles.chipOn]}
              activeOpacity={0.75}
              onPress={() => { setShown(HISTORY_MONTHS_STEP); setKind(id); }}
              hitSlop={{ top: 7, bottom: 7 }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>{CHIP_LABELS[id]}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {loading ? (
        <View style={styles.month} accessible accessibilityRole="progressbar" accessibilityLabel={H.loading}>
          <View style={[styles.skeleton, styles.skeletonHeading]} />
          <View style={styles.card}>
            {Array.from({ length: 4 }, (_, i) => (
              <View key={i} style={styles.row}>
                <View style={styles.thumb} />
                <View style={[styles.skeleton, styles.skeletonLine]} />
              </View>
            ))}
          </View>
        </View>
      ) : months.length === 0 ? (
        <View style={styles.empty} accessibilityLiveRegion="polite">
          <Text style={styles.emptyTitle}>{empty.title}</Text>
          <Text style={styles.emptyBody}>{empty.body}</Text>
        </View>
      ) : (
        <>
          {months.slice(0, shown).map(month => (
            <View key={month.key} style={styles.month}>
              <Text style={styles.monthHeading} accessibilityRole="header">{H.monthHeading(month.label, month.finished)}</Text>
              <View style={styles.card}>
                {month.rows.map(row => (
                  <Row key={row.key} row={row} img={art(row)} onOpen={() => openPanel(row.tmdbId, row.mediaType)} styles={styles} colors={colors} />
                ))}
              </View>
            </View>
          ))}
          {months.length > shown ? (
            <TouchableOpacity style={styles.more} activeOpacity={0.75} onPress={() => setShown(n => n + HISTORY_MONTHS_STEP)} accessibilityRole="button">
              <Text style={styles.moreText} numberOfLines={1}>{H.showEarlier}</Text>
            </TouchableOpacity>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

function Row({ row, img, onOpen, styles, colors }: {
  row: HistoryRow; img: string | null; onOpen: () => void; styles: Styles; colors: Palette;
}) {
  return (
    <TouchableOpacity style={styles.row} activeOpacity={0.7} onPress={onOpen} accessibilityRole="button" accessibilityLabel={H.open(row.title)}>
      <View style={styles.thumb}>
        {img ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : null}
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>{row.title}</Text>
        <View style={styles.rowMeta}>
          {/* Neutral on purpose: what kind a title is is information, not a signal. */}
          <View style={styles.kind}>
            <Icon name={KIND_ICONS[row.kind]} size={12} color={colors.textSecondary} />
            <Text style={styles.kindText} numberOfLines={1}>{KIND_NAMES[row.kind].toUpperCase()}</Text>
          </View>
          <Text style={styles.when} numberOfLines={1}>{H.watchedOn(row.day)}</Text>
          {row.dnf ? <Text style={styles.when} numberOfLines={1}>{H.didNotFinish}</Text> : null}
        </View>
      </View>
      {row.rating > 0 ? <Stars rating={row.rating} styles={styles} colors={colors} /> : null}
    </TouchableOpacity>
  );
}

/** Five stars, shown and not set. A half is the filled star cut to its left half. */
function Stars({ rating, styles, colors }: { rating: number; styles: Styles; colors: Palette }) {
  const fills: number[] = historyStarFills(rating);
  return (
    <View style={styles.stars} accessible accessibilityRole="image" accessibilityLabel={H.stars(ratingToStars(rating))}>
      {fills.map((fill, i) => (
        <View key={i} style={styles.star}>
          <Svg width={STAR_SIZE} height={STAR_SIZE} viewBox="0 0 24 24">
            <Polygon points={STAR} fill="none" stroke={colors.textSecondary} strokeWidth={2} strokeLinejoin="round" />
          </Svg>
          {fill > 0 ? (
            <View style={[styles.starFill, { width: (STAR_SIZE * fill) / 100 }]}>
              <Svg width={STAR_SIZE} height={STAR_SIZE} viewBox="0 0 24 24">
                <Polygon points={STAR} fill={colors.rating} stroke={colors.rating} strokeWidth={2} strokeLinejoin="round" />
              </Svg>
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: spacing.lg, gap: 14 },
  // A sideways row runs to the screen's edges; its first item lines up with the page.
  bleed: { flexGrow: 0, marginHorizontal: -spacing.lg },

  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  back: { marginLeft: -4, padding: 4 },
  heading: { flex: 1, minWidth: 0, fontFamily: fontFamily.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.64, color: colors.textPrimary },

  // ── Kind chips ──
  chips: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg },
  chip: { minHeight: 30, justifyContent: 'center', paddingVertical: 5, paddingHorizontal: 10, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill },
  chipOn: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  chipText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  chipTextOn: { color: colors.bg },

  // ── A month ──
  month: { gap: spacing.sm },
  monthHeading: { fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, letterSpacing: -0.18, color: colors.textPrimary },
  card: { paddingVertical: spacing.xs, paddingHorizontal: spacing.lg, borderRadius: radii.md, backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10 },
  thumb: { width: 36, height: 54, borderRadius: radii.badge, overflow: 'hidden', backgroundColor: colors.surfaceSunken },
  rowText: { flex: 1, minWidth: 0, gap: spacing.xs },
  rowTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  rowMeta: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, overflow: 'hidden' },
  kind: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, paddingHorizontal: spacing.sm, borderRadius: radii.badge, backgroundColor: colors.surfaceRaised },
  kindText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, color: colors.textSecondary },
  when: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },

  // ── Stars: shown, not set ──
  stars: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  star: { width: STAR_SIZE, height: STAR_SIZE },
  starFill: { position: 'absolute', top: 0, left: 0, height: STAR_SIZE, overflow: 'hidden' },

  more: { alignSelf: 'center', minHeight: 36, justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radii.pill, backgroundColor: colors.surfaceRaised },
  moreText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textPrimary },

  empty: { alignItems: 'center', gap: 4, paddingVertical: 64 },
  emptyTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary, textAlign: 'center' },
  emptyBody: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, textAlign: 'center' },

  skeleton: { borderRadius: 7, backgroundColor: colors.surfaceSunken },
  skeletonHeading: { width: 180, height: 24 },
  skeletonLine: { flex: 1, height: 14 },
});
