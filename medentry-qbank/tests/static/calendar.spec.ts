import { expect, test } from '@playwright/test';

const base = '/medentry-qbank-phase-1/ucat';

test('Calendar, study clock and notifications use the chosen timezone across midnight', async ({ page }) => {
  // Let React settle the lazy Settings route before pausing the test clock.
  await page.clock.install({ time: new Date('2026-12-31T12:57:00Z') });
  await page.goto('/medentry-qbank-phase-1/profile/settings');
  await page.getByRole('tab', { name: 'Online Platform Options' }).click();
  const zone = page.getByRole('combobox', { name: 'Timezone' });
  await zone.selectOption('Australia/Melbourne');
  await page.clock.pauseAt(new Date('2026-12-31T12:58:59Z'));
  const clock = page.getByText(/Study clock/);
  await expect(clock).toContainText('11:58');
  await page.clock.runFor(1000);
  await expect(clock).toContainText('11:59');
  await page.clock.resume();
  await page.evaluate(() => localStorage.setItem('ucat.calendar.v1', JSON.stringify([
    { id: 'past', resource: 'trainer-arithmetic', date: '2026-12-31', time: '23:30' },
    { id: 'removed', resource: 'attempt-gone', date: '2027-01-01', time: '00:00' },
    { id: 'next', resource: 'trainer-inference', date: '2027-01-01', time: '00:00' },
    { id: 'later', resource: 'trainer-syllogisms', date: '2027-01-01', time: '00:30' },
  ])));
  await page.goto(base + '/calendar');
  const heading = page.locator('.calendar-month-navigation h2');
  const today = page.locator('.calendar-grid [aria-current="date"]');
  await expect(heading).toHaveText('December 2026');
  await expect(today).toHaveText('31');
  await page.getByRole('button', { name: 'Notifications' }).click();
  const next = page.getByRole('link', { name: /Upcoming study session/ });
  await expect(next).toContainText('Inference Trainer');
  await page.clock.pauseAt(new Date('2026-12-31T12:59:59Z'));
  await page.clock.runFor(1000);
  await expect(heading).toHaveText('January 2027');
  await expect(today).toHaveText('1');
  await expect(next).toContainText('Inference Trainer');
  await page.clock.fastForward(60_000);
  await expect(next).toContainText('Syllogisms Trainer');
  await page.clock.resume();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '00:30 Syllogisms Trainer', exact: true }).click();
  const appointment = page.getByRole('dialog', { name: 'Study session', exact: true });
  await expect(appointment).toContainText('Times use Australia/Melbourne.');
  await expect(appointment.getByRole('combobox', { name: 'Time', exact: true })).toHaveValue('00:30');
});

test('Plan, reopen, move, launch and remove a browser-only session on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/calendar');
  await page.getByRole('button', { name: 'Resources', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Search resources' }).fill('infe');
  await page.getByRole('button', { name: 'Plan Inference Trainer' }).click();
  const dialog = page.getByRole('dialog');
  const save = dialog.getByRole('button', { name: 'SAVE' });
  await expect(dialog).toContainText('Saved in this browser only. Times use your local clock.');
  await dialog.getByRole('combobox', { name: 'Time', exact: true }).selectOption('09:30');
  await save.click();
  const event = page.getByRole('button', { name: '09:30 Inference Trainer' });
  await expect(event).toBeFocused();
  await page.reload();
  await expect(event).toHaveCount(1);
  await page.getByRole('button', { name: 'WEEK', exact: true }).click();
  await expect(page.locator('tr[data-time="09:30"]').getByRole('button')).toHaveText('09:30 Inference Trainer');
  await event.click();
  await dialog.getByRole('combobox', { name: 'Time', exact: true }).selectOption('13:00');
  await save.click();
  await expect(event).toHaveCount(0);
  const moved = page.getByRole('button', { name: '13:00 Inference Trainer' });
  await expect(moved).toBeFocused();
  await moved.click();
  await dialog.getByRole('link', { name: 'OPEN' }).click();
  await expect(page).toHaveURL(base + '/skill-trainers/inference-trainer');
  await page.goBack();
  await moved.click();
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await page.reload();
  await expect(page.locator('.calendar-grid')).toBeVisible();
  await expect(moved).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('A dragged calendar resource needs confirmation and a stale tab cannot erase another edit', async ({ page, context }) => {
  await page.goto(base + '/calendar');
  const plan = page.getByRole('button', { name: 'Plan Arithmetic Trainer' });
  const day = page.locator('.calendar-grid td').filter({ has: page.locator('[aria-current="date"]') });
  await plan.dragTo(day);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(day.getByRole('button')).toHaveCount(0);
  await plan.click();
  await dialog.getByRole('button', { name: 'SAVE' }).click();
  await day.getByRole('button').click();
  const other = await context.newPage();
  await other.goto(base + '/calendar');
  await other.getByRole('button', { name: '09:00 Arithmetic Trainer' }).click();
  await other.getByRole('combobox', { name: 'Time', exact: true }).selectOption('10:30');
  await other.getByRole('button', { name: 'SAVE' }).click();
  await expect(day.locator('.study-slot')).toHaveText('10:30 Arithmetic Trainer');
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(dialog.getByRole('alert')).toContainText('another tab');
  await page.keyboard.press('Escape');
  await expect(day.getByRole('button')).toHaveText('10:30 Arithmetic Trainer');
});

test('A Calendar mock link reveals the specific rehearsal without starting a sitting', async ({ page }) => {
  await page.goto(base + '/calendar');
  await page.getByRole('searchbox', { name: 'Search resources' }).fill('SJT');
  await page.getByRole('link', { name: /SJT Subtest Mock/ }).click();
  await expect(page).toHaveURL(base + '/qbank/subtest-mocks/4#mock-phase1-sjt-mock');
  const rehearsal = page.locator('.mock-row.rehearsal');
  await expect(rehearsal).toBeFocused();
  await expect(rehearsal).toBeInViewport();
  await expect(rehearsal.getByRole('button', { name: 'ATTEMPT' })).toBeEnabled();
});
