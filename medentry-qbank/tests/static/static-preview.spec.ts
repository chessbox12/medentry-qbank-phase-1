import { expect, test, type Page } from '@playwright/test';

const basePath = '/medentry-qbank-phase-1';
const attemptsKey = 'medentry-qbank-phase1-attempts';

async function startTimedVrPractice(page: Page) {
  await page.goto(`${basePath}/ucat/qbank/practice/subtest`);
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /All Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /2 mins, 0 seconds — 4 Questions/ }).click();
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await expect(page.locator('.option-row').first()).toBeVisible();
}

async function forceLatestPracticeExpired(page: Page) {
  return page.evaluate((storageKey) => {
    const attempts = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as Array<{
      id: string;
      deadline: number | null;
      activeStartedAt?: number | null;
    }>;
    if (!attempts[0]) throw new Error('Expected a stored Practice attempt');
    const deadline = Date.now() - 2_000;
    attempts[0].deadline = deadline;
    attempts[0].activeStartedAt = deadline - 120_000;
    localStorage.setItem(storageKey, JSON.stringify(attempts));
    return attempts[0].id;
  }, attemptsKey);
}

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

  await page.getByRole('button', { name: /Navigator/i }).click();
  await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 4', exact: true }).click();
  await page.getByRole('button', { name: /Next/i }).click();
  await expect(page.getByRole('heading', { name: 'Verbal Reasoning Review Prescore' })).toBeVisible();
  await page.getByRole('button', { name: 'End Review' }).click();
  await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.getByText('1 / 4')).toBeVisible();

  const id = page.url().split('/').at(-1);
  await page.locator('.timing-chart a > small').filter({ hasText: /^3$/ }).click();
  await expect(page).toHaveURL(basePath + '/review/' + id + '/3');
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 3');
  await page.reload();
  await expect(page).toHaveURL(basePath + '/review/' + id + '/3');
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 3');
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('3');
  const calculator = page.getByRole('button', { name: 'Open calculator' });
  await calculator.click();
  await expect(page.getByRole('button', { name: 'Close calculator' })).toBeFocused();
  await page.keyboard.type('7-2');
  await page.keyboard.press('Enter');
  await expect(page.locator('.calculator-display')).toHaveText('5');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.keyboard.press('Enter');
  await expect(page.locator('.calculator-display')).toHaveText('3');
  await page.keyboard.press('Escape');
  await expect(calculator).toBeFocused();
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 3');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goBack();
  await expect(page).toHaveURL(basePath + '/results/' + id);
  await page.getByRole('main').getByRole('link', { name: 'History' }).click();
  await expect(page).toHaveURL(/qbank\/history/);
  await expect(page.locator('.history-copy').getByText('Verbal Reasoning #1')).toBeVisible();
  await page.getByRole('button', { name: 'QUESTIONS' }).click();
  await page.getByRole('link', { name: 'Review Verbal Reasoning question from attempt 1' }).first().click();
  await expect(page.getByText('Which statement is supported by the passage?')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Which statement is supported by the passage?')).toBeVisible();
});

test('static preview rejects stale-bank attempt updates and direct deep links', async ({ page }) => {
  await page.goto('/medentry-qbank-phase-1/ucat/qbank/practice/subtest');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /All Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /2 mins, 0 seconds — 4 Questions/ }).click();
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await expect(page.locator('.option-row').first()).toBeVisible();
  const attemptUrl = page.url();

  await page.evaluate(() => {
    const key = 'medentry-qbank-phase1-attempts';
    const attempts = JSON.parse(localStorage.getItem(key) ?? '[]') as Array<{ bankVersion: string }>;
    attempts[0].bankVersion = `${attempts[0].bankVersion}-stale-test`;
    localStorage.setItem(key, JSON.stringify(attempts));
  });

  await page.locator('.option-row').first().locator('input').check();
  await expect(page.locator('.save-error')).toContainText('different question-bank version');
  await page.goto(attemptUrl);
  await expect(page.getByRole('heading', { name: 'Attempt unavailable' })).toBeVisible();
  await expect(page.getByText(/different question-bank version/)).toBeVisible();
});

