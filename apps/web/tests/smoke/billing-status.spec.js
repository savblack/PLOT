import { test, expect } from '@playwright/test';

const PAYING = ['Active subscription', 'Free trial', 'Ending subscription'];
const MANAGEABLE = ['Expired subscription', ...PAYING];

test('Billing states retain portal access, and only someone not paying is asked for support', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/tests/smoke/fixtures/billing-status.html');
  for (const name of ['No subscription', 'Expired subscription', 'Premium provided by Plot', ...PAYING]) {
    const section = page.getByRole('region', { name, exact: true });
    const manage = section.getByRole('button', { name: 'Manage subscription', exact: true });
    await expect(manage).toHaveCount(MANAGEABLE.includes(name) ? 1 : 0);
    if (name === 'Premium provided by Plot') {
      await expect(section.getByText('Your Premium access is provided by Plot. There is no Stripe subscription to manage.')).toBeVisible();
    }
  }
  expect(errors).toEqual([]);
});

test('a member sees a membership card, not the sales pitch', async ({ page }) => {
  await page.goto('/tests/smoke/fixtures/billing-status.html');
  const active = page.getByRole('region', { name: 'Active subscription', exact: true });
  await expect(active.locator('.settings-status')).toHaveText('Active');
  await expect(active.getByText('Renews on June 19, 2027.')).toBeVisible();
  // Each Premium feature is a link into the app.
  // Describe search is on iPhone only (22 Dec 2026): the web card never lists it.
  await expect(active.getByRole('link', { name: /search/i })).toHaveCount(0);
  await expect(active.getByRole('link', { name: 'Open Unlimited lists' })).toHaveAttribute('href', '/my-lists');
  // all=1 opens the full Your data page. Without it this landed on Imports,
  // which has no calendar rows.
  await expect(active.getByRole('link', { name: 'Open Live calendar subscription' })).toHaveAttribute('href', '/settings?section=connections&all=1');
  // Themes came back on 21 Dec 2026 (CUSTOM_LOOKS_ENABLED), so the card links to them.
  // Sold as "Make Plot yours" since 22 Dec 2026, with the app icon and pinned shelves.
  await expect(active.getByRole('link', { name: 'Open Make Plot yours' })).toHaveAttribute('href', '/settings/themes');
  // The Free pitch (price and trial terms) is gone for a member.
  await expect(active.getByText('$24 a year or $3 a month, taxes included')).toHaveCount(0);

  const trial = page.getByRole('region', { name: 'Free trial', exact: true });
  await expect(trial.locator('.settings-status')).toHaveText('Free trial');
  await expect(trial.getByText('Your free trial ends on November 17, 2026. Your first payment is taken then.')).toBeVisible();

  const ending = page.getByRole('region', { name: 'Ending subscription', exact: true });
  await expect(ending.locator('.settings-status')).toHaveText('Ending');
  await expect(ending.getByText('Your membership ends on June 19, 2027. You keep Premium until then.')).toBeVisible();

  // Someone on Free still sees the pitch and no membership rows.
  const free = page.getByRole('region', { name: 'No subscription', exact: true });
  await expect(free.getByText('$24 a year or $3 a month, taxes included')).toBeVisible();
  await expect(free.getByRole('link', { name: 'Open Unlimited lists' })).toHaveCount(0);
});
