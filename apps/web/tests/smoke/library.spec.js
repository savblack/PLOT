import { test, expect } from '@playwright/test';

const url = '/tests/smoke/fixtures/library.html';
const at = path => `${url}?at=${encodeURIComponent(path)}`;

test('Library opens on Lists and switches to History and back, keeping the tab in the address', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);

  const tabs = page.getByRole('tablist', { name: 'Library' });
  await expect(tabs.getByRole('tab')).toHaveText(['Lists', 'History']);
  await expect(tabs.getByRole('tab', { name: 'Lists' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Every list')).toBeVisible();
  await expect(page.getByTestId('address')).toHaveText('/my-lists');

  await tabs.getByRole('tab', { name: 'History' }).click();
  await expect(tabs.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Everything watched')).toBeVisible();
  await expect(page.getByText('Every list')).toHaveCount(0);
  await expect(page.getByTestId('address')).toHaveText('/my-lists?tab=history');

  await tabs.getByRole('tab', { name: 'Lists' }).click();
  await expect(page.getByText('Every list')).toBeVisible();
  await expect(page.getByTestId('address')).toHaveText('/my-lists');
  expect(errors).toEqual([]);
});

test('an old /history link lands on the History tab and keeps its filter', async ({ page }) => {
  await page.goto(at('/history?stat=genre&genre=18&year=2026'));
  await expect(page.getByTestId('address')).toHaveText('/my-lists?tab=history&stat=genre&genre=18&year=2026');
  await expect(page.getByRole('tab', { name: 'History' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Everything watched')).toBeVisible();

  // Leaving History drops the filter with it.
  await page.getByRole('tab', { name: 'Lists' }).click();
  await expect(page.getByTestId('address')).toHaveText('/my-lists');
});

test('a plain /history link lands on the History tab', async ({ page }) => {
  await page.goto(at('/history'));
  await expect(page.getByTestId('address')).toHaveText('/my-lists?tab=history');
  await expect(page.getByText('Everything watched')).toBeVisible();
});
