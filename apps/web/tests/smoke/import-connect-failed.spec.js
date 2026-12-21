import { test, expect } from '@playwright/test';
import { ONBOARDING_FLOW as COPY } from '@plot/core/copy/onboardingFlow.js';
import { IMPORT_JOBS } from '@plot/core/copy/importJobs.js';
import { SETTINGS_STAGE_B } from '@plot/core/copy/settingsStageB.js';
import { TRAKT_CALLBACK_PAGE } from '../../src/copy/traktCallbackPage.js';

// Connecting Trakt, Plex or Simkl waits on something outside the page: a
// popup, another tab, a poll, or a same-tab trip that comes back as
// ?import=<source>. None of them used to tell the dialog when the connect
// failed, so it showed "Waiting for you to finish in the other window" with
// no end. Each way now lands back on the connect step with one message and
// the button to try again.
//
// Stage B: setup is one step (Pick 5) with no import dialog in it, so these
// run where the same connect dialog (useImportStart) now lives: the
// "Import your history" rows in Settings > Your data.

const userId = '00000000-0000-4000-8000-000000000725';
const I = IMPORT_JOBS.onboarding;
const IMPORT_ROWS = SETTINGS_STAGE_B.imports;

/**
 * A signed-in account with nothing connected. Setup is finished, because
 * the imports live in Settings in Stage B.
 * `plexStatus` is the stored Plex integration's status, if there is one;
 * `functions` answers edge function calls by name, with a response or a
 * function returning one (default: 200, empty).
 */
async function midSetup(page, { plexStatus = null, functions = {}, setupDone = true } = {}) {
  const profile = { id: userId, username: 'connect-failed-test', onboarding_complete: setupDone, region: 'US', timezone: 'America/New_York', streaming_providers: [], genres: [] };
  await page.addInitScript(({ userId, profile }) => {
    const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'connect-failed@example.invalid', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
    localStorage.setItem('sb-placeholder-auth-token', JSON.stringify({ access_token: 'test-session-not-a-real-token', refresh_token: 'test-refresh', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, user }));
    localStorage.setItem('plot-cached-profile', JSON.stringify({ userId, profile }));
  }, { userId, profile });
  await page.route('**/api/region', route => route.fulfill({ json: { country: 'US' } }));
  await page.route('https://placeholder.invalid/**', route => route.fulfill({ json: { results: [] } }));
  await page.route('https://placeholder.supabase.co/**', route => {
    const url = route.request().url();
    if (url.includes('/auth/v1/user')) return route.fulfill({ json: { id: userId, role: 'authenticated' } });
    if (url.includes('/rest/v1/profiles')) return route.fulfill({ json: profile });
    if (url.includes('/rest/v1/media_integrations') && url.includes('provider=eq.plex') && plexStatus) {
      return route.fulfill({ json: [{ id: 'plex-integration', provider: 'plex', status: plexStatus }] });
    }
    const fn = url.match(/\/functions\/v1\/([\w-]+)/)?.[1];
    if (fn && functions[fn]) return route.fulfill(typeof functions[fn] === 'function' ? functions[fn]() : functions[fn]);
    return route.fulfill({ json: [] });
  });
}

function dialogParts(page, name) {
  return {
    waiting: page.getByText(I.connecting, { exact: true }),
    failed: page.getByText(I.connectFailed(name), { exact: true }),
    connect: page.getByRole('button', { name: COPY.importSources.continueTo(name), exact: true }),
  };
}

async function openSource(page, name) {
  await page.goto('/settings?section=connections');
  await page.getByRole('button', { name: IMPORT_ROWS.importFrom(name), exact: true }).click();
}

test('Trakt: a failed connect in the popup takes the dialog out of waiting', async ({ page, context, baseURL }) => {
  await midSetup(page);
  // Stands in for trakt.tv: the person cancels, so they come back with no code.
  await context.route('https://trakt.tv/**', route => route.fulfill({ contentType: 'text/html', body: `<script>location.replace(${JSON.stringify(`${baseURL}/auth/trakt`)})</script>` }));
  await openSource(page, 'Trakt');
  const { waiting, failed, connect } = dialogParts(page, 'Trakt');
  const [popup] = await Promise.all([page.waitForEvent('popup'), connect.click()]);
  await expect(popup.getByRole('button', { name: TRAKT_CALLBACK_PAGE.closeWindow, exact: true })).toBeVisible();

  await expect(failed).toBeVisible();
  await expect(waiting).toHaveCount(0);
  await expect(connect).toBeVisible();
  await popup.close();

  // Trying again opens it again and drops the message.
  const [again] = await Promise.all([page.waitForEvent('popup'), connect.click()]);
  await expect(waiting).toBeVisible();
  await expect(failed).toHaveCount(0);
  await again.close();
});

// Shut with the window's own X before Trakt sends them back: no page of
// ours ever loads in the popup, so nothing can report it. The dialog notices
// the window is gone.
test('Trakt: closing the popup without finishing takes the dialog out of waiting', async ({ page, context }) => {
  await midSetup(page);
  // Stands in for trakt.tv's sign-in page, which just sits there.
  await context.route('https://trakt.tv/**', route => route.fulfill({ contentType: 'text/html', body: '<p>Sign in to Trakt</p>' }));
  await openSource(page, 'Trakt');
  const { waiting, failed, connect } = dialogParts(page, 'Trakt');
  const [popup] = await Promise.all([page.waitForEvent('popup'), connect.click()]);
  await expect(waiting).toBeVisible();
  await popup.close();
  await expect(failed).toBeVisible();
  await expect(waiting).toHaveCount(0);
  await expect(connect).toBeVisible();
});

test('Simkl: a connect that fails before leaving the page says so', async ({ page }) => {
  await midSetup(page, { functions: { 'simkl-sync': { status: 500, json: { error: 'prepare failed' } } } });
  await openSource(page, 'Simkl');
  const { waiting, failed, connect } = dialogParts(page, 'Simkl');
  await connect.click();
  await expect(failed).toBeVisible();
  await expect(waiting).toHaveCount(0);
  await expect(connect).toBeVisible();
});

test('Plex: an approval that expires takes the dialog out of waiting', async ({ page }) => {
  // The approval tab's return: Plex is still pending, so this page polls.
  // It says still pending until the test has seen the waiting state, then
  // says the request is gone (a fixed "first poll" count raced with the
  // other places Settings asks).
  let expired = false;
  await midSetup(page, { plexStatus: 'pending', functions: { 'media-sync': () => ({ json: { status: expired ? 'expired' : 'pending' } }) } });
  await page.goto('/settings?section=connections&import=plex');
  const { waiting, failed, connect } = dialogParts(page, 'Plex');
  await expect(waiting).toBeVisible();
  expired = true;
  await expect(failed).toBeVisible({ timeout: 15_000 });
  await expect(waiting).toHaveCount(0);
  await expect(connect).toBeVisible();
});

// The error pages' "Back" link, and a blocked popup's same-tab fallback, come
// back as /settings?section=connections&import=<source> with nothing connected.
for (const [id, name] of [['trakt', 'Trakt'], ['simkl', 'Simkl'], ['plex', 'Plex']]) {
  test(`${name}: coming back without a connection says so`, async ({ page }) => {
    await midSetup(page);
    await page.goto(`/settings?section=connections&import=${id}`);
    const { waiting, failed, connect } = dialogParts(page, name);
    await expect(failed).toBeVisible();
    await expect(waiting).toHaveCount(0);
    await expect(connect).toBeVisible();
  });
}
