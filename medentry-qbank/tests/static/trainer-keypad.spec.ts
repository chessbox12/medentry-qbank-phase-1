import { test, expect } from '@playwright/test';

test('Numeric Keypad switches from button navigation to physical typing without losing Enter', async ({ page }) => {
  await page.goto('/medentry-qbank-phase-1/ucat/skill-trainers/numeric-keypad-trainer');
  await page.getByRole('button', { name: 'START', exact: true }).click();
  const task = page.getByRole('group', { name: 'Numeric keypad' });
  const calculator = page.getByRole('group', { name: 'Calculator', exact: true });
  const sequence = (await task.locator('.tr-keypad-target').getAttribute('aria-label'))!;
  expect(sequence).toMatch(/^\d{2}[-+]\d{3}[-+]\d{2}[-+]\d{3}=$/);
  const first = calculator.getByRole('button', { name: sequence[0], exact: true });
  await first.focus();
  await page.keyboard.press('Enter');
  await expect(first).toBeFocused();
  await expect(task.locator('.entered')).toHaveCount(1);
  for (const key of sequence.slice(1, -1)) {
    await page.keyboard.press(key === '+' ? 'NumpadAdd' : key === '-' ? 'NumpadSubtract' : key);
  }
  await expect(task).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(task.getByRole('status')).toHaveText('Sequence complete');
  await expect(page.getByRole('button', { name: /^submit$/i })).toBeEnabled();
  await page.keyboard.press('Enter');
  await expect(page.locator('.tr-results')).toContainText('14 / 14 correct keys');
});
