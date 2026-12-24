import { expect, test } from '@playwright/test';
import { FREE_PLAN } from '@plot/core/copy/freePlan.js';
import { IMPORT_VIEW } from '@plot/core/copy/importView.js';
import { SETTINGS_VIEW } from '@plot/core/copy/settingsView.js';

// Trakt's Sync now (free since 24 Dec 2026). It runs only when pressed, says
// when it last ran, reports what it brought in, and a refusal on a read-only
// free plan shows that plan's sentence and is reported as action_failed.
const FUNCTION = 'https://placeholder.supabase.co/functions/v1/trakt-sync';

async function answerSync(page, response) {
  const actions = [];
  await page.route(FUNCTION, route => {
    actions.push(route.request().postDataJSON()?.action);
    return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, ...response });
  });
  return actions;
}

test('Settings: Sync now runs the sync and keeps the full import as a second choice', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const actions = await answerSync(page, { json: { ok: true, watchedCount: 3, watchlistCount: 12, outboxProcessed: 0 } });
  await page.goto('/tests/smoke/fixtures/trakt-sync.html?view=settings');
  await page.getByRole('button', { name: 'Open Trakt' }).click();
  const detail = page.getByRole('dialog', { name: 'Trakt' });
  await expect(detail.getByText('Connected · Last synced Dec 20')).toBeVisible();
  await expect(detail.getByRole('button', { name: SETTINGS_VIEW.sources.importHistory })).toBeVisible();
  await detail.getByRole('button', { name: SETTINGS_VIEW.integrations.syncNow }).click();
  await expect(detail.getByText(IMPORT_VIEW.traktSyncedSummary(3, 12, 0))).toBeVisible();
  expect(actions).toEqual(['sync']);
  expect(errors).toEqual([]);
});

test('Settings: a sync refused on a read-only free plan says why and is reported', async ({ page }) => {
  await answerSync(page, { status: 403, json: { error: FREE_PLAN.readOnly.screen, code: 'screen_read_only' } });
  await page.goto('/tests/smoke/fixtures/trakt-sync.html?view=settings');
  await page.getByRole('button', { name: 'Open Trakt' }).click();
  const detail = page.getByRole('dialog', { name: 'Trakt' });
  await detail.getByRole('button', { name: SETTINGS_VIEW.integrations.syncNow }).click();
  await expect(detail.getByRole('alert')).toHaveText(FREE_PLAN.readOnly.screen);
  const failures = await page.evaluate(() => window.__actionFailures);
  expect(failures).toEqual([expect.objectContaining({ action: 'integration_sync', source: 'trakt', error_kind: 'permission', http_status: 403 })]);
});

test('Import page: Sync now and the full history import are both offered', async ({ page }) => {
  const actions = await answerSync(page, { json: { ok: true, watchedCount: 1, watchlistCount: 4, outboxProcessed: 2 } });
  await page.goto('/tests/smoke/fixtures/trakt-sync.html?view=import');
  await expect(page.getByText(IMPORT_VIEW.traktConnectedReady)).toBeVisible();
  await expect(page.getByText('Connected · Last synced Dec 20')).toBeVisible();
  await expect(page.getByRole('button', { name: IMPORT_VIEW.importFullHistory })).toBeVisible();
  await page.getByRole('button', { name: SETTINGS_VIEW.integrations.syncNow }).click();
  await expect(page.getByText(IMPORT_VIEW.traktSyncedSummary(1, 4, 2))).toBeVisible();
  expect(actions).toEqual(['sync']);
});
