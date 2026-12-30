import { test, expect } from '@playwright/test';

const url = '/tests/smoke/fixtures/media-item.html';

test('a book page shows its facts and saves with the first status picked', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${url}?kind=book`);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A made-up book');
  await expect(page.getByText('2021 · By Author One')).toBeVisible();
  await expect(page.getByText('476 pages')).toBeVisible();
  await expect(page.getByText('A made-up description.')).toBeVisible();
  // The shared back control: back to where the reader came from, or Library when opened directly.
  await expect(page.getByRole('link', { name: 'Back', exact: true })).toHaveAttribute('href', '/my-lists?tab=media');

  // Not saved: the five statuses in a book's own words, none chosen, nothing to track yet.
  // The heading says picking one saves it; once saved it reads "Your status".
  await expect(page.getByRole('radiogroup', { name: 'Save to your Library as' })).toBeVisible();
  const statuses = page.getByRole('radiogroup');
  await expect(statuses.getByRole('radio')).toHaveText(['Want to read', 'Reading', 'Read', 'Paused', "Didn't finish"]);
  await expect(statuses.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove from Library' })).toHaveCount(0);
  await expect(page.getByLabel('Page', { exact: true })).toHaveCount(0);

  await statuses.getByRole('radio', { name: 'Want to read' }).click();
  await expect(statuses.getByRole('radio', { name: 'Want to read' })).toBeChecked();
  // Planned: saved, but there is no progress or rating to give yet.
  await expect(page.getByLabel('Page', { exact: true })).toHaveCount(0);
  await statuses.getByRole('radio', { name: 'Reading' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Your status' })).toBeVisible();
  await expect(page.getByLabel('Page', { exact: true })).toBeVisible();
  await expect(page.getByTestId('log').getByRole('listitem')).toHaveText(['status planned', 'status in_progress']);

  // "Also as" opens the movie the app already knows.
  await page.getByRole('button', { name: /A made-up movie/ }).click();
  await expect(page.getByTestId('log').getByRole('listitem').last()).toHaveText('open movie 1');
  expect(errors).toEqual([]);
});

test('progress refuses a bad entry beside the box, and a rating is saved in half stars', async ({ page }) => {
  await page.goto(`${url}?kind=book&saved=1`);
  const box = page.getByLabel('Page', { exact: true });
  // A book with a page count asks for the page: "Page [ ] of 476".
  await expect(page.getByText('of 476', { exact: true })).toBeVisible();
  await box.fill('500');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter a page from 0 to 476.');
  await expect(page.getByTestId('log').getByRole('listitem')).toHaveCount(0);

  // Page 119 of 476 is stored as the percent the row keeps.
  await box.fill('119');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByTestId('log').getByRole('listitem')).toHaveText(['progress 25']);
  await expect(box).toHaveValue('119');

  // The right half of the fourth star is four stars; the same pick again clears it.
  const fourth = page.getByRole('group', { name: 'Rate out of five stars' }).getByRole('button').nth(3);
  const { width, height } = await fourth.boundingBox();
  await fourth.click({ position: { x: width * 0.75, y: height / 2 } });
  await fourth.click({ position: { x: width * 0.75, y: height / 2 } });
  await expect(page.getByTestId('log').getByRole('listitem')).toHaveText(['progress 25', 'rating 4', 'rating null']);

  await page.getByRole('button', { name: 'Remove from Library' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Save to your Library as' }).getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(page.getByLabel('Page', { exact: true })).toHaveCount(0);
});

test('a private note can be written before the item is saved, and saving it saves the item as planned', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${url}?kind=game`);
  const box = page.getByRole('region', { name: 'Your private note' });
  await expect(box).toBeVisible();
  await expect(page.getByText('Saving a note also saves this to your Library as Want to play.')).toBeVisible();

  await box.getByRole('button', { name: 'Add a private note' }).click();
  await page.getByRole('textbox', { name: 'Your private note' }).fill('Lent by a friend.');
  await page.getByRole('button', { name: 'Save note' }).click();
  await expect(page.getByTestId('log').getByRole('listitem')).toHaveText(['note Lent by a friend.']);
  await expect(box.getByText('Lent by a friend.')).toBeVisible();
  await expect(box.getByRole('button', { name: 'Edit private note' })).toBeVisible();
  // Now in the Library as planned: the hint is gone and the status reads so.
  await expect(page.getByText(/Saving a note also saves this/)).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: 'Your status' }).getByRole('radio', { name: 'Want to play' })).toBeChecked();
  expect(errors).toEqual([]);
});

