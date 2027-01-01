/**
 * Import your history (Figma "Mobile / Imports", rows are "ImportSourceRow";
 * Stage B). The iPhone counterpart of web's components/stageB/ImportsStageB.jsx
 * and ImportsStageBView.jsx, drawn by components/stageB/SettingsStageB.tsx
 * under its own back row and title.
 *
 * Restyled, not rewired. It is wired the way the current Settings >
 * Connections > Your sources is (components/SettingsSources.tsx): the same
 * useImportStart with the same arguments, the same per-source sheet
 * (ImportSourceSheet) for the file picker and the account sign-ins, and the
 * same review sheet (ImportHistoryModal with reviewJob) for titles left to
 * match. Nothing here uploads, connects or queues anything itself.
 *
 * One row per app. Every import is one-time: a row never says connected, live
 * or syncing. Which apps are listed is the live picker's list
 * (availableImportSources), and what a row says and offers is
 * @plot/core/importsStageB.js, shared with web.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { availableImportSources } from '@plot/core/onboardingSetup.js';
import { IMPORT_ENTRY_POINTS } from '@plot/core/importPipeline.js';
import { importFinishedNotice, importsStageBRows, type ImportRow } from '@plot/core/importsStageB.js';
import { getConfig } from '@plot/core/config.js';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { SETTINGS_VIEW } from '@plot/core/copy/settingsView.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { TAB_BAR_CLEARANCE } from '../../lib/tabBar';
import { Palette, fontFamily, fontSize, radii, spacing } from '../../lib/tokens';
import { useTheme } from '../../contexts/ThemeContext';
import { useOptionalAppData } from '../../contexts/AppDataContext';
import { useImportStart } from '../../hooks/useImportStart';
import Button from '../Button';
import Icon from '../Icon';
import ImportHistoryModal from '../ImportHistoryModal';
import ImportSourceIcon from '../ImportSourceIcon';
import ImportSourceSheet from '../ImportSourceSheet';
import { Spinner } from '../Waiting';

const I = SETTINGS_STAGE_B.imports;
// How long "Import finished" stays up.
const NOTICE_MS = 6000;

type Job = { id: string; user_id: string; source: string };
type Styles = ReturnType<typeof makeStyles>;

function Row({ row, locked, styles, onImport, onFinish }: {
  row: ImportRow; locked: boolean; styles: Styles; onImport: (sourceId: string) => void; onFinish: (row: ImportRow) => void;
}) {
  let end: ReactNode = null;
  if (row.state === 'importing' || row.state === 'queued') {
    end = <View accessible accessibilityRole="progressbar" accessibilityLabel={I.importing(row.name)}><Spinner /></View>;
  } else if (row.state === 'done') {
    end = <View style={styles.tag}><Text style={styles.tagText}>{I.imported}</Text></View>;
  } else if (!locked && row.action === 'finish') {
    end = <Button variant="outline" size="sm" label={I.finishMatching} onPress={() => onFinish(row)} accessibilityLabel={I.finishMatchingFor(row.name)} style={styles.rowButton} />;
  } else if (!locked && row.action === 'retry') {
    end = <Button variant="outline" size="sm" label={I.tryAgain} onPress={() => onImport(row.id)} accessibilityLabel={I.tryAgainFor(row.name)} style={styles.rowButton} />;
  } else if (!locked && row.action === 'import') {
    end = <Button variant="outline" size="sm" label={I.importAction} onPress={() => onImport(row.id)} accessibilityLabel={I.importFrom(row.name)} style={styles.rowButton} />;
  }
  return (
    <View style={styles.row}>
      <ImportSourceIcon id={row.id} name={row.name} size={40} />
      <View style={styles.rowText}>
        <Text style={styles.rowName} numberOfLines={1}>{row.name}</Text>
        <Text style={[styles.rowLine, row.state === 'failed' && styles.rowLineFailed]}>{row.line}</Text>
      </View>
      {end}
    </View>
  );
}

/**
 * @param userId  the signed-in account.
 * @param footer  drawn under the rows, inside the same scroller (Settings'
 *   Export and More cards).
 */
