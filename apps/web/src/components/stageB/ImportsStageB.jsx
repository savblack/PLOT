// Import your history: the jobs and the imports behind ImportsStageBView.jsx.
// Drawn inside Settings › Your data (SettingsStageB.jsx).
//
// It is wired the way the live Settings › Connections › Your sources is
// (SettingsSources.jsx): the same useImportStart with the same arguments, the
// same list of sources, the same per-source dialog (ImportSourceDialog) for
// the file picker and the account sign-ins, and the same address for titles
// left to match. Nothing here uploads, connects or queues anything itself.
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { availableImportSources } from '@plot/core/onboardingSetup.js';
import { createImportReporter, IMPORT_ENTRY_POINTS } from '@plot/core/importPipeline.js';
import { LETTERBOXD_IMPORT_ABANDON, letterboxdImportPromptOpen } from '@plot/core/letterboxdImportPrompt.js';
import { importFinishedNotice, importsStageBRows } from '@plot/core/importsStageB.js';
import { getConfig } from '@plot/core/config.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { SETTINGS_VIEW } from '../../copy/settingsView.js';
import { IMPORT_VIEW } from '../../copy/importView.js';
import { clearLetterboxdImport, readLetterboxdImportPrompt } from '../../utils/letterboxdImportPrompt.js';
import { useImportStart } from '../../hooks/useImportStart.js';
import { useApp } from '../../hooks/useApp.js';
import ImportSourceDialog from '../ImportSourceDialog.jsx';
import ImportSourceIcon from '../ImportSourceIcon.jsx';
import ImportsStageBView from './ImportsStageBView.jsx';

// How long "Import finished" stays up.
const NOTICE_MS = 6000;
const logo = (row) => <ImportSourceIcon id={row.id} name={row.name} size={40} />;

/** @param {{ userId: string | null | undefined }} props */
export default function ImportsStageB({ userId }) {
  const navigate = useNavigate();
  // Movies and TV read-only on their free plan (App.jsx): no new imports.
  const readOnly = useApp()?.screenReadOnly === true;
  const [searchParams, setSearchParams] = useSearchParams();
  const start = useImportStart({
    userId,
    entry: IMPORT_ENTRY_POINTS.SETTINGS,
    returnPath: (id) => `/settings?section=connections&import=${id}`,
    initialSource: searchParams.get('import') || null,
    history: true,
  });

  // ?import=<source> and ?source=<id> have done their job once read.
  useEffect(() => {
    if (!searchParams.get('import') && !searchParams.get('source')) return;
    const next = new URLSearchParams(searchParams);
    next.delete('import');
    next.delete('source');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // "Finish your Letterboxd import": left on this device when they opened Letterboxd or left the
  // file step without uploading (useImportStart, ImportView). Re-read when the account changes.
  // A Letterboxd import queued since then closes it (letterboxdImportPromptOpen).
  const [letterboxdPrompt, setLetterboxdPrompt] = useState(() => readLetterboxdImportPrompt(userId));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- re-read the device reminder when the signed-in user changes
    setLetterboxdPrompt(readLetterboxdImportPrompt(userId));
  }, [userId]);

  // An import that ends while the page is open says so for a moment.
  const [notice, setNotice] = useState(/** @type {string | null} */ (null));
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
  const refreshAll = () => { void start.refreshJobs(); trakt.loadIntegration(); plex.loadIntegration(); simkl.loadIntegration(); };
  const rows = importsStageBRows({ sources: availableImportSources(getConfig()), jobs: start.jobs, current: start.current });

  return (
    <>
      <ImportsStageBView
        rows={rows}
        onImport={(id) => start.pick(id)}
        onFinish={(row) => navigate(`/import?job=${row.jobId}&from=${IMPORT_ENTRY_POINTS.SETTINGS}`)}
        notice={notice}
        locked={readOnly ? FREE_PLAN.readOnly.screen : null}
        reminder={letterboxdImportPromptOpen(letterboxdPrompt, start.jobs) && !readOnly ? {
          title: IMPORT_VIEW.letterboxdFinishTitle,
          sub: IMPORT_VIEW.letterboxdFinishSub,
          cta: IMPORT_VIEW.letterboxdFinishCta,
          dismiss: IMPORT_VIEW.letterboxdFinishDismiss,
          onFinish: () => start.pick('letterboxd'),
          onDismiss: () => {
            clearLetterboxdImport(userId);
            setLetterboxdPrompt(null);
            createImportReporter({ entry: IMPORT_ENTRY_POINTS.SETTINGS }).abandoned(LETTERBOXD_IMPORT_ABANDON.DISMISSED);
          },
        } : null}
        icon={logo}
      />
      <ImportSourceDialog start={start} onContinue={() => { start.close(); refreshAll(); }} continueLabel={SETTINGS_VIEW.sources.done} onAddAnother={start.addAnother} />
    </>
  );
}
