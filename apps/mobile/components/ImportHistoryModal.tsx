import { usePlexSource } from '@plot/core/usePlexSource.js';
import { brandColors } from '@plot/core/brandColors.js';
import { TRACKING } from '@plot/core/copy/tracking.js';
import { readImportSelection } from '@plot/core/importArchive.js';
import { getConfig } from '@plot/core/config.js';
import { needsDuplicateReview, leftOutWatchSummary, alreadyImportedEvent, reviewPendingWatchSummaries } from '@plot/core/importEvents.js';
import { letterboxdLeaveDecision } from '@plot/core/letterboxdImportPrompt.js';
import { holdPremiumTrialPrompt } from '@plot/core/premiumTrialPrompt.js';
import { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, StyleSheet, FlatList, Linking, AppState,
} from 'react-native';
import AppModal from './AppModal';
import { useOptionalAppData } from '../contexts/AppDataContext';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { usePageSheetTop } from './PageSheet';
import Svg, { Path, Polyline, Line } from 'react-native-svg';
import { IconChevronRight, IconCheck } from './icons';
import Button, { TextLink } from './Button';
import Waiting from './Waiting';
import { useDialog } from './Dialog';
import { tmdb } from '../lib/tmdb';
import { importReportMessages, importListSelections, importListResultMessage } from '@plot/core/importDocument.js';
import { planHistoryImport } from '@plot/core/importPlan.js';
import {
  resolveImportEntries, readExistingHistory, buildImportRows, writeImportDocument, chooseImportMatch, reviewImportDuplicates,
  createImportReporter, IMPORT_ENTRY_POINTS, IMPORT_FAILURE_REASONS,
} from '@plot/core/importPipeline.js';
import { readImportJobReview, finishImportJobReview, importSourceName, importListChoiceNeeded, importListChoiceOptions, importFileNameForListChoice } from '@plot/core/importJobs.js';
import { IMPORT_JOBS } from '@plot/core/copy/importJobs.js';
import { IMPORT_VIEW } from '@plot/core/copy/importView.js';
import { COMMON } from '@plot/core/copy/common.js';
import ModalHeader from './ModalHeader';
import { SETTINGS_VIEW } from '@plot/core/copy/settingsView.js';
import { traktLastSyncedLine, traktSyncSummary } from '@plot/core/traktSync.js';
import { clearLetterboxdImport, rememberLetterboxdImport } from '../lib/letterboxdImportPrompt';
import { Palette, fontFamily, fontSize, spacing, radii } from '../lib/tokens';
import { useTheme } from '../contexts/ThemeContext';
import { useMediaSync } from '../hooks/useMediaSync';
import { useTraktSync } from '../hooks/useTraktSync';
import { useSimklSync } from '../hooks/useSimklSync';

type Platform = 'trakt-export' | 'tvtime' | 'plex' | 'trakt' | 'simkl' | 'netflix' | 'prime' | 'disney' | 'max' | 'apple' | 'letterboxd' | 'imdb';
type PlatformConfig = { id: Platform; name: string; color: string; hint: string; accept?: string[]; kind?: 'connection' };

// ── Platform config ───────────────────────────────────────────────────

const PLATFORMS: PlatformConfig[] = [
  { id: 'tvtime', name: IMPORT_VIEW.tvTimeName, color: 'textMuted', hint: IMPORT_VIEW.tvTimeHint, accept: ['application/json', 'text/csv', 'application/csv', 'text/plain', 'public.comma-separated-values-text', 'application/zip'] },
  { id: 'trakt-export', name: IMPORT_VIEW.traktName, color: 'textMuted', get hint() { return IMPORT_VIEW.traktHint(getConfig().importAnnotationsEnabled); }, accept: ['application/json', 'text/plain', 'application/zip'] },
  {
    id: 'plex',
    name: 'Plex',
    // Brand colour: 'rating' is the theme accent now, which would turn it pink.
    color: brandColors.plex,
    hint: IMPORT_VIEW.connectionImportHint,
    kind: 'connection',
  },
  {
    id: 'trakt',
    name: 'Trakt',
    color: 'danger',
    hint: IMPORT_VIEW.connectionImportHint,
    kind: 'connection',
  },
  {
    id: 'simkl',
    name: 'Simkl',
    color: brandColors.simkl,
    hint: IMPORT_VIEW.simklSyncHint,
    kind: 'connection',
  },
  {
    id: 'letterboxd',
    name: 'Letterboxd',
    color: 'success',
    get hint() { return IMPORT_VIEW.letterboxdHint(getConfig().importAnnotationsEnabled); },
    accept: ['text/csv', 'application/csv', 'text/plain', 'public.comma-separated-values-text', 'application/zip'],
  },
  {
    id: 'imdb',
    name: IMPORT_VIEW.imdbName,
    color: brandColors.imdb,
    hint: IMPORT_VIEW.imdbHint,
    accept: ['text/csv', 'application/csv', 'text/plain', 'public.comma-separated-values-text'],
  },
  {
    id: 'netflix',
    name: 'Netflix',
    color: brandColors.netflix,
    hint: 'Account → Viewing Activity → Download all → NetflixViewingHistory.csv',
    accept: ['text/csv', 'application/csv', 'text/plain', 'public.comma-separated-values-text'],
  },
  {
    id: 'prime',
    name: 'Amazon Prime',
    color: brandColors.prime,
    hint: 'Account → Data & Privacy → Request data → Digital content → PrimeVideo.WatchedContent.csv',
    accept: ['text/csv', 'application/csv', 'text/plain', 'public.comma-separated-values-text'],
  },
  {
    id: 'disney',
    name: 'Disney+',
    color: brandColors.disney,
    hint: 'privacy.disneyplus.com → Request your data → WatchHistory.json',
    accept: ['application/json', 'text/plain', 'public.json'],
  },
  {
    id: 'max',
    name: 'Max (HBO)',
    color: brandColors.maxHbo,
    hint: 'privacycenter.max.com → Download your data → MaxViewingHistory.csv (or .json)',
    accept: ['text/csv', 'application/csv', 'text/plain', 'application/json', 'public.comma-separated-values-text', 'public.json'],
  },
  {
    id: 'apple',
    name: 'Apple TV+',
    color: brandColors.appleDark,
    hint: 'privacy.apple.com → Request data → Apple TV & Purchases → extract PlayActivity.json from the ZIP',
    accept: ['application/json', 'text/plain', 'public.json'],
  },
];

