import { test, expect } from '@playwright/test';
import { trainerIds } from '../../src/trainers/model.js';

const root = '/ucat/skill-trainers';
for (const id of trainerIds) {
  test('Trainer lifecycle with reload, pause, restart and exit: ' + id, async ({ page }) => {
    await page.clock.install();
    await page.goto(root);
    const card = page.locator('.skill-trainer-card[href$="/' + id + '-trainer"]');
    const control = (name: string) => page.getByRole('button', { name, exact: true });
    await card.click();
    await control('Instructions').click();
    await expect(page.locator('#tr-instructions')).toBeVisible();
    await control('Tips and Tricks').click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await control('Progress').click();
    await expect(page.getByRole('dialog')).toContainText('Complete a round');
    await control('Close dialog').click();
    await control('Rank').click();
    await expect(page.getByRole('dialog')).toContainText('Beginner');
    await control('Close dialog').click();
    await control('Level and timing').click();
    await page.getByRole('combobox', { name: 'Level' }).selectOption({ label: '7' });
    await page.getByRole('combobox', { name: 'Time allowance' }).selectOption({ label: 'Double time' });
    await control('Close dialog').click();
    await control('START').click();
    await page.clock.fastForward(3500);
    const timer = page.getByRole('timer');
    const before = await timer.count() ? await timer.getAttribute('aria-label') : null;
    await control('Pause').click();
    await page.clock.fastForward(15000);
    await page.reload();
    await expect(control('RESUME')).toBeVisible();
    await control('RESUME').click();
    if (before) await expect(timer).toHaveAttribute('aria-label', before);
    for (const width of [1440, 1024, 768, 390, 320, 1280]) {
      await page.setViewportSize({ width, height: 780 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(control('Pause')).toBeVisible();
    }
    await page.getByRole('link', { name: 'Exit and save' }).click();
    await expect(card).toContainText('Resume');
    await card.click();
    await control('Restart').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Restart', exact: true }).click();
    await expect(control('Pause')).toBeVisible();
    await control('Restart').click();
    await control('Discard and return to setup').click();
    await expect(control('START')).toBeVisible();
    await page.reload();
    await expect(control('Level and timing')).toContainText('7');
    await control('Level and timing').click();
    await expect(page.getByRole('combobox', { name: 'Time allowance' })).toHaveValue('2');
    await control('Close dialog').click();
    await page.getByRole('main').getByRole('link', { name: 'Skill Trainers', exact: true }).click();
    await expect(page.locator('.skill-trainer-card')).toHaveCount(8);
    await expect(card).not.toContainText('Resume');
  });
}

for (const id of ['syllogisms', 'venn-diagram']) {
  test('Decision Making review, skipped question and answer changes: ' + id, async ({ page }) => {
    await page.goto(root + '/' + id + '-trainer');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('START').click();
    if (id === 'venn-diagram') {
      await button('Calculator').click();
      await expect(page.getByRole('dialog', { name: 'Calculator' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    await expect(button('NEXT')).toBeDisabled();
    await button('Skip').click();
    const options = page.getByRole('radio');
    for (const action of ['NEXT', 'FINISH']) {
      await expect(options).toHaveCount(id === 'syllogisms' ? 2 : 5);
      await options.first().check();
      await options.last().check();
      await expect(options.first()).not.toBeChecked();
      await button(action).click();
    }
    await expect(page.locator('.tr-solution')).toHaveCount(3);
    await expect(page.locator('.tr-solution').first()).toContainText('Skipped');
    const correct = await page.locator('.tr-solution .tr-good').count();
    await expect(page.locator('.tr-results')).toContainText(correct + ' / 3 correct answers');
    if (id === 'syllogisms') {
      await button('View Diagrams').click();
      await expect(page.locator('.tr-logic-diagram table')).toBeVisible();
    } else {
      await expect(page.locator('.tr-solution svg')).toHaveCount(3);
    }
    await button('TRY AGAIN').click();
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  });
}

test('Unknown trainers return to the catalogue', async ({ page }) => {
  await page.goto(root + '/unknown-trainer');
  await expect(page.locator('.skill-trainer-card')).toHaveCount(8);
  await expect(page).toHaveURL(new RegExp(root + '$'));
});
