import { test, expect } from '@playwright/test';

// ProtectedRoute skips its setup check on preview hosts, and 127.0.0.1 is
// one, so the other smoke tests never run the real gate. This file reaches
// the same dev server under a name that is not a preview host.
const GATE_HOST = 'plot-gate.test';
test.use({ launchOptions: { args: [`--host-resolver-rules=MAP ${GATE_HOST} 127.0.0.1`] } });

const userId = '00000000-0000-4000-8000-000000000724';

async function setup(page, { exchange = 'works' } = {}) {
  const profile = { id: userId, username: 'consent-card-test', onboarding_complete: false, region: 'US', timezone: 'America/New_York', streaming_providers: [], genres: [] };
  await page.addInitScript(({ userId }) => {
    const user = { id: userId, aud: 'authenticated', role: 'authenticated', email: 'consent-card@example.invalid', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
    localStorage.setItem('sb-placeholder-auth-token', JSON.stringify({ access_token: 'test-session-not-a-real-token', refresh_token: 'test-refresh', token_type: 'bearer', expires_at: Math.floor(Date.now() / 1000) + 3600, user }));
  }, { userId });
  await page.route('**/api/region', route => route.fulfill({ json: { country: 'US' } }));
  await page.route('https://placeholder.invalid/**', route => route.fulfill({ json: { results: [] } }));
  await page.route('https://placeholder.supabase.co/**', route => {
    const request = route.request();
    const url = request.url();
    if (url.includes('/auth/v1/user')) return route.fulfill({ json: { id: userId, role: 'authenticated' } });
    if (url.includes('/rest/v1/profiles')) {
      if (request.method() === 'PATCH' || request.method() === 'POST') Object.assign(profile, request.postDataJSON());
      return route.fulfill({ json: profile });
    }
    if (url.includes('/functions/v1/')) return exchange === 'fails' ? route.fulfill({ status: 500, json: { error: 'exchange failed' } }) : route.fulfill({ json: { ok: true } });
    if (url.includes('/rest/v1/lists')) return route.fulfill({ json: { id: 'gate-list', user_id: userId, name: 'Watchlist' } });
    return route.fulfill({ json: [] });
  });
  return profile;
}

function gateUrl(baseURL, path) {
  const url = new URL(path, baseURL);
  url.hostname = GATE_HOST;
  return url.href;
}

// The analytics question (EU, UK and Switzerland, decided by time zone) is a
// card in the bottom right. On desktop onboarding that is where Continue
// lives, in a column that stays put while the grid scrolls, so the card used
// to sit on the one button that finishes setup.
for (const width of [1024, 1440]) {
  test(`the analytics question does not cover onboarding's Continue at ${width}px`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ timezoneId: 'Europe/Berlin', viewport: { width, height: 800 } });
    const page = await context.newPage();
    await setup(page);
    await page.goto(gateUrl(baseURL, '/onboarding'));
    const card = page.locator('.analytics-consent');
    const next = page.locator('.p5-continue:visible');
    await expect(card).toBeVisible();
    await expect(next).toBeVisible();
    const [a, b] = [await card.boundingBox(), await next.boundingBox()];
    const apart = b.x + b.width <= a.x || b.x >= a.x + a.width || b.y + b.height <= a.y || b.y >= a.y + a.height;
    expect(apart, `card ${JSON.stringify(a)} overlaps Continue ${JSON.stringify(b)}`).toBe(true);
    await context.close();
  });
}

// Settings › Privacy carries the same answer as the card: flipping the switch
// answers the question (the card goes) and writes the shared cookie, and
// flipping it back turns analytics off again.
test('the Settings switch answers the analytics question and can take the answer back', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ timezoneId: 'Europe/Berlin', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const profile = await setup(page);
  profile.onboarding_complete = true;
  await page.goto(gateUrl(baseURL, '/settings?section=privacy'));
  const card = page.locator('.analytics-consent');
  const toggle = page.getByRole('switch', { name: 'Analytics preferences' });
  await expect(card).toBeVisible();
  await expect(toggle).not.toBeChecked();
  const choice = async () => (await context.cookies()).find(cookie => cookie.name === 'plot_dnt')?.value;

  await toggle.click();
  await expect(toggle).toBeChecked();
  await expect(card).toHaveCount(0);
  expect(await choice()).toBe('0');

  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect(await choice()).toBe('1');
  await context.close();
});
