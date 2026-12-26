import { expect, test } from '@playwright/test';

test('GitHub Pages build completes and persists the Phase 1 Practice workflow', async ({ page }) => {
  await page.goto('/medentry-qbank-phase-1/ucat/qbank/practice/subtest');
  await page.evaluate(() => localStorage.clear());
  await page.reload();

  await expect(page.getByRole('heading', { name: 'Practice' })).toBeVisible();
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /All Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /2 mins, 0 seconds — 4 Questions/ }).click();
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await page.locator('.option-row', { hasText: 'A foundation pays part of the annual cost.' }).locator('input').check();
  await page.reload();
  await expect(page.locator('.option-row', { hasText: 'A foundation pays part of the annual cost.' }).locator('input')).toBeChecked();

  await page.getByRole('button', { name: /Quit Question Bank/i }).click();
  await page.getByRole('button', { name: 'END REVIEW' }).click();
  await page.getByRole('button', { name: 'SUBMIT' }).click();
  await expect(page.getByText('1 / 4')).toBeVisible();

  await page.getByRole('link', { name: 'History' }).click();
  await expect(page).toHaveURL(/qbank\/history/);
  await expect(page.locator('.history-copy').getByText('Verbal Reasoning #1')).toBeVisible();
  await page.getByRole('button', { name: 'QUESTIONS' }).click();
  await expect(page.getByText('Which statement is supported by the passage?')).toBeVisible();
  await page.reload();
  await expect(page.locator('.history-copy').getByText('Verbal Reasoning #1')).toBeVisible();
  await page.getByRole('button', { name: 'QUESTIONS' }).click();
  await expect(page.getByText('Which statement is supported by the passage?')).toBeVisible();
});