test('read-only: no note box on an item that is not saved', async ({ page }) => {
  await page.goto(`${url}?kind=book&readonly=1`);
  await expect(page.getByRole('region', { name: 'Your private note' })).toHaveCount(0);
});

test('every kind gets the same poster: a square audiobook cover and a missing game cover fill a 2:3 frame', async ({ page }) => {
  const frame = async (kind) => {
    await page.goto(`${url}?kind=${kind}&saved=1`);
    const box = await page.locator('.media-item-poster .media-card-img').boundingBox();
    return { width: Math.round(box.width), ratio: Math.round((box.height / box.width) * 100) / 100 };
  };
  const book = await frame('book');
  const audiobook = await frame('audiobook');
  await expect(page.locator('.media-item-poster img')).toHaveCSS('object-fit', 'cover');
  await expect(page.getByText('2020 · By Author One · Read by Reader One')).toBeVisible();
  await expect(page.getByText('16 h 10 min')).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Your status' }).getByRole('radio')).toHaveText(['Want to listen', 'Listening', 'Listened', 'Paused', "Didn't finish"]);
  await expect(page.getByLabel('Minutes listened')).toBeVisible();
  const game = await frame('game');
  await expect(page.getByText('PC · About 22 h to finish')).toBeVisible();
  await expect(page.getByLabel('Hours played')).toBeVisible();
  expect([book.ratio, audiobook.ratio, game.ratio]).toEqual([1.5, 1.5, 1.5]);
  expect(new Set([book.width, audiobook.width, game.width]).size).toBe(1);
});

