/* global process */
import { test, expect } from '@playwright/test';
import { CUSTOM_LOOKS_ENABLED, PUBLIC_PROFILES_ENABLED, SUPPORT_LINK_ENABLED } from '../../../../packages/core/features.js';

// Set GO_PREMIUM_SHOTS to a folder to also save the review screenshots.
const SHOTS = process.env.GO_PREMIUM_SHOTS;
const url = '/tests/smoke/fixtures/go-premium.html';
// Screenshots wait for entrance animations to settle.
const shot = async (page, name) => {
  if (!SHOTS) return;
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
};

// Stage B (STAGE_B_ENABLED) removed the sidebar, the More drawer and the old
// Settings account card, which were the only three places the Go Premium link
// (GoPremiumLink.jsx) was drawn. In Stage B the shell is a top bar whose
// account is the avatar menu (AccountMenu variant "avatar"). So the tests that
// measured the chip above the profile row, in the drawer footer and in the
// Settings card are retired (see the note at the foot of this file), and the
// account menu tests now drive the avatar menu on desktop and on a phone.
const account = page => page.getByRole('button', { name: 'Open the account menu', exact: true });
const accountMenu = page => page.getByRole('menu', { name: 'Account' });

test('desktop: the avatar in the top bar opens the account menu, with no sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(url);
  await expect(page.locator('.app-sidebar-foot')).toHaveCount(0);
  await expect(page.locator('.go-premium-chip')).toHaveCount(0);
  await shot(page, 'stage-b-web-desktop');

  await account(page).click();
  const menu = accountMenu(page);
  await expect(menu).toBeVisible();
  // For a new account the menu carries the Go Premium row (its own test below).
  await expect(menu.getByRole('menuitem', { name: /^Go Premium/ })).toBeVisible();
  // It opens under the avatar and stays on screen.
  const [panel, view] = await page.evaluate(() => [
    document.querySelector('.account-menu-panel').getBoundingClientRect().toJSON(),
    { width: window.innerWidth, height: window.innerHeight },
  ]);
  expect(panel.left).toBeGreaterThanOrEqual(0);
  expect(panel.right).toBeLessThanOrEqual(view.width);
  expect(panel.bottom).toBeLessThanOrEqual(view.height);
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
});

test('phone web: the avatar opens the account menu with the theme, Settings, feedback and sign out', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  // No More button or drawer in Stage B: the avatar holds what they held.
  await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0);
  await expect(page.locator('#app-nav-drawer')).toHaveCount(0);
  await account(page).click();

  const menu = accountMenu(page);
  await expect(menu).toBeVisible();
  for (const mode of ['Light', 'Dark', 'System']) {
    await expect(menu.getByRole('menuitemradio', { name: mode, exact: true })).toBeVisible();
  }
  // Theme chips, View your profile and the Ko-fi link each sit behind a switch
  // in @plot/core/features.js. Off, the menu has none of them.
  await expect(menu.locator('.account-menu-swatch')).toHaveCount(CUSTOM_LOOKS_ENABLED ? 6 : 0);
  for (const item of ['Settings', 'Give feedback', 'Sign out']) {
    await expect(menu.getByRole('menuitem', { name: item, exact: true })).toBeVisible();
  }
  await expect(menu.getByRole('menuitem', { name: 'View your profile', exact: true })).toHaveCount(PUBLIC_PROFILES_ENABLED ? 1 : 0);
  await expect(menu.getByRole('menuitem', { name: /Support Plot/ })).toHaveCount(SUPPORT_LINK_ENABLED ? 1 : 0);

  // The panel stays on screen.
  const [panel, view] = await page.evaluate(() => [
    document.querySelector('.account-menu-panel').getBoundingClientRect().toJSON(),
    { width: window.innerWidth, height: window.innerHeight },
  ]);
  expect(panel.left).toBeGreaterThanOrEqual(0);
  expect(panel.right).toBeLessThanOrEqual(view.width);
  expect(panel.top).toBeGreaterThanOrEqual(0);
  await shot(page, 'stage-b-web-phone-account-menu');

  // Themes were cut on 2 Dec 2026, so the themes upgrade sheet is gone (its
  // copy left packages/core/copy/plansPage.js). Nothing is tapped here.
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('small phone: the account menu fits the screen and Sign out can be reached', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(url);
  await account(page).click();
  const [panel, view] = await page.evaluate(() => [
    document.querySelector('.account-menu-panel').getBoundingClientRect().toJSON(),
    { width: window.innerWidth, height: window.innerHeight },
  ]);
  expect(panel.left).toBeGreaterThanOrEqual(0);
  expect(panel.right).toBeLessThanOrEqual(view.width);
  expect(panel.top).toBeGreaterThanOrEqual(0);
  const signOut = accountMenu(page).getByRole('menuitem', { name: 'Sign out', exact: true });
  await signOut.scrollIntoViewIfNeeded();
  await expect(signOut).toBeInViewport();
  await shot(page, 'stage-b-web-small-phone-account-menu');
});

