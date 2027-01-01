import { expect, test, type Page } from '@playwright/test';

const basePath = '/medentry-qbank-phase-1';
const attemptsKey = 'medentry-qbank-phase1-attempts';

test('History keeps the selected activity underline aligned after switching and resizing', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(basePath + '/ucat/qbank/history');
  const tabs = page.getByRole('tablist', { name: 'History activity type' });
  for (const [name, left, width] of [
    ['Practice', 312, 54], ['Subtest Mocks', 380, 96], ['Full Mocks', 488, 70],
  ] as const) {
    const tab = tabs.getByRole('tab', { name, exact: true });
    await tab.click();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(tab).toHaveCSS('font-weight', '600');
    await expect(tab).toHaveCSS('border-bottom-color', 'rgb(242, 71, 58)');
    for (const viewport of [1280, 390, 320, 1280]) {
      await page.setViewportSize({ width: viewport, height: viewport === 1280 ? 720 : 844 });
      const desktop = viewport === 1280;
      await expect.poll(() => tab.evaluate(element => {
        const box = element.getBoundingClientRect();
        return [box.x, box.y, box.width, box.height].map(Math.round);
      })).toEqual([desktop ? left : left - 272, desktop ? 171 : 155, width, 29]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport);
    }
  }
});

for (const persistent of [false, true]) {
  test('a stale History chunk refreshes the deep link only once ' + (persistent ? 'even on repeated failure' : 'and recovers'), async ({ page }) => {
    let failures = 0;
    let checks = 0;
    const history = basePath + '/ucat/qbank/history?from=practice#saved';
    // Simulate a deploy between opening the app and downloading History.
    await page.route('**' + basePath + '/', async route => {
      const response = await route.fetch();
      const html = await response.text();
      checks++;
      await route.fulfill({ response, body: html.replace(/\/assets\/index-[\w-]+\.js/, '/assets/index-newbuild.js') });
    });
    await page.route('**/assets/History-*.js', route => {
      if (failures && !persistent) return route.continue();
      failures++;
      return route.abort('failed');
    });
    await page.goto(history);
    if (persistent) {
      await expect.poll(() => failures).toBe(2);
      await expect(page.getByRole('button', { name: 'Reload', exact: true })).toBeVisible();
    } else {
      await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
    }
    expect(checks).toBe(1);
    expect(failures).toBe(persistent ? 2 : 1);
    expect(page.url().endsWith(history)).toBe(true);
  });
}

test('an interrupted History download leaves a working reload action', async ({ page }) => {
  const asset = '**/assets/History-*.js';
  await page.route(asset, route => route.abort('failed'));
  await page.goto(basePath + '/ucat/qbank/history');
  await expect(page.getByRole('alert')).toContainText('Could not open History');
  await page.unroute(asset);
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
});

