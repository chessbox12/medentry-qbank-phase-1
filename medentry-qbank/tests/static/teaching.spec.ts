import { test, expect } from '@playwright/test';

const base = '/medentry-qbank-phase-1';

test('Teaching and Interviews retain their routes, links and geometry after resizing and reload', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(base + '/interviews');
  const home = page.locator('.interview-destination-grid');
  const cards = home.getByRole('link');
  await expect(cards).toHaveCount(4);
  await expect(cards.first()).toHaveCSS('width', '444px');
  await expect(cards.first()).toHaveCSS('height', '210px');
  await expect(home.getByText('0 of 11 complete')).toBeVisible();
  await expect(cards.nth(1)).toHaveAttribute('href', base + '/interviews/interview-practice-bank');
  await cards.first().click();
  await expect(page.locator('.teach-modules a')).toHaveCount(11);
  await page.goBack();
  await cards.nth(2).click();
  const events = page.locator('.teach-events a');
  await expect(events).toHaveCount(6);
  await expect(events.first()).toHaveCSS('width', '280px');
  await events.nth(2).click();
  await expect(page).toHaveURL(base + '/interviews/interview-tutoring');
  await page.reload();
  await expect(page.locator('.teach-unlock')).toHaveCSS('width', '448px');
  await expect(page.locator('.teach-unlock')).toHaveCSS('height', '280px');
  await expect(page.locator('.interviews-nav-links a.active')).toHaveText('Interview Tutoring');
  await page.getByRole('button', { name: 'Live Teaching', exact: true }).click();
  await page.getByRole('link', { name: 'Simulated Exam', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Simulated UCAT Exam', level: 1 })).toBeVisible();
  await expect(page.locator('.teach-bookings h2')).toHaveCSS('height', '56px');
  await page.getByRole('button', { name: 'Plan a session' }).click();
  await page.getByLabel('Session date and time').fill('2030-06-01T09:30');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.locator('.admission-plan time')).toHaveAttribute('datetime', '2030-06-01T09:30');
  await page.getByRole('button', { name: 'Remove plan' }).click();
  await expect(page.locator('.admission-plan time')).toHaveCount(0);
  await page.getByRole('link', { name: 'UCAT Tutoring', exact: true }).click();
  await expect(page.locator('.teach-unlock')).toBeVisible();
  for (const path of ['/tutoring', '/teaching/simulated-exam', '/interviews', '/interviews/interview-curriculum',
    '/interviews/live-events', '/interviews/interview-tutoring']) {
    await page.goto(base + path);
    await expect(page.locator('.teach-page')).toBeVisible();
    await expect(page.locator('.teach-page a[href*="add-to-cart"], .teach-page a[href^="http"], .teach-page a[target="_blank"]')).toHaveCount(0);
    for (const width of [390, 320, 1024, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
  }
});

test('the phone Interviews catalogue preserves every measured destination and gap', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/interviews');
  const cards = page.locator('.interview-destination-grid').getByRole('link');
  await expect(cards).toHaveCount(4);
  await expect.poll(() => cards.evaluateAll(links => links.map(link => {
    const { x, y, width, height } = link.getBoundingClientRect();
    return [x, y, width, height].map(Math.round);
  }))).toEqual([[40, 152, 310, 258], [40, 434, 310, 238], [40, 696, 310, 230], [40, 950, 310, 190]]);
  await page.setViewportSize({ width: 320, height: 568 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await cards.last().click();
  await expect(page).toHaveURL(base + '/interviews/interview-tutoring');
});
