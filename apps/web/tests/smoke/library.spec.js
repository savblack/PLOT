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

test('books, games and anime are off: no third tab, and a ?tab=media link opens Lists', async ({ page }) => {
  await page.goto(at('/my-lists?tab=media'));
  await expect(page.getByRole('tablist', { name: 'Library' }).getByRole('tab')).toHaveText(['Lists', 'History']);
  await expect(page.getByText('Every list')).toBeVisible();
});

test('with books, games and anime on, every item is drawn as the same poster a movie gets', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${url}?catalog=1`);

  const tabs = page.getByRole('tablist', { name: 'Library' });
  await expect(tabs.getByRole('tab')).toHaveText(['Lists', 'History', 'Books, games and anime']);
  await tabs.getByRole('tab', { name: 'Books, games and anime' }).click();
  await expect(page.getByTestId('address')).toHaveText('/my-lists?tab=media');

  const cards = page.locator('.media-lib-card');
  await expect(cards).toHaveCount(5);
  await expect(cards.locator('.media-card-meta')).toHaveText(['Book · Reading', 'Audiobook · Want to listen', 'Game · Beaten', 'Anime · Watching', 'Manga · Want to read']);
  await expect(page.getByRole('progressbar', { name: '45% through' })).toBeVisible();

  // One shape for every kind: the tall cover, the square cover and the missing
  // cover all fill a frame of the same size, two wide by three tall.
  const frames = await cards.locator('.media-card-img').evaluateAll(nodes => nodes.map(node => {
    const { width, height } = node.getBoundingClientRect();
    return { width: Math.round(width), ratio: Math.round((height / width) * 100) / 100 };
  }));
  expect(new Set(frames.map(frame => frame.width)).size).toBe(1);
  expect(frames.map(frame => frame.ratio)).toEqual([1.5, 1.5, 1.5, 1.5, 1.5]);
  // The square cover is zoomed to fill its frame, not letterboxed.
  const square = cards.nth(1).locator('img');
  await expect(square).toHaveCSS('object-fit', 'cover');
  const fills = await square.evaluate(img => {
    const frame = img.parentElement.getBoundingClientRect();
    const own = img.getBoundingClientRect();
    return Math.round(own.width) === Math.round(frame.width) && Math.round(own.height) === Math.round(frame.height);
  });
  expect(fills).toBe(true);

  // The chips narrow it down, with a count on each.
  const show = page.getByRole('radiogroup', { name: 'Show' });
  await show.getByRole('radio', { name: /Games/ }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.media-card-title')).toHaveText(['A made-up game']);
  await show.getByRole('radio', { name: /Anime/ }).click();
  await expect(cards.locator('.media-card-title')).toHaveText(['A made-up anime']);
  await show.getByRole('radio', { name: /Manga/ }).click();
  await expect(cards.locator('.media-card-title')).toHaveText(['A made-up manga']);
  await show.getByRole('radio', { name: /All/ }).click();
  await expect(cards).toHaveCount(3);

  // Leaving the tab drops ?tab=media.
  await tabs.getByRole('tab', { name: 'Lists' }).click();
  await expect(page.getByTestId('address')).toHaveText('/my-lists');
  expect(errors).toEqual([]);
});