test('a full store leaves rehearsal results readable and retries at the original deadline', async ({ page }) => {
  await page.addInitScript(key => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key && sessionStorage.getItem('full')) throw new DOMException('Full', 'QuotaExceededError');
      original.call(this, name, value);
    };
  }, attemptsKey);
  const mocks = basePath + '/ucat/qbank/subtest-mocks/1';
  await page.goto(mocks);
  const row = page.locator('.mock-row.rehearsal');
  await row.getByRole('button', { name: 'ATTEMPT', exact: true }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  const deadline = await page.evaluate(key => {
    const attempts = JSON.parse(localStorage.getItem(key)!);
    const end = Date.now() - 1000;
    attempts[0].deadline = end;
    attempts[0].activeStartedAt = end - 30000;
    localStorage.setItem(key, JSON.stringify(attempts));
    sessionStorage.setItem('full', '1');
    return end;
  }, attemptsKey);
  await page.goto(mocks);
  await expect(page.getByRole('alert')).toContainText('could not save a mock');
  await row.getByRole('button', { name: 'REVIEW', exact: true }).click();
  const choice = page.getByRole('dialog', { name: 'Review Attempt' });
  await expect(choice).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(choice).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await row.getByRole('button', { name: 'REVIEW', exact: true }).click();
  await expect(choice.getByRole('button', { name: 'RETRY', exact: true })).toBeInViewport();
  await choice.getByRole('button', { name: 'REVIEW', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Attempt Details' })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(basePath + '/ucat/qbank/history/subtest');
  const retry = page.getByRole('button', { name: 'try saving again' });
  await expect(retry).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem('full'));
  await retry.click();
  await expect(page.getByText(/could not save a mock/)).toHaveCount(0);
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!)[0], attemptsKey);
  expect(saved).toMatchObject({ status: 'submitted', submittedAt: new Date(deadline).toISOString(), elapsedSeconds: 30 });
  await page.goto(mocks);
  await row.getByRole('button', { name: 'REVIEW', exact: true }).click();
  await choice.getByRole('button', { name: 'REVIEW', exact: true }).click();
  const actions = page.getByRole('navigation', { name: 'Next steps' });
  await expect(actions.getByRole('link', { name: 'REVIEW QUESTIONS' })).toBeVisible();
  await actions.getByRole('button', { name: 'RETRY', exact: true }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  const attempts = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), attemptsKey);
  expect(attempts).toHaveLength(2);
  expect(attempts).toContainEqual(expect.objectContaining({ id: saved.id, status: 'submitted', score: saved.score }));
  expect(attempts).toContainEqual(expect.objectContaining({
    activityType: 'practice', mode: 'untimed', status: 'active', questionIds: saved.questionIds,
  }));
});

