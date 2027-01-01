import { test, expect } from '@playwright/test';

/* The copy of a person's library kept in their browser (core
 * deviceSnapshot.js). The fixture runs the real watchlist and history hooks
 * against an in-memory database, and can hold every answer from that
 * database back, so these can look at the page before the server has said
 * anything. That moment is the whole point: on a second visit the titles are
 * there without waiting; they are replaced by what the server says; and
 * nobody else ever sees them.
 */

const url = (query = '') => `/tests/smoke/fixtures/device-copy.html${query}`;
const watchlist = page => page.getByRole('list', { name: 'Watchlist' }).getByRole('listitem');
const history = page => page.getByRole('list', { name: 'History' }).getByRole('listitem');

async function firstVisit(page, query = '') {
  await page.goto(url(query));
  await expect(page.getByTestId('watchlist-state')).toHaveText('showing');
  await expect(page.getByTestId('history-state')).toHaveText('showing');
  await expect(watchlist(page)).toHaveText(['Second Saved', 'First Saved']);
  await page.getByRole('button', { name: 'Store the copy now' }).click();
}

test('a first visit waits for the server, because there is no copy yet', async ({ page }) => {
  await page.goto(url('?hold=1'));
  await expect(page.getByTestId('server')).toHaveText('held');
  await expect(page.getByTestId('watchlist-state')).toHaveText('waiting');
  await expect(page.getByTestId('history-state')).toHaveText('waiting');
  await expect(watchlist(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Let the server answer' }).click();
  await expect(watchlist(page)).toHaveText(['Second Saved', 'First Saved']);
  await expect(history(page)).toHaveText(['Watched Once']);
});

test('a second visit shows the library before the server has answered, then what the server says', async ({ page }) => {
  await firstVisit(page);

  // Come back. The server now holds a title saved on another device, and is
  // not answering yet.
  await page.goto(url('?hold=1&server=more'));
  await expect(page.getByTestId('server')).toHaveText('held');
  await expect(page.getByTestId('watchlist-state')).toHaveText('showing');
  await expect(watchlist(page)).toHaveText(['Second Saved', 'First Saved']);
  await expect(page.getByTestId('history-state')).toHaveText('showing');
  await expect(history(page)).toHaveText(['Watched Once']);

  // The copy was only a first paint: the server's answer replaces it.
  await page.getByRole('button', { name: 'Let the server answer' }).click();
  await expect(watchlist(page)).toHaveText(['Saved On Another Device', 'Second Saved', 'First Saved']);
});

test('signing out removes the copy from the browser', async ({ page }) => {
  await firstVisit(page);
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('plot-snapshot:')).length)).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('plot-snapshot:')))).toEqual([]);

  await page.goto(url('?hold=1'));
  await expect(page.getByTestId('watchlist-state')).toHaveText('waiting');
  await expect(watchlist(page)).toHaveCount(0);
  await expect(history(page)).toHaveCount(0);
});

test('another account on the same browser never sees the first account\'s copy', async ({ page }) => {
  await firstVisit(page);

  await page.goto(url('?hold=1&user=bob'));
  await expect(page.getByTestId('watchlist-state')).toHaveText('waiting');
  await expect(watchlist(page)).toHaveCount(0);
  await expect(history(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Let the server answer' }).click();
  await expect(watchlist(page)).toHaveText(['Someone Else Entirely']);
  await expect(history(page)).toHaveCount(0);
});
