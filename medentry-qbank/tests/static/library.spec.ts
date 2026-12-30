import { expect, test, type Page } from '@playwright/test';

const basePath = '/medentry-qbank-phase-1';
const bookmarks = basePath + '/library/bookmarks';
const notes = basePath + '/library/notes';

async function submitPractice(page: Page) {
  await page.goto(basePath + '/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /All Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /2 mins, 0 seconds — 4 Questions/ }).click();
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await page.getByRole('button', { name: /Navigator/i }).click();
  await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 4', exact: true }).click();
  await page.getByRole('button', { name: /Next/i }).click();
  await page.getByRole('button', { name: 'End Review' }).click();
  await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.locator('.timing-chart a')).toHaveCount(4);
  return page.url().split('/').at(-1);
}

test('My Library keeps bookmarks and searchable notes linked to the saved review question after reload', async ({ page }) => {
  const id = await submitPractice(page);
  // A non-first question catches links that open the default review position.
  const review = basePath + '/review/' + id + '/3';
  const bookmark = page.getByRole('button', { name: 'Bookmark question' });
  const myNotes = page.getByRole('button', { name: 'My Notes' });
  const editor = page.getByPlaceholder('Add a note for this question');
  const text = 'Recheck the qualifying phrase before choosing an answer.';
  await page.locator('.timing-chart a > small').filter({ hasText: /^3$/ }).click();
  await expect(page).toHaveURL(review);
  await bookmark.click();
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
  await myNotes.click();
  await editor.fill(text);
  await page.getByRole('button', { name: 'ADD NOTE', exact: true }).click();
  await expect(editor).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(basePath + '/results/' + id);
  const library = page.getByRole('link', { name: 'My Library', exact: true });
  await expect(library).toHaveAttribute('href', bookmarks);
  await library.click();
  await expect(page).toHaveURL(bookmarks);
  const saved = page.getByRole('link', { name: 'Review question 3', exact: true });
  await expect(saved).toHaveAttribute('href', review);
  await page.reload();
  await expect(saved).toHaveAttribute('href', review);
  await saved.click();
  await expect(page).toHaveURL(review);
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('3');
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true');

  await page.goBack();
  await expect(page).toHaveURL(bookmarks);
  await page.getByRole('tab', { name: 'Notes', exact: true }).click();
  await expect(page).toHaveURL(notes);
  await expect(saved).toHaveAttribute('href', review);
  await page.reload();
  await expect(page).toHaveURL(notes);
  await expect(saved).toHaveAttribute('href', review);
  const search = page.getByPlaceholder('Search', { exact: true });
  await search.fill('unmatched-library-search-734');
  await expect(page.getByRole('link', { name: /^Review question \d+$/ })).toHaveCount(0);
  await search.clear();
  await expect(saved).toHaveAttribute('href', review);
  await saved.press('Enter');
  await expect(page).toHaveURL(review);
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('3');
  await myNotes.click();
  await expect(editor).toHaveValue(text);
});
