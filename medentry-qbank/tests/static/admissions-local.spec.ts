import { test, expect } from '@playwright/test';

const base = '/medentry-qbank-phase-1';
const admissions = base + '/university-admission/';

test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:|localhost:)/, route => route.abort());
});

test('interview setup, timing choices, response review and local session history', async ({ page }) => {
  await page.goto(base + '/interviews/interview-practice-bank');
  const panel = page.locator('.admission-study');
  const button = (name: string) => panel.getByRole('button', { name, exact: true });
  await button('You choose').click();
  await expect(panel.getByRole('checkbox')).toHaveCount(6);
  await expect(button('Next')).toBeDisabled();
  await panel.getByLabel('Motivation').check();
  await panel.getByLabel('Personal qualities').check();
  await panel.getByLabel('Motivation').uncheck();
  await expect(panel.getByLabel('Personal qualities')).toBeChecked();
  await button('Next').click();
  await expect(panel.getByRole('status')).toHaveText('3 stations · 30 minutes total');
  await panel.getByRole('radio', { name: '1', exact: true }).check();
  await button('Next').click();
  await panel.getByRole('radio', { name: 'None' }).check();
  await panel.getByRole('radio', { name: '5 minutes' }).check();
  await expect(panel.getByRole('status')).toHaveText('1 station · 5 minutes total');
  await button('Next').click();
  await expect(panel.getByLabel('Hide prompt while answering')).toBeDisabled();
  await panel.getByLabel('Strict timing').uncheck();
  await button('Next').click();
  await expect(panel.getByText(/Overtime allowed/)).toBeVisible();
  await button('Start practice').click();
  await expect(panel.getByRole('timer')).toBeVisible();
  await panel.getByLabel('Response notes').fill('A practice answer.');
  await button('Finish practice').click();
  await expect(panel.getByText('A practice answer.')).toBeVisible();
  await button('Analytics').click();
  await expect(panel.getByText(/Average answer time/)).toHaveCount(1);
  await page.reload();
  await button('My Sessions').click();
  await button('Review').click();
  await expect(panel.getByText('A practice answer.')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 720 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test('interview modules and event destinations support completion and study planning', async ({ page }) => {
  await page.goto(base + '/interviews/interview-curriculum');
  const lessons = page.locator('.teach-modules a');
  await expect(lessons).toHaveCount(11);
  await lessons.nth(1).click();
  await page.getByRole('button', { name: 'Mark complete' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Mark incomplete' })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.admission-actions').getByRole('link', { name: 'Next' }).click();
  await expect(page).toHaveURL(base + '/ucat/interviews/module/82');
  await page.goto(base + '/interviews/live-events');
  await page.locator('.teach-events a').first().click();
  await page.getByRole('button', { name: 'Plan a session' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.admission-plan time')).toHaveCount(0);
});

test('admissions filters, shortlist, reflections and experience journal stay local', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(admissions + 'new-guide');
  const panel = page.locator('.teach-page');
  await panel.getByRole('searchbox').fill('Melbourne');
  await panel.getByLabel('All Courses').selectOption('Dentistry');
  await panel.getByLabel('All States').selectOption('VIC');
  await panel.getByLabel('All Entries').selectOption('Graduate');
  const results = panel.locator('.admission-school');
  await expect(results).toHaveCount(1);
  await results.getByRole('checkbox').check();
  await page.reload();
  await panel.getByLabel('Show Selected').check();
  await expect(results).toHaveCount(1);
  await expect(results).toContainText('DDS');
  await panel.getByRole('button', { name: 'Reset filters' }).click();
  await expect(results).toHaveCount(7);
  await page.goto(admissions + 'work-experience');
  await panel.getByRole('button', { name: 'Virtual work experience' }).click();
  await panel.getByLabel('Your reflection').fill('Ask how the team communicates.');
  await panel.getByRole('button', { name: 'Save reflections' }).click();
  await page.reload();
  await panel.getByRole('button', { name: 'Virtual work experience' }).click();
  await expect(panel.getByLabel('Your reflection')).toHaveValue('Ask how the team communicates.');
  await page.goto(admissions + 'extra-experiences');
  const button = (name: string) => panel.getByRole('button', { name, exact: true });
  await button('Add experience').click();
  await button('ADD ONE MORE').click();
  await expect(panel.getByLabel('Description')).toHaveCount(2);
  await button('CANCEL').click();
  await button('Add experience').click();
  await panel.getByLabel('Description').fill('Volunteer training');
  await panel.locator('input[type=file]').setInputFiles({name:'invalid.txt', mimeType:'text/plain', buffer:Buffer.from('test')});
  await expect(panel.getByRole('alert')).toContainText('JPG or PNG');
  await button('CREATE').click();
  // The textarea also contains the draft while the transaction is pending.
  // Only the saved article confirms it is safe to reload.
  await expect(panel.getByRole('article').getByText('Volunteer training')).toBeVisible();
  await page.reload();
  await expect(panel.getByRole('article').getByText('Volunteer training')).toBeVisible();
  await button('Edit').click();
  await panel.getByLabel('Description').fill('Training was helpful');
  await button('SAVE').click();
  await expect(panel.getByText('Training was helpful')).toBeVisible();
  await button('Delete').click();
  await button('Confirm delete').click();
  await expect(panel.getByText('No experiences saved yet.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});
