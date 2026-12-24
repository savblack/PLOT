import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { brandColors } from '@plot/core/brandColors.js';
import { usePlexSource } from '@plot/core/usePlexSource.js';
import { TRACKING } from '@plot/core/copy/tracking.js';
import { readImportSelection } from '@plot/core/importArchive.js';
import { getConfig } from '@plot/core/config.js';
import { needsDuplicateReview, leftOutWatchSummary, alreadyImportedEvent, reviewPendingWatchSummaries } from '@plot/core/importEvents.js';
import { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { libraryHistoryPath } from '@plot/core/navigation.js';
import { useApp } from '../hooks/useApp.js';
import { markImportDone } from '../utils/finishingTouchesState.js';
import { clearLetterboxdImport, rememberLetterboxdImport } from '../utils/letterboxdImportPrompt.js';
import { letterboxdLeaveDecision } from '@plot/core/letterboxdImportPrompt.js';
import { readImportJob, readImportJobReview, finishImportJobReview, importSourceName, importListChoiceNeeded, importFileNameForListChoice, importListChoiceOptions } from '@plot/core/importJobs.js';
import { IMPORT_JOBS } from '../copy/importJobs.js';
import { tmdb } from '@plot/core/tmdb.js';
import { importReportMessages, importListSelections, importListResultMessage } from '@plot/core/importDocument.js';
import { planHistoryImport } from '@plot/core/importPlan.js';
import {
  resolveImportEntries, readExistingHistory, buildImportRows, writeImportDocument, resolveImportMatch, reviewImportDuplicates,
  createImportReporter, importEntryFromParam, IMPORT_FAILURE_REASONS,
} from '@plot/core/importPipeline.js';
import LoadingSpinner from './LoadingSpinner.jsx';
import { MEDIA } from '../copy/media.js';
import { IMPORT_VIEW } from '../copy/importView.js';
import { SETTINGS_VIEW } from '../copy/settingsView.js';
import { COMMON } from '../copy/common.js';
import { traktLastSyncedLine, traktSyncSummary } from '@plot/core/traktSync.js';
import './ImportSourcePicker.css';
import { useMediaSync } from '../hooks/useMediaSync.js';
import { useTraktSync } from '../hooks/useTraktSync.js';
import { useSimklSync } from '../hooks/useSimklSync.js';
import ReadOnlyLine from './ReadOnlyLine.jsx';

/* ─────────────────────────── Platform icons ─────────────────────────── */

// Stable TMDB provider IDs for each platform
const PLATFORM_PROVIDER_IDS = {
  netflix: 8,
  prime:   9,
  disney:  337,
  max:     1899,
  apple:   350,
};

function PlatformIcon({ id, logoPath, size = 32 }) {
  if (logoPath) {
    return (
      <img
        src={`https://image.tmdb.org/t/p/w45${logoPath}`}
        alt={id}
        style={{ width: size, height: size, borderRadius: 8, flexShrink: 0, objectFit: 'cover' }}
      />
    );
  }
  // Fallback: colored square while loading
  const colors = { netflix: brandColors.netflix, prime: brandColors.prime, disney: brandColors.disney, max: brandColors.max, apple: brandColors.apple, letterboxd: brandColors.letterboxd.green, imdb: brandColors.imdb, plex: brandColors.plex, trakt: 'var(--danger)', simkl: brandColors.simkl };
  return <div style={{ width: size, height: size, borderRadius: 8, background: colors[id] || 'var(--text-muted)', flexShrink: 0 }} />;
}

/* ─────────────────────────── Platform config ─────────────────────────── */

const PLATFORMS = [
  { id: 'tvtime', name: IMPORT_VIEW.tvTimeName, color: 'var(--text-muted)', format: 'JSON or CSV', shortInstructions: IMPORT_VIEW.tvTimeHint, instructions: [IMPORT_VIEW.tvTimeHint] },
  { id: 'trakt-export', name: IMPORT_VIEW.traktName, color: 'var(--text-muted)', format: 'JSON', get shortInstructions() { return IMPORT_VIEW.traktHint(getConfig().importAnnotationsEnabled); }, get instructions() { return [this.shortInstructions]; } },
  {
    id: 'plex',
    name: 'Plex',
    format: 'Connected account',
    kind: 'connection',
  },
  {
    id: 'trakt',
    name: 'Trakt',
    format: 'Connected account',
    kind: 'connection',
  },
  {
    id: 'simkl',
    name: 'Simkl',
    format: 'Manual two-way sync',
    kind: 'connection',
  },
  {
    id: 'netflix',
    name: 'Netflix',
    color: brandColors.netflix,
    format: 'CSV',
    shortInstructions: 'Account → Profile & Parental Controls → Viewing activity → Download all',
    instructions: [
      'Go to netflix.com and sign in',
      'Click your profile icon → Account',
      'Scroll to "Profile & Parental Controls" → your profile',
      'Click "Viewing activity"',
      'Click "Download all" at the bottom',
      'Upload the downloaded NetflixViewingHistory.csv file',
    ],
  },
  {
    id: 'prime',
    name: 'Amazon Prime',
    color: brandColors.prime,
    format: 'CSV',
    shortInstructions: 'Account → Data & Privacy → Request your data → Digital content → Download ZIP',
    instructions: [
      'Go to amazon.com and sign in',
      'Go to Account → Data & Privacy → Request your data',
      'Select "Digital content" and submit the request',
      'Download the ZIP when ready, extract the CSV file inside',
      'Upload the CSV file here',
    ],
  },
  {
    id: 'disney',
    name: 'Disney+',
    color: brandColors.disney,
    format: 'JSON',
    shortInstructions: 'Go to privacy.disneyplus.com → Request your data → Download ZIP → upload JSON',
    instructions: [
      'Go to privacy.disneyplus.com and sign in',
      'Click "Request your data"',
      'Download the ZIP when ready',
      'Extract and find the JSON file for watch history',
      'Upload the JSON file here',
    ],
  },
  {
    id: 'max',
    name: 'Max (HBO)',
    color: brandColors.max,
    format: 'CSV or JSON',
    shortInstructions: 'Go to privacycenter.max.com → Download your data → upload the file',
    instructions: [
      'Go to privacycenter.max.com and sign in',
      'Click "Download your data"',
      'Download the file when ready',
      'Upload the CSV or JSON file here',
    ],
  },
  {
    id: 'apple',
    name: 'Apple TV+',
    color: brandColors.apple,
    format: 'JSON',
    shortInstructions: 'privacy.apple.com → Request a copy → Apple TV & Purchases → Download ZIP → upload JSON',
    instructions: [
      'Go to privacy.apple.com and sign in',
      'Click "Request a copy of your data"',
      'Select "Apple TV & Purchases"',
      'Download the ZIP when ready',
      'Extract and find the JSON file for TV interactions',
      'Upload the JSON file here',
    ],
  },
  {
    id: 'letterboxd',
    name: 'Letterboxd',
    color: brandColors.letterboxd.green,
    format: 'ZIP',
    get shortInstructions() { return IMPORT_VIEW.letterboxdHint(getConfig().importAnnotationsEnabled); },
    get instructions() { return [this.shortInstructions]; },
  },
  {
    id: 'imdb',
    name: IMPORT_VIEW.imdbName,
    format: 'CSV',
    shortInstructions: IMPORT_VIEW.imdbExportHint,
    instructions: IMPORT_VIEW.imdbInstructions,
  },
];

/* Platform parsers (parseNetflix/Prime/Disney/Max/Apple/Letterboxd/IMDb + parsePlatform)
   now live in the shared core: @plot/core/importParsing.js. */

/* TMDB resolution, the existing-history read, row building and the batched
   write all live in @plot/core/importPipeline.js, so mobile runs the same
   rules. Only the step machine and the preview UI are web's. */

/* ─────────────────────────── UI helpers ─────────────────────────── */

function BackIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6"/>
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/>
      <polyline points="9 12 11 14 15 10"/>
    </svg>
  );
}