export default function ImportsStageB({ userId, footer = null }: { userId: string | null; footer?: ReactNode }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  // Movies and TV read-only on their free plan: no new imports (as SettingsSources).
  const readOnly = useOptionalAppData()?.screenReadOnly ?? false;
  const start = useImportStart({ userId, entry: IMPORT_ENTRY_POINTS.SETTINGS, history: true });
  // A finished import's leftovers to match, opened the way Settings opens them.
  const [reviewJob, setReviewJob] = useState<Job | null>(null);

  // An import that ends while the screen is open says so for a moment.
  const [notice, setNotice] = useState<string | null>(null);
  const seen = useRef(start.jobs);
  useEffect(() => {
    const message = importFinishedNotice(seen.current, start.jobs);
    seen.current = start.jobs;
    if (!message) return undefined;
    setNotice(message);
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [start.jobs]);

  const { trakt, plex, simkl } = start.accounts;
  const refreshAll = () => { void start.refreshJobs(); void trakt.loadIntegration(); void plex.loadIntegration(); void simkl.loadIntegration(); };
  const rows = importsStageBRows({ sources: availableImportSources(getConfig()), jobs: start.jobs, current: start.current });
  const finish = (row: ImportRow) => {
    const job = (start.jobs as Job[]).find(item => item.id === row.jobId);
    if (job) setReviewJob(job);
  };

  return (
    <View style={styles.screen}>
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.page, { paddingBottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.xxl + spacing.xl }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.intro}>{I.intro}</Text>
        {readOnly ? <Text style={styles.locked} accessibilityRole="text">{FREE_PLAN.readOnly.screen}</Text> : null}
        <View style={styles.rows} accessibilityLabel={I.sourcesLabel}>
          {rows.map(row => <Row key={row.id} row={row} locked={readOnly} styles={styles} onImport={start.pick} onFinish={finish} />)}
        </View>
        {footer}
      </ScrollView>

      {notice ? (
        <View style={[styles.toastWrap, { bottom: insets.bottom + TAB_BAR_CLEARANCE + spacing.sm }]} pointerEvents="none">
          <View style={styles.toast} accessibilityLiveRegion="polite" accessibilityRole="alert">
            <Icon name="check" size={18} color={colors.success} />
            <Text style={styles.toastText}>{notice}</Text>
          </View>
        </View>
      ) : null}

      <ImportSourceSheet start={start} onContinue={() => { start.close(); refreshAll(); }} continueLabel={SETTINGS_VIEW.sources.done} onAddAnother={start.addAnother} />
      {reviewJob && userId ? (
        <ImportHistoryModal userId={userId} entry={IMPORT_ENTRY_POINTS.SETTINGS} reviewJob={reviewJob} onClose={() => { setReviewJob(null); refreshAll(); }} />
      ) : null}
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  page: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.lg },
  intro: { fontFamily: fontFamily.sans, fontSize: fontSize.md, lineHeight: 22, color: colors.textSecondary },
  locked: { padding: spacing.md, borderRadius: radii.md, backgroundColor: colors.surfaceSunken, fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 20, color: colors.textPrimary },

  // One card per app.
  rows: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 72, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radii.lg, backgroundColor: colors.surface },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowName: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
  rowLine: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, lineHeight: 18, color: colors.textSecondary },
  rowLineFailed: { color: colors.danger },
  rowButton: { alignSelf: 'center', backgroundColor: colors.surfaceRaised },
  // "Imported": an outcome, so the success green on its tint.
  tag: { paddingVertical: 3, paddingHorizontal: spacing.sm, borderRadius: radii.pill, backgroundColor: colors.successDim },
  tagText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, letterSpacing: 0.6, textTransform: 'uppercase', color: colors.success },

  toastWrap: { position: 'absolute', left: spacing.lg, right: spacing.lg, alignItems: 'center' },
  toast: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, maxWidth: '100%', paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised },
  toastText: { flexShrink: 1, fontFamily: fontFamily.sansMedium, fontSize: fontSize.md, lineHeight: 22, color: colors.textPrimary },
});
