import { test, expect } from '@playwright/test';

const url = '/tests/smoke/fixtures/tab-bar.html';

// Stage B: a top bar with the wordmark and a pill of the five destinations
// (desktop), Search last; on a phone the same five sit in a floating bottom
// bar, icons only. Search was a round button beside the account from 18 to 23
// Dec 2026; it is back in the nav, and there is only one. There is no More
// button and no sidebar. Destinations are links, not buttons.
const phoneBar = page => page.getByRole('navigation', { name: 'Main navigation, bottom bar' });
const pillNav = page => page.getByRole('navigation', { name: 'Main navigation', exact: true });

test('a phone gets a bottom tab bar with the five places, Search last', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(url);

  const bar = phoneBar(page);
  await expect(bar).toBeVisible();
  // Icons only on a phone, so each link's name is its aria-label.
  await expect(bar.getByRole('link')).toHaveCount(5);
  for (const name of ['Home', 'Library', 'For You', 'Calendar', 'Search']) {
    await expect(bar.getByRole('link', { name, exact: true })).toBeVisible();
  }
  await expect(bar.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  // The pill of labelled destinations is for wide screens only.
  await expect(pillNav(page)).toBeHidden();

  // One tap moves between places.
  await bar.getByRole('link', { name: 'Calendar' }).click();
  await expect(page.getByTestId('view')).toHaveText('calendar');
  await expect(bar.getByRole('link', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page');
  await expect(bar.getByRole('link', { name: 'Home' })).not.toHaveAttribute('aria-current', 'page');

  // The bar floats just above the bottom edge.
  const box = await bar.boundingBox();
  expect(box.y + box.height).toBeLessThanOrEqual(800);
  expect(800 - (box.y + box.height)).toBeLessThanOrEqual(24);

  // No menu button in the header (the old More drawer is gone), and one Search,
  // in the bar. In Stage B it opens the Search page.
  await expect(page.getByRole('button', { name: 'Open menu' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Search', exact: true })).toHaveCount(1);
  await bar.getByRole('link', { name: 'Search', exact: true }).click();
  await expect(page.getByTestId('view')).toHaveText('search');
  expect(errors).toEqual([]);
});

// KNOWN STAGE B BUG, reported 21 Dec 2026: the page should end above the
// floating bar, but it ends 20px under it. StageBNav.css sets --tabbar-h: 88px
// on .app-shell--stage-b, but --bottom-inset is defined on :root as
// var(--tabbar-h) (tokens.css), so it resolves to 56px before the shell's
// override. .app-main then stopped 56px from the bottom while the bar's top edge
// is 76px up. StageBNav.css now sets --bottom-inset on the shell too.
test('on a phone the page ends above the floating bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(url);
  const box = await phoneBar(page).boundingBox();
  await page.getByTestId('last-line').scrollIntoViewIfNeeded();
  const last = await page.getByTestId('last-line').boundingBox();
  expect(last.y + last.height).toBeLessThanOrEqual(box.y + 1);
});

// Stage B replaces the More menu with the avatar's account menu (covered in
// go-premium.spec.js). Search is a tab again, so it lights like the others and
// only one tab is ever lit.
test('Search lights as a tab, and only one tab is lit at a time', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(url);
  const bar = phoneBar(page);
  const search = bar.getByRole('link', { name: 'Search', exact: true });
  await expect(search).not.toHaveAttribute('aria-current', 'page');

  await search.click();
  await expect(page.getByTestId('view')).toHaveText('search');
  await expect(search).toHaveAttribute('aria-current', 'page');
  await expect(bar.locator('[aria-current="page"]')).toHaveCount(1);

  await bar.getByRole('link', { name: 'Home' }).click();
  await expect(page.getByTestId('view')).toHaveText('home');
  await expect(bar.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  await expect(search).not.toHaveAttribute('aria-current', 'page');
});

test('at sidebar width there is no tab bar and no sidebar, only the top bar with a labelled pill', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(url);
  await expect(phoneBar(page)).toBeHidden();
  await expect(page.locator('.app-sidebar')).toHaveCount(0);
  const pill = pillNav(page);
  await expect(pill).toBeVisible();
  await expect(pill.getByRole('link')).toHaveText(['Home', 'Library', 'For You', 'Calendar', 'Search']);
  await expect(pill.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
  // One Search, in the pill, not a second round button beside the account.
  await expect(page.getByRole('link', { name: 'Search', exact: true })).toHaveCount(1);
  // No label wraps: every link is one line tall.
  for (const link of await pill.getByRole('link').all()) {
    const box = await link.boundingBox();
    expect(box.height).toBeLessThanOrEqual(40);
  }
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
  const bar = await phoneBar(page).boundingBox();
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
