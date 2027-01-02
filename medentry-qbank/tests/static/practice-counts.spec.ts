import { expect, test } from '@playwright/test';
import { practiceIds } from '../../src/practiceBank.js';

test('the public inventory follows new practice availability and lists each topic once', async ({ page, request }) => {
  const path = '/medentry-qbank-phase-1/question-counts/';
  const sections = ['VR', 'DM', 'QR', 'SJT'] as const;
  const counts = Object.fromEntries(sections.map(s => [s, practiceIds(s).length]));
  const total = new Set(sections.flatMap(s => practiceIds(s))).size;
  const response = await request.get(path + 'counts.json');
  expect(response.ok()).toBeTruthy();
  const report = await response.json();
  expect(report.sections).toEqual(counts);
  expect(report.total).toBe(total);
  expect(report.change).toBe(total - 388);
  expect(Object.keys(report).sort()).toEqual(['baseline', 'built', 'change', 'revision', 'sections', 'total']);
  expect(report.revision).toBe(process.env.GITHUB_SHA || '');
  await page.goto(path);
  await expect(page.locator('#total')).toHaveText(String(total));
  await expect(page.getByRole('heading', { name: 'Published questions' })).toBeVisible();
  for (const section of sections) {
    const block = page.locator('details').filter({ has: page.getByText(section, { exact: true }) });
    const summary = block.locator('summary');
    await expect(summary.locator('strong')).toHaveText(String(counts[section]));
    await summary.press('Enter');
    await expect(block.locator('ul')).toBeVisible();
    const labels = await block.locator('li span').allTextContents();
    expect(new Set(labels).size).toBe(labels.length);
    const sum = (await block.locator('li b').allTextContents()).reduce((n, v) => n + Number(v), 0);
    expect(sum).toBe(counts[section]);
  }
  for (const width of [1440, 375, 320]) {
    await page.setViewportSize({ width, height: 820 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.reload();
  await expect(page.locator('#total')).toHaveText(String(total));
  await expect(page.getByRole('link', { name: 'Download counts (JSON)' })).toHaveAttribute('href', 'counts.json');
  await page.getByRole('link', { name: 'Open practice' }).click();
  await expect(page).toHaveURL(/\/medentry-qbank-phase-1\/$/);
});