test('an anime and a manga show their facts, their own status words and their own progress box', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${url}?kind=anime&saved=1`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('A made-up anime');
  await expect(page.getByText('2022 · Made by Studio One')).toBeVisible();
  await expect(page.getByText('TV series · 12 episodes · 24 min per episode · Fall 2022')).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Your status' }).getByRole('radio')).toHaveText(['Want to watch', 'Watching', 'Watched', 'Paused', 'Dropped']);
  await page.getByLabel('Episodes watched').fill('abc');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter the episodes as a number.');
  await page.getByLabel('Episodes watched').fill('5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByTestId('log').getByRole('listitem')).toHaveText(['progress 5']);

  await page.goto(`${url}?kind=manga&saved=1`);
  await expect(page.getByText('2019 · By Author One')).toBeVisible();
  await expect(page.getByText('Manga · 9 volumes · 80 chapters')).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Your status' }).getByRole('radio')).toHaveText(['Want to read', 'Reading', 'Read', 'Paused', 'Dropped']);
  await expect(page.getByLabel('Chapters read')).toBeVisible();
  expect(errors).toEqual([]);
});

test('signed out, the page reads but offers nothing to save; missing details say they are on the way', async ({ page }) => {
  await page.goto(`${url}?kind=audiobook&out=1&pending=1`);
  await expect(page.getByText('Sign in to save this and keep track of it.')).toBeVisible();
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  await expect(page.getByText('More details are on the way. Check back soon.')).toBeVisible();
});

test('a free plan that keeps something else shows what was saved, why it cannot change, and still lets it go', async ({ page }) => {
  await page.goto(`${url}?kind=game&saved=1&readonly=1`);
  await expect(page.getByText('Playing', { exact: true })).toBeVisible();
  await expect(page.getByText('Games are read-only on your free plan. Go Premium to track them again.')).toBeVisible();
  // Nothing that the database would refuse is offered.
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  await expect(page.getByLabel('Hours played')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Rate out of five stars' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Remove from Library' }).click();
  await expect(page.getByTestId('log').getByRole('listitem')).toHaveText(['remove']);

  // Not saved: only the reason.
  await page.goto(`${url}?kind=book&readonly=1`);
  await expect(page.getByText('Books and audiobooks are read-only on your free plan. Go Premium to track them again.')).toBeVisible();
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove from Library' })).toHaveCount(0);
});

test('the question at the end of the 14 days: Premium, or one pick that is confirmed by name', async ({ page }) => {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${url}?kind=book&ask=1`);

  const dialog = page.getByRole('dialog', { name: 'Your 14 days of everything are up' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('link', { name: 'Go Premium' })).toHaveAttribute('href', '/pricing?from=%2Fmy-lists');
  await expect(dialog.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
  const options = dialog.getByRole('radiogroup', { name: 'Keep one for free' });
  await expect(options.getByRole('radio')).toHaveText(['Movies and TV', 'Books and audiobooks', 'Games', 'Anime and manga']);
  await expect(dialog.getByText('You can change this later in Settings.')).toBeVisible();

  // Nothing picked: nothing to confirm, and Escape does not close it.
  await expect(dialog.getByRole('button', { name: 'Keep one for free' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();

  await options.getByRole('radio', { name: 'Games' }).click();
  await options.getByRole('radio', { name: 'Books and audiobooks' }).click();
  await expect(options.getByRole('radio', { checked: true })).toHaveText(['Books and audiobooks']);
  await dialog.getByRole('button', { name: 'Keep Books and audiobooks' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('log').getByRole('listitem')).toHaveText(['choose books']);
  expect(errors).toEqual([]);
});

test('the question says so when the save fails or another device already answered', async ({ page }) => {
  await page.goto(`${url}?ask=1&fail=1`);
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Movies and TV' }).click();
  await dialog.getByRole('button', { name: 'Keep Movies and TV' }).click();
  await expect(dialog.getByRole('alert')).toHaveText("Couldn't save. Try again.");
  await expect(dialog.getByRole('button', { name: 'Keep Movies and TV' })).toBeEnabled();

  await page.goto(`${url}?ask=1&taken=games`);
  await dialog.getByRole('radio', { name: 'Books and audiobooks' }).click();
  await dialog.getByRole('button', { name: 'Keep Books and audiobooks' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('You already chose Games.');
});

test('Settings shows what a free account keeps and lets it change, once every 30 days', async ({ page }) => {
  await page.goto(`${url}?plan=books`);
  await expect(page.getByText('You track Books and audiobooks for free.')).toBeVisible();
  await page.getByRole('button', { name: 'Change' }).click();

  const dialog = page.getByRole('dialog', { name: 'Change what you track for free' });
  await expect(dialog.getByText('Books and audiobooks will become read-only. Everything you saved stays in your library.')).toBeVisible();
  // What they keep now is not offered, and there is no pitch here.
  await expect(dialog.getByRole('radio')).toHaveText(['Movies and TV', 'Games', 'Anime and manga']);
  await expect(dialog.getByRole('link', { name: 'Go Premium' })).toHaveCount(0);
  await expect(dialog.getByText('You can change again in 30 days.')).toBeVisible();

  // It can be left without changing anything.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await page.getByRole('button', { name: 'Change' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('log').getByRole('listitem')).toHaveCount(0);

  await page.getByRole('button', { name: 'Change' }).click();
  await dialog.getByRole('radio', { name: 'Games' }).click();
  await dialog.getByRole('button', { name: 'Keep Games' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('log').getByRole('listitem')).toHaveText(['choose games']);
});

test('a free account that changed recently sees from when it can change again, and no button', async ({ page }) => {
  await page.goto(`${url}?plan=games&wait=1`);
  await expect(page.getByText('You track Games for free. You can change this from January 12.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Change' })).toHaveCount(0);
});

test('a change the database refuses as too soon says so and keeps the dialog', async ({ page }) => {
  await page.goto(`${url}?plan=books&taken=books`);
  await page.getByRole('button', { name: 'Change' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Games' }).click();
  await dialog.getByRole('button', { name: 'Keep Games' }).click();
  await expect(dialog.getByRole('alert')).toHaveText("You can't change this yet. Try again later.");
});

test('movies and TV read-only on a free plan: Save is only drawn where it removes', async ({ page }) => {
  await page.goto(`${url}?screen=1`);
  const area = page.getByTestId('screen');
  // The movie that is not saved has no button: saving it would be refused.
  await expect(area.getByRole('button')).toHaveCount(1);
  await area.getByRole('button', { name: 'Remove Saved movie from watchlist' }).click();
  await expect(page.getByTestId('log').getByRole('listitem')).toHaveText(['toggle 2']);
  // A list card: nothing for the new movie, only the bookmark (remove) for the saved one.
  await expect(page.getByTestId('card-actions')).toHaveText('|onToggleBookmark');
});
