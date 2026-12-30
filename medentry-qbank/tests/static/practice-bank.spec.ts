import { expect, test } from '@playwright/test';

for (const [name, count] of [['Verbal Reasoning', 44], ['Decision Making', 35], ['Quantitative Reasoning', 36]] as const) {
  test(name + ' supports the full timed set through its last question and Review', async ({ page }) => {
    const base = '/medentry-qbank-phase-1';
    await page.goto(base + '/ucat/qbank/practice/subtest');
    await page.getByRole('button', { name: new RegExp(name) }).click();
    await page.getByRole('button', { name: 'All ' + name + ' Question Types' }).click();
    await page.getByRole('button', { name: new RegExp('— ' + count + ' Questions$') }).click();
    await page.getByRole('button', { name: 'START PRACTICE' }).click();
    await page.getByRole('button', { name: /Navigator/i }).click();
    await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question ' + count, exact: true }).click();
    await page.getByRole('button', { name: /Next/i }).click();
    await page.getByRole('button', { name: 'End Review' }).click();
    await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
    const marks = page.locator('.timing-chart a');
    await expect(marks).toHaveCount(count);
    await marks.last().click();
    await expect(page.locator('.review-questionbar strong')).toHaveText('Question ' + count);
    await page.reload();
    await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText(String(count));
    if (name === 'Quantitative Reasoning') await expect(page.locator('table').first()).toBeVisible();
  });
}
