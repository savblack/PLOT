import { expect, test } from '@playwright/test';
import { COMMUNITY_PAGE_ENABLED, PUBLIC_PROFILES_ENABLED } from '../../../../packages/core/features.js';

const pageErrors = [];

test.beforeEach(async ({ page }) => {
  pageErrors.length = 0;
  page.on('pageerror', error => pageErrors.push(error.message));
});

test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

test('public landing page renders', async ({ page }) => {
  // The root route is a transient app shell before auth decides whether to send
  // an anonymous visitor to the external marketing site. Keep this smoke check
  // scoped to the local document so it does not depend on Supabase session
  // configuration or a cross-origin page that is outside this app's build.
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page).toHaveTitle(/plot/i);
});

test('auth routes render their forms', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible();

  await page.goto('/signup');
  await expect(page.getByRole('button', { name: /create account|sign up/i })).toBeVisible();
  // The agreement line names the Community Standards even while the in-app page
  // is hidden (COMMUNITY_PAGE_ENABLED): the link then opens the website's page.
  await expect(page.getByRole('link', { name: 'Community Standards' })).toHaveAttribute('href', COMMUNITY_PAGE_ENABLED ? '/community' : 'https://theplot.tv/community');
});

test('legal routes render', async ({ page }) => {
  await page.goto('/privacy');
  await expect(page.getByText(/privacy/i).first()).toBeVisible();

  await page.goto('/terms');
  await expect(page.getByText(/terms/i).first()).toBeVisible();
});

test('protected app route redirects anonymous users to login', async ({ page }) => {
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
});

test('import and calendar email links keep their query for after sign-in', async ({ page }) => {
  const links = [
    '/import?utm_source=email&utm_medium=email&utm_campaign=founding_users&utm_content=imports',
    '/calendar?suggest=upcoming&utm_source=email&utm_medium=email&utm_campaign=founding_users&utm_content=release_calendar',
  ];
  for (const target of links) {
    await page.goto(target);
    await expect(page).toHaveURL(/\/login$/);
    const saved = await page.evaluate(() => sessionStorage.getItem('plot_auth_return'));
    expect(JSON.parse(saved).path).toBe(target);
  }
});

test('public profile route is reachable without auth', async ({ page }) => {
  // CI supplies a placeholder Supabase host. Keep this signed-out smoke local.
  await page.route('https://placeholder.supabase.co/**', route => route.abort());
  await page.route('https://placeholder.supabase.co/rest/v1/rpc/get_profile_card*', route => route.fulfill({
    status: 200, contentType: 'application/json', body: '[]',
  }));
  await page.goto('/u/smoke-test-user');
  // Public profiles are hidden for now (PUBLIC_PROFILES_ENABLED in
  // @plot/core/features.js): the link is no longer a public page, so a
  // signed-out visitor is sent to sign in, like any other app page.
  if (!PUBLIC_PROFILES_ENABLED) {
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: /isn't public/i })).toHaveCount(0);
    return;
  }
  await expect(page).toHaveURL(/\/u\/smoke-test-user$/);
  // A non-existent (or private, to an anon viewer) profile shows the placeholder.
  await expect(page.getByRole('heading', { name: /isn't public/i })).toBeVisible();
  await expect(page.getByText(/either doesn't exist or hasn't made their profile public yet/i)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
});
