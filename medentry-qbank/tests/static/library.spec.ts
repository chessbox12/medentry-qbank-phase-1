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

test('Report lets a learner copy a draft without transmitting or retaining it', async ({ page }) => {
  await submitPractice(page);
  await page.locator('.timing-chart a').first().click();
  const trigger = page.getByRole('button', { name: 'Report', exact: true });
  const modal = page.getByRole('dialog', { name: 'Report a question' });
  await expect(trigger).toBeVisible();
  const written: string[] = [];
  await page.exposeFunction('captureDraft', (text: string) => { written.push(text); });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (window as Window & { captureDraft?: (input: string) => void }).captureDraft },
    });
  });
  const sent: string[] = [];
  page.on('request', request => { if (request.method() !== 'GET') sent.push(request.method()); });
  await trigger.click();
  const close = modal.getByRole('button', { name: 'CLOSE' });
  const issue = modal.getByRole('combobox', { name: 'Subject' });
  const message = modal.getByRole('textbox', { name: 'Message' });
  await expect(close).toBeFocused();
  await expect(modal).toContainText('No report has been sent');
  await page.keyboard.press('Tab');
  await expect(issue).toBeFocused();
  await issue.selectOption({ label: 'Technical or display problem' });
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 720 });
    await expect.poll(() => modal.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    await expect(message).toHaveCSS('height', '122px');
  }
  await message.fill('The image is cut off.');
  await modal.getByRole('button', { name: 'COPY' }).click();
  await expect(modal.getByRole('status')).toHaveText('Report copied to clipboard.');
  expect(written).toEqual(['Technical or display problem\nThe image is cut off.']);
  await close.click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(message).toHaveValue('');
  await expect(issue).toHaveValue('');
  // A browser permission prompt can keep the clipboard request pending.
  // Reproduce it without accessing a real clipboard or opening a prompt.
  let rejectCopy!: () => void;
  const pending = new Promise<void>(resolve => { rejectCopy = resolve; });
  await page.exposeFunction('pendingDraft', async () => {
    await pending;
    throw new Error('Clipboard denied');
  });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (window as Window & { pendingDraft?: () => Promise<void> }).pendingDraft },
    });
  });
  await issue.selectOption({ label: 'Question or solution error' });
  await message.fill('Recheck the second option.');
  await modal.getByRole('button', { name: 'COPY' }).click();
  try {
    await expect(issue).toBeDisabled();
    await close.focus();
    await page.keyboard.press('Tab');
    await expect(message).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(close).toBeFocused();
  } finally {
    rejectCopy();
  }
  await expect(modal.getByRole('status')).toContainText('copy the message manually');
  await expect(message).toBeFocused();
  await expect(message).toHaveValue('Recheck the second option.');
  await page.keyboard.press('Escape');
  await expect(modal).toBeHidden();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await modal.getByRole('button', { name: 'Dismiss report' }).click();
  await expect(modal).toBeHidden();
  await expect(trigger).toBeFocused();
  expect(sent).toEqual([]);
});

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
