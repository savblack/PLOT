import { test, expect } from '@playwright/test';
import { ONBOARDING_FLOW as FLOW } from '@plot/core/copy/onboardingFlow.js';
import { IMPORT_JOBS } from '@plot/core/copy/importJobs.js';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';

// Stage B: the old /import picker ("Import Watch History") is gone. /import
// goes to Settings > Your data, where each app is a row and its button opens
// the per-source dialog. Same intent: Plex offers server and profile
// selection, and nothing here turns on automatic or two-way sync.
const ROWS = SETTINGS_STAGE_B.imports;
const S = FLOW.importSources;
const I = IMPORT_JOBS.onboarding;

const userId = '00000000-0000-4000-8000-000000000321';
const profile = {
  id: userId,
  username: 'import-test',
  onboarding_complete: true,
  region: 'AU',
  timezone: 'Australia/Sydney',
  streaming_providers: [],
  genres: [],
};

for (const connected of [false, true]) test(`Free imports offer Plex source selection with tracking off (connected: ${connected})`, async ({ page }, testInfo) => {
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  await page.addInitScript(({ userId, profile }) => {
    const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'import-test@example.invalid', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
    localStorage.setItem('sb-placeholder-auth-token', JSON.stringify({ access_token: 'test-session-not-a-real-token', refresh_token: 'test-refresh', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, user }));
    localStorage.setItem('plot-cached-profile', JSON.stringify({ userId, profile }));
  }, { userId, profile });

  await page.route('https://placeholder.invalid/**', route => route.fulfill({ json: { results: [] } }));
  await page.route('https://placeholder.supabase.co/**', route => {
    const url = route.request().url();
    if (url.includes('/auth/v1/user')) return route.fulfill({ json: { id: userId, role: 'authenticated' } });
    if (url.includes('/rest/v1/profiles')) return route.fulfill({ json: profile });
    if (url.includes('/rest/v1/media_integrations')) {
      const isPlexQuery = new URL(url).searchParams.get('provider') === 'eq.plex';
      return route.fulfill({ json: connected && isPlexQuery ? { id: 'plex-test', provider: 'plex', status: 'active' } : null });
    }
    if (url.includes('/functions/v1/media-sync')) {
      const body = route.request().postDataJSON();
      if (body.action === 'select-source') {
        expect(body.serverId).toBe('server-test');
        expect(body.accountID).toBe('7');
        return route.fulfill({ json: { selection: { clientIdentifier: body.serverId, accountID: body.accountID, name: 'My server', profileName: 'My profile' } } });
      }
      return route.fulfill({ json: body.serverId ? { profiles: [{ accountID: '7', name: 'My profile' }] } : { servers: [{ clientIdentifier: 'server-test', name: 'My server' }] } });
    }
    if (url.includes('/rest/v1/lists')) {
      // A read answers with rows (the app looks the watchlist up under either of its names); a create answers with the one row.
      const list = { id: 'test-list', user_id: userId, name: 'My List' };
      return route.fulfill({ json: route.request().method() === 'GET' ? [list] : list });
    }
    return route.fulfill({ json: [] });
  });

  await page.goto('/import');
  await expect(page).toHaveURL(/\/settings\?section=connections/);
  await expect(page.getByRole('heading', { name: ROWS.title })).toBeVisible();
  const rows = page.getByRole('list', { name: ROWS.sourcesLabel });
  for (const name of ['Plex', 'Trakt', 'Simkl', 'Letterboxd']) {
    await expect(rows.getByRole('button', { name: ROWS.importFrom(name), exact: true })).toBeVisible();
  }
  // One row per app: a Trakt JSON export is not a second Trakt row.
  await expect(rows.getByRole('button', { name: /Trakt/ })).toHaveCount(1);
  await rows.getByRole('button', { name: ROWS.importFrom('Plex'), exact: true }).click();
  const dialog = page.getByRole('dialog');
  if (connected) {
    const importButton = dialog.getByRole('button', { name: I.startPlexImport, exact: true });
    // One server with one profile: the dialog loads the list and picks both
    // itself (the select-source mock above checks which), so Import is ready
    // without the person choosing. Someone who connected and saw a disabled
    // button here left without importing.
    await expect(dialog.getByText(I.plexSelected('My server', 'My profile'), { exact: true })).toBeVisible();
    await expect(importButton).toBeEnabled();
  } else {
    await expect(dialog.getByRole('button', { name: S.continueTo('Plex'), exact: true })).toBeVisible();
    // A one-time import: nothing written back, and no sync switched on.
    await expect(dialog.getByText(S.readsNot.plex, { exact: true })).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await rows.getByRole('button', { name: ROWS.importFrom('Simkl'), exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: S.continueTo('Simkl'), exact: true })).toBeVisible();
  await expect(page.getByRole('dialog').getByText(S.readsNot.simkl, { exact: true })).toBeVisible();
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  await page.screenshot({ path: testInfo.outputPath('plex-import-ready.png'), fullPage: true });
});
