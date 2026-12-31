import { expect, test } from '@playwright/test';

test('Inference to History keeps every QBank target in place from the first frame', async ({ page }) => {
  const base = '/medentry-qbank-phase-1/ucat';
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(base + '/skill-trainers/inference-trainer');
  const toggle = page.getByRole('button', { name: 'QBank', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const rows = await toggle.evaluate(async (button: HTMLButtonElement) => {
    const menu = document.getElementById(button.getAttribute('aria-controls')!)!;
    const sample = () => Array.from(menu.querySelectorAll('a'), link => {
      const r = link.getBoundingClientRect();
      return [link.textContent, r.y, r.height, document.elementFromPoint(r.x + 48, r.y + 24)?.closest('a') === link];
    });
    button.click();
    const frames = [];
    for (let n = 0; n < 4; n++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      frames.push(sample());
    }
    return frames;
  });
  for (const frame of rows) expect(frame).toEqual([
    ['Practice', 394, 48, true], ['Subtest Mocks', 442, 48, true],
    ['Full Mocks', 490, 48, true], ['History', 538, 48, true],
  ]);
  await toggle.click();
  await expect(page.getByRole('link', { name: 'History', exact: true })).toBeHidden();
  await toggle.press('Enter');
  await page.mouse.click(64, 562);
  await expect(page).toHaveURL(base + '/qbank/history');
  await expect(page.getByRole('heading', { name: 'QBank History' })).toBeVisible();
});

test('published header switches visible colours, persists theme and opens only local results', async ({ page }) => {
  const base = '/medentry-qbank-phase-1';
  await page.goto(base + '/ucat/qbank/practice/subtest');
  const account = page.getByRole('button', { name: 'Account menu' });
  const menu = page.getByRole('menu', { name: 'Account menu' });
  const header = page.locator('.topbar');
  await expect(header).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await account.click();
  await menu.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(header).toHaveCSS('background-color', 'rgb(32, 37, 46)');
  await expect(menu).toHaveCSS('background-color', 'rgb(32, 37, 46)');
  await expect(menu).toHaveCSS('color', 'rgb(242, 244, 248)');
  await page.reload();
  await expect(header).toHaveCSS('background-color', 'rgb(32, 37, 46)');
  await page.setViewportSize({ width: 390, height: 844 });
  await account.press('Enter');
  await expect(menu).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('button', { name: 'Light', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(header).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await page.keyboard.press('Escape');
  await expect(account).toBeFocused();
  const bell = page.getByRole('button', { name: 'Notifications' });
  await bell.click();
  const notices = page.getByRole('region', { name: 'Notifications' });
  await expect(notices).toContainText('No notifications yet.');
  await expect(notices.getByRole('link')).toHaveCount(0);
  await expect(notices.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(bell).toBeFocused();
});

test('a deleted attempt never masks a future reminder and Calendar reveals the chosen slot', async ({ page, context }) => {
  const base = '/medentry-qbank-phase-1/ucat';
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date(2030, 0, 1, 8, 0));
  await page.goto(base + '/learn');
  const other = await context.newPage();
  await other.goto(base + '/learn');
  await other.evaluate(() => localStorage.setItem('ucat.calendar.v1', JSON.stringify([
    { id: 'gone', date: '2030-01-18', time: '09:00', resource: 'attempt-removed' },
    { id: 'next', date: '2030-04-19', time: '13:00', resource: 'trainer-inference' },
  ])));
  await page.getByRole('button', { name: 'Notifications' }).click();
  const reminder = page.getByRole('link', { name: /Upcoming study session/ });
  await expect(reminder).toContainText('Inference Trainer · 2030-04-19 13:00');
  await other.evaluate(() => localStorage.setItem('ucat.calendar.v1', JSON.stringify([
    { id: 'next', date: '2030-05-21', time: '11:30', resource: 'trainer-inference' },
  ])));
  await expect(reminder).toContainText('2030-05-21 11:30');
  await reminder.click();
  await expect(page).toHaveURL(base + '/calendar');
  const slot = page.getByRole('button', { name: '11:30 Inference Trainer' });
  await expect(slot).toBeFocused();
  await expect(slot).toBeInViewport();
  await page.getByRole('button', { name: 'WEEK', exact: true }).click();
  await page.getByRole('button', { name: 'Previous week' }).click();
  await expect(slot).toHaveCount(0);
  await page.getByRole('button', { name: 'Notifications' }).click();
  await reminder.click();
  await expect(slot).toBeFocused();
  await expect(slot).toBeInViewport();
  await slot.click();
  await expect(page.getByRole('dialog').locator('input[type="date"]')).toHaveValue('2030-05-21');
  await page.getByRole('dialog').getByRole('link', { name: 'OPEN' }).click();
  await expect(page).toHaveURL(base + '/skill-trainers/inference-trainer');
});

test('hiding the bell indicator leaves unread results actionable after reload', async ({ page }) => {
  const base = '/medentry-qbank-phase-1';
  await page.goto(base + '/profile/settings');
  await page.getByRole('tab', { name: 'Notifications', exact: true }).click();
  await page.getByRole('switch', { name: 'Show unread result indicator' }).uncheck();
  await page.goto(base + '/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /All Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /— 4 Questions$/ }).click();
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await expect(page.locator('.exam-status')).toContainText('1 of 4');
  await page.keyboard.press('Alt+v');
  await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 4', exact: true }).click();
  await page.keyboard.press('Alt+n');
  await page.getByRole('button', { name: 'End Review' }).click();
  await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.locator('.timing-chart a')).toHaveCount(4);
  await page.reload();
  const bell = page.getByRole('button', { name: 'Notifications', exact: true });
  await bell.click();
  await expect(bell.locator('i')).toHaveCount(0);
  await expect(page.locator('#header-notices [data-unread=true]')).toHaveCount(1);
  const mark = page.getByRole('button', { name: 'Mark all as read' });
  await mark.click();
  await expect(mark).toBeDisabled();
  await page.reload();
  await bell.click();
  await expect(page.locator('#header-notices [data-unread=false]')).toHaveCount(1);
  await expect(mark).toBeDisabled();
});
