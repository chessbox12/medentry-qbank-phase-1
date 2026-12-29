import { expect, test } from '@playwright/test';
import { trainerIds } from '../../src/trainers/model.js';

test('Trainer progression guide, keyboard dismissal and saved highest level', async ({ page }) => {
  for (const id of trainerIds) {
    await page.goto('/ucat/skill-trainers/' + id + '-trainer');
    const level = page.getByRole('button', { name: 'Level and timing' });
    await level.hover();
    const guide = page.getByRole('tooltip');
    await expect(guide).toContainText('Level Progression');
    await expect(guide.locator('small')).toHaveText(Array.from({ length: 7 }, (_, i) => 'Level ' + (i + 1)));
    await level.press('Escape');
    await expect(guide).toHaveCount(0);
    await level.press('Enter');
    const select = page.getByRole('combobox', { name: 'Level', exact: true });
    await expect(select.getByRole('option')).toHaveCount(7);
    await select.selectOption('7');
    await expect(page.getByRole('dialog')).toContainText('Legend');
    await page.getByRole('button', { name: 'Close dialog' }).click();
    await page.reload();
    await expect(level.locator('b')).toHaveText('7');
    await page.getByRole('main').getByRole('link', { name: 'Skill Trainers', exact: true }).click();
    await expect(page.locator('.skill-trainer-card[href$="/' + id + '-trainer"] strong')).toHaveText('7');
  }
});