test('phone web: View your profile in the account menu closes the menu and opens the profile', async ({ page }) => {
  // The row's absence while hidden is checked in the account menu test above.
  test.skip(!PUBLIC_PROFILES_ENABLED, 'public profiles are hidden');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await account(page).click();
  await accountMenu(page).getByRole('menuitem', { name: 'View your profile', exact: true }).click();
  await expect(accountMenu(page)).toHaveCount(0);
  expect(new URL(page.url()).pathname).toBe('/u/sam');
});

test('phone web: Sign out in the account menu asks first, and Cancel keeps you signed in', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await account(page).click();
  await accountMenu(page).getByRole('menuitem', { name: 'Sign out', exact: true }).click();
  await expect(accountMenu(page)).toHaveCount(0);
  const dialog = page.getByRole('dialog', { name: 'Sign out of plot?' });
  await expect(dialog).toBeVisible();
  await shot(page, 'stage-b-web-phone-sign-out-confirm');
  expect(new URL(page.url()).pathname).not.toBe('/logout');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(new URL(page.url()).pathname).not.toBe('/logout');
});

test('desktop: Sign out in the account menu asks first, then signs out on confirm', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(url);
  await account(page).click();
  await accountMenu(page).getByRole('menuitem', { name: 'Sign out', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Sign out of plot?' });
  await expect(dialog).toBeVisible();
  expect(new URL(page.url()).pathname).not.toBe('/logout');
  await dialog.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/logout');
});

test('a Premium member never sees Go Premium anywhere in the shell', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${url}?billing=premium`);
  await expect(page.locator('.go-premium-chip')).toHaveCount(0);
  await account(page).click();
  await expect(accountMenu(page)).toBeVisible();
  await expect(page.getByText(/Go Premium/)).toHaveCount(0);
});

// Stage B's avatar menu carries the Go Premium row (AccountMenu.jsx, placement
// 'account_menu'): the trial line for someone who has never subscribed, the plain
// words for someone who has, nothing for a member. The rules themselves are in the
// goPremiumLink unit tests; this checks the row is where people look and goes to /pricing.
test('a new account sees "Go Premium" with the trial line in the avatar menu, and it opens the Premium page', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(url);
  await account(page).click();
  const row = accountMenu(page).getByRole('menuitem', { name: /^Go Premium/ });
  await expect(row).toContainText('7 days free');
  await row.click();
  await expect.poll(() => new URL(page.url()).pathname).toBe('/pricing');
});

test('someone who has subscribed before gets Go Premium with no trial line', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${url}?billing=lapsed`);
  await account(page).click();
  const row = accountMenu(page).getByRole('menuitem', { name: /^Go Premium/ });
  await expect(row).toBeVisible();
  await expect(row).not.toContainText('7 days free');
});