test('Home links preserve the static directory on navigation, reload and direct entry', async ({ page }) => {
  const homePath = basePath + '/';
  const practicePath = basePath + '/ucat/qbank/practice/subtest';
  await page.goto(practicePath);
  const home = page.getByRole('link', { name: 'Home', exact: true });
  await expect(home).toHaveAttribute('href', homePath);
  await home.press('Enter');
  await expect(page).toHaveURL(homePath);
  await expect(home).toHaveAttribute('aria-current', 'page');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  const practice = page.getByRole('link', { name: 'OPEN PRACTICE', exact: true });
  await expect(practice).toHaveAttribute('href', practicePath);
  await practice.click();
  await expect(page).toHaveURL(practicePath);
  await expect(page.getByRole('heading', { name: 'Practice', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(homePath);
  const direct = await page.context().newPage();
  const response = await direct.goto(homePath);
  expect(response?.ok()).toBe(true);
  await expect(direct.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  await direct.close();
});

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
  await page.getByRole('link', { name: 'Review Verbal Reasoning question 1 from attempt 1', exact: true }).click();
  await expect(page.getByText('Which statement is supported by the passage?')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Which statement is supported by the passage?')).toBeVisible();
});

test('Back and the History breadcrumb recover the filtered question and its position', async ({ page }) => {
  await startTimedVrPractice(page);
  await page.getByRole('button', { name: /Navigator/i }).click();
  await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 4', exact: true }).click();
  await page.getByRole('button', { name: /Next/i }).click();
  await page.getByRole('button', { name: 'End Review' }).click();
  await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.locator('.timing-chart a')).toHaveCount(4);
  const url = basePath + '/ucat/qbank/history?subtest=1&attemptState=complete';
  await page.goto(url);
  await page.getByRole('button', { name: 'QUESTIONS' }).click();
  await page.getByLabel('From date').fill('2020-01-01');
  await page.getByLabel('To date').fill('2099-01-01');
  const rows = page.locator('.question-history-row');
  await expect(rows).toHaveCount(4);
  await page.setViewportSize({ width: 390, height: 480 });
  await rows.last().click();
  await expect(page).toHaveURL(/\/review\/[^/]+\/4$/);
  await expect(page.locator('.review-mobile-back')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(url);
  await expect(rows.last()).toBeFocused();
  await expect(rows.last()).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.getByLabel('From date')).toHaveValue('2020-01-01');
  await page.getByLabel('Reviewed', { exact: true }).check();
  await expect(rows).toHaveCount(1);
  await rows.first().click();
  await page.locator('.breadcrumb').getByRole('link', { name: 'Back to results' }).click();
  await expect(page.locator('.timing-chart a')).toHaveCount(4);
  await page.locator('.breadcrumb').getByRole('link', { name: 'History' }).click();
  await expect(page).toHaveURL(url);
  await expect(rows.first()).toBeFocused();
  await expect(page.getByLabel('To date')).toHaveValue('2099-01-01');
  await expect(page.getByLabel('Reviewed', { exact: true })).toBeChecked();
  await expect(rows).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole('button', { name: 'ATTEMPTS' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Complete', { exact: true })).toBeChecked();
});

test('Home progress leads to each saved question from History and grouped Results', async ({ page }) => {
  await startTimedVrPractice(page);
  await page.getByRole('button', { name: /Navigator/i }).click();
  await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 4', exact: true }).click();
  await page.getByRole('button', { name: /Next/i }).click();
  await page.getByRole('button', { name: 'End Review' }).click();
  await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page.locator('.timing-chart a')).toHaveCount(4);
  const results = page.url();
  const id = results.split('/').at(-1);
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('tab', { name: 'VR', exact: true }).click();
  const panel = page.getByRole('tabpanel', { name: 'VR' });
  await expect(panel).toContainText('1 attempt completed');
  await panel.getByRole('link', { name: /Practice/ }).click();
  await expect(page).toHaveURL(basePath + '/ucat/qbank/history?subtest=1&attemptState=complete');
  await page.setViewportSize({ width: 769, height: 440 });
  const review = page.getByRole('button', { name: 'REVIEW', exact: true });
  await review.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await review.press('Enter');
  await expect(page).toHaveURL(results);
  await expect(page.getByRole('heading', { name: 'Attempt Details' })).toBeInViewport({ ratio: 1 });
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  await expect(page.getByRole('button', { name: 'GROUP BY UNIT' })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goBack();
  await expect(page).toHaveURL(basePath + '/ucat/qbank/history?subtest=1&attemptState=complete');
  await page.getByRole('button', { name: 'REVIEW', exact: true }).click();
  await expect(page).toHaveURL(results);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);

  for (const grouped of [false, true]) {
    if (grouped) await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
    const links = page.locator(grouped ? '.unit-questions a' : '.timing-chart a');
    await expect(links).toHaveCount(4);
    for (const number of [3, 1, 4, 2]) {
      await page.setViewportSize(number % 2 ? { width: 390, height: 844 } : { width: 1440, height: 900 });
      const link = links.filter({ hasText: new RegExp('^' + number + '$') });
      const path = basePath + '/review/' + id + '/' + number;
      await expect(link).toHaveAttribute('href', path);
      if (grouped) await link.press('Enter');
      else await link.locator(number < 3 ? 'small' : 'span').click();
      await expect(page).toHaveURL(path);
      await expect(page.locator('.review-questionbar strong')).toHaveText('Question ' + number);
      await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText(String(number));
      await page.goBack();
      await expect(page).toHaveURL(results);
      await expect(page.getByRole('button', { name: 'GROUP BY UNIT' })).toHaveAttribute('aria-pressed', String(grouped));
    }
  }

  // Visit a second copy of Results via the breadcrumb. It must keep its
  // own view even if the user edits the first copy with the Back button.
  const unit = page.getByRole('button', { name: 'GROUP BY UNIT' });
  const item = page.locator('.unit-questions a').last();
  await item.press('Enter');
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 4');
  await page.getByRole('link', { name: 'Back to results' }).click();
  await expect(unit).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 4');
  await page.goBack();
  await expect(item).toBeFocused();
  await page.getByRole('button', { name: 'QUESTION', exact: true }).click();
  await page.goForward();
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 4');
  await page.goForward();
  await expect(unit).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(unit).toHaveAttribute('aria-pressed', 'false');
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
