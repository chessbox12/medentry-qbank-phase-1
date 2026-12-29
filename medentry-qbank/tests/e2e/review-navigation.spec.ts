import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page, request }) => {
  const base = 'http://127.0.0.1:4173/api';
  expect((await request.post(base + '/test/reset')).ok()).toBeTruthy();
  const response = await request.post(base + '/attempts', {
    data: { activityType: 'practice', section: 'VR', mode: 'untimed', questionCount: 8 },
  });
  expect(response.ok()).toBeTruthy();
  const { id } = await response.json();
  expect((await request.post(base + '/attempts/' + id + '/submit')).ok()).toBeTruthy();
  await page.goto('/review/' + id + '/5');
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 5');
});

async function openTour(page: Page) {
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await page.getByRole('button', { name: 'Page Tour' }).click();
  const dialog = page.getByRole('dialog', { name: 'Page Tour' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('Review tour follows nine desktop targets without changing the saved question', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const url = page.url();
  const dialog = await openTour(page);
  const selectors = [
    '.review-controls .toggle-control', '.review-controls [aria-haspopup="listbox"]',
    '.review-questionbar [aria-label="Open calculator"]', '[aria-label="Bookmark question"]',
    '[aria-controls="review-notes-panel"]', '.report-button', '[aria-label="Enter fullscreen"]',
    '.review-divider-track', '.review-pagination',
  ];
  for (const selector of selectors) {
    const target = await page.locator(selector).boundingBox();
    expect(target).toBeTruthy();
    await expect.poll(async () => {
      const mark = await dialog.locator('.tour-window').boundingBox();
      if (!mark || !target) return false;
      return Math.abs(mark.x - target.x + 4) < 1 && Math.abs(mark.y - target.y + 4) < 1
        && Math.abs(mark.width - target.width - 8) < 1 && Math.abs(mark.height - target.height - 8) < 1;
    }).toBe(true);
    await page.keyboard.press('Alt+n');
    await expect(page).toHaveURL(url);
    await dialog.getByRole('button', { name: selector === '.review-pagination' ? 'GOT IT' : 'NEXT' }).click();
  }
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Help', exact: true })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Bookmark question' })).toHaveAttribute('aria-pressed', 'false');
  await openTour(page);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(url);
});

test('Results keeps grouped targets stationary across the 768 to 769 breakpoint', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('link', { name: 'Back to results' }).click();
  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  const question = page.locator('.unit-questions a').nth(6);
  await expect(question).toHaveText('7');
  for (const width of [769, 1280]) {
    await page.setViewportSize({ width: 390, height: 844 });
    await question.scrollIntoViewIfNeeded();
    await page.setViewportSize({ width, height: 720 });
    const sampled = await question.evaluate(async link => {
      const shell = link.closest('.app-shell')!;
      const positions = [];
      for (let i = 0; i < 6; i++) {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        positions.push([link.getBoundingClientRect().x, shell.querySelector('.shell-workspace')!.getBoundingClientRect().x]);
      }
      return positions;
    });
    expect(new Set(sampled.map(([x]) => x)).size).toBe(1);
    expect(new Set(sampled.map(([, x]) => x))).toEqual(new Set([256]));
    await question.click();
    await expect(page.locator('.review-questionbar strong')).toHaveText('Question 7');
    await page.goBack();
    await expect(question).toBeFocused();
  }
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  const workspace = page.locator('.shell-workspace');
  await expect.poll(() => workspace.evaluate(e => e.getBoundingClientRect().x)).toBe(48);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Mobile QBank navigation' }).getByRole('link', { name: 'Practice' })).toBeVisible();
  await expect(page.locator('.app-shell')).toHaveCSS('--side', '48px');
  await page.setViewportSize({ width: 1280, height: 720 });
  const offsets = await workspace.evaluate(async el => {
    const points = [el.getBoundingClientRect().x];
    for (let i = 0; i < 6; i++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      points.push(el.getBoundingClientRect().x);
    }
    return points;
  });
  expect(new Set(offsets)).toEqual(new Set([48]));
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await question.click();
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 7');
});

test('Review tour brings the last step into view across short landscape rotations', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 320 });
  const dialog = await openTour(page);
  for (let step = 0; step < 7; step++) {
    await dialog.getByRole('button', { name: 'NEXT', exact: true }).click();
  }
  for (const [width, height] of [[667, 320], [568, 320], [390, 844], [768, 320], [769, 320]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => page.evaluate(() => {
      const rect = (s: string) => document.querySelector(s)!.getBoundingClientRect();
      const target = rect('.review-pagination');
      const mask = rect('.tour-window');
      const card = rect('.tour-card');
      return mask.top >= rect('.review-topbar').bottom && mask.top <= target.top && mask.bottom >= target.bottom
        && mask.bottom <= innerHeight && target.top >= 56 && card.bottom <= mask.top && card.top >= 0;
    })).toBe(true);
    await expect(dialog.getByRole('button', { name: 'GOT IT' })).toBeInViewport();
  }
  await dialog.getByRole('button', { name: 'GOT IT' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 5');
});

test('Review phone menu handles focus, resize and navigation without consuming review shortcuts', async ({ page }) => {
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    const trigger = page.getByRole('button', { name: 'Open QBank navigation' });
    await expect(page.locator('.review-topbar .brand-mark')).toBeVisible();
    await expect(page.locator('.review-topbar .local-user')).toBeHidden();
    await trigger.click();
    const menu = page.getByRole('navigation', { name: 'Mobile QBank navigation' });
    await expect(menu.getByRole('link', { name: 'Home' })).toBeFocused();
    for (const name of ['Practice', 'Subtest Mocks', 'Full Mocks', 'History']) {
      await expect(menu.getByRole('link', { name, exact: true })).toBeVisible();
    }
    await expect(page.locator('.review-main')).toHaveAttribute('inert', '');
    await page.keyboard.press('Alt+n');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(page.locator('.review-main')).not.toHaveAttribute('inert', '');
    await expect(page.locator('.review-questionbar strong')).toHaveText('Question 5');
    await trigger.click();
    await page.setViewportSize({ width: 769, height: 844 });
    await expect(menu).toHaveCount(0);
    await expect(page.locator('.review-main')).not.toHaveAttribute('inert', '');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const tour = await openTour(page);
  await expect(tour.locator('.tour-window')).toBeVisible();
  await tour.getByRole('button', { name: /explore on my own/i }).click();
  await expect(tour).toBeHidden();
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await page.getByRole('navigation', { name: 'Mobile QBank navigation' }).getByRole('link', { name: 'History' }).click();
  await expect(page).toHaveURL(/\/ucat\/qbank\/history$/);
  await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
});
