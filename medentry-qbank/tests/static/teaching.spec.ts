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
  await expect(home.getByLabel('Progress unavailable')).toHaveCount(2);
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
  await expect(page.getByRole('link', { name: 'Enrol' })).toHaveAttribute('href', 'https://masterucat.medentry.edu.au/profile/my-purchases');
  await page.getByRole('link', { name: 'UCAT Tutoring', exact: true }).click();
  await expect(page.locator('.teach-unlock')).toBeVisible();
  for (const path of ['/tutoring', '/teaching/simulated-exam', '/interviews', '/interviews/interview-curriculum',
    '/interviews/live-events', '/interviews/interview-tutoring']) {
    await page.goto(base + path);
    await expect(page.locator('.teach-page')).toBeVisible();
    await expect(page.locator('.teach-page a[href*="add-to-cart"]')).toHaveCount(0);
    for (const width of [390, 320, 1024, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    }
  }
});
