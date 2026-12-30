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
