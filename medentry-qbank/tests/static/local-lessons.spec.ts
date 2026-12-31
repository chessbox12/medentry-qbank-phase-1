import { expect, test } from '@playwright/test';

const base = '/medentry-qbank-phase-1';
const learn = base + '/ucat/learn';
const lesson = learn + '/fractions/1';

test('every study topic opens its own reading and exercise without leaving the app', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(learn);
  const links = page.locator('.learn-module-link');
  await expect(links).toHaveCount(8);
  const paths = await links.evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
  expect(paths).toEqual([learn + '/introduction/1', ...[57, 58, 59, 60, 61, 63, 64].map(id => learn + '/module/' + id)]);
  const topics: string[] = [paths[0]!];
  for (const path of paths.slice(1)) {
    await page.goto(path!);
    const cards = page.locator('.module-topics a');
    await expect(cards.first()).toBeVisible();
    const slugs = await cards.evaluateAll(nodes => nodes.map(node => node.getAttribute('href') ?? ''));
    expect(slugs.every(slug => slug.startsWith(learn + '/'))).toBe(true);
    topics.push(...slugs);
  }
  expect(new Set(topics).size).toBe(topics.length);
  expect(topics).toHaveLength(30);
  for (const path of topics) {
    await page.goto(path);
    const reading = page.locator('.lesson-body .local-reading');
    await expect(reading).toBeVisible();
    await expect(page).toHaveURL(path);
    await expect(page.locator('.lesson-body a[target], .lesson-body a[href^="http"]')).toHaveCount(0);
    await reading.locator('summary').click();
    await expect(reading.locator('details p')).toBeVisible();
  }
});

test('guide bookmarks and notes survive reload and remain independent of the next lesson', async ({ page }) => {
  await page.goto(lesson);
  const bookmark = page.getByRole('button', { name: 'Bookmark guide' });
  await bookmark.click();
  await page.getByRole('button', { name: 'Add note', exact: true }).click();
  const field = page.getByRole('textbox', { name: 'Guide note' });
  await field.fill('Check the percentage denominator');
  await page.getByRole('button', { name: 'Save note' }).click();
  await page.getByRole('link', { name: 'Next lesson' }).click();
  await expect(page).toHaveURL(learn + '/using-the-ucat-calculator-effectively/1');
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
  await page.locator('.lesson-body').getByRole('link', { name: 'My Library' }).click();
  await page.reload();
  await expect(page).toHaveURL(base + '/library/bookmarks?type=guide');
  const item = page.locator('.library-entry');
  await expect(item).toHaveAttribute('href', lesson);
  await page.getByRole('tab', { name: 'Notes' }).click();
  const search = page.getByRole('searchbox', { name: 'Search notes' });
  await search.fill('unmatched query');
  await expect(item).toHaveCount(0);
  await search.fill('denominator');
  await item.click();
  await expect(page).toHaveURL(lesson);
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Edit note' }).click();
  await expect(field).toHaveValue('Check the percentage denominator');
  await field.clear();
  await page.getByRole('button', { name: 'Remove note' }).click();
  await bookmark.click();
  await page.goto(base + '/library/notes?type=guide');
  await expect(page.locator('.library-empty')).toContainText('0 Notes');
  await page.getByRole('tab', { name: 'Bookmarks' }).click();
  await expect(page.locator('.library-empty')).toContainText('0 Bookmarks');
});

test('mobile Library saves queries locally and opens Community in the same tab', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/library/online-queries');
  const input = page.getByRole('textbox', { name: 'Study question' });
  for (let i = 0; i < 2; i++) {
    await input.fill('Calculate 15% of 240');
    await page.getByRole('button', { name: 'Save query' }).click();
    await expect(input).toHaveValue('');
  }
  await page.reload();
  const saved = page.locator('.library-queries article');
  await expect(saved).toHaveCount(1);
  await expect(saved).toContainText('36');
  await page.getByRole('button', { name: 'Remove query' }).click();
  await expect(saved).toHaveCount(0);
  await page.getByRole('tab', { name: 'Discussions' }).click();
  await page.getByRole('link', { name: 'Open Community' }).click();
  await expect(page).toHaveURL(base + '/community');
  await expect(page.context().pages()).toHaveLength(1);
});

test('lesson controls support manual keyboard activation and mobile library filter cancellation', async ({ page }) => {
  await page.goto(lesson);
  const selected = page.getByRole('tab', { name: /Fractions, percentages/ });
  const calculator = page.getByRole('tab', { name: /Using the UCAT calculator/ });
  await selected.press('ArrowDown');
  await expect(calculator).toBeFocused();
  await expect(selected).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(lesson);
  await calculator.press('Enter');
  await expect(page).toHaveURL(learn + '/using-the-ucat-calculator-effectively/1');
  await page.getByRole('link', { name: 'Previous lesson' }).click();
  await expect(page).toHaveURL(lesson);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.getByRole('button', { name: 'Bookmark guide' }).click();
  await page.locator('.lesson-actions').getByRole('link', { name: 'My Library' }).click();
  const trigger = page.getByRole('button', { name: 'Filter', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Filter' });
  await trigger.click();
  await dialog.getByLabel('Type').selectOption('question');
  await dialog.getByLabel('Subtest').selectOption('VR');
  await dialog.getByRole('button', { name: 'Close filter' }).click();
  await expect(page.locator('.library-entry')).toHaveCount(1);
  await trigger.click();
  await expect(dialog.getByLabel('Type')).toHaveValue('guide');
  await dialog.getByLabel('Type').selectOption('question');
  await dialog.getByLabel('Subtest').selectOption('QR');
  await dialog.getByRole('button', { name: 'Apply' }).click();
  await expect(page).toHaveURL(base + '/library/bookmarks?type=question&section=QR');
  await expect(page.locator('.library-entry')).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator('.library-filter').getByRole('button', { name: 'Clear' }).click();
  await expect(page.locator('.library-entry')).toHaveCount(1);
});
