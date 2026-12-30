import { expect, type Page } from '@playwright/test';

// Exercise the same workflow against the public static adapter and SQLite.
export async function verifyStaleMockExit(page: Page, base: string) {
  await page.goto(base + '/ucat/qbank/full-exam-mocks');
  await page.getByRole('button', { name: 'LAUNCH NEXT MOCK (P1FD)' }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  const url = page.url();
  const old = await page.context().newPage();
  await old.goto(url);
  await old.getByRole('button', { name: 'Quit Question Bank' }).click();
  const quit = old.getByRole('dialog', { name: 'Quit rehearsal?' });
  await expect(quit).toBeVisible();

  await page.getByRole('button', { name: 'Navigator', exact: true }).click();
  await page.getByRole('dialog', { name: 'Question Navigator' }).getByRole('button', { name: 'END REVIEW' }).click();
  await page.getByRole('button', { name: 'END SECTION' }).click();
  await page.getByRole('button', { name: 'START NEXT SECTION' }).click();
  await expect(page.locator('.statement-row')).toHaveCount(5);
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  // Wait for a durable checkpoint before attempting the stale write.
  await page.getByRole('button', { name: 'Quit Question Bank' }).click();
  await page.getByRole('dialog', { name: 'Quit rehearsal?' }).getByRole('button', { name: 'Quit', exact: true }).click();
  await expect(page).toHaveURL(/\/history\/full-exam$/);
  await quit.getByRole('button', { name: 'Quit', exact: true }).click();
  await expect(quit).toHaveCount(0);
  await expect(old.getByLabel('Question 2 of 5', { exact: true })).toBeVisible();
  await expect(old).toHaveURL(url);
  await old.reload();
  await expect(old.getByLabel('Question 2 of 5', { exact: true })).toBeVisible();
  await old.close();
}
