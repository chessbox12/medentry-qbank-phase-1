import { expect, test } from '@playwright/test';
import { trainerIds } from '../../src/trainers/model.js';

const root = '/medentry-qbank-phase-1/ucat/skill-trainers';

for (const id of trainerIds) {
  test('Published trainer starts and resumes after a direct reload: ' + id, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(root);
    const cards = page.locator('.skill-trainer-card');
    await expect(cards).toHaveCount(8);
    const route = root + '/' + id + '-trainer';
    const card = page.locator('.skill-trainer-card[href="' + route + '"]');
    const icon = await card.locator('.sidebar-catalogue-icon').boundingBox();
    const title = await card.locator('h2').boundingBox();
    expect(icon!.x + icon!.width).toBeLessThan(title!.x);
    await card.click();
    await expect(page).toHaveURL(route);
    const stats = page.locator('.tr-page > .tr-stats > *');
    await expect(stats).toHaveCount(3);
    const boxes = await stats.evaluateAll(nodes => nodes.map(node => {
      const { x, width, height } = node.getBoundingClientRect();
      return [x, width, height];
    }));
    expect(boxes).toEqual(Array(3).fill([40, 310, 78]));
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Level and timing').hover();
    const guide = page.getByRole('tooltip');
    await expect(guide).toBeVisible();
    const hint = await guide.boundingBox();
    const start = await button('START').boundingBox();
    expect(hint!.y + hint!.height).toBeLessThan(start!.y);
    await button('START').click();
    await button('Pause').click();
    await expect(button('RESUME')).toBeVisible();
    await page.reload();
    await button('RESUME').click();
    await expect(button('Pause')).toBeVisible();
    await expect(page.locator('.tr-board:not(.tr-preview)')).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole('link', { name: 'Exit and save' }).click();
    await expect(page).toHaveURL(root);
    await expect(card).toContainText('Resume');
  });
}