// ── Types ─────────────────────────────────────────────────────────────

/* Resolution, the existing-history read, row building and the batched write all
   live in @plot/core/importPipeline.js so web runs the same rules. This file
   previously carried its own copy of each, and every one of them differed:
   release year was ignored when picking a TMDB match, ratings and reviews were
   dropped, and the existing-history read was unscoped and unpaginated, so past
   the row cap it overwrote what it could not see. */

/** One entry after TMDB resolution — core's shape, matched or not. */
interface ResolvedEntry {
  status: 'matched' | 'unmatched';
  reason?: string;
  destination?: { key: string; name: string; kind: string };
  listSelected?: boolean;
  duplicateCandidates?: unknown[];
  pendingDuplicates?: unknown[];
  duplicateDecision?: string | null;
  annotation?: { kind: string; rating?: number; text?: string; spoiler?: boolean; ratedAt?: string | null; createdAt?: string | null };
  annotationScope?: string;
  date?: string | null;
  seasonNumber?: number;
  episodeNumber?: number;
  candidates?: { id: number; media_type: string; title?: string; name?: string; release_date?: string; first_air_date?: string }[];
  title: string;
  tmdbId?: number;
  mediaType?: 'movie' | 'tv';
  tmdbTitle?: string;
  posterPath?: string | null;
}

/** A history row as core builds it, matching the `history` table. */
interface HistoryRow {
  user_id: string;
  tmdb_id: number;
  media_type: 'movie' | 'tv';
  title: string;
  poster_path: string | null;
  genre_ids: number[];
  watched_at: string | null;
  rating?: number;
  note?: string;
}

/** A row paired with the index of the resolved entry it came from. */
interface ImportCandidate {
  index: number;
  row: HistoryRow;
}

type Step = 'pick-platform' | 'pick-file' | 'connection' | 'resolving' | 'preview' | 'importing' | 'done';

// ── Main modal ────────────────────────────────────────────────────────

interface Props {
  userId: string;
  onClose: () => void;
  /** Where the import began, carried on every import event. Defaults to the Settings entry. */
  entry?: string;
  /** Open straight on this platform's source step (onboarding's switching-apps pick). */
  initialPlatform?: Platform;
  /** Finish a background import: open the preview on the entries it left for review. */
  reviewJob?: { id: string; user_id: string; source: string } | null;
  /** An import finished, so the first-run card can tick. `importedCount` is
   *  the number of history rows written. The platform id is `trakt` or
   *  `trakt-export` when that history came from Trakt. */
  onImported?: (source: Platform, importedCount: number) => void;
}

export default function ImportHistoryModal(props: Props) {
  // Their free plan keeps Books, Games or Anime: every source here brings movies and
  // TV, and the database refuses the import. Say so instead of starting one.
  // Null outside the app shell (Storybook).
  const screenReadOnly = useOptionalAppData()?.screenReadOnly ?? false;
  if (screenReadOnly) return <ReadOnlyImport onClose={props.onClose} />;
  // Remount the full review workflow when the account changes.
  return <AccountImportHistoryModal key={props.userId} {...props} />;
}

function ReadOnlyImport({ onClose }: { onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const sheetTop = usePageSheetTop();
  return (
    <AppModal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: sheetTop }]}>
        <ModalHeader title={SETTINGS_VIEW.integrations.importWatchHistoryLabel} actionLabel={COMMON.close} onAction={onClose} />
        <View style={styles.body}>
          <Text style={styles.stepSub}>{FREE_PLAN.readOnly.screen}</Text>
        </View>
      </View>
    </AppModal>
  );
}

