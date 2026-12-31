import { expect, test } from '@playwright/test';

const base = '/medentry-qbank-phase-1';

test('Community saves local discussions, replies and likes and honours Back and Escape', async ({ page }) => {
  const writes: string[] = [];
  page.on('request', request => {
    if (!['GET', 'HEAD'].includes(request.method())) writes.push(request.method());
  });
  await page.goto(base + '/community');
  const board = page.locator('.local-community');
  const dialog = page.getByRole('dialog');
  await expect(board.locator('.community-discussion')).toHaveCount(4);
  await board.getByRole('button', { name: 'View all' }).click();
  await expect(board.locator('.community-discussion')).toHaveCount(6);
  await board.getByRole('searchbox').fill('nonexistent');
  await board.getByRole('button', { name: 'Show all' }).click();
  await board.getByRole('button', { name: 'CREATE DISCUSSION' }).click();
  await dialog.getByLabel('Title', { exact: true }).fill('Review strategy');
  await expect(dialog.getByRole('button', { name: 'Save discussion' })).toBeDisabled();
  await dialog.getByLabel('Discussion', { exact: true }).fill('Compare two approaches.');
  await dialog.getByRole('button', { name: 'Save discussion' }).click();
  await expect(dialog).toHaveCount(0);
  await board.getByRole('button', { name: 'Review strategy' }).click();
  await dialog.getByRole('button', { name: 'Like', exact: true }).click();
  await dialog.getByLabel('Your reply').fill('Use a table first.');
  await dialog.getByRole('button', { name: 'Add reply' }).click();
  await expect(dialog.getByText('Use a table first.')).toBeVisible();
  await page.reload();
  await expect(dialog.getByRole('button', { name: 'Like', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(dialog.getByText('Use a table first.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  for (const name of ['Liked', 'Replied to', 'My discussions']) {
    await board.getByRole('button', { name, exact: true }).click();
    await expect(board.locator('.community-discussion')).toHaveCount(1);
  }
  await board.getByRole('button', { name: '1 reply' }).click();
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await page.goto(base + '/library/discussions');
  await page.getByRole('link', { name: /My discussions.*Review strategy/ }).click();
  await expect(dialog.getByText('Use a table first.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close discussion' }).click();
  await expect(page).toHaveURL(base + '/community');
  await page.setViewportSize({ width: 320, height: 700 });
  await board.getByRole('button', { name: 'Review strategy' }).click();
  await dialog.getByRole('button', { name: 'Delete', exact: true }).first().click();
  await dialog.getByRole('button', { name: 'Delete discussion and replies' }).click();
  await expect(board.getByText('Review strategy')).toHaveCount(0);
  await board.getByRole('button', { name: 'View more' }).click();
  await board.getByText('Read more', { exact: true }).click();
  await expect(board.locator('details')).toHaveAttribute('open', '');
  expect(writes).toEqual([]);
});

test('Private study sessions appear on Calendar, can be edited and removed, and retain local guide progress', async ({ page }) => {
  await page.goto(base + '/teaching/classes/bookings');
  const area = page.locator('.local-teaching');
  const dialog = page.getByRole('dialog');
  await area.getByRole('button', { name: 'Learn More' }).first().click();
  await area.getByRole('link', { name: 'Open study guide' }).click();
  const check = area.getByRole('checkbox').first();
  await check.check();
  await page.reload();
  await expect(check).toBeChecked();
  const downloaded = page.waitForEvent('download');
  await area.getByRole('link', { name: 'Download notes' }).click();
  expect((await downloaded).suggestedFilename()).toBe('study-guide-weekly.txt');
  await area.getByRole('link', { name: 'Bookings', exact: true }).click();
  const enrol = area.getByRole('button', { name: 'ENROL', exact: true }).first();
  await enrol.click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(area.locator('.local-session')).toHaveCount(1);
  await enrol.click();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('alert')).toContainText('already planned');
  await page.keyboard.press('Escape');
  await area.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByLabel('Time').selectOption('13:30');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await area.getByRole('link', { name: 'Calendar', exact: true }).click();
  await expect(page.locator('.study-slot').filter({ hasText: '13:30 Weekly UCAT Preparation Classes' })).toHaveCount(1);
  await page.goBack();
  await area.getByRole('button', { name: 'Edit' }).click();
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(area.locator('.local-session')).toHaveCount(0);
  await page.goto(base + '/teaching/workshop/bookings');
  await page.setViewportSize({ width: 320, height: 720 });
  await area.getByRole('button', { name: 'ENROL' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await area.getByRole('link', { name: 'Workshop Resources' }).click();
  await expect(area.getByRole('checkbox')).toHaveCount(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('Unreadable private data stays untouched', async ({ page }) => {
  await page.goto(base + '/community');
  await page.evaluate(() => {
    localStorage.setItem('ucat.calendar.v1', '{');
    localStorage.setItem('ucat.community.v1', '{');
  });
  await page.reload();
  await expect(page.locator('.local-community [role="alert"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'CREATE DISCUSSION' })).toBeDisabled();
  await page.goto(base + '/teaching/workshop/bookings');
  await expect(page.getByRole('button', { name: 'ENROL' })).toBeDisabled();
  expect(await page.evaluate(() => ['ucat.calendar.v1', 'ucat.community.v1'].map(k => localStorage.getItem(k)))).toEqual(['{', '{']);
});
