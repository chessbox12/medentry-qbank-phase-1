import { expect, test } from '@playwright/test';

test('VUE practice results are bounded, persisted independently and editable', async ({ page }) => {
  await page.goto('/ucat/qbank/full-exam-mocks');
  const cards = page.locator('.vue-row');
  await expect(cards).toHaveCount(4);
  for (const [index, paper] of ['A','B','C','D'].entries()) {
    const link = cards.nth(index).getByRole('link', { name: /attempt/i });
    await expect(link).toHaveAttribute('href', 'https://www.ucat.edu.au/umbraco/surface/pearsonpracticetest/launch/PT_' + paper);
    await expect(link).toHaveAttribute('target', '_blank');
  }
  const enter = cards.first().getByRole('button', { name: /enter results/i });
  await enter.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Enter Results for Practice Test A');
  const inputs = dialog.getByRole('spinbutton');
  const submit = dialog.getByRole('button', { name: /save results/i });
  for (const [i, value] of ['0', '35', '36', '70'].entries()) await inputs.nth(i).fill(value);
  await submit.click();
  await expect(dialog).toBeVisible();
  await inputs.last().fill('69');
  await submit.click();
  await expect(dialog).not.toBeVisible();
  await expect(enter).toBeFocused();
  await page.reload();
  await expect(cards.first().getByRole('status')).toContainText('VR 0/44');
  await expect(cards.nth(1).getByRole('status')).toHaveCount(0);
  await enter.click();
  await expect(inputs.last()).toHaveValue('69');
  await inputs.last().fill('23');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(cards.first().getByRole('status')).toContainText('SJT 69/69');
  await page.setViewportSize({ width: 320, height: 568 });
  await enter.click();
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
  await dialog.getByRole('button', { name: /cancel/i }).click();
  await expect(dialog).not.toBeVisible();
});
