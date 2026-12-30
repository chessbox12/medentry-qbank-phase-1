import { text } from 'node:stream/consumers';
import { expect, test, type Page } from '@playwright/test';

const basePath = '/medentry-qbank-phase-1';

async function startVr(page: Page) {
  await page.goto(basePath + '/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /All Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /2 mins, 0 seconds — 4 Questions/ }).click();
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await expect(page.locator('.option-row').first()).toBeVisible();
  await expect(page).toHaveURL(/\/attempt\/[^/]+$/);
  return new URL(page.url()).pathname.split('/').at(-1)!;
}

test('Analytics counts submitted VR questions, exports results and links each error to the original review', async ({ page }) => {
  const submitted = await startVr(page);
  await page.getByRole('button', { name: /Navigator/i }).click();
  await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 4', exact: true }).click();
  await page.getByRole('button', { name: /Next/i }).click();
  await page.getByRole('button', { name: 'End Review' }).click();
  await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page).toHaveURL(basePath + '/results/' + submitted);
  const reviewPath = (question: number) => basePath + '/review/' + submitted + '/' + question;
  await page.locator('.timing-chart a > small').filter({ hasText: /^3$/ }).click();
  await expect(page).toHaveURL(reviewPath(3));
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 3');

  // A second four-question attempt remains in progress. Its unanswered
  // questions must not become extra errors or inflate the submitted total.
  const draft = await startVr(page);
  expect(draft).not.toBe(submitted);
  await page.goto(basePath + '/ucat/analytics/performance');
  const summary = page.locator('.analytics-summary-grid strong');
  const tabs = page.getByRole('tablist', { name: 'Performance section', exact: true });
  const exportResults = page.getByRole('button', { name: 'EXPORT RESULTS', exact: true });
  await expect(summary).toHaveText(['4', '1', '0%']);
  await tabs.getByRole('tab', { name: 'DM', exact: true }).click();
  await expect(summary).toHaveText(['0', '0', '—']);
  await tabs.getByRole('tab', { name: 'VR', exact: true }).click();
  await expect(summary).toHaveText(['4', '1', '0%']);
  await exportResults.click();
  const downloadStarted = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'CSV Raw Results', exact: true }).click();
  const download = await downloadStarted;
  expect(download.suggestedFilename()).toMatch(/\.csv$/i);
  const csv = await text(await download.createReadStream());
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  expect(header).toBe('Date,Activity,Label,Question,Section,Category,Outcome,Earned,Possible,Bookmarked');
  expect(lines).toHaveLength(4);
  expect(lines.map(line => line.match(/,([1-4]),VR,.*?,unanswered,0,1,No$/)?.[1]).sort()).toEqual(['1', '2', '3', '4']);
  await exportResults.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'PDF Performance Report' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: 'XLSX Raw Results' })).toBeFocused();
  const xlsxStarted = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  const xlsx = await xlsxStarted;
  expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/);
  const data = await text(await xlsx.createReadStream());
  expect(data.startsWith('PK')).toBe(true);
  expect(data).toContain('name="Raw Results"');
  expect(data).toContain('ref="A1:J5"');

  await page.goto(basePath + '/ucat/analytics/error-log');
  const review = (number: number) => page.getByRole('link', { name: 'Review question ' + number, exact: true });
  await expect(page.getByRole('link', { name: /^Review question \d+$/ })).toHaveCount(4);
  for (const number of [1, 2, 3, 4]) {
    await expect(review(number)).toHaveAttribute('href', reviewPath(number));
  }
  await review(3).click();
  await expect(page).toHaveURL(reviewPath(3));
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('3');
});
