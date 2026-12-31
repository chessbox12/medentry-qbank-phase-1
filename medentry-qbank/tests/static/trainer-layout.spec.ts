import { expect, test } from '@playwright/test';

for (const [id, offset] of [['inference', 0], ['speed-reading', 10]] as const) {
  test(id + ' setup follows viewport height and reflows around tablet statistics', async ({ page }) => {
    await page.goto('/medentry-qbank-phase-1/ucat/skill-trainers/' + id + '-trainer');
    const start = page.getByRole('button', { name: 'START', exact: true });
    const stats = page.locator('.tr-page > .tr-stats > *');
    for (const [width, height, y, columns] of [
      [1440, 900, 611, 3], [1280, 720, 521, 3], [1280, 1000, 661, 3],
      [768, 870, 631, 2], [390, 844, 657, 1],
    ]) {
      await page.setViewportSize({ width, height });
      await expect.poll(() => stats.evaluateAll(els => new Set(els.map(el => el.getBoundingClientRect().x)).size)).toBe(columns);
      await expect.poll(() => start.evaluate(el => Math.round(el.getBoundingClientRect().y + scrollY))).toBe(y - offset);
      await expect(start).toBeInViewport({ ratio: 1 });
    }
    await page.setViewportSize({ width: 568, height: 320 });
    await start.scrollIntoViewIfNeeded();
    await expect(start).toBeInViewport({ ratio: 1 });
    await start.click();
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  });
}
