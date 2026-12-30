import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { expect, userEvent, within } from 'storybook/test';
import ImportsStageBView from '../components/stageB/ImportsStageBView.jsx';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { PLANS_PAGE } from '@plot/core/copy/plansPage.js';
import { IMPORT_JOBS } from '@plot/core/copy/importJobs.js';
import { importsStageBRows } from '@plot/core/importsStageB.js';
import { availableImportSources } from '@plot/core/onboardingSetup.js';
import { figma } from './figma.js';

// Import your history. The apps are the real list; the imports
// are made up, and pressing Import only records which app was pressed. No
// file is read and nothing is imported. Logos are the first letter, as in the
// frames, so nothing is fetched.
const I = SETTINGS_STAGE_B.imports;
const apps = availableImportSources({ tvTimeImportEnabled: true });
const madeUpJob = (id, source, status, extra = {}) => ({ id, source, status, kind: 'file', phase: 'match', imported: 0, duplicates: 0, review_count: 0, failed: 0, ...extra });
const traktRun = madeUpJob('job-2', 'trakt', 'running', { progress_done: 212, progress_total: 640 });
const asDrawn = [madeUpJob('job-1', 'letterboxd', 'succeeded', { imported: 1204 }), traktRun];

function Preview({ jobs = [], current = null, notice = null, locked = null }) {
  const [log, setLog] = useState('');
  return (
    // The read-only line's "Go Premium" is a router link.
    <MemoryRouter>
    <div style={{ minHeight: '100vh', padding: 16, background: 'var(--bg)' }}>
      <div style={{ maxWidth: 640 }}>
        <ImportsStageBView
          rows={importsStageBRows({ sources: apps, jobs, current })}
          onImport={(id) => setLog(`import ${id}`)}
          onFinish={(row) => setLog(`finish ${row.jobId}`)}
          notice={notice}
          locked={locked}
        />
      </div>
      <p data-testid="log" style={{ position: 'absolute', left: -9999 }}>{log}</p>
    </div>
    </MemoryRouter>
  );
}

export default {
  title: 'Imports/Imports (Stage B)',
  component: ImportsStageBView,
  parameters: { ...figma('ImportsStageB'), layout: 'fullscreen' },
};

// The frame: one finished, one running, the rest waiting to be picked.
export const AsDrawn = { render: () => <Preview jobs={asDrawn} current={traktRun} notice={I.finished(1204)} /> };
export const NothingImportedYet = { render: () => <Preview /> };
export const NeedsAttention = {
  render: () => (
    <Preview jobs={[
      madeUpJob('job-3', 'netflix', 'partial', { imported: 40, review_count: 3 }),
      madeUpJob('job-4', 'simkl', 'failed'),
      madeUpJob('job-5', 'imdb', 'queued'),
      traktRun,
    ]} current={traktRun} />
  ),
};
export const ReadOnlyPlan = { render: () => <Preview locked={FREE_PLAN.readOnly.screen} /> };

/* ── Interaction tests ── */
export const EveryAppIsListed = {
  tags: ['interaction-test'],
  render: () => <Preview />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { name: I.title })).toBeInTheDocument();
    const list = canvas.getByRole('list', { name: I.sourcesLabel });
    await expect(within(list).getAllByRole('listitem')).toHaveLength(apps.length);
    for (const app of apps) await expect(canvas.getByRole('button', { name: I.importFrom(app.name) })).toBeInTheDocument();
    // Movies and TV only: no book, game or podcast app.
    for (const name of ['Goodreads', 'StoryGraph', 'Steam', 'Spotify']) await expect(canvas.queryByText(name)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: I.importFrom('Netflix') }));
    await expect(canvas.getByTestId('log')).toHaveTextContent('import netflix');
  },
};

export const RowsSayWhereAnImportIs = {
  tags: ['interaction-test'],
  render: () => <Preview jobs={asDrawn} current={traktRun} notice={I.finished(1204)} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Done: the count and the tag, and no button.
    await expect(canvas.getByText(I.added(1204))).toBeInTheDocument();
    await expect(canvas.getByText(I.imported)).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: I.importFrom('Letterboxd') })).toBeNull();
    // Running: how far, that you can leave, and a spinner in place of the button.
    await expect(canvas.getByText(`${IMPORT_JOBS.card.matching(212, 640)}. ${I.keepsGoing}`)).toBeInTheDocument();
    await expect(canvas.getByRole('img', { name: I.importing('Trakt') })).toBeInTheDocument();
    await expect(canvas.queryByRole('button', { name: I.importFrom('Trakt') })).toBeNull();
    // Never a connected or syncing state on a row. (Simkl's idle line may say
    // it can sync later; that is a description, not a state.)
    await expect(within(canvas.getByRole('list', { name: I.sourcesLabel })).queryByText(/connected|syncing|synced/i)).toBeNull();
    await expect(canvas.getByRole('status')).toHaveTextContent(I.finished(1204));
  },
};

export const FinishMatchingAndTryAgain = {
  tags: ['interaction-test'],
  render: NeedsAttention.render,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: I.finishMatchingFor('Netflix') }));
    await expect(canvas.getByTestId('log')).toHaveTextContent('finish job-3');
    await expect(canvas.getByText(IMPORT_JOBS.errors.gaveUp)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole('button', { name: I.tryAgainFor('Simkl') }));
    await expect(canvas.getByTestId('log')).toHaveTextContent('import simkl');
    // Waiting behind the one that is running.
    await expect(canvas.getByText(I.waiting('Trakt'))).toBeInTheDocument();
  },
};

export const AReadOnlyPlanOffersNoImport = {
  tags: ['interaction-test'],
  render: () => <Preview locked={FREE_PLAN.readOnly.screen} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelector('.im-locked')).toHaveTextContent(FREE_PLAN.readOnly.screen);
    await expect(canvas.queryAllByRole('button')).toHaveLength(0);
    // Its "Go Premium" is a link to the plans page.
    await expect(canvas.getByRole('link', { name: PLANS_PAGE.goPremium.plain })).toBeInTheDocument();
  },
};
