import { text } from 'node:stream/consumers';
import { expect, test, type Page } from '@playwright/test';

const basePath = '/medentry-qbank-phase-1';

test('Restored Analytics tabs stay in view without moving focus or scrolling down to Mock Performance', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(basePath + '/ucat/analytics/performance?mock=Situational+Judgement');
  const selected = page.getByRole('tab', { name: 'Situational Judgement', exact: true });
  const overall = page.getByRole('tab', { name: 'Overall', exact: true });
  const inRail = () => selected.evaluate(button => {
    const rail = button.parentElement!.getBoundingClientRect();
    const tab = button.getBoundingClientRect();
    return tab.left >= rail.left - 1 && tab.right <= rail.right + 1;
  });
  await expect(selected).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.analytics-mai-boundary')).toHaveCSS('height', '78px');
  await overall.focus();
  for (const width of [390, 1280, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(inRail).toBe(true);
    await expect(overall).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  }
  await page.reload();
  await expect(selected).toHaveAttribute('aria-selected', 'true');
  await expect.poll(inRail).toBe(true);
  await expect(selected).not.toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await selected.focus();
  for (const flags of [{ altKey: true }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { isComposing: true }]) {
    await selected.dispatchEvent('keydown', { key: 'ArrowLeft', ...flags });
    await expect(selected).toBeFocused();
  }
  await selected.evaluate(button => {
    button.addEventListener('keydown', e => e.preventDefault(), { once: true });
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', cancelable: true, bubbles: true }));
  });
  await expect(selected).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(page.getByRole('tab', { name: 'Full Mocks' })).toBeFocused();
  await page.keyboard.press('End');
  await expect(selected).toBeFocused();
  await expect.poll(inRail).toBe(true);
});

test('Performance restores independent filters after guidance, Back, rotation and reload', async ({ page }) => {
  const route = basePath + '/ucat/analytics/performance';
  await page.goto(route + '?section=oops&days=0&mock=unknown&score=invalid&accuracy=bad');
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  const select = (name: string) => page.getByRole('combobox', { name, exact: true });
  const accuracy = select('Performance by Question Type range');
  const timing = select('Timing by Question Type range');
  await expect(tab('Overall')).toHaveAttribute('aria-selected', 'true');
  await expect(tab('Full Mocks')).toHaveAttribute('aria-selected', 'true');
  await expect(select('Mock score')).toHaveValue('correct');
  await expect(accuracy).toHaveValue('half');
  await expect(page.getByRole('button', { name: '1 Y' })).toHaveAttribute('aria-pressed', 'true');
  await tab('DM').click();
  await page.getByRole('button', { name: '7 D', exact: true }).click();
  await tab('Verbal Reasoning').click();
  await select('Mock score').selectOption('marks');
  await accuracy.selectOption('90');
  await timing.selectOption('all');
  await page.getByRole('link', { name: 'ASK MAI' }).click();
  await expect(page.getByRole('log')).toContainText('DM · Last 7 days');
  await page.goBack();
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    if (width !== 1280) await page.reload();
    await expect(tab('DM')).toHaveAttribute('aria-selected', 'true');
    await expect(tab('Verbal Reasoning')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', { name: '7 D', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(select('Mock score')).toHaveValue('marks');
    await expect(accuracy).toHaveValue('90');
    await expect(timing).toHaveValue('all');
    const range = page.getByRole('group', { name: 'Performance time range' });
    expect(await range.evaluate(e => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    if (width === 1280) expect(await range.locator('button').evaluateAll(items =>
      items.map(e => e.getBoundingClientRect().width))).toEqual([72, 80, 80, 68]);
  }
});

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
  const pdf = page.getByRole('menuitem', { name: 'PDF Performance Report' });
  await expect(pdf).toBeFocused();
  await pdf.dispatchEvent('keydown', { key: 'ArrowDown', altKey: true });
  await pdf.dispatchEvent('keydown', { key: 'End', isComposing: true });
  await expect(pdf).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(exportResults).toBeFocused();
  await expect(exportResults).toHaveAttribute('aria-expanded', 'false');
  await exportResults.press('Enter');
  await expect(pdf).toBeFocused();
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