function PosterThumb({ path }) {
  if (!path) return <div style={{ width: 36, height: 54, borderRadius: 4, background: 'var(--surface-raised)', flexShrink: 0 }} />;
  return (
    <img
      src={`https://image.tmdb.org/t/p/w92${path}`}
      alt=""
      style={{ width: 36, height: 54, borderRadius: 4, objectFit: 'cover', flexShrink: 0 }}
    />
  );
}

/* ─────────────────────────── Main component ─────────────────────────── */

export default function ImportView() {
  const { user, screenReadOnly } = useApp();
  // Movies and TV read-only on their free plan: an import would be refused
  // (freeTypeGuard.ts), so the page says so and offers nothing to start.
  if (screenReadOnly) return <div className="import-page" style={{ maxWidth: 480, margin: '0 auto', paddingInline: '1rem' }}><ReadOnlyLine text={FREE_PLAN.readOnly.screen} /></div>;
  // A file and its confirmed matches belong only to the account that chose it.
  return <AccountImportView key={user?.id || 'signed-out'} />;
}

function AccountImportView() {
  const { user } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const plex = useMediaSync(user?.id);
  // autoPick: the only server and its only profile are chosen for the person.
  const plexSource = usePlexSource(user?.id, { autoPick: true });
  const trakt = useTraktSync(user?.id);
  const simkl = useSimklSync(user?.id);
  const availablePlatforms = useMemo(
    () => PLATFORMS.filter(item => {
      if (item.id === 'simkl') return Boolean(getConfig().simklClientId);
      if (item.id === 'tvtime') return getConfig().importEventsEnabled && getConfig().tvTimeImportEnabled;
      return !['imdb', 'trakt-export'].includes(item.id) || getConfig().importEventsEnabled;
    }),
    [],
  );
  // Back from Plex's approval tab (?source=plex): also pick the approval up
  // here, in case the tab that started it is paused in the background.
  const loadPlexIntegration = searchParams.get('source') === 'plex' ? plex.resumePlexAuth : plex.loadIntegration;
  const loadTraktIntegration = trakt.loadIntegration;
  const loadSimklIntegration = simkl.loadIntegration;
  // ?source= opens straight on that platform's source step. Onboarding's
  // switching-apps branch sends file sources (letterboxd, netflix) as well as
  // connections, so any available platform id is accepted.
  const initialPlatform = availablePlatforms.find(item => item.id === searchParams.get('source')) || null;
  // Where this import began (onboarding, the Finishing touches card, or here),
  // carried on every import event along with how long it took.
  const importReport = useMemo(() => createImportReporter({ entry: importEntryFromParam(searchParams.get('from')) }), [searchParams]);

  const [step, setStep] = useState(initialPlatform ? 2 : 1); // 1=platform 2=source 3=resolving 4=preview 5=done
  const [platform, setPlatform] = useState(initialPlatform);
  const [previewPage, setPreviewPage] = useState(0);
  const [parseError, setParseError] = useState('');
  // An IMDb list file waiting on "Is this your IMDb watchlist?".
  const [pendingListFiles, setPendingListFiles] = useState(null);
  const [listResult, setListResult] = useState('');
  const [documentReport, setDocumentReport] = useState([]);
  const [resolveProgress, setResolveProgress] = useState({ done: 0, total: 0 });
  const [rawResults, setResults] = useState([]);
  const results = useMemo(() => reviewPendingWatchSummaries(rawResults), [rawResults]);
  const [existingRows, setExistingRows] = useState([]);
  const [importing, setImporting] = useState(false);
  const [resolvingMatch, setResolvingMatch] = useState(false);
  const [importError, setImportError] = useState('');
  const [importResult, setImportResult] = useState({ duplicates: 0, failed: 0 });
  const [importedCount, setImportedCount] = useState(0);
  const [providerLogos, setProviderLogos] = useState({});
  const [connectionResult, setConnectionResult] = useState(null);
  // Which Trakt button is running ('sync' or 'import'): both share `syncing`.
  const [traktAction, setTraktAction] = useState(null);
  const fileRef = useRef(null);
  const letterboxdVisit = useRef({ active: false, uploaded: false, exportOpened: false, reported: false });
  const letterboxdLeaveToken = useRef(0);
  // ?job= finishes a background import: the worker wrote what needed no
  // decision and left these entries (no confident match, or a possible
  // duplicate) for the preview step.
  const jobId = searchParams.get('job');
  const [reviewJob, setReviewJob] = useState(null);
  const [reviewMissing, setReviewMissing] = useState(false);
  useEffect(() => {
    if (!jobId || !user) return undefined;
    let alive = true;
    (async () => {
      const { job } = await readImportJob(jobId);
      if (!alive) return;
      const entries = job?.user_id === user.id ? await readImportJobReview(job) : [];
      if (!alive) return;
      if (!job || !entries.length) { setReviewMissing(true); return; }
      const target = PLATFORMS.find(p => p.id === job.source) || null;
      setReviewJob(job);
      setPlatform(target);
      setExistingRows([]);
      setResults(entries);
      setStep(4);
    })();
    return () => { alive = false; };
  }, [jobId, user]);

  useEffect(() => {
    tmdb.getWatchProvidersForRegion('movie', 'US').then(res => {
      const logos = {};
      (res?.results || []).forEach(p => {
        for (const [platformId, tmdbId] of Object.entries(PLATFORM_PROVIDER_IDS)) {
          if (p.provider_id === tmdbId) logos[platformId] = p.logo_path;
        }
      });
      setProviderLogos(logos);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    loadPlexIntegration();
    loadTraktIntegration();
    loadSimklIntegration();
  }, [loadPlexIntegration, loadTraktIntegration, loadSimklIntegration]);

  // Plex needs a server and profile before Import is enabled. Load the list
  // as soon as Plex is connected, as the import dialog does, instead of
  // waiting for the person to find the "choose" link.
  const plexConnected = plex.isConnected;
  const choosePlexSource = plexSource.choose;
  const plexListed = !!plexSource.servers || !!plexSource.error;
  useEffect(() => {
    if (platform?.id === 'plex' && plexConnected && !plexListed) choosePlexSource();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- choose is recreated every render; the listed flag is the guard
  }, [platform, plexConnected, plexListed]);

  useEffect(() => {
    const onStep = step === 2 && platform?.id === 'letterboxd';
    if (!onStep || !user?.id) return undefined;
    // A file already chosen in this visit stays chosen if the step remounts.
    // Remembering again would bring the reminder back after a successful read.
    if (!letterboxdVisit.current.active && !letterboxdVisit.current.uploaded) {
      letterboxdVisit.current = { active: true, uploaded: false, exportOpened: false, reported: false };
    }
    letterboxdVisit.current.active = true;
    if (!letterboxdVisit.current.uploaded) rememberLetterboxdImport(user.id);
    const token = ++letterboxdLeaveToken.current;
    const onPageHide = () => {
      const decision = letterboxdLeaveDecision(letterboxdVisit.current);
      if (!decision) return;
      letterboxdVisit.current.reported = true;
      importReport.abandoned(decision);
    };
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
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
  }, [step, platform, user, importReport]);

  const openLetterboxdExport = () => {
    letterboxdVisit.current.exportOpened = true;
    importReport.exportOpened();
  };

  const connection = platform?.id === 'plex' ? plex : platform?.id === 'trakt' ? trakt : platform?.id === 'simkl' ? simkl : null;
  const traktConnected = platform?.id === 'trakt' && trakt.isConnected;

  const handleConnect = useCallback(async () => {
    if (platform?.id === 'plex') {
      // Plex sends its approval tab back to this step, keeping where the
      // import began (?from=) for the import events.
      const from = searchParams.get('from');
      const result = await plex.startPlexAuth(`/import?source=plex${from ? `&from=${encodeURIComponent(from)}` : ''}`);
      if (result?.integration?.id) plex.pollPlexAuth(result.integration.id);
    } else if (platform?.id === 'trakt') {
      trakt.connect('/import?source=trakt');
    } else if (platform?.id === 'simkl') {
      simkl.connect();
    }
  }, [platform, plex, trakt, simkl, searchParams]);

  const handleConnectionImport = useCallback(async () => {
    if (!connection || !platform) return;
    const source = platform.id;
    setConnectionResult(null);
    importReport.report('started', { source });
    const result = await connection.importHistory();
    if (result) {
      setConnectionResult(result);
      importReport.report('completed', { source, count: result.importedCount || 0 });
      markImportDone(user?.id, source, result.importedCount || 0);
    } else {
      importReport.report('failed', { source, reason: IMPORT_FAILURE_REASONS.CONNECTION_FAILED });
    }
  }, [connection, platform, user, importReport]);

  // Trakt's Sync now: new watches and the watchlist, when the person asks.
  // Not an import, so it reports trakt_synced (in the hook), not the import
  // funnel. A failure is reported there too, as action_failed.
  const handleTraktSync = useCallback(async () => {
    setConnectionResult(null);
    const result = await trakt.sync();
    if (result && !result.queued) setConnectionResult({ ...result, kind: 'sync' });
  }, [trakt]);

  /* Step 2 → 3 → 4 */
  const handleFile = useCallback(async (files, listChoice = null) => {
    setParseError('');
    setPreviewPage(0);
    setDocumentReport([]);
    setPendingListFiles(null);
    let picked = Array.from(files);
    // IMDb exports the watchlist and every other list in one layout under a
    // random name, and a renamed Letterboxd watched.csv or watchlist.csv
    // cannot say which it is: ask, then read the file under the answer's
    // name, exactly as the background import sheet does.
    if (['imdb', 'letterboxd'].includes(platform.id) && picked.length === 1) {
      if (!listChoice) {
        const head = await picked[0].slice(0, 4096).text().catch(() => '');
        if (importListChoiceNeeded(platform.id, head, picked[0].name)) { setPendingListFiles(picked); return; }
      } else {
        const file = picked[0];
        const name = importFileNameForListChoice(listChoice, platform.id);
        if (name) picked = [{ name, size: file.size, text: () => file.text(), arrayBuffer: () => file.arrayBuffer() }];
      }
    }
    let parsed;
    try {
      if (platform.id === 'letterboxd' && files?.length) letterboxdVisit.current.uploaded = true;
      const document = await readImportSelection(platform.id === 'trakt-export' ? 'trakt' : platform.id, picked);
      if (platform.id === 'letterboxd') clearLetterboxdImport(user?.id);
      parsed = document.entries;
      setDocumentReport(importReportMessages(document));
      if (!parsed.length && (document.warnings.length || document.notImported.length)) { setResults([]); setStep(4); return; }
    } catch (e) {
      setParseError(`Couldn't parse this file. Make sure you selected the right platform and the file is unmodified. (${e.message})`);
      importReport.report('failed', { source: platform.id, reason: IMPORT_FAILURE_REASONS.UNREADABLE_FILE });
      return;
    }
    if (parsed.some(row => row.destination) && !getConfig().importEventsEnabled) {
      setParseError(IMPORT_VIEW.listNotImported('not_available'));
      importReport.report('failed', { source: platform.id, reason: IMPORT_FAILURE_REASONS.LISTS_UNAVAILABLE });
      return;
    }
    if (!parsed.length) {
      setParseError("No watch history found in this file. Check you exported from the right platform.");
      importReport.report('failed', { source: platform.id, reason: IMPORT_FAILURE_REASONS.EMPTY_FILE });
      return;
    }

    const deduped = parsed;
    importReport.report('started', { source: platform.id, count: deduped.length });

    setStep(3);
    setResolveProgress({ done: 0, total: deduped.length });

    const resolved = await resolveImportEntries(deduped, {
      search: (title) => tmdb.search(title),
      findByImdbId: id => tmdb.findByImdbId(id),
      findByTvdbId: id => tmdb.findByTvdbId(id),
      getSeason: (id, season) => tmdb.getSeason(id, season),
      findExternal: (id) => tmdb.findByExternalId(id),
      onProgress: (done, total) => setResolveProgress({ done, total }),
    });

    const { rows: existing, error: existingError } = await readExistingHistory({
      userId: user.id,
      tmdbIds: resolved.flatMap(r => (r.candidates || []).map(c => c.id)),
    });

    // A partial read would make the planner treat rows already in history as
    // new, and the write would overwrite their rating and note. Stop instead.
    if (existingError) {
      setImportError(IMPORT_VIEW.couldNotReadHistory);
      importReport.report('failed', { source: platform.id, reason: IMPORT_FAILURE_REASONS.HISTORY_READ_FAILED });
      setStep(2);
      return;
    }

    const review = await reviewImportDuplicates({ userId: user.id, resolved });
    if (review.error) {
      setImportError(IMPORT_VIEW.couldNotReadHistory);
      importReport.report('failed', { source: platform.id, reason: IMPORT_FAILURE_REASONS.HISTORY_READ_FAILED });
      setStep(2);
      return;
    }
    setExistingRows(resolved[0]?.destination ? [] : existing);
    setResults(review.resolved);
    setStep(4);
  }, [platform, user, importReport]);

  /* One plan, used for both the preview and the write, so what the preview
     promises is exactly what gets imported. */
  const candidates = useMemo(
    () => (user ? buildImportRows({ userId: user.id, resolved: results }) : []),
    [results, user],
  );

  const plan = useMemo(
    () => planHistoryImport({ rows: candidates.map(c => c.row), existing: existingRows }),
    [candidates, existingRows],
  );

  const handleMatch = async (index, candidateKey) => {
    setResolvingMatch(true);
    try {
      const resolved = await resolveImportMatch(results[index], candidateKey, {
        getSeason: (id, season) => tmdb.getSeason(id, season),
      });
      setResults(current => current.map((entry, i) => i === index ? resolved : entry));
    } finally {
      setResolvingMatch(false);
    }
  };

  /* Row identity is preserved through the planner, so the preview can mark each
     result by whether its own row survived planning. */
  const plannedRows = useMemo(() => new Set(plan.rows), [plan]);
  const rowByIndex = useMemo(() => new Map(candidates.map(c => [c.index, c.row])), [candidates]);

  /* Step 4 → 5 */
  const handleImport = useCallback(async () => {
    if (resolvingMatch || results.some(needsDuplicateReview)) return;
    setImporting(true);
    importReport.writing();
    setImportError('');

    // writeImportRows batches, counts failures rather than swallowing them, and
    // signals the history change on the core bus.
    const outcome = await writeImportDocument({ userId: user.id, resolved: results, summaryRows: plan.rows });
    const { inserted, failed, duplicates } = outcome;
    setListResult(importListResultMessage(outcome));
    importReport.outcome(platform?.id, outcome);
    setImportedCount(inserted);
    setImportResult({ duplicates, failed });
    if (failed) setImportError(IMPORT_VIEW.partialFailure(failed));
    if (inserted > 0) markImportDone(user.id, platform?.id, inserted);
    // A background job's leftovers are done with: drop the review file.
    if (reviewJob) await finishImportJobReview(reviewJob);
    setImporting(false);
    setStep(5);
  }, [plan, platform, user, results, resolvingMatch, importReport, reviewJob]);

  const importable     = row => row.status === 'matched' && row.listSelected !== false && !leftOutWatchSummary(row);
  const newCount       = getConfig().importEventsEnabled ? results.filter(row => importable(row) && !alreadyImportedEvent(row)).length : plan.rows.length;
  const alreadyCount   = results[0]?.destination ? 0 : getConfig().importEventsEnabled ? results.filter(alreadyImportedEvent).length : plan.alreadyInHistory;
  const unmatchedCount = results.filter(r => r.status === 'unmatched').length;
  const matchedCount   = results.filter(importable).length;
  const canConfirm = getConfig().importEventsEnabled ? matchedCount > 0 : newCount > 0;

  return (
    <div className="import-page" style={{ maxWidth: 480, margin: '0 auto', paddingInline: '1rem', paddingBottom: '6rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.5rem' }}>
        <button
          onClick={() => step > 1 && step < 5 ? setStep(s => s - 1) : navigate('/settings')}
          style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '0.25rem', display: 'flex' }}
          aria-label="Back"
          disabled={resolvingMatch || importing}
        >
          <BackIcon />
        </button>
        <h1 style={{ fontSize: '1.55rem', fontWeight: 400, fontFamily: 'var(--font-display)', letterSpacing: '-0.05em', color: 'var(--text-primary)', margin: 0 }}>
          Import Watch History
        </h1>
      </div>

      {/* Step indicators */}
      {step < 5 && (
        <div style={{ display: 'flex', gap: '0.3rem', marginBottom: '1.75rem' }}>
          {[1,2,3,4].map(s => (
            <div key={s} style={{
              height: 3, flex: 1, borderRadius: 99,
              background: s <= step ? 'var(--accent)' : 'var(--surface-raised)',
              transition: 'background 0.3s',
            }} />
          ))}
        </div>
      )}

      {(step === 4 || step === 5) && documentReport.length > 0 && <section aria-label={IMPORT_VIEW.reportHeading}><h2>{IMPORT_VIEW.reportHeading}</h2><ul>{documentReport.map((message, index) => <li key={index}>{message}</li>)}</ul></section>}
      {reviewMissing && step < 4 && <p role="status" style={{ marginBottom: '1rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>{IMPORT_JOBS.review.missing}</p>}
      {/* ── Step 1: Pick platform ── */}
      {step === 1 && (
        <>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1.25rem' }}>
            {IMPORT_VIEW.chooseSource}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {availablePlatforms.map(p => (
              <button
                key={p.id}
                onClick={() => { importReport.selected(p.id); setPlatform(p); setStep(2); }}
                style={{
                  display: 'flex', alignItems: 'center', gap: '0.75rem',
                  padding: '0.85rem 1rem', borderRadius: 'var(--radius-lg)',
                  border: '1.5px solid var(--border)', background: 'var(--surface-raised)',
                  cursor: 'pointer', textAlign: 'left', width: '100%',
                }}
              >
                <PlatformIcon id={p.id} logoPath={providerLogos[p.id]} size={32} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>{p.name}</div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 1 }}>{p.kind === 'connection' ? p.format : `${p.format} export`}</div>
                </div>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" strokeWidth="2" strokeLinecap="round"><polyline points="9 18 15 12 9 6"/></svg>
              </button>
            ))}
          </div>
        </>
      )}

      {/* ── Step 2: Upload file ── */}
      {step === 2 && platform && (
        <>
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1.5rem' }}>
            <PlatformIcon id={platform.id} logoPath={providerLogos[platform.id]} size={32} />
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--text-primary)' }}>{platform.name}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>{platform.kind === 'connection' ? IMPORT_VIEW.accountImportSubtitle : IMPORT_VIEW.fileImportSubtitle}</div>
            </div>
          </div>

          {platform.kind === 'connection' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <p style={{ fontSize: '0.82rem', lineHeight: 1.55, color: 'var(--text-muted)', margin: 0 }}>
                {connection?.isConnected
                  ? platform.id === 'simkl' ? IMPORT_VIEW.simklConnectedReady : platform.id === 'trakt' ? IMPORT_VIEW.traktConnectedReady : IMPORT_VIEW.connectedReady(platform.name)
                  : platform.id === 'simkl' ? IMPORT_VIEW.simklSyncHint : platform.id === 'trakt' ? IMPORT_VIEW.traktSyncHint : IMPORT_VIEW.connectionImportHint}
              </p>
              {traktConnected && (
                <p style={{ fontSize: '0.75rem', lineHeight: 1.5, color: 'var(--text-muted)', margin: 0 }}>
                  {traktLastSyncedLine(trakt.integration?.last_sync_at)}
                </p>
              )}
              {platform.id === 'plex' && (
                <p style={{ fontSize: '0.75rem', lineHeight: 1.5, color: 'var(--text-muted)', margin: 0 }}>
                  {IMPORT_VIEW.plexServerRequired}
                </p>
              )}
              {platform.id === 'plex' && connection?.isConnected && <div>
                <button type="button" className="settings-text-action" disabled={plexSource.busy} onClick={() => plexSource.choose()}>{TRACKING.chooseSource}</button>
                {(plexSource.servers || []).map(server => <button type="button" key={server.clientIdentifier} disabled={plexSource.busy} onClick={() => plexSource.choose(server.clientIdentifier)}>{server.name}</button>)}
                {(plexSource.profiles || []).map(profile => <button type="button" key={profile.accountID} disabled={plexSource.busy} onClick={() => plexSource.choose(plexSource.serverId, profile.accountID)}>{profile.name}</button>)}
                {plexSource.selected && <p role="status">{TRACKING.sourceSelected}</p>}
                {plexSource.error && <p role="alert">{plexSource.error}</p>}
              </div>}
              {(connection?.error || importError) && (
                <div style={{ background: 'var(--danger-dim)', border: '1px solid var(--danger-border)', borderRadius: 8, padding: '0.75rem', fontSize: '0.82rem', color: 'var(--danger)' }}>
                  {connection?.error || importError}
                </div>
              )}
              {connectionResult ? (
                <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: '1rem', color: 'var(--text-primary)', fontSize: '0.88rem' }}>
                  {connectionResult.kind === 'sync'
                    ? traktSyncSummary(connectionResult)
                    : platform.id === 'simkl'
                      ? IMPORT_VIEW.simklSyncedSummary(connectionResult.importedCount || 0, connectionResult.alreadyCount || 0, connectionResult.pushedCount || 0)
                      : IMPORT_VIEW.importedSummary(connectionResult.importedCount || 0, connectionResult.alreadyCount || 0)}
                </div>
              ) : null}
              {traktConnected ? (
                // Sync now is the everyday action. The full history import
                // stays as a quieter second choice: it reads every watch ever
                // logged (no watchlist), which Sync now skips once caught up.
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
                  <button
                    type="button"
                    onClick={() => { setTraktAction('sync'); void handleTraktSync(); }}
                    disabled={trakt.syncing}
                    style={{ border: 0, borderRadius: 'var(--radius-md)', padding: '0.8rem 1rem', background: 'var(--accent)', color: 'white', fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }}
                  >
                    {trakt.syncing && traktAction === 'sync' ? COMMON.syncing : SETTINGS_VIEW.integrations.syncNow}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTraktAction('import'); void handleConnectionImport(); }}
                    disabled={trakt.syncing}
                    style={{ border: 0, background: 'none', padding: 0, color: 'var(--text-muted)', textDecoration: 'underline', cursor: 'pointer', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
                  >
                    {trakt.syncing && traktAction === 'import' ? IMPORT_VIEW.importingFrom(platform.name) : IMPORT_VIEW.importFullHistory}
                  </button>
                </div>
              ) : !connectionResult && (
                <button
                  type="button"
                  onClick={connection?.isConnected ? handleConnectionImport : handleConnect}
                  disabled={connection?.syncing || connection?.polling || (platform.id === 'plex' && connection?.isConnected && !plexSource.selected)}
                  style={{ alignSelf: 'flex-start', border: 0, borderRadius: 'var(--radius-md)', padding: '0.8rem 1rem', background: 'var(--accent)', color: 'white', fontWeight: 600, cursor: 'pointer' }}
                >
                  {connection?.polling
                    ? TRACKING.authorizing
                    : connection?.syncing
                      ? IMPORT_VIEW.importingFrom(platform.name)
                      : connection?.isConnected
                        ? platform.id === 'simkl' ? SETTINGS_VIEW.integrations.syncNow : IMPORT_VIEW.importFrom(platform.name)
                        : IMPORT_VIEW.connectToImport(platform.name)}
                </button>
              )}
              {platform.id === 'simkl' && connection?.isConnected && (
                <button
                  type="button"
                  onClick={connection.disconnect}
                  disabled={connection.syncing}
                  style={{ alignSelf: 'flex-start', border: 0, background: 'none', padding: 0, color: 'var(--text-muted)', textDecoration: 'underline', cursor: 'pointer', fontSize: '0.75rem' }}
                >Disconnect Simkl</button>
              )}
            </div>
          ) : <>

          {parseError && (
            <div style={{ background: 'var(--danger-dim)', border: '1px solid var(--danger-border)', borderRadius: 8, padding: '0.75rem', fontSize: '0.82rem', color: 'var(--danger)', marginBottom: '1rem' }}>
              {parseError}
            </div>
          )}

          {pendingListFiles && (
            <div className="isp-plex" style={{ marginBottom: '1.25rem' }}>
              <div className="isp-lbl" id="import-list-choice">{importListChoiceOptions(platform.id).question}</div>
              <div className="isp-radios" role="radiogroup" aria-labelledby="import-list-choice">
                {importListChoiceOptions(platform.id).options.map(({ id, label, note }) => (
                  <button type="button" role="radio" aria-checked={false} key={id} className="isp-radio" onClick={() => handleFile(pendingListFiles, id)}>
                    <i aria-hidden="true" /><span className="isp-radio-copy"><span>{label}</span><small>{note}</small></span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Drag-and-drop zone */}
          <input
            ref={fileRef}
            type="file"
            accept={['tvtime', 'trakt-export', 'letterboxd'].includes(platform.id) ? '.csv,.json,.zip' : '.csv,.json'}
            multiple={['tvtime', 'trakt-export', 'letterboxd'].includes(platform.id)}
            style={{ display: 'none' }}
            onChange={e => e.target.files?.[0] && handleFile(e.target.files)}
          />
          <div
            onClick={() => fileRef.current?.click()}
            onDragOver={e => { e.preventDefault(); e.currentTarget.setAttribute('data-drag', 'true'); }}
            onDragLeave={e => e.currentTarget.removeAttribute('data-drag')}
            onDrop={e => {
              e.preventDefault();
              e.currentTarget.removeAttribute('data-drag');
              const files = e.dataTransfer.files;
              if (files?.length) handleFile(files);
            }}
            style={{
              border: '1.5px dashed var(--border)',
              borderRadius: 'var(--radius-lg)',
              padding: '2.5rem 1rem',
              textAlign: 'center',
              background: 'var(--surface)',
              cursor: 'pointer',
              marginBottom: '1.25rem',
            }}
          >
            <div style={{
              width: 40, height: 40, borderRadius: '50%',
              background: 'var(--surface-raised)', border: '1.5px solid var(--border)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              margin: '0 auto 0.85rem',
              color: 'var(--text-muted)',
            }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>
              </svg>
            </div>
            <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)', marginBottom: '0.3rem' }}>
              Drop your {platform.format} here
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.9rem' }}>
              {platform.id === 'netflix' ? 'NetflixViewingHistory.csv' : platform.id === 'letterboxd' ? IMPORT_VIEW.letterboxdDropHint : platform.id === 'imdb' ? IMPORT_VIEW.imdbFileName : `Your ${platform.name} export file`}
            </div>
            <span style={{
              fontSize: '0.78rem', fontWeight: 600,
              color: 'var(--accent)',
              textDecoration: 'underline', textUnderlineOffset: 3,
            }}>
              or browse files
            </span>
          </div>

          {/* Condensed instructions */}
          {platform.id === 'letterboxd' ? (
            <div>
              <div style={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '0.4rem' }}>
                How to export from {platform.name}
              </div>
              <ol style={{ margin: '0 0 0.75rem', paddingLeft: '1.15rem', fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
                {IMPORT_VIEW.letterboxdSteps.map(item => <li key={item}>{item}</li>)}
              </ol>
              <a
                href={IMPORT_VIEW.letterboxdExportUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={openLetterboxdExport}
                style={{ color: 'var(--accent)', fontWeight: 600, fontSize: '0.78rem' }}
              >
                {IMPORT_VIEW.letterboxdExportLink}
              </a>
            </div>
          ) : (
          <div>
            <div style={{ fontSize: '0.62rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-muted)', marginBottom: '0.4rem' }}>
              How to export from {platform.name}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
              {platform.shortInstructions.split(' → ').map((part, i) => (
                <span key={i}>
                  {i > 0 && <span style={{ opacity: 0.4 }}> → </span>}
                  {part}
                </span>
              ))}
            </div>
          </div>
          )}
          </>}
        </>
      )}

      {/* ── Step 3: Resolving ── */}
      {step === 3 && (
        <div style={{ textAlign: 'center', padding: '2rem 0' }}>
          <LoadingSpinner />
          <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginTop: '1.25rem' }}>
            Matching titles…
          </div>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.4rem' }}>
            {resolveProgress.done} / {resolveProgress.total}
          </div>
          <div style={{ height: 4, background: 'var(--surface-raised)', borderRadius: 99, marginTop: '1rem' }}>
            <div style={{
              height: '100%', borderRadius: 99, background: 'var(--accent)',
              width: `${resolveProgress.total ? (resolveProgress.done / resolveProgress.total) * 100 : 0}%`,
              transition: 'width 0.2s',
            }} />
          </div>
        </div>
      )}

      {/* ── Step 4: Preview ── */}
      {step === 4 && (
        <>
          {reviewJob && (
            <div style={{ marginBottom: '1rem', padding: '0.75rem 0.9rem', borderRadius: 'var(--radius-md)', background: 'var(--accent-secondary-dim)', fontSize: '0.85rem', lineHeight: 1.45, color: 'var(--text-primary)' }}>
              <strong>{IMPORT_JOBS.review.title(importSourceName(reviewJob.source))}</strong><br />
              {IMPORT_JOBS.review.body(results.length)}
            </div>
          )}
          {importListSelections(results).map(list => <div key={list.destination.key}><p>{IMPORT_VIEW.listPreview(list.destination)}</p><label><input type="checkbox" checked={list.listSelected !== false} onChange={e => setResults(rows => rows.map(row => row.destination?.key === list.destination.key ? { ...row, listSelected: e.target.checked } : row))} />{IMPORT_VIEW.selectList}</label></div>)}
          {/* Editorial headline */}
          <div style={{ marginBottom: '1.25rem' }}>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 400, lineHeight: 1.25, letterSpacing: '-0.03em', color: 'var(--text-primary)', marginBottom: '0.35rem' }}>
              Found <span style={{ color: 'var(--accent)' }}>{results.length} title{results.length !== 1 ? 's' : ''}</span> from {platform?.name}
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {results.some(row => row.annotation) ? IMPORT_VIEW.annotationCounts(alreadyCount, unmatchedCount) : alreadyCount > 0 && unmatchedCount > 0
                ? `${alreadyCount} already in history · ${unmatchedCount} unmatched`
                : alreadyCount > 0
                  ? `${alreadyCount} already in your history`
                  : unmatchedCount > 0
                    ? `${unmatchedCount} couldn't be matched`
                    : IMPORT_VIEW.noneAlreadyInHistory}
            </div>
          </div>

          {getConfig().importEventsEnabled && results.some(row => !row.destination && !row.annotation) && <p>{IMPORT_VIEW.eventPreview}</p>}
          {results.some(row => row.annotation) && <p>{IMPORT_VIEW.annotationPreview}</p>}
          {/* Divider */}
          <div style={{ height: 1, background: 'var(--border)', marginBottom: '0.75rem' }} />

          {results.length > 100 && <nav aria-label={IMPORT_VIEW.chooseMatch} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginBottom: '0.75rem' }}>
            <button disabled={previewPage === 0} onClick={() => setPreviewPage(page => page - 1)}>{IMPORT_VIEW.previousEntries}</button>
            <span>{IMPORT_VIEW.previewRange(previewPage * 100 + 1, Math.min((previewPage + 1) * 100, results.length), results.length)}</span>
            <button disabled={(previewPage + 1) * 100 >= results.length} onClick={() => setPreviewPage(page => page + 1)}>{IMPORT_VIEW.nextEntries}</button>
          </nav>}
          {/* Results list */}
          <div style={{ display: 'flex', flexDirection: 'column', marginBottom: '1.5rem', maxHeight: '52vh', overflowY: 'auto' }}>
            {results.slice(previewPage * 100, (previewPage + 1) * 100).map((r, offset) => {
              const i = previewPage * 100 + offset;
              const unmatched = r.status === 'unmatched';
              const leftOut = leftOutWatchSummary(r);
              const isNew = !unmatched && !leftOut && (getConfig().importEventsEnabled ? !alreadyImportedEvent(r) : plannedRows.has(rowByIndex.get(i)));
              // Matched but not planned: either the user already has this
              // title, or it merged into another entry for the same title — a
              // Netflix export lists one row per episode, so a night of one
              // series arrives as several rows describing one title.
              const alreadyHave = !unmatched && !leftOut && !isNew;
              const merged = !getConfig().importEventsEnabled && alreadyHave && !existingRows.some(
                e => e.tmdb_id === r.tmdbId && e.media_type === r.mediaType);
              return (
                <div key={i} style={{
                  display: 'flex', alignItems: 'center', gap: '0.75rem',
                  padding: '0.65rem 0',
                  borderBottom: '1px solid var(--border)',
                  opacity: alreadyHave || unmatched || leftOut ? 0.45 : 1,
                }}>
                  <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', width: 18, textAlign: 'right', flexShrink: 0 }}>{i + 1}</div>
                  <PosterThumb path={r.posterPath} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 500, fontSize: '0.82rem', color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {r.status === 'matched' ? r.tmdbTitle : r.title}
                    </div>
                    <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                      {unmatched ? IMPORT_VIEW.notMatched : merged ? IMPORT_VIEW.mergedIntoOneEntry : alreadyHave ? (r.annotation ? IMPORT_VIEW.annotationAlreadySaved : IMPORT_VIEW.alreadyInHistory) : r.mediaType === 'tv' ? MEDIA.tvSeries : MEDIA.movie}
                      {!r.annotation && r.episodeNumber != null && ` · ${IMPORT_VIEW.episodeLabel(r.seasonNumber, r.episodeNumber)}`}
                      {r.annotation ? ` · ${IMPORT_VIEW.annotationLabel(r)}` : r.date ? ` · ${r.date}` : ` · ${IMPORT_VIEW.unknownDate}`}
                    </div>
                    {r.reason === 'episode_identity_required' && <p>{IMPORT_VIEW.episodeIdentityRequired}</p>}
                    {(needsDuplicateReview(r) || leftOut) && <div>
                      <p>{leftOut && !getConfig().importEventsEnabled ? IMPORT_VIEW.overlappingSummaryOmitted : r.pendingDuplicates?.length ? IMPORT_VIEW.pendingWatchSummary : IMPORT_VIEW.possibleDuplicate}</p>
                      {(needsDuplicateReview(r) || getConfig().importEventsEnabled) && <button onClick={() => setResults(current => current.map((entry, index) => index === i ? { ...entry, duplicateDecision: 'keep' } : entry))}>{IMPORT_VIEW.keepSeparateWatch}</button>}
                    </div>}
                    {r.duplicateDecision === 'keep' && <p>{IMPORT_VIEW.duplicateConfirmed}</p>}
                    {!!r.candidates?.length && (
                      <select aria-label={`${IMPORT_VIEW.chooseMatch}: ${r.title}`}
                        aria-busy={resolvingMatch}
                        value={r.status === 'matched' ? `${r.mediaType}:${r.tmdbId}` : ''}
                        disabled={resolvingMatch || importing}
                        onChange={event => handleMatch(i, event.target.value)}
                        style={{ maxWidth: '100%', marginTop: '0.4rem', color: 'var(--text-primary)', background: 'var(--surface)', border: '1px solid var(--border-control)' }}>
                        <option value="">{IMPORT_VIEW.skipMatch}</option>
                        {r.candidates.map(candidate => <option key={`${candidate.media_type}:${candidate.id}`} value={`${candidate.media_type}:${candidate.id}`}>
                          {IMPORT_VIEW.matchOption(candidate.title || candidate.name, (candidate.release_date || candidate.first_air_date || '').slice(0, 4), candidate.media_type)}
                        </option>)}
                      </select>
                    )}
                    {r.reason === 'search_failed' && <div role="alert">{IMPORT_VIEW.searchFailed}</div>}
                  </div>
                  {isNew && (
                    <div style={{
                      fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.05em',
                      padding: '0.2rem 0.45rem', borderRadius: 99,
                      textTransform: 'uppercase', flexShrink: 0,
                      background: 'var(--accent-dim)', color: 'var(--accent)',
                      border: '1px solid color-mix(in srgb, var(--accent) 25%, transparent)',
                    }}>{IMPORT_VIEW.newBadge}</div>
                  )}
                  {alreadyHave && (
                    <div style={{
                      fontSize: '0.58rem', fontWeight: 700, letterSpacing: '0.05em',
                      padding: '0.2rem 0.45rem', borderRadius: 99,
                      textTransform: 'uppercase', flexShrink: 0,
                      background: 'var(--success-dim)', color: 'var(--success)',
                      border: '1px solid var(--success-border)',
                    }}>{IMPORT_VIEW.haveBadge}</div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Footer */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ flex: 1, fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {newCount} new{matchedCount - newCount > 0 ? ` · ${matchedCount - newCount} skipped` : ''}{unmatchedCount > 0 ? ` · ${unmatchedCount} unmatched` : ''}
            </div>
            <button
              onClick={handleImport}
              disabled={resolvingMatch || importing || !canConfirm || results.some(needsDuplicateReview)}
              style={{
                padding: '0.7rem 1.5rem', borderRadius: 99,
                background: !canConfirm ? 'var(--surface-raised)' : '#fff',
                color: !canConfirm ? 'var(--text-muted)' : '#000',
                fontWeight: 700, fontSize: '0.85rem', border: 'none',
                cursor: !canConfirm ? 'default' : 'pointer',
                flexShrink: 0,
              }}
            >
              {importing ? IMPORT_VIEW.importing : !canConfirm ? IMPORT_VIEW.nothingNew : IMPORT_VIEW.importArrow}
            </button>
          </div>
        </>
      )}

      {/* ── Step 5: Done ── */}
      {step === 5 && (
        <div style={{ textAlign: 'center', padding: '3rem 0' }}>
          <div style={{ color: 'var(--accent)', marginBottom: '1rem' }}>
            <CheckIcon />
          </div>
          <div style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
            {IMPORT_VIEW.resultSummary(importedCount, importResult.duplicates, importResult.failed, unmatchedCount)}
          </div>
          <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: importError ? '1rem' : '2rem' }}>
            {importResult.failed ? IMPORT_VIEW.incomplete : IMPORT_VIEW.finished}
          </div>
          {listResult && <p role="status">{listResult}</p>}
          {importError && (
            <div style={{ background: 'var(--danger-dim)', border: '1px solid var(--danger-border)', borderRadius: 8, padding: '0.75rem', fontSize: '0.8rem', color: 'var(--danger)', marginBottom: '2rem', textAlign: 'left' }}>
              {importError}
            </div>
          )}
          <button
            onClick={() => navigate(libraryHistoryPath())}
            style={{
              padding: '0.75rem 2rem', borderRadius: 'var(--radius-lg)',
              background: 'var(--accent)', color: '#fff',
              fontWeight: 600, fontSize: '0.9rem', border: 'none', cursor: 'pointer',
            }}
          >
            View History
          </button>
        </div>
      )}
    </div>
  );
}
