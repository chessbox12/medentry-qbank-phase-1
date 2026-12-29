import { expect, test } from '@playwright/test';

test('Practice History keeps renamed and retired snapshot categories across reloads', async ({ page }) => {
  const current = 'Conclusions Yes/No - Syllogisms';
  const previous = 'Syllogisms';
  const retired = 'Archived A & B';
  const snapshot = {
    id: 'archived-dm', label: 'Archived DM', section: 'DM', activityType: 'practice',
    status: 'submitted', createdAt: '2026-01-01T00:00:00Z', submittedAt: '2026-01-01T00:01:00Z',
    bankVersion: 'earlier', historyCategories: [previous, retired], questionIds: { DM: ['one', 'two'] },
  };
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const body = await response.json();
    body.categories.DM = [current, 'Logic Games'];
    body.attempts = [
      snapshot,
      { ...snapshot, id: 'games', label: 'Games DM', historyCategories: ['Logic Games'] },
      { ...snapshot, id: 'other', label: 'Archived QR', section: 'QR', historyCategories: [retired, 'QR only'] },
      { ...snapshot, id: 'mock', activityType: 'subtest', historyCategories: ['Mock only'] },
    ];
    await route.fulfill({ response, json: body });
  });
  await page.route('**/api/attempts/archived-dm', route => route.fulfill({
    json: { ...snapshot, review: [
      { id: 'one', section: 'DM', category: previous },
      { id: 'two', section: 'DM', category: retired },
    ] },
  }));

  await page.goto('/ucat/qbank/history?subtest=2&category=4&attemptState=complete');
  const category = page.getByLabel('Category');
  await expect(category.locator('option')).toHaveText(['Select', current, 'Logic Games', retired]);
  await expect(category).toHaveValue(current);
  await expect(page.locator('.history-row strong')).toHaveText(['Archived DM']);
  await page.getByRole('button', { name: 'QUESTIONS', exact: true }).click();
  const rows = page.locator('.question-history-row');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText(previous);
  await expect(rows).toHaveAttribute('href', '/review/archived-dm/1');

  await category.selectOption(retired);
  await expect(rows).toHaveAttribute('href', '/review/archived-dm/2');
  await expect(rows).toContainText(retired);
  await expect(page).toHaveURL(/category=local-Archived\+A\+%26\+B&attemptState=complete$/);
  await page.reload();
  await expect(category).toHaveValue(retired);
  await expect(page.locator('.history-row strong')).toHaveText(['Archived DM']);
  await page.getByLabel('Subtest').selectOption('QR');
  await expect(category).toHaveValue('');
  await category.selectOption(retired);
  await expect(page.locator('.history-row strong')).toHaveText(['Archived QR']);
});