test('static timed Practice keeps the expiry decision durable across reload and persists both outcomes', async ({ page }) => {
  await page.goto(`${basePath}/ucat/qbank/practice/subtest`);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await startTimedVrPractice(page);

  const switchedAttemptId = await forceLatestPracticeExpired(page);
  await page.reload();
  let dialog = page.getByRole('dialog', { name: 'Time Expired' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Your time has been reached.')).toBeVisible();
  await expect(page.getByRole('timer')).toContainText(/^Overtime \d{2}:\d{2}$/);
  await expect(dialog.getByRole('button', { name: 'Switch to untimed mode' })).toBeFocused();
  await expect.poll(() => page.evaluate(({ storageKey, attemptId }) => {
    const attempts = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as Array<{ id: string; status: string; mode: string }>;
    const attempt = attempts.find((candidate) => candidate.id === attemptId);
    return attempt && { status: attempt.status, mode: attempt.mode };
  }, { storageKey: attemptsKey, attemptId: switchedAttemptId })).toEqual({ status: 'active', mode: 'timed' });

  await page.reload();
  dialog = page.getByRole('dialog', { name: 'Time Expired' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Switch to untimed mode' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('timer')).toContainText(/^Time elapsed \d{2}:\d{2}$/);
  await expect.poll(() => page.evaluate(({ storageKey, attemptId }) => {
    const attempts = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as Array<{
      id: string;
      status: string;
      mode: string;
      deadline: number | null;
      activeStartedAt?: number | null;
      elapsedSeconds: number;
    }>;
    const attempt = attempts.find((candidate) => candidate.id === attemptId);
    return attempt && {
      status: attempt.status,
      mode: attempt.mode,
      deadline: attempt.deadline,
      activeStartedAt: attempt.activeStartedAt,
      elapsedSeconds: attempt.elapsedSeconds,
    };
  }, { storageKey: attemptsKey, attemptId: switchedAttemptId })).toMatchObject({
    status: 'active',
    mode: 'untimed',
    deadline: null,
    activeStartedAt: null,
  });
  const switchedElapsed = await page.evaluate(({ storageKey, attemptId }) => {
    const attempts = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as Array<{ id: string; elapsedSeconds: number }>;
    return attempts.find((candidate) => candidate.id === attemptId)?.elapsedSeconds ?? -1;
  }, { storageKey: attemptsKey, attemptId: switchedAttemptId });
  expect(switchedElapsed).toBeGreaterThanOrEqual(122);
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Time Expired' })).toHaveCount(0);
  await expect(page.getByRole('timer')).toContainText(/^Time elapsed \d{2}:\d{2}$/);

  await page.evaluate(() => localStorage.clear());
  await startTimedVrPractice(page);
  const submittedAttemptId = await forceLatestPracticeExpired(page);
  await page.reload();
  dialog = page.getByRole('dialog', { name: 'Time Expired' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Submit for grading' }).click();
  await expect(page).toHaveURL(new RegExp(`/results/${submittedAttemptId}$`));
  await expect(page.getByRole('heading', { name: 'Attempt Details' })).toBeVisible();
  await expect.poll(() => page.evaluate(({ storageKey, attemptId }) => {
    const attempts = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as Array<{
      id: string;
      status: string;
      deadline: number | null;
      submittedAt: string | null;
      elapsedSeconds: number;
      score?: { possible: number };
    }>;
    const attempt = attempts.find((candidate) => candidate.id === attemptId);
    return attempt && {
      status: attempt.status,
      deadline: attempt.deadline,
      submitted: Boolean(attempt.submittedAt),
      elapsedSeconds: attempt.elapsedSeconds,
      possible: attempt.score?.possible,
    };
  }, { storageKey: attemptsKey, attemptId: submittedAttemptId })).toMatchObject({
    status: 'submitted',
    deadline: null,
    submitted: true,
    elapsedSeconds: 120,
    possible: 4,
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Attempt Details' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'History' }).click();
  await expect(page.locator('.history-copy').getByText('Verbal Reasoning #1')).toBeVisible();
});
