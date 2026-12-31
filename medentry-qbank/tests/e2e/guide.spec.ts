import { expect, test } from '@playwright/test';

const path = '/ucat/learn/using-the-practice-section/';

test('Full Mocks help keeps lesson navigation local and never loads account content', async ({ page }) => {
  const requests: string[] = [];
  await page.route('https://masterucat.medentry.edu.au/**', route => {
    requests.push(route.request().method());
    return route.abort();
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/full-exam-mocks');
  await page.getByRole('link', { name: 'How to use mocks' }).click();
  const tabs = page.getByRole('tablist', { name: 'Using the Practice Section' });
  await expect.poll(() => tabs.boundingBox()).toEqual({ x: 288, y: 204, width: 239, height: 496 });
  const lessons = tabs.getByRole('tab');
  await expect(lessons).toHaveCount(8);
  await expect.poll(() => lessons.nth(3).boundingBox()).toEqual({ x: 288, y: 520, width: 239, height: 92 });
  const reading = page.getByRole('tabpanel');
  for (let i = 0; i < 8; i++) {
    await lessons.nth(i).click();
    await expect(page).toHaveURL(path + (i + 1));
    await expect(lessons.nth(i)).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.locator('[tabindex="0"]')).toHaveCount(1);
    await expect(reading.locator('a[target="_blank"]')).toHaveCount(0);
    await expect(reading.getByRole('link', { name: 'My Library' })).toHaveAttribute('href', '/library/bookmarks?type=guide');
    await expect(reading.locator('p').first()).not.toBeEmpty();
    await expect(reading.locator('details p')).toBeHidden();
    await reading.locator('summary').click();
    await expect(reading.locator('details p')).toBeVisible();
    await expect(page.locator('video, iframe')).toHaveCount(0);
  }
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Summary' })).toBeVisible();
  await expect(lessons.last()).toBeInViewport({ ratio: 0.99 });
  await lessons.last().press('ArrowRight');
  await expect(lessons.first()).toBeFocused();
  await expect(lessons.last()).toHaveAttribute('aria-selected', 'true');
  await expect(page).toHaveURL(path + '8');
  await lessons.first().press('End');
  await expect(lessons.last()).toBeFocused();
  await lessons.last().press('Home');
  await lessons.first().press('Enter');
  await expect(page).toHaveURL(path + '1');
  await page.goBack();
  await expect(page).toHaveURL(path + '8');
  await expect(lessons.last()).toHaveAttribute('aria-selected', 'true');
  await expect(lessons.last()).toBeInViewport({ ratio: 0.99 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(tabs).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(lessons.last()).toBeInViewport({ ratio: 0.99 });
  await page.getByRole('link', { name: /Module 1: Introduction/ }).click();
  await expect(page).toHaveURL('/ucat/learn/module/57');
  await expect(page.locator('.module-topics a')).toHaveCount(15);
  await expect(page.locator('.module-topics a[href^="/ucat/learn/"]')).toHaveCount(15);
  expect(requests).toEqual([]);
});

test('mobile navigation resets scrolled catalogues and the guide retains its lesson through resizing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/full-exam-mocks');
  const guide = page.getByRole('link', { name: 'How to use mocks' });
  await guide.press('End');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await expect(page).toHaveURL('/ucat/qbank/practice/subtest');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toEqual(0);
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
  await guide.click();
  await expect.poll(() => page.locator('.lesson-access').boundingBox()).toMatchObject({ x: 40, y: 198, width: 298 });
  const index = page.getByRole('button', { name: 'Open lesson index' });
  await expect.poll(() => index.boundingBox()).toEqual({ x: 0, y: 780, width: 48, height: 48 });
  await index.click();
  await expect.poll(() => page.getByRole('button', { name: 'Close lesson index' }).boundingBox()).toMatchObject({ x: 232, y: 780 });
  const full = page.getByRole('tab', { name: /How to use full mocks/ });
  await expect.poll(() => full.boundingBox()).toEqual({ x: 0, y: 400, width: 256, height: 92 });
  await full.click();
  await expect(page).toHaveURL(path + '4');
  await expect(index).toBeFocused();
  await index.press('Enter');
  await expect(full).toBeFocused();
  const close = page.getByRole('button', { name: 'Close lesson index' });
  for (const key of ['Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    await expect(close).toBeFocused();
    await page.keyboard.press(key);
    await expect(full).toBeFocused();
  }
  await full.press('Escape');
  await expect(index).toBeFocused();
  await index.click();
  await page.getByRole('tab', { name: /Learning objectives/ }).click();
  for (const width of [320, 600, 768, 769, 1024, 1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page).toHaveURL(path + '1');
    await expect(page.getByRole('heading', { name: 'Learning objectives' })).toBeVisible();
    await expect(page.locator('.lesson-tabs')).toHaveCSS('display', width <= 768 ? 'none' : 'flex');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  }
});
