import { expect, test } from '@playwright/test';
import { startRound } from '../../src/trainers/catalogue.js';
import { emptyStore, storeKey, type TrainerStore } from '../../src/trainers/progress.js';

const root = '/ucat/skill-trainers';

for (const action of ['change settings', 'discard the first draft'] as const) {
  test(`Trainer protects a failed save with no draft or history after trying to ${action}`, async ({ page }) => {
    const key = storeKey('arithmetic');
    const control = (name: string) => page.getByRole('button', { name, exact: true });
    await page.goto(root + '/arithmetic-trainer');
    if (action === 'discard the first draft') {
      await control('START').click();
      await control('Restart').click();
    } else await control('Level and timing').click();

    await page.evaluate(key => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (name, value) {
        if (name === key && sessionStorage.getItem('blockSave')) throw new DOMException('Quota', 'QuotaExceededError');
        original.call(this, name, value);
      };
      sessionStorage.setItem('blockSave', '1');
    }, key);
    if (action === 'discard the first draft') {
      await control('Discard and return to setup').click();
    } else {
      await page.getByRole('combobox', { name: 'Time allowance' }).selectOption('2');
      await control('Close dialog').click();
    }
    await expect(control('Try saving again')).toBeVisible();
    await page.locator('.tr-crumb a').click();
    const warning = page.getByRole('dialog', { name: 'Progress could not be saved' });
    await expect(warning).toBeVisible();
    await page.evaluate(() => sessionStorage.removeItem('blockSave'));
    await warning.getByRole('link', { name: 'Retry save and exit' }).click();
    await expect(page).toHaveURL(root);
    const saved: TrainerStore = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key);
    expect(saved.draft).toBeUndefined();
    expect(saved.history).toEqual([]);
    expect(saved.pace).toBe(action === 'change settings' ? 2 : 1);
  });
}

test('Held Enter advances Graph Table once and a fresh keypress resets the next step within one timer tick', async ({ page }) => {
  const key = storeKey('graph-table');
  const settings = { ...emptyStore(), level: 7 };
  const draft = startRound('graph-table', settings, 27, 1000);
  const start = new Date('2026-01-10T12:00:00Z');
  await page.clock.install({ time: start });
  await page.addInitScript(({ key, state }) => localStorage.setItem(key, JSON.stringify(state)), { key, state: { ...settings, draft } });
  await page.goto(root + '/graph-table-trainer');
  // Allow the lazy trainer route to commit before freezing React's timers.
  // The saved draft is paused until RESUME, so no practice time is charged.
  const resume = page.getByRole('button', { name: 'RESUME' });
  await expect(resume).toBeVisible();
  await page.clock.pauseAt(new Date(start.getTime() + 60_000));
  await resume.press('Enter');
  const skip = page.getByRole('button', { name: 'Skip', exact: true });
  await skip.focus();
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!).draft, key);
  await page.clock.runFor(35);
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  expect(await saved()).toMatchObject({ elapsedMs: 35, data: { index: '1', stepStart: '35' } });
  await page.clock.runFor(45);
  await skip.press('Enter');
  expect(await saved()).toMatchObject({ elapsedMs: 80, data: { index: '2', stepStart: '80' } });
});
