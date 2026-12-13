import { test, expect } from '@playwright/test';

const url = '/tests/smoke/fixtures/catalog-results.html';

test('a book or game result saves from its button and opens its own page', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);

  const list = page.getByRole('region', { name: 'Books and games' });
  // The result with no id can be neither saved nor opened, so it is not drawn.
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByText('Book · 1965 · A Made-up Author')).toBeVisible();

  // Saving stays on the list.
  await list.getByRole('button', { name: 'Want to read' }).click();
  await expect(list.getByRole('button', { name: 'Saved' })).toBeDisabled();
  await expect(list.getByRole('button', { name: 'Want to play' })).toBeEnabled();
  await expect(page.getByTestId('address')).toHaveText('/');
  await expect(page.getByTestId('opened')).toHaveText('0');

  // The row is a link to the item's page, and tells the palette to close.
  await list.getByRole('link', { name: /A made-up game/ }).click();
  await expect(page.getByTestId('address')).toHaveText('/media/item-b');
  await expect(page.getByText('The item page')).toBeVisible();
  await expect(page.getByTestId('opened')).toHaveText('1');
  expect(errors).toEqual([]);
});

test('a free account that kept movies and TV can open a book result but gets no save button', async ({ page }) => {
  await page.goto(`${url}?keeps=screen`);
  const list = page.getByRole('region', { name: 'Books and games' });
  await expect(list.getByRole('link')).toHaveCount(2);
  await expect(list.getByRole('button')).toHaveCount(0);
});
