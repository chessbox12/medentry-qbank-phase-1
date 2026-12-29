import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T10:00:00.000Z'));
});

test('Home heat map shows only real submission days, cycles months and restores keyboard focus', async ({ page }) => {
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const date = '2026-12-11T23:58:00.000Z';
    const entry = { status: 'submitted', activityType: 'practice', submittedAt: date };
    await route.fulfill({ response, json: { ...await response.json(), attempts: [
      ...Array.from({ length: 6 }, (_, i) => ({ ...entry, id: 'synthetic-' + i })),
      { ...entry, status: 'active' }, { ...entry, submittedAt: '2026-02-31T00:00:00.000Z' },
      { ...entry, submittedAt: null, updatedAt: date }, { ...entry, submittedAt: '2025-09-14T10:00:00.000Z' },
    ] } });
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Open work heat map' });
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Work Heat Map' });
  const close = dialog.getByRole('button', { name: 'Close work heat map' });
  const back = dialog.getByRole('button', { name: 'Previous four months' });
  const next = dialog.getByRole('button', { name: 'Next four months' });
  const captions = dialog.locator('caption');
  const days = dialog.locator('td[data-level]:not([data-level="0"])');
  await expect(close).toBeFocused();
  await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
  await expect(captions).toHaveText(['Sep 2026', 'Oct 2026', 'Nov 2026', 'Dec 2026']);
  await expect(dialog.locator('thead').first().locator('th')).toHaveText(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']);
  await expect(days).toHaveCount(1);
  await expect(days).toHaveAttribute('title', '6 submissions');
  await expect(days).toHaveAttribute('data-level', '5');
  await expect(next).toBeDisabled();
  await back.press('Enter');
  await expect(captions).toHaveText(['May 2026', 'Jun 2026', 'Jul 2026', 'Aug 2026']);
  await expect(days).toHaveCount(0);
  await back.press('Space');
  await expect(back).toBeDisabled();
  await expect(next).toBeFocused();
  await expect(days).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Heat map months slot 1' })).toHaveAttribute('aria-current', 'true');
  await next.press('Space');
  await dialog.getByRole('button', { name: /Previous Year/i }).click();
  await expect(captions).toHaveText(['Sep 2025', 'Oct 2025', 'Nov 2025', 'Dec 2025']);
  await expect(days).toHaveCount(1);
  await expect(days).toHaveAttribute('title', '1 submission');
  await dialog.getByRole('button', { name: /Current Year/i }).click();
  await expect(captions).toHaveText(['Jan 2026', 'Feb 2026', 'Mar 2026', 'Apr 2026']);
  for (const index of [2, 3, 1]) {
    const dot = dialog.getByRole('button', { name: 'Heat map months slot ' + index });
    await dot.click();
    await expect(dot).toHaveAttribute('aria-current', 'true');
    await expect(captions.first()).toHaveText(['Jan 2026', 'May 2026', 'Sep 2026'][index - 1]);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
});

test('Home heat map resizes without losing the selected range and scrolls to Close', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Open work heat map' });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Work Heat Map' });
  const rect = (selector: string) => dialog.locator(selector).first().evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return [x, y, width, height].map(Math.round);
  });
  await expect.poll(() => rect('.heat-dismiss')).toEqual([1112, 68, 24, 24]);
  await expect.poll(() => rect('thead th')).toEqual([292, 210, 42, 32]);
  await expect.poll(() => rect('tbody td')).toEqual([292, 246, 42, 42]);
  await dialog.getByRole('button', { name: 'Previous four months' }).click();
  for (const [width, height] of [[1024,768], [769,800], [390,844], [320,560], [568,320]]) {
    await page.setViewportSize({ width, height });
    await expect(dialog.locator('caption').first()).toHaveText('May 2026');
    await expect.poll(() => dialog.evaluate(e => e.scrollWidth - e.clientWidth)).toBe(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
  await dialog.getByRole('button', { name: /^Close$/i }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(dialog.locator('caption').first()).toHaveText('Sep 2026');
  await dialog.getByRole('button', { name: 'Close work heat map' }).click();
  await expect(trigger).toBeFocused();
  await page.reload();
  await expect(trigger).toBeVisible();
  await expect(dialog).toHaveCount(0);
});

test('Home heat map keeps a failed local activity request distinct from empty months', async ({ page }) => {
  await page.route('**/api/bootstrap', route => route.abort());
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'TRY AGAIN' })).toBeVisible();
  await page.getByRole('button', { name: 'Open work heat map' }).click();
  const dialog = page.getByRole('dialog', { name: 'Work Heat Map' });
  await expect(dialog.getByRole('status')).toHaveText('Local activity is unavailable.');
  await expect(dialog.getByRole('button', { name: /Previous Year/i })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Previous four months' })).toBeDisabled();
  await expect(dialog.getByRole('button', { name: 'Heat map months slot 1' })).toBeDisabled();
  await expect(dialog.getByRole('table')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Open work heat map' })).toBeFocused();
});
