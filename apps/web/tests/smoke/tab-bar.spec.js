import { test, expect } from '@playwright/test';

const url = '/tests/smoke/fixtures/tab-bar.html';

test('a phone gets a bottom tab bar with the four everyday places and More', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(url);

  const bar = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(bar).toBeVisible();
  // Each tab shows its name under the icon (Nov 20), and that word is its name.
  await expect(bar.getByRole('button')).toHaveCount(5);
  for (const name of ['Home', 'Calendar', 'My Lists', 'History', 'More']) {
    await expect(bar.getByRole('button', { name, exact: true })).toBeVisible();
  }
  await expect(bar.getByRole('button')).toHaveText(['Home', 'Calendar', 'My Lists', 'History', 'More']);
  await expect(bar.getByRole('button', { name: 'Home' })).toHaveAttribute('aria-current', 'page');

  // One tap moves between places.
  await bar.getByRole('button', { name: 'Calendar' }).click();
  await expect(page.getByTestId('view')).toHaveText('calendar');
  await expect(bar.getByRole('button', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page');
  await expect(bar.getByRole('button', { name: 'Home' })).not.toHaveAttribute('aria-current', 'page');

  // The bar sits at the bottom edge and the page ends above it.
  const box = await bar.boundingBox();
  expect(Math.round(box.y + box.height)).toBe(800);
  await page.getByTestId('last-line').scrollIntoViewIfNeeded();
  const last = await page.getByTestId('last-line').boundingBox();
  expect(last.y + last.height).toBeLessThanOrEqual(box.y + 1);

  // The old menu button is gone from the header; search is still there.
  await expect(page.getByRole('button', { name: 'Open menu' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open search' }).click();
  await expect(page.getByTestId('searches')).toHaveText('1');
  expect(errors).toEqual([]);
});

test('More opens the menu with everything that is not a tab, in the saved order', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(url);
  const bar = page.getByRole('navigation', { name: 'Main navigation' });
  await bar.getByRole('button', { name: 'More' }).click();

  const menu = page.locator('#app-nav-drawer');
  await expect(menu).toHaveClass(/open/);
  // The saved order puts Watch together first, but Watch Together and Compare
  // are off by default (pivot cut), so neither is listed. The tabs are not
  // repeated here. New Releases and Insights aren't in that saved order, so
  // they come after the items that are, in the menu's own order.
  await expect(menu.locator('.nav-drawer-nav .nav-drawer-label')).toHaveText(['Decide', 'New Releases', 'Insights']);
  await expect(menu.getByRole('button', { name: 'Settings' })).toBeVisible();

  await menu.getByRole('button', { name: 'New Releases' }).click();
  await expect(page.getByTestId('view')).toHaveText('new-releases');
  await expect(menu).not.toHaveClass(/open/);
  // No tab is marked current while a menu page is showing, but More is lit,
  // so the bar still says where you are.
  await expect(bar.locator('[aria-current="page"]')).toHaveCount(0);
  await expect(bar.getByRole('button', { name: 'More' })).toHaveClass(/active/);
  await expect(bar.getByRole('button', { name: 'Home' })).not.toHaveClass(/active/);
});

test('at sidebar width there is no tab bar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(url);
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
});

test('on a phone, Filters is a button in the top bar and nothing else sits above the tab bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(url);
  const filters = page.getByRole('button', { name: 'Filters', exact: true });
  await expect(filters).toBeVisible();
  // Top left, inside the header's height, where the menu button used to be.
  const box = await filters.boundingBox();
  expect(box.x).toBeLessThan(80);
  expect(box.y + box.height).toBeLessThanOrEqual(56);

  // The tab bar is the only thing pinned to the bottom: the page ends right above it.
  const bar = await page.getByRole('navigation', { name: 'Main navigation' }).boundingBox();
  await page.getByTestId('last-line').scrollIntoViewIfNeeded();
  const last = await page.getByTestId('last-line').boundingBox();
  expect(bar.y - (last.y + last.height)).toBeLessThan(40);

  // It opens the same sheet, and a filter that is on shows in the button's name.
  await filters.click();
  const sheet = page.locator('dialog.mobile-controls-dialog');
  await expect(sheet).toBeVisible();
  await sheet.getByRole('button', { name: 'TV', exact: true }).click();
  await expect(page.getByTestId('types')).toHaveText('movie');
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Filters · 1', exact: true })).toBeVisible();
});

test('at sidebar width the phone Filters button is not shown', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(url);
  await expect(page.locator('.mobile-page-controls')).toBeHidden();
});
