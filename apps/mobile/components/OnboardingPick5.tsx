/**
 * Stage B onboarding, step 1: "Pick 5 to get going" (Figma, Plot design
 * system, "Stage B / Onboarding · Pick 5 · Mobile 390"). The mobile
 * counterpart of web's pages/OnboardingPick5.jsx, shown by
 * app/onboarding/seed.tsx in place of the old poster grid while
 * STAGE_B_ENABLED is on. The titles, the tabs, the search and the rules for
 * a pick all come from @plot/core/onboardingPick5.js, so the two apps cannot
 * drift. Pick 5 is the whole of setup: Continue saves the picks and opens
 * Home, where the "Get set up" card asks about services. The grid scrolls
 * on, fetching the next stretch of the list as its end nears.
 *
 * Where it departs from the mockup, on purpose (the same two as web): real
 * posters carry their own title, so only the kind label is set on the
 * artwork; and the search field web has is kept here too.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dimensions, FlatList, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import Svg, { Path } from 'react-native-svg';
import { ONBOARDING_FLOW } from '@plot/core/copy/onboardingFlow.js';
import { ICON_PATHS } from '@plot/core/icons.js';
import { ONBOARDING_PROGRESS } from '@plot/core/onboardingSetup.js';
import {
  PICK_TABS, PICK_TARGET, pickKey, pickKind, pickProgress, pickStatus, useOnboardingPickTitles,
  type PickStatus, type PickTab,
} from '@plot/core/onboardingPick5.js';
import { TILE_LOAD_TIMEOUT_MS, tileLoadPayload } from '@plot/core/onboardingTileTimer.js';
import { IMPORT_ENTRY_POINTS } from '@plot/core/importPipeline.js';
import { importSourceName } from '@plot/core/importJobs.js';
import { tmdb } from '../lib/tmdb';
import { posterUrl, Palette, alpha, fontFamily, fontSize, spacing, radii } from '../lib/tokens';
import { useTheme } from '../contexts/ThemeContext';
import { track, EVENTS } from '../lib/analytics';
import { useOnboardingFlow, type PickedTitle } from '../contexts/OnboardingFlowContext';
import { useAppData } from '../contexts/AppDataContext';
import { useImportStart } from '../hooks/useImportStart';
import { TextLink } from './Button';
import { IconChevronDown, IconChevronRight } from './icons';
import Icon from './Icon';
import ImportSourceLanes, { ImportPill } from './ImportSourceLanes';
import ImportSourceSheet from './ImportSourceSheet';
import SearchField from './SearchField';
import { EmptyNote } from './EmptyState';

const F = ONBOARDING_FLOW;
const P = F.pick5;

const COLUMNS = 2;
const GUTTER = spacing.md;
const CONTENT_W = Math.min(Dimensions.get('window').width, 420) - spacing.lg * 2;
const TILE_W = (CONTENT_W - GUTTER * (COLUMNS - 1)) / COLUMNS;
// Skip and Continue ride a glass bar at the foot; the list ends clear of it.
const BAR_H = 68;
// Placeholder tiles while a tab loads: two rows in the grid's own shape.
const SKELETON: Array<{ id: number }> = Array.from({ length: COLUMNS * 2 }, (_, i) => ({ id: -1 - i }));
// The reliability gate times the first screenful: two rows.
const TIMED_TILES = COLUMNS * 2;

type Tile = PickedTitle | { id: number };
const isSkeleton = (item: Tile) => item.id < 0 && !('media_type' in item);

export default function OnboardingPick5() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, resolved } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const flow = useOnboardingFlow();
  const { user } = useAppData();
  const userId = user?.id ?? null;

  const titles = useOnboardingPickTitles(tmdb);
  const { picks } = flow;

  // The import sources fold behind one row, as on web below 1024px.
  const [showSources, setShowSources] = useState(!!flow.importSource);
  const { setImportSource, setImportJob } = flow;
  const onStarted = useCallback((id: string, job: { id: string }) => { setImportSource(id); setImportJob(job); }, [setImportSource, setImportJob]);
  const start = useImportStart({ userId, entry: IMPORT_ENTRY_POINTS.ONBOARDING, onStarted });
  const queued = start.jobs.length > 0;
  const progress = pickProgress(picks, { importQueued: queued });

  // ── Tile load timing for the reliability gate (as the old grid, seed.tsx) ──
  // The clock starts at mount, before TMDB answers. It measures the first
  // screenful of posters through onLoad/onError, with a 10 s hard timeout.
  const tileTimer = useRef({ fired: false, startMs: 0, measured: 0, settled: 0, loaded: 0 });
  const fireTiles = useCallback((timedOut: boolean) => {
    const t = tileTimer.current;
    if (t.fired) return;
    t.fired = true;
    track(EVENTS.ONBOARDING_TILES_LOADED, tileLoadPayload({
      step: 'seed', tileCount: t.measured, loadedCount: t.loaded,
      startMs: t.startMs, endMs: Date.now(), timedOut,
    }));
  }, []);
  useEffect(() => {
    tileTimer.current.startMs = Date.now();
    const timeout = setTimeout(() => fireTiles(true), TILE_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [fireTiles]);
  const firstCount = titles.loading || titles.hasQuery ? 0 : titles.items.length;
  useEffect(() => {
    const t = tileTimer.current;
    if (!t.fired && t.measured === 0 && firstCount > 0) t.measured = Math.min(firstCount, TIMED_TILES);
  }, [firstCount]);
  const onTileSettled = useCallback((loaded: boolean) => {
    const t = tileTimer.current;
    if (t.fired || t.settled >= t.measured) return;
    t.settled++;
    if (loaded) t.loaded++;
    if (t.measured > 0 && t.settled >= t.measured) fireTiles(false);
  }, [fireTiles]);

  // Skip saves nothing and goes straight to Home, exactly as the old step 1
  // (seed.tsx) and web: the picks are forgotten on purpose (decided
  // 2026-11-16), the write lands before anyone navigates, and every tap is
  // tracked so rage-clicks still show up in the gate.
  const committedRef = useRef(false);
  const skipClickRef = useRef({ step: '', time: 0 });
  const skip = async () => {
    const now = Date.now();
    const stepName = showSources ? 'import' : 'seed';
    const prev = skipClickRef.current;
    const repeat = prev.step === stepName && now - prev.time < 3000;
    skipClickRef.current = { step: stepName, time: now };
    const trackSkip = () => track(EVENTS.ONBOARDING_SKIP_CLICKED, { step: ONBOARDING_PROGRESS[stepName as keyof typeof ONBOARDING_PROGRESS], response_ms: Date.now() - now, repeat });
    if (committedRef.current) { trackSkip(); return; }
    committedRef.current = true;
    flow.completeStep(stepName as never, { skipped: true });
    const ok = await flow.save({ skipSeeds: true, skipServices: true });
    trackSkip();
    if (!ok) { committedRef.current = false; return; }
    router.replace('/(app)');
  };

  const pickSource = (id: string) => {
    flow.setImportSource(id);
    start.pick(id);
  };
  // Closing the sources only forgets the picked one while nothing is queued.
  const toggleSources = () => {
    if (showSources) {
      start.close();
      if (!queued) flow.setImportSource(null);
    }
    setShowSources(v => !v);
  };
  const closeSheet = () => { start.close(); };

  // Continue is the end of setup. Same guard as Skip: the write lands before
  // anyone navigates, and a failed save stays here so it can be retried.
  const onContinue = async () => {
    if (committedRef.current) return;
    committedRef.current = true;
    flow.completeStep('seed');
    const ok = await flow.save({ skipServices: true });
    if (!ok) { committedRef.current = false; return; }
    router.replace('/(app)');
  };

  const failed = titles.searchFailed || titles.loadFailed;
  const waiting = titles.loading || (titles.hasQuery && titles.searching && titles.items.length === 0);
  const data: Tile[] = waiting ? SKELETON : titles.items;

  const header = (
    <View>
      <View
        style={styles.meter}
        accessible
        accessibilityRole="image"
        accessibilityLabel={P.meterLabel(progress.count, PICK_TARGET)}
      >
        <View style={styles.meterBar}>
          {Array.from({ length: PICK_TARGET }, (_, i) => (
            <View key={i} style={[styles.meterSeg, i < progress.count && styles.meterSegOn]} />
          ))}
        </View>
        <Text style={styles.meterCount}>{`${progress.count} ${P.ofTarget(PICK_TARGET)}`}</Text>
      </View>

      <Text style={styles.title} accessibilityRole="header">{P.title}</Text>
      <Text style={styles.sub}>{P.subtitleShort}</Text>

      <ImportPill pill={start.pill} />
      <TouchableOpacity
        style={styles.importRow}
        onPress={toggleSources}
        accessibilityRole="button"
        accessibilityState={{ expanded: showSources }}
      >
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.textPrimary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <Path d={ICON_PATHS.upload} />
        </Svg>
        <View style={styles.importText}>
          <Text style={styles.importTitle}>{P.express.rowTitle}</Text>
          <Text style={styles.importBody} numberOfLines={1}>{P.express.rowBody}</Text>
        </View>
        {showSources
          ? <IconChevronDown size={18} color={colors.textMuted} />
          : <IconChevronRight size={18} color={colors.textMuted} />}
      </TouchableOpacity>
      {showSources ? (
        <View style={styles.sources}>
          <ImportSourceLanes jobs={start.jobs} current={start.current} connectedIds={start.connectedIds} onPick={pickSource} />
          <Text style={styles.note}>{start.current ? F.importSources.queuedNote(importSourceName(start.current.source)) : P.express.counts}</Text>
        </View>
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabs}
        accessibilityRole="radiogroup"
        accessibilityLabel={P.tabsLabel}
      >
        {PICK_TABS.map((id: PickTab) => {
          const on = titles.tab === id;
          return (
            <TouchableOpacity
              key={id}
              style={[styles.tab, on && styles.tabOn]}
              onPress={() => titles.setTab(id)}
              activeOpacity={0.75}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.tabText, on && styles.tabTextOn]}>{P.tabs[id]}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <SearchField
        style={styles.search}
        placeholder={P.searchPlaceholder}
        value={titles.query}
        onChangeText={titles.setQuery}
      />

      {failed ? (
        <View style={styles.inlineError} accessibilityLiveRegion="polite">
          <Text style={styles.inlineErrorText}>{titles.searchFailed ? F.seed.searchError : P.loadError}</Text>
          <TextLink tone="accent" label={F.seed.retry} onPress={titles.searchFailed ? titles.retrySearch : titles.retryLoad} />
        </View>
      ) : null}
    </View>
  );

  const renderTile = ({ item }: { item: Tile }) => {
    if (isSkeleton(item)) {
      return (
        <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={[styles.cover, styles.skeleton]} />
          <View style={[styles.skeletonLine, styles.skeleton]} />
          <View style={[styles.action, styles.skeleton, styles.skeletonPill]} />
        </View>
      );
    }
    const title = item as PickedTitle;
    const status: PickStatus | null = pickStatus(picks, title);
    const label = title.title || title.name || F.untitled;
    const kind = P.kinds[pickKind(title)];
    const img = posterUrl(title.poster_path, 'w342');
    return (
      <View style={styles.tile}>
        {/* The artwork is the quick way in: one tap wants it, another takes it back. */}
        <TouchableOpacity
          style={styles.cover}
          activeOpacity={0.85}
          onPress={() => (status ? flow.removePick(title) : flow.answerPick(title, 'want'))}
          accessibilityRole="button"
          accessibilityLabel={status ? P.removeLabel(label) : P.wantLabel(label)}
        >
          {img
            ? <Image source={{ uri: img }} style={StyleSheet.absoluteFill} resizeMode="cover" onLoad={() => onTileSettled(true)} onError={() => onTileSettled(false)} />
            : <Text style={styles.coverTitle} numberOfLines={3}>{label}</Text>}
          {/* A scrim behind the kind label only, so it reads on any poster. */}
          <View style={[styles.kindWrap, !!img && styles.kindScrim]}>
            <Text style={[styles.kind, !img && styles.kindBare]}>{kind.toUpperCase()}</Text>
          </View>
          <View style={styles.badge}>
            {/* The same bookmark as every other save in the app, outline then solid. */}
            <Icon name="bookmark" size={18} color={colors.onAccentFill} filled={!!status} strokeWidth={2.25} />
          </View>
        </TouchableOpacity>
        <Text style={styles.caption} numberOfLines={1}>{P.caption(label, kind)}</Text>
        {(['want', 'seen'] as const).map((answer) => {
          const on = status === answer;
          return (
            <TouchableOpacity
              key={answer}
              style={[styles.action, on && styles.actionOn]}
              activeOpacity={0.75}
              onPress={() => flow.answerPick(title, answer)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={answer === 'want' ? P.wantLabel(label) : P.seenLabel(label)}
            >
              <Text style={[styles.actionText, on && styles.actionTextOn]} numberOfLines={1}>{answer === 'want' ? P.want : P.seen}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  const ctaOff = !progress.ready || flow.saving;
  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <FlatList
        data={data}
        keyExtractor={(item) => (isSkeleton(item) ? String(item.id) : pickKey(item))}
        numColumns={COLUMNS}
        renderItem={renderTile}
        // An element, not a component: a component would remount on every
        // render and the search field would lose focus on each keystroke.
        ListHeaderComponent={header}
        ListEmptyComponent={
          titles.hasQuery && !titles.searching && !titles.searchFailed
            ? <EmptyNote style={{ textAlign: 'center', paddingVertical: spacing.xl }}>{F.seed.noResults}</EmptyNote>
            : undefined
        }
        columnWrapperStyle={styles.row}
        contentContainerStyle={[styles.list, { paddingBottom: BAR_H + insets.bottom + spacing.xl }]}
        onEndReached={titles.hasMore ? titles.loadMore : undefined}
        onEndReachedThreshold={0.8}
        ListFooterComponent={titles.loadingMore ? (
          <View style={styles.row}>
            {SKELETON.slice(0, COLUMNS).map(item => <View key={item.id}>{renderTile({ item })}</View>)}
          </View>
        ) : null}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      />

      <View style={[styles.bar, { paddingBottom: insets.bottom + spacing.md }]}>
        <BlurView
          intensity={80}
          tint={resolved === 'dark' ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'}
          style={StyleSheet.absoluteFill}
        />
        {flow.saveError ? <Text style={styles.error}>{flow.saveError}</Text> : null}
        <View style={styles.barRow}>
          <TouchableOpacity
            onPress={skip}
            disabled={flow.saving}
            style={styles.skipBtn}
            accessibilityRole="button"
            accessibilityState={{ disabled: flow.saving }}
          >
            <Text style={styles.skipText} numberOfLines={1}>{P.skip}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onContinue}
            disabled={ctaOff}
            activeOpacity={0.75}
            style={[styles.cta, progress.ready && styles.ctaReady]}
            accessibilityRole="button"
            accessibilityState={{ disabled: ctaOff }}
          >
            <Text style={[styles.ctaText, progress.ready && styles.ctaTextReady]} numberOfLines={1}>
              {progress.ready ? P.continue : P.moreToGo(progress.remaining)}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <ImportSourceSheet start={start} onContinue={closeSheet} onAddAnother={start.addAnother} />
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  list: { width: '100%', maxWidth: 420, alignSelf: 'center', paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  row: { flexDirection: 'row', gap: GUTTER, marginBottom: spacing.xl },

  meter: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.lg },
  meterBar: { flex: 1, flexDirection: 'row', gap: 6 },
  meterSeg: { flex: 1, height: 6, borderRadius: radii.pill, backgroundColor: colors.borderStrong },
  meterSegOn: { backgroundColor: colors.accentFill },
  meterCount: { fontFamily: fontFamily.sansBold, fontSize: fontSize.sm, color: colors.textSecondary },

  title: { fontFamily: fontFamily.display, fontSize: 28, lineHeight: 32, letterSpacing: -0.56, color: colors.textPrimary, marginBottom: spacing.sm },
  sub: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary, marginBottom: spacing.lg },

  importRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, marginBottom: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  importText: { flex: 1 },
  importTitle: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  importBody: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },
  sources: { marginBottom: spacing.md },
  note: { marginTop: spacing.md, fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textMuted },

  tabs: { flexDirection: 'row', gap: spacing.sm, paddingBottom: spacing.md },
  // The mockup's tabs: an outlined pill, ink when chosen. Not the shared Chip,
  // whose chosen state is the pink fill, which this screen keeps for answers.
  tab: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong },
  tabOn: { borderColor: colors.textPrimary, backgroundColor: colors.textPrimary },
  tabText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  tabTextOn: { color: colors.bg },
  search: { marginBottom: spacing.md },

  inlineError: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, marginBottom: spacing.md, borderRadius: radii.md, backgroundColor: colors.dangerDim },
  inlineErrorText: { flex: 1, fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textPrimary },

  tile: { width: TILE_W, gap: 6 },
  cover: { width: TILE_W, aspectRatio: 2 / 3, borderRadius: radii.md, overflow: 'hidden', backgroundColor: colors.surfaceSunken, marginBottom: 4 },
  coverTitle: { position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.md, fontFamily: fontFamily.displaySemi, fontSize: 18, lineHeight: 24, color: colors.textPrimary },
  kindWrap: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.xl },
  // The legibility case over artwork (the design rules allow a scrim there).
  kindScrim: { backgroundColor: alpha(colors.imageInk, 0.35) },
  kind: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, lineHeight: 14, letterSpacing: 0.88, color: colors.imageTextSecondary },
  kindBare: { color: colors.textSecondary },
  badge: { position: 'absolute', top: 10, right: 10, width: 34, height: 34, borderRadius: radii.pill, backgroundColor: colors.accentFill, alignItems: 'center', justifyContent: 'center' },
  caption: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary, marginBottom: 4 },
  action: { minHeight: 30, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong },
  actionOn: { borderColor: colors.accentFill, backgroundColor: colors.accentFill },
  actionText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  actionTextOn: { color: colors.onAccentFill },

  skeleton: { backgroundColor: colors.surfaceRaised, borderColor: 'transparent' },
  skeletonLine: { width: '70%', height: 14, borderRadius: radii.pill, marginBottom: 4 },
  skeletonPill: { borderWidth: 0 },

  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: spacing.md, paddingHorizontal: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, gap: spacing.sm },
  barRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  error: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.accentText, textAlign: 'center' },
  skipBtn: { minHeight: 44, justifyContent: 'center', paddingRight: spacing.md },
  skipText: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textMuted },
  // Still counting down: the label is the count, so it stays readable.
  cta: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 20, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.surfaceRaised },
  ctaReady: { borderColor: colors.accentFill, backgroundColor: colors.accentFill },
  ctaText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  ctaTextReady: { color: colors.onAccentFill },
});