function AccountImportHistoryModal({ userId, onClose, entry = IMPORT_ENTRY_POINTS.IMPORT_PAGE, initialPlatform, reviewJob, onImported }: Props) {
  const importReport = useMemo(() => createImportReporter({ entry }), [entry]);
  // The trial prompt waits until this sheet closes (iOS cannot stack it on top).
  useEffect(() => holdPremiumTrialPrompt(), []);
  const insets = useSafeAreaInsets();
  const sheetTop = usePageSheetTop();
  const { notify, dialog, choose } = useDialog();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const plex = useMediaSync(userId);
  const plexSource = usePlexSource(userId);
  const trakt = useTraktSync(userId);
  const simkl = useSimklSync(userId);
  const availablePlatforms = useMemo(
    () => PLATFORMS.filter(item => {
      if (item.id === 'simkl') return Boolean(getConfig().simklClientId);
      if (item.id === 'tvtime') return getConfig().importEventsEnabled && getConfig().tvTimeImportEnabled;
      return !['imdb', 'trakt-export'].includes(item.id) || getConfig().importEventsEnabled;
    }),
    [],
  );

  const [reviewIndex, setReviewIndex] = useState<number | null>(null);
  // onboarding's switching-apps pick opens straight on that source's step.
  const startPlatform = availablePlatforms.find(item => item.id === initialPlatform) ?? null;
  const [step,         setStep]         = useState<Step>(startPlatform ? (startPlatform.kind === 'connection' ? 'connection' : 'pick-file') : 'pick-platform');
  const [platform,     setPlatform]     = useState<Platform | null>(startPlatform?.id ?? null);
  const [rawResolved, setResolved] = useState<ResolvedEntry[]>([]);
  const resolved: ResolvedEntry[] = useMemo(() => reviewPendingWatchSummaries(rawResolved), [rawResolved]);
  const [existingRows, setExistingRows] = useState<{ tmdb_id: number; media_type: string }[]>([]);
  const [resolveTotal, setResolveTotal] = useState(0);
  const [resolveDone,  setResolveDone]  = useState(0);
  const [importDone,   setImportDone]   = useState(0);
  const [importTotal,  setImportTotal]  = useState(0);
  const [importResult, setImportResult] = useState({ duplicates: 0, failed: 0 });
  const [importedCount, setImportedCount] = useState(0);
  const [listResult, setListResult] = useState('');
  const [documentReport, setDocumentReport] = useState([] as string[]);
  const [alreadyCount, setAlreadyCount] = useState(0);
  const [watchlistCount, setWatchlistCount] = useState(0);
  const [unplacedCount, setUnplacedCount] = useState(0);
  // Set after Trakt's Sync now finished: the done step shows this sentence.
  const [syncSummary, setSyncSummary] = useState<string | null>(null);
  // Which Trakt button is running ('sync' or 'import'): both share `syncing`.
  const [traktAction, setTraktAction] = useState<'sync' | 'import' | null>(null);
  const letterboxdVisit = useRef({ active: false, uploaded: false, exportOpened: false, reported: false });
  const letterboxdLeaveToken = useRef(0);
  const letterboxdPicking = useRef(false);
  // A background import's leftovers (no confident match, or a possible
  // duplicate) go straight to the preview step.
  useEffect(() => {
    if (!reviewJob) return undefined;
    let alive = true;
    readImportJobReview(reviewJob).then(entries => {
      if (!alive) return;
      if (!entries.length) { notify(IMPORT_JOBS.review.title(importSourceName(reviewJob.source)), IMPORT_JOBS.review.missing); return; }
      setPlatform(reviewJob.source as Platform);
      setExistingRows([]);
      setResolved(entries as ResolvedEntry[]);
      setStep('preview');
    });
    return () => { alive = false; };
  }, [reviewJob, notify]);

  const handleSelectPlatform = (p: Platform) => {
    importReport.selected(p);
    setPlatform(p);
    setStep(availablePlatforms.find(item => item.id === p)?.kind === 'connection' ? 'connection' : 'pick-file');
  };

  useEffect(() => {
    const onStep = step === 'pick-file' && platform === 'letterboxd';
    if (!onStep) return undefined;
    if (!letterboxdVisit.current.active && !letterboxdVisit.current.uploaded) {
      letterboxdVisit.current = { active: true, uploaded: false, exportOpened: false, reported: false };
    }
    letterboxdVisit.current.active = true;
    if (!letterboxdVisit.current.uploaded) void rememberLetterboxdImport(userId);
    const token = ++letterboxdLeaveToken.current;
    const sub = AppState.addEventListener('change', next => {
      if (next !== 'background' || letterboxdPicking.current) return;
      const decision = letterboxdLeaveDecision(letterboxdVisit.current);
      if (!decision) return;
      letterboxdVisit.current.reported = true;
      importReport.abandoned(decision);
    });
    return () => {
      sub.remove();
      const tokenAtLeave = token;
      setTimeout(() => {
        // A StrictMode remount bumps the token before this runs. The read has to see that.
        // eslint-disable-next-line react-hooks/exhaustive-deps -- compare against the latest visit, not this effect's token
        if (letterboxdLeaveToken.current !== tokenAtLeave) return;
        letterboxdVisit.current.active = false;
        const decision = letterboxdLeaveDecision(letterboxdVisit.current);
        if (!decision) return;
        letterboxdVisit.current.reported = true;
        importReport.abandoned(decision);
      }, 0);
    };
  }, [step, platform, userId, importReport]);

  const openLetterboxdExport = () => {
    letterboxdVisit.current.exportOpened = true;
    importReport.exportOpened();
    void Linking.openURL(IMPORT_VIEW.letterboxdExportUrl);
  };

  const handlePickFile = useCallback(async () => {
    if (!platform) return;
    const cfg = PLATFORMS.find(p => p.id === platform)!;
    let started = false;
    letterboxdPicking.current = true;
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: cfg.accept ?? '*/*',
        copyToCacheDirectory: true,
        multiple: ['tvtime', 'trakt-export', 'letterboxd'].includes(platform),
      });
      if (result.canceled || !result.assets?.[0]) return;
      if (platform === 'letterboxd') letterboxdVisit.current.uploaded = true;

      const files = result.assets.map(asset => {
        const file = new FileSystem.File(asset.uri);
        return { name: asset.name, size: asset.size, text: () => file.text(), arrayBuffer: () => file.arrayBuffer() };
      });
      // An IMDb list, or a renamed Letterboxd watched/watchlist file, cannot
      // say what it is: ask, then read it under the answer's name, as the
      // web import page and the background import sheet do.
      if ((platform === 'imdb' || platform === 'letterboxd') && files.length === 1 && !/\.zip$/i.test(files[0].name)) {
        const head = (await files[0].text().catch(() => '')).slice(0, 4096);
        if (importListChoiceNeeded(platform, head, files[0].name)) {
          const { question, options } = importListChoiceOptions(platform);
          const picked = await choose({ title: question, options: options.map(option => ({ label: option.label })) });
          if (picked == null) return;
          const name = importFileNameForListChoice(options[picked].id, platform);
          if (name) files[0] = { ...files[0], name };
        }
      }
      const document = await readImportSelection(platform === 'trakt-export' ? 'trakt' : platform, files);
      if (platform === 'letterboxd') void clearLetterboxdImport(userId);
      const raw = document.entries;
      setDocumentReport(importReportMessages(document));
      if (!raw.length && (document.warnings.length || document.notImported.length)) { setResolved([]); setStep('preview'); return; }
      if (raw.some(row => row.destination) && !getConfig().importEventsEnabled) {
        notify(IMPORT_VIEW.incomplete, IMPORT_VIEW.listNotImported('not_available'));
        importReport.report('failed', { source: platform, reason: IMPORT_FAILURE_REASONS.LISTS_UNAVAILABLE });
        return;
      }
      if (raw.length === 0) {
        notify('No entries found', 'The file could not be parsed or contains no viewing history. Make sure you selected the right platform and file.');
        importReport.report('failed', { source: platform, reason: IMPORT_FAILURE_REASONS.EMPTY_FILE });
        return;
      }
      const deduped = raw;
      importReport.report('started', { source: platform, count: deduped.length });
      started = true;
      setResolveTotal(deduped.length);
      setResolveDone(0);
      setStep('resolving');

      const results = await resolveImportEntries(deduped, {
        search: (title: string) => tmdb.search(title),
        findByImdbId: (id: string) => tmdb.findByImdbId(id),
        findByTvdbId: (id: number | string) => tmdb.findByTvdbId(id),
        findExternal: (id: string) => tmdb.findByExternalId(id),
        getSeason: (id: number, season: number) => tmdb.getSeason(id, season),
        onProgress: (done: number) => setResolveDone(done),
      });

      // Only the titles this import resolved to, chunked and paged. Reading the
      // whole history in one call truncated at the row cap, which made the
      // planner treat rows already there as new and the write overwrite their
      // rating and note.
      const { rows: existing, error } = await readExistingHistory({
        userId,
        tmdbIds: (results as ResolvedEntry[])
          .flatMap(r => (r.candidates || []).map(c => c.id)),
      });

      // Planning against a partial history is the data-loss path. Stop.
      if (error) {
        notify('Import stopped', IMPORT_VIEW.couldNotReadHistory);
        importReport.report('failed', { source: platform, reason: IMPORT_FAILURE_REASONS.HISTORY_READ_FAILED });
        setStep('pick-file');
        return;
      }

      const review = await reviewImportDuplicates({ userId, resolved: results });
      if (review.error) {
        notify('Import stopped', IMPORT_VIEW.couldNotReadHistory);
        importReport.report('failed', { source: platform, reason: IMPORT_FAILURE_REASONS.HISTORY_READ_FAILED });
        setStep('pick-file');
        return;
      }
      setExistingRows(results[0]?.destination ? [] : existing);
      setResolved(review.resolved);
      setStep('preview');
    } catch (error) {
      notify(IMPORT_VIEW.incomplete, error instanceof Error ? error.message : IMPORT_VIEW.fileReadFailed);
      // Past `started`, the file read fine and matching titles is what threw.
      importReport.report('failed', {
        source: platform,
        reason: started ? IMPORT_FAILURE_REASONS.MATCH_FAILED : IMPORT_FAILURE_REASONS.UNREADABLE_FILE,
      });
      setStep('pick-file');
    } finally {
      letterboxdPicking.current = false;
    }
  }, [platform, userId, importReport, notify, choose]);

  /* One plan drives both the preview and the write. Nothing here deletes: the
     old version cleared every history row for the titles in the file before
     inserting, so a batch that failed left the user's history shorter than it
     started. planHistoryImport resolves the collisions instead, and the write
     is a plain upsert on the constraint that actually exists. */
  const candidates: ImportCandidate[] = useMemo(
    () => buildImportRows({ userId, resolved }) as ImportCandidate[],
    [resolved, userId],
  );

  const plan = useMemo(
    () => planHistoryImport({ rows: candidates.map(c => c.row), existing: existingRows }),
    [candidates, existingRows],
  );

  /* Row identity survives the planner, so the preview can mark each result by
     whether its own row made it through. Keyed on the index into `resolved`,
     which is what buildImportRows preserves. */
  const plannedRows = useMemo(() => new Set(plan.rows), [plan]);
  const rowByIndex = useMemo(
    () => new Map(candidates.map(c => [c.index, c.row])),
    [candidates],
  );
  const isNew = useCallback((index: number) => {
    const row = rowByIndex.get(index);
    return row != null && plannedRows.has(row);
  }, [rowByIndex, plannedRows]);

  const matched = useMemo(
    () => resolved.filter((r: ResolvedEntry) => r.status === 'matched' && r.listSelected !== false && !leftOutWatchSummary(r)),
    [resolved],
  );

  const handleImport = useCallback(async () => {
    if (resolved.some(needsDuplicateReview)) return;
    const rows = plan.rows;
    if (rows.length === 0 && !getConfig().importEventsEnabled) {
      setImportedCount(0);
      setStep('done');
      return;
    }

    setImportTotal(getConfig().importEventsEnabled ? resolved.filter(r => r.status === 'matched' && !leftOutWatchSummary(r)).length : rows.length);
    setImportDone(0);
    setStep('importing');

    importReport.writing();
    // Batches, counts failures rather than swallowing them, and signals the
    // history change so a mounted useHistory reloads — mobile never did.
    const outcome = await writeImportDocument({ userId, resolved, summaryRows: rows }, {
      onProgress: (done: number) => setImportDone(done),
    });

    const { inserted, failed, duplicates } = outcome;
    if (platform) importReport.outcome(platform, outcome);
    setListResult(importListResultMessage(outcome));
    setImportedCount(inserted);
    setImportResult({ duplicates, failed });
    if (failed) {
      notify(IMPORT_VIEW.partialFailureHeading, IMPORT_VIEW.partialFailure(failed));
    }
    if (inserted > 0 && platform) {
      onImported?.(platform, inserted);
    }
    // A background job's leftovers are done with: drop the review file.
    if (reviewJob) await finishImportJobReview(reviewJob);
    setStep('done');
  }, [plan, resolved, userId, platform, importReport, onImported, reviewJob, notify]);

  const connection = platform === 'plex' ? plex : platform === 'trakt' ? trakt : platform === 'simkl' ? simkl : null;
  const connectionName = platform === 'plex' ? 'Plex' : platform === 'trakt' ? 'Trakt' : 'Simkl';

  const handleConnectionImport = useCallback(async () => {
    if (!connection || !platform) return;
    importReport.report('started', { source: platform });
    const result = await connection.importHistory();
    if (!result) {
      notify('Import stopped', connection.error || IMPORT_VIEW.importFailed);
      importReport.report('failed', { source: platform, reason: IMPORT_FAILURE_REASONS.CONNECTION_FAILED });
      return;
    }
    importReport.report('completed', { source: platform, count: result.importedCount || 0 });
    setImportedCount(result.importedCount || 0);
    setAlreadyCount(result.alreadyCount || 0);
    setWatchlistCount(result.watchlistCount || 0);
    setUnplacedCount(result.unplacedCount || 0);
    onImported?.(platform, result.importedCount || 0);
    setStep('done');
  }, [connection, platform, importReport, onImported, notify]);

  // Trakt's Sync now: new watches and the watchlist, when the person asks.
  // Not an import, so it reports trakt_synced (in the hook), not the import
  // funnel. A failure stays on this step with the hook's error, and is
  // reported there as action_failed.
  const handleTraktSync = useCallback(async () => {
    setTraktAction('sync');
    const result = await trakt.sync();
    if (!result || result.queued) return;
    setSyncSummary(traktSyncSummary(result));
    setStep('done');
  }, [trakt]);

  const reset = () => {
    setStep('pick-platform');
    setSyncSummary(null);
    setPlatform(null);
    setResolved([]);
    setExistingRows([]);
  };

  const newToImport = getConfig().importEventsEnabled ? matched.filter(r => !alreadyImportedEvent(r)).length : plan.rows.length;
  const alreadyHave = matched.length - newToImport;
  const unmatched   = resolved.filter(row => row.status === 'unmatched').length;

  return (
    <AppModal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.container, { paddingTop: sheetTop }]}>

        {/* Header: the shared sheet top bar, with a back chevron between steps */}
        <ModalHeader
          title={SETTINGS_VIEW.integrations.importWatchHistoryLabel}
          actionLabel={COMMON.cancel}
          onAction={onClose}
          onBack={step !== 'pick-platform' && step !== 'done' ? reset : undefined}
          backLabel="Go back"
        />

        {/* ── Step: pick platform ─────────────────────────────────────── */}
        {step === 'pick-platform' && (
          <ScrollView contentContainerStyle={styles.body}>
            <Text style={styles.stepTitle}>Choose your platform</Text>
            <Text style={styles.stepSub}>{IMPORT_VIEW.chooseSource}</Text>
            {availablePlatforms.map(p => (
              <TouchableOpacity
                key={p.id}
                style={styles.platformCard}
                onPress={() => handleSelectPlatform(p.id)}
                activeOpacity={0.75}
                accessibilityRole="button"
              >
                <View style={[styles.platformDot, {
                  backgroundColor: p.color.startsWith('#')
                    ? p.color
                    : colors[p.color as keyof Palette],
                }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.platformName}>{p.name}</Text>
                  <Text style={styles.platformHint} numberOfLines={2}>{p.hint}</Text>
                </View>
                <IconChevronRight size={14} color={colors.textMuted} strokeWidth={2.5} />
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}

        {/* ── Step: connected account ──────────────────────────────── */}
        {step === 'connection' && platform && connection && (
          <View style={styles.body}>
            <Text style={styles.stepTitle}>{connectionName}</Text>
            <Text style={styles.stepSub}>
              {connection.isConnected
                ? platform === 'simkl' ? IMPORT_VIEW.simklConnectedReady : platform === 'trakt' ? IMPORT_VIEW.traktConnectedReady : IMPORT_VIEW.connectedReady(connectionName)
                : platform === 'simkl' ? IMPORT_VIEW.simklSyncHint : platform === 'trakt' ? IMPORT_VIEW.traktSyncHint : IMPORT_VIEW.connectionImportHint}
            </Text>
            {platform === 'trakt' && trakt.isConnected && (
              <Text style={styles.lastSynced}>{traktLastSyncedLine(trakt.integration?.last_sync_at)}</Text>
            )}
            {platform === 'plex' && (
              <View style={styles.hintBox}>
                <Text style={styles.hintText}>{IMPORT_VIEW.plexServerRequired}</Text>
              </View>
            )}
            {connection.error && <Text style={styles.errorText}>{connection.error}</Text>}
            {platform === 'plex' && connection.isConnected && <View>
              <TouchableOpacity accessibilityRole="button" disabled={plexSource.busy} onPress={() => plexSource.choose()}><Text>{TRACKING.chooseSource}</Text></TouchableOpacity>
              {(plexSource.servers || []).map(server => <TouchableOpacity key={server.clientIdentifier} accessibilityRole="button" disabled={plexSource.busy} onPress={() => plexSource.choose(server.clientIdentifier)}><Text>{server.name}</Text></TouchableOpacity>)}
              {(plexSource.profiles || []).map(profile => <TouchableOpacity key={profile.accountID} accessibilityRole="button" disabled={plexSource.busy} onPress={() => plexSource.choose(plexSource.serverId, profile.accountID)}><Text>{profile.name}</Text></TouchableOpacity>)}
              {plexSource.selected && <Text>{TRACKING.sourceSelected}</Text>}
              {plexSource.error && <Text>{plexSource.error}</Text>}
            </View>}
            {platform === 'trakt' && trakt.isConnected ? (
              // Sync now is the everyday action. The full history import
              // stays as a quieter second choice: it reads every watch ever
              // logged (no watchlist), which Sync now skips once caught up.
              <>
                <Button
                  variant="primary"
                  label={trakt.syncing && traktAction === 'sync' ? COMMON.syncing : SETTINGS_VIEW.integrations.syncNow}
                  onPress={handleTraktSync}
                  disabled={trakt.syncing}
                />
                <TextLink
                  quiet
                  label={trakt.syncing && traktAction === 'import' ? IMPORT_VIEW.importingFrom(connectionName) : IMPORT_VIEW.importFullHistory}
                  onPress={() => { setTraktAction('import'); void handleConnectionImport(); }}
                  disabled={trakt.syncing}
                  style={styles.disconnect}
                />
              </>
            ) : <Button
              variant="primary"
              label={'polling' in connection && connection.polling
                ? TRACKING.authorizing
                : connection.syncing
                  ? IMPORT_VIEW.importingFrom(connectionName)
                  : connection.isConnected
                    ? platform === 'simkl' ? SETTINGS_VIEW.integrations.syncNow : IMPORT_VIEW.importFrom(connectionName)
                    : IMPORT_VIEW.connectToImport(connectionName)}
              onPress={connection.isConnected
                ? handleConnectionImport
                : platform === 'plex' ? plex.startPlexAuth : platform === 'trakt' ? trakt.connect : simkl.connect}
              disabled={connection.syncing || ('polling' in connection && connection.polling) || (platform === 'plex' && connection.isConnected && !plexSource.selected)}
            />}
            {platform === 'simkl' && connection.isConnected && (
              <TextLink quiet label="Disconnect Simkl" onPress={simkl.disconnect} style={styles.disconnect} />
            )}
          </View>
        )}

        {/* ── Step: pick file ─────────────────────────────────────────── */}
        {step === 'pick-file' && platform && (
          <View style={styles.body}>
            <Text style={styles.stepTitle}>{PLATFORMS.find(p => p.id === platform)!.name}</Text>
            <View style={styles.hintBox}>
              <Text style={styles.hintLabel}>How to export your data</Text>
              {platform === 'letterboxd' ? (
                <>
                  {IMPORT_VIEW.letterboxdSteps.map((item, index) => (
                    <Text key={item} style={styles.hintText}>{index + 1}. {item}</Text>
                  ))}
                  <TextLink tone="accent" label={IMPORT_VIEW.letterboxdExportLink} onPress={openLetterboxdExport} accessibilityRole="link" style={styles.exportLink} />
                </>
              ) : (
                <Text style={styles.hintText}>{PLATFORMS.find(p => p.id === platform)!.hint}</Text>
              )}
            </View>
            <TouchableOpacity style={styles.filePicker} onPress={handlePickFile} activeOpacity={0.8} accessibilityRole="button">
              <Svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke={colors.accent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <Polyline points="14,2 14,8 20,8" />
                <Line x1={12} y1={18} x2={12} y2={12} />
                <Line x1={9} y1={15} x2={15} y2={15} />
              </Svg>
              <Text style={styles.filePickerText}>Choose file</Text>
              <Text style={styles.filePickerSub}>{IMPORT_VIEW.filePickerHint(PLATFORMS.find(p => p.id === platform)!.name, ['tvtime', 'trakt-export', 'letterboxd'].includes(platform))}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* ── Step: resolving ─────────────────────────────────────────── */}
        {step === 'resolving' && (
          <View style={[styles.body, styles.center]}>
            <Waiting fill={false} />
            <Text style={styles.resolvingTitle}>Matching titles…</Text>
            <Text style={styles.resolvingCount}>{resolveDone} / {resolveTotal}</Text>
            <View style={styles.progressBarBg}>
              <View style={[styles.progressBarFill, { width: resolveTotal > 0 ? `${(resolveDone / resolveTotal) * 100}%` : '0%' }]} />
            </View>
            <Text style={styles.resolvingSub}>Searching TMDB for each title. This may take a moment.</Text>
          </View>
        )}

        {/* ── Step: preview ───────────────────────────────────────────── */}
        {step === 'preview' && (
          <>
            <View style={styles.previewStats}>
              <StatChip label="New" value={newToImport} color={colors.accent} />
              <StatChip label="Already have" value={alreadyHave} color={colors.textMuted} />
              <StatChip label="Not matched" value={unmatched} color={colors.chipCinema} />
            </View>
            <FlatList
              ListHeaderComponent={<View>
            {reviewJob && <View style={styles.reviewBanner}><Text style={styles.previewTitle}>{IMPORT_JOBS.review.title(importSourceName(reviewJob.source))}</Text><Text style={styles.previewMeta}>{IMPORT_JOBS.review.body(resolved.length)}</Text></View>}
            {importListSelections(resolved).map(list => <View key={list.destination.key}>
              <Text style={styles.previewMeta}>{IMPORT_VIEW.listPreview(list.destination)}</Text>
              <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: list.listSelected !== false }} onPress={() => setResolved(rows => rows.map(row => row.destination?.key === list.destination.key ? { ...row, listSelected: list.listSelected === false } : row))}><Text style={styles.previewTitle}>{list.listSelected !== false ? '☑ ' : '☐ '}{IMPORT_VIEW.selectList}</Text></TouchableOpacity>
            </View>)}
            {resolved.some(row => row.annotation) && <Text style={styles.previewMeta}>{IMPORT_VIEW.annotationPreview}</Text>}
            {getConfig().importEventsEnabled && resolved.some(row => !row.destination && !row.annotation) && <Text style={styles.previewMeta}>{IMPORT_VIEW.eventPreview}</Text>}
                {documentReport.length > 0 && <View><Text style={styles.previewTitle}>{IMPORT_VIEW.reportHeading}</Text>{documentReport.map((message, index) => <Text key={index} style={styles.previewMeta}>{message}</Text>)}</View>}
              </View>}
              data={resolved}
              keyExtractor={(_item, index) => String(index)}
              contentContainerStyle={{ paddingBottom: 120 }}
              renderItem={({ item, index }) => (
                <View style={styles.previewRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.previewTitle}>{item.tmdbTitle || item.title}</Text>
                    <Text style={styles.previewMeta}>{item.annotation ? IMPORT_VIEW.annotationLabel(item) : item.date || IMPORT_VIEW.unknownDate}</Text>
                    {!item.annotation && item.episodeNumber != null && <Text style={styles.previewMeta}>{IMPORT_VIEW.episodeLabel(item.seasonNumber, item.episodeNumber)}</Text>}
                    {!leftOutWatchSummary(item) && <Text style={styles.previewMeta}>{item.status !== 'matched' ? IMPORT_VIEW.notMatched : (getConfig().importEventsEnabled ? alreadyImportedEvent(item) : !isNew(index)) ? (item.annotation ? IMPORT_VIEW.annotationAlreadySaved : IMPORT_VIEW.alreadyInHistory) : IMPORT_VIEW.newBadge}</Text>}
                    {item.reason === 'episode_identity_required' && <Text style={styles.previewMeta}>{IMPORT_VIEW.episodeIdentityRequired}</Text>}
                    {(needsDuplicateReview(item) || leftOutWatchSummary(item)) && <View>
                      <Text style={styles.previewMeta}>{leftOutWatchSummary(item) && !getConfig().importEventsEnabled ? IMPORT_VIEW.overlappingSummaryOmitted : item.pendingDuplicates?.length ? IMPORT_VIEW.pendingWatchSummary : IMPORT_VIEW.possibleDuplicate}</Text>
                      {(needsDuplicateReview(item) || getConfig().importEventsEnabled) && <TextLink tone="accent" label={IMPORT_VIEW.keepSeparateWatch} onPress={() => setResolved(current => current.map((entry, i) => i === index ? { ...entry, duplicateDecision: 'keep' } : entry))} style={styles.rowLink} />}
                    </View>}
                    {item.duplicateDecision === 'keep' && <Text style={styles.previewMeta}>{IMPORT_VIEW.duplicateConfirmed}</Text>}
                    {!!item.candidates?.length && (
                      <TextLink tone="accent" label={IMPORT_VIEW.reviewMatch} onPress={() => setReviewIndex(reviewIndex === index ? null : index)} style={styles.rowLink} />
                    )}
                    {reviewIndex === index && <>
                      <TouchableOpacity accessibilityRole="button" onPress={() => {
                        setResolved(current => current.map((entry, i) => i === index ? chooseImportMatch(entry, '') : entry));
                        setReviewIndex(null);
                      }}><Text style={[styles.previewMeta, { paddingVertical: spacing.sm }]}>{IMPORT_VIEW.skipMatch}</Text></TouchableOpacity>
                      {item.candidates?.map(candidate => (
                        <TouchableOpacity key={`${candidate.media_type}:${candidate.id}`} accessibilityRole="button" onPress={() => {
                          setResolved(current => current.map((entry, i) => i === index ? chooseImportMatch(entry, `${candidate.media_type}:${candidate.id}`) : entry));
                          setReviewIndex(null);
                        }}>
                          <Text style={[styles.previewMeta, { paddingVertical: spacing.sm }]}>{IMPORT_VIEW.matchOption(candidate.title || candidate.name, (candidate.release_date || candidate.first_air_date || '').slice(0, 4), candidate.media_type)}</Text>
                        </TouchableOpacity>
                      ))}
                    </>}
                    {item.reason === 'search_failed' && <Text style={styles.previewMeta}>{IMPORT_VIEW.searchFailed}</Text>}
                  </View>
                </View>
              )}
            />
            <View style={[styles.previewFooter, { paddingBottom: insets.bottom + spacing.md }]}>
              <Button
                variant="primary"
                label={getConfig().importEventsEnabled ? IMPORT_VIEW.confirmEntries(matched.length) : newToImport > 0 ? `Import ${newToImport} title${newToImport !== 1 ? 's' : ''}` : 'Nothing to import'}
                onPress={handleImport}
                disabled={(getConfig().importEventsEnabled ? matched.length === 0 : newToImport === 0) || resolved.some(needsDuplicateReview)}
              />
            </View>
          </>
        )}

        {/* ── Step: importing ─────────────────────────────────────────── */}
        {step === 'importing' && (
          <View style={[styles.body, styles.center]}>
            <Waiting fill={false} />
            <Text style={styles.resolvingTitle}>Importing…</Text>
            <Text style={styles.resolvingCount}>{importDone} / {importTotal}</Text>
            <View style={styles.progressBarBg}>
              <View style={[styles.progressBarFill, { width: importTotal > 0 ? `${(importDone / importTotal) * 100}%` : '0%' }]} />
            </View>
          </View>
        )}

        {/* ── Step: done ──────────────────────────────────────────────── */}
        {step === 'done' && (
          <View style={[styles.body, styles.center]}>
            <View style={styles.doneIcon}>
              <IconCheck size={28} color={colors.accent} strokeWidth={2.5} />
            </View>
            <Text style={styles.resolvingTitle}>{importResult.failed ? IMPORT_VIEW.incomplete : IMPORT_VIEW.finished}</Text>
            {documentReport.length > 0 && <ScrollView style={{ maxHeight: 180 }}><Text style={styles.previewTitle}>{IMPORT_VIEW.reportHeading}</Text>{documentReport.map((message, index) => <Text key={index} style={styles.previewMeta}>{message}</Text>)}</ScrollView>}
            {listResult && <Text style={styles.resolvingSub}>{listResult}</Text>}
            <Text style={styles.resolvingSub}>
              {syncSummary
                ? syncSummary
                : platform === 'simkl'
                ? IMPORT_VIEW.simklSyncedSummary(importedCount, alreadyCount, watchlistCount, unplacedCount)
                : platform === 'plex' || platform === 'trakt'
                  ? IMPORT_VIEW.importedSummary(importedCount, alreadyCount)
                  : IMPORT_VIEW.resultSummary(importedCount, importResult.duplicates, importResult.failed, unmatched)}
            </Text>
            <Button variant="primary" label="Done" onPress={onClose} style={styles.doneButton} />
          </View>
        )}

        {dialog}
      </View>
    </AppModal>
  );
}

function StatChip({ label, value, color }: { label: string; value: number; color: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <View style={styles.statChip}>
      <Text style={[styles.statValue, { color }]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const makeStyles = (colors: Palette) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },


  body: { flex: 1, padding: spacing.xl },
  center: { alignItems: 'center', justifyContent: 'center', gap: spacing.md },

  stepTitle: {
    fontFamily: fontFamily.display,
    fontSize: fontSize.lg,
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  stepSub: {
    fontFamily: fontFamily.sans,
    fontSize: fontSize.sm,
    color: colors.textMuted,
    marginBottom: spacing.xl,
    lineHeight: 20,
  },
  disconnect: { alignSelf: 'flex-start', marginTop: spacing.lg },
  lastSynced: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textMuted, marginTop: -spacing.md, marginBottom: spacing.lg },

  platformCard: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  platformDot: { width: 12, height: 12, borderRadius: 6, flexShrink: 0 },
  platformName: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textPrimary, marginBottom: 2 },
  platformHint: { fontFamily: fontFamily.sans, fontSize: 11, color: colors.textMuted, lineHeight: 16 },

  hintBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.xl,
    gap: spacing.xs,
  },
  hintLabel: { fontFamily: fontFamily.sansBold, fontSize: fontSize.xs, color: colors.textSecondary },
  hintText: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textMuted, lineHeight: 20 },
  exportLink: { alignSelf: 'flex-start', marginTop: spacing.sm },
  rowLink: { alignSelf: 'flex-start' },
  errorText: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.danger, lineHeight: 20, marginBottom: spacing.md },

  filePicker: {
    borderWidth: 1.5, borderColor: colors.accent, borderStyle: 'dashed',
    borderRadius: radii.md,
    alignItems: 'center', justifyContent: 'center',
    padding: spacing.xl * 1.5,
    gap: spacing.sm,
  },
  filePickerText: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md, color: colors.accent },
  filePickerSub: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textMuted },

  resolvingTitle: { fontFamily: fontFamily.displaySemi, fontSize: fontSize.md, color: colors.textPrimary },
  resolvingCount: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textMuted },
  resolvingSub: { fontFamily: fontFamily.sans, fontSize: fontSize.sm, color: colors.textMuted, textAlign: 'center', lineHeight: 20, maxWidth: 280 },

  progressBarBg: {
    width: '100%', height: 4, backgroundColor: colors.surfaceSunken,
    borderRadius: 2, overflow: 'hidden',
  },
  progressBarFill: { height: '100%', backgroundColor: colors.accent, borderRadius: 2 },

  previewStats: {
    flexDirection: 'row', gap: spacing.sm,
    paddingHorizontal: spacing.xl, paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  statChip: {
    flex: 1, backgroundColor: colors.surface,
    borderRadius: radii.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    padding: spacing.sm, alignItems: 'center', gap: 2,
  },
  statValue: { fontFamily: fontFamily.sansBold, fontSize: fontSize.md },
  statLabel: { fontFamily: fontFamily.sans, fontSize: 10, color: colors.textMuted },

  previewRow: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    paddingHorizontal: spacing.xl, paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border,
  },
  previewTitle: { fontFamily: fontFamily.sansMedium, fontSize: fontSize.sm, color: colors.textPrimary },
  previewMeta: { fontFamily: fontFamily.sans, fontSize: fontSize.xs, color: colors.textMuted, marginTop: 2 },
  reviewBanner: { padding: spacing.md, marginBottom: spacing.sm, borderRadius: radii.md, backgroundColor: colors.accentSecondaryDim },

  previewFooter: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    paddingHorizontal: spacing.xl, paddingTop: spacing.md,
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border,
  },
  doneButton: { alignSelf: 'center', marginTop: spacing.lg },

  doneIcon: {
    width: 64, height: 64, borderRadius: 32,
    backgroundColor: colors.accentDim,
    alignItems: 'center', justifyContent: 'center',
  },
});
