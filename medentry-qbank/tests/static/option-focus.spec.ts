import { expect, test } from '@playwright/test';

test('answer rows stay aligned and only the radio shows keyboard focus', async ({ page }) => {
  await page.goto('/medentry-qbank-phase-1/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  await page.getByRole('spinbutton').fill('1');
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  const rows = page.locator('.option-row');
  await expect(rows.first()).toBeVisible();
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    const positions = () => rows.first().evaluate(row => Array.from(row.children, child => {
      const rect = child.getBoundingClientRect();
      return [rect.x - row.getBoundingClientRect().x, rect.y - row.getBoundingClientRect().y, rect.width];
    }));
    const initial = await positions();
    await rows.first().hover();
    await expect(rows.first()).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await rows.first().click();
    await expect(rows.first().getByRole('radio')).toBeChecked();
    expect(await positions()).toEqual(initial);
    await page.keyboard.press('ArrowDown');
    const next = rows.nth(1);
    await expect(next.getByRole('radio')).toBeChecked();
    await expect(next.getByRole('radio')).toBeFocused();
    await expect(next.getByRole('radio')).toHaveCSS('outline-style', 'solid');
    await expect(next).toHaveCSS('outline-style', 'none');
    expect(await positions()).toEqual(initial);
  }
});
