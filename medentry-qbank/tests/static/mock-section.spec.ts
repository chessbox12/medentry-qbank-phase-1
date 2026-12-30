import { expect, test } from '@playwright/test';
import { verifyStaleMockExit } from '../mock-section-check.js';

test('An old VR tab cannot overwrite the saved DM position in the static mock', async ({ page }) => {
  await verifyStaleMockExit(page, '/medentry-qbank-phase-1');
});

test('Pages keeps the completed four-section paper after retrying missed DM items on a phone', async ({ page }) => {
  const catalogue = '/medentry-qbank-phase-1/ucat/qbank/full-exam-mocks';
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto(catalogue);
  await button('LAUNCH NEXT MOCK (P1FD)').click();
  for (let section = 0; section < 4; section++) {
    await button('Navigator').click();
    const navigator = page.getByRole('dialog', { name: 'Question Navigator' });
    await navigator.getByRole('button', { name: 'END REVIEW' }).click();
    if (section === 3) {
      await button('SUBMIT').click();
    } else {
      await button('END SECTION').click();
      await button('START NEXT SECTION').click();
    }
  }
  await expect(page).toHaveURL(/\/results\//);
  const resultUrl = page.url();
  const breakdown = page.getByRole('heading', { name: 'Section breakdown' });
  await expect(breakdown).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(catalogue);
  const open = page.locator('.mock-row.rehearsal').getByRole('button', { name: 'REVIEW' });
  await open.click();
  const choice = page.getByRole('dialog', { name: 'Review Attempt' });
  await choice.getByRole('button', { name: 'RETRY' }).click();
  const retry = page.getByRole('dialog', { name: 'Retry missed questions' });
  await retry.getByRole('button', { name: 'Decision Making (5)' }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  await expect(page.locator('.statement-row')).toHaveCount(5);
  await page.reload();
  await expect(page.locator('.statement-row')).toHaveCount(5);
  await page.goto(catalogue);
  await open.click();
  await choice.getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL(resultUrl);
  await expect(breakdown).toBeVisible();
});
