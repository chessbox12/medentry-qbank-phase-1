import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { Attempt } from '../../src/types.js';

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ request }) => {
  const response = await request.post('http://127.0.0.1:4173/api/test/reset');
  expect(response.ok()).toBeTruthy();
});

test('Results matches retained geometry without inventing timing or cohort analytics', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  await page.goto(`/results/${attemptId}`);

  await expect(page.getByRole('heading', { name: 'Verbal Reasoning #1' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'History', exact: true })).toHaveAttribute('href', '/ucat/qbank/history');
  await expect(page.getByRole('link', { name: 'REVIEW QUESTIONS', exact: true })).toHaveAttribute('href', `/review/${attemptId}/1`);
  await expect(page.locator('.attempt-summary')).toContainText('Subtest');
  await expect(page.locator('.attempt-summary')).toContainText('Verbal Reasoning');
  await expect(page.locator('[data-result-icon="subtest"]')).toHaveClass(/lucide-book-open/);
  await expect(page.getByText('Per-question timing is unavailable for Phase 1 fixtures.')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Per-question outcomes' })).toHaveAccessibleDescription(/Question 1: correct.*Question 2: incorrect.*Question 3: unanswered/);
  await expect(page.getByText('Unavailable', { exact: true })).toBeVisible();
  await expect(page.getByText('Cohort percentiles and official scaled marks are unavailable for this rehearsal.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'QUESTION', exact: true })).toHaveAttribute('aria-pressed', 'true');

  const geometry = await page.locator('.results-page').evaluate((result) => {
    const round = (box: DOMRect) => ({
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.round(box.width),
      height: Math.round(box.height),
    });
    const segment = result.querySelector<HTMLElement>('.result-segment')!.getBoundingClientRect();
    const chart = result.querySelector<HTMLElement>('.timing-chart')!.getBoundingClientRect();
    const box = result.getBoundingClientRect();
    return {
      page: round(box),
      segment: round(segment),
      chart: round(chart),
    };
  });
  expect(geometry.page.x).toBe(288);
  expect(geometry.page.width).toBe(1120);
  expect(geometry.segment).toEqual({ x: 1135, y: 206, width: 248, height: 35 });
  expect(geometry.chart).toEqual({ x: 657, y: 268, width: 713, height: 228 });

  const outcomeHeights = await page.locator('.timing-chart span').evaluateAll((outcomes) => outcomes.map((outcome) => Math.round(outcome.getBoundingClientRect().height)));
  expect(new Set(outcomeHeights)).toEqual(new Set([10]));

  const detailsHeading = await page.locator('.attempt-summary h2').evaluate((heading) => {
    const style = getComputedStyle(heading);
    return `${style.fontWeight} ${style.fontSize}/${style.lineHeight}`;
  });
  expect(detailsHeading).toBe('600 16px/24px');

  for (const viewport of [
    { width: 1106, height: 720 },
    { width: 1024, height: 768 },
    { width: 960, height: 800 },
    { width: 959, height: 800 },
    { width: 768, height: 900 },
    { width: 600, height: 800 },
    { width: 390, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    const containment = await page.locator('.results-page').evaluate((pageCard) => {
      const box = pageCard.getBoundingClientRect();
      const summary = pageCard.querySelector<HTMLElement>('.attempt-summary')!.getBoundingClientRect();
      const detail = pageCard.querySelector<HTMLElement>('.result-detail')!.getBoundingClientRect();
      const segment = pageCard.querySelector<HTMLElement>('.result-segment')!.getBoundingClientRect();
      const chart = pageCard.querySelector<HTMLElement>('.timing-chart')!.getBoundingClientRect();
      return {
        cardLeft: box.left,
        cardRight: box.right,
        summaryRight: summary.right,
        summaryBottom: summary.bottom,
        detailLeft: detail.left,
        detailTop: detail.top,
        segmentLeft: segment.left,
        segmentRight: segment.right,
        chartLeft: chart.left,
        chartRight: chart.right,
        documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(containment.documentOverflow).toBeLessThanOrEqual(1);
    expect(containment.segmentLeft).toBeGreaterThanOrEqual(containment.cardLeft - 0.5);
    expect(containment.segmentRight).toBeLessThanOrEqual(containment.cardRight + 0.5);
    expect(containment.chartLeft).toBeGreaterThanOrEqual(containment.cardLeft - 0.5);
    expect(containment.chartRight).toBeLessThanOrEqual(containment.cardRight + 0.5);
    if (viewport.width >= 960) {
      expect(containment.summaryRight).toBeLessThanOrEqual(containment.detailLeft + 0.5);
    } else {
      expect(containment.summaryBottom).toBeLessThanOrEqual(containment.detailTop + 0.5);
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  await expect(page.getByRole('button', { name: 'GROUP BY UNIT' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Performance by unit' })).toBeVisible();
  await expect(page.getByText(/Verbal Reasoning · Reading Comprehension/).first()).toBeVisible();
  const units = page.locator('.unit-breakdown > div');
  await expect(units).toHaveCount(2);
  await expect(units.locator('strong')).toHaveText(['1 / 4', '0 / 4']);
  await expect(units.locator('small')).toHaveText(Array(2).fill('Verbal Reasoning · Reading Comprehension / T/F/CT'));
});

test('Review respects Back outside a filtered rail and resumes each attempt at its own last visit', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  const otherId = await submittedPractice(request);
  await page.goto(`/review/${attemptId}/4`);
  await page.getByRole('button', { name: 'Filters (0)' }).click();
  await page.getByRole('option', { name: /Incorrect/ }).click();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/2$`));
  await expect(page.locator('.review-pagination > div button')).toHaveCount(1);
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/4$`));
  await expect(page.getByRole('button', { name: 'Filters (0)' })).toBeVisible();
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('4');
  await expect(page.getByRole('button', { name: 'PREV' })).toBeEnabled();
  await page.getByRole('button', { name: 'NEXT' }).click();
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('5');
  await page.getByRole('link', { name: 'Back to results' }).click();
  const review = page.getByRole('link', { name: 'REVIEW QUESTIONS' });
  await expect(review).toHaveAttribute('href', `/review/${attemptId}/5`);
  await page.reload();
  await review.click();
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('5');
  await page.goto(`/results/${otherId}`);
  await expect(review).toHaveAttribute('href', `/review/${otherId}/1`);
  await page.goto(`/review/${attemptId}/3`);
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('3');
  await page.goto(`/review/${attemptId}`);
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/3$`));
  await page.evaluate((id) => localStorage.setItem(`qbank:review-position:${id}`, '9000'), attemptId);
  await page.goto(`/results/${attemptId}`);
  await expect(review).toHaveAttribute('href', `/review/${attemptId}/1`);
});

test('Review enters fullscreen, keeps the current question and recovers when native fullscreen is unavailable', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.goto(`/review/${id}/3`);
  const enter = page.getByRole('button', { name: 'Enter fullscreen' });
  const exit = page.getByRole('button', { name: 'Exit fullscreen' });
  const main = page.locator('.review-main');
  const nativeSupported = await page.evaluate(() => document.fullscreenEnabled && typeof Element.prototype.requestFullscreen === 'function');
  const nativeReview = () => page.evaluate(() => document.fullscreenElement === document.querySelector('.review-screen'));
  await enter.click();
  await expect(exit).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(nativeReview).toBe(nativeSupported);
  await expect(page.locator('.review-topbar')).toBeHidden();
  await expect.poll(() => main.evaluate((node) => node.clientHeight === window.innerHeight)).toBe(true);
  await page.getByRole('button', { name: 'NEXT' }).click();
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('4');
  await exit.click();
  await expect(enter).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await expect(page.locator('.review-topbar')).toBeVisible();
  await enter.click();
  await expect(exit).toBeVisible();
  await expect.poll(nativeReview).toBe(nativeSupported);
  if (nativeSupported) {
    await page.evaluate(() => document.exitFullscreen());
  } else {
    await page.keyboard.press('Escape');
  }
  await expect(enter).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true }));
  await enter.click();
  await expect(exit).toBeVisible();
  expect(await page.evaluate(() => document.fullscreenElement === null)).toBe(true);
  await expect(page.locator('.review-topbar')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(enter).toBeVisible();
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('4');
});

test('44-question Results and Review keep the last outcome accessible and reset scroll on question changes', async ({ page, request }) => {
  const id = await submittedPractice(request);
  const record = await request.get(`http://127.0.0.1:4173/api/attempts/${id}`);
  const attempt = await record.json() as Attempt;
  const review = Array.from({ length: 44 }, (_, index) => ({
    ...attempt.review![index % 8],
    id: `synthetic-vr-${index + 1}`,
    groupId: `unit-${Math.floor(index / 4)}`,
    stimulus: 'Synthetic extended passage for scroll containment.\n'.repeat(60),
    explanation: 'Synthetic explanation for scroll containment. '.repeat(120),
  }));
  const expanded: Attempt = {
    ...attempt, review, responses: {}, questionIds: { ...attempt.questionIds, VR: review.map((item) => item.id) },
    reviewMeta: Object.fromEntries(review.map((item) => [item.id, { reviewed: true }])),
    score: { earned: 0, possible: 44, unanswered: 44, correct: 0, partial: 0, incorrect: 0, bySection: { VR: { earned: 0, possible: 44 } } },
  };
  await page.route(`**/api/attempts/${id}`, (route) => route.fulfill({ json: expanded }));
  await page.goto(`/results/${id}`);
  const chart = page.getByRole('img', { name: 'Per-question outcomes' });
  await expect(chart.locator('small')).toHaveCount(44);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await chart.scrollIntoViewIfNeeded();
    await chart.press('End');
    await expect(chart.locator('small').last()).toBeInViewport({ ratio: 0.95 });
    await chart.press('Home');
    await expect(chart.locator('small').first()).toBeInViewport({ ratio: 0.95 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  await expect(page.locator('.unit-breakdown > div')).toHaveCount(11);
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(`/review/${id}/43`);
  const current = page.locator('.review-pagination [aria-current="page"]');
  await expect(current).toHaveText('43');
  const scrollPositions = () => page.locator('.review-content, .review-stimulus, .review-answer').evaluateAll((items) => items.map((item) => item.scrollTop));
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(current).toBeInViewport({ ratio: 0.95 });
    await page.locator('.review-content, .review-stimulus, .review-answer').evaluateAll((items) => items.forEach((item) => { item.scrollTop = 270; }));
    const positions = await scrollPositions();
    if (width === 1440) {
      expect(positions[1]).toBeGreaterThan(0);
      expect(positions[2]).toBeGreaterThan(0);
    } else expect(positions[0]).toBeGreaterThan(0);
    await page.getByRole('button', { name: width === 1440 ? 'NEXT' : 'PREV' }).click();
    await expect(current).toHaveText(width === 1440 ? '44' : '43');
    await expect(current).toBeInViewport({ ratio: 0.95 });
    expect(await scrollPositions()).toEqual([0, 0, 0]);
  }
});

test('Results fails closed for hostile or internally impossible score payloads', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  let hostileScore: unknown;
  await page.route(`**/api/attempts/${attemptId}`, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json() as { score?: unknown };
    body.score = hostileScore;
    await route.fulfill({ response, json: body });
  });

  const hostileScores = [
    {
      earned: 2, possible: 1, correct: 1, partial: 0, incorrect: 0, unanswered: 0,
      bySection: { VR: { earned: 1, possible: 1 } },
    },
    {
      earned: 0, possible: 0, correct: 0, partial: 0, incorrect: 0, unanswered: 0,
      bySection: {},
    },
    {
      earned: -1, possible: 1, correct: 0, partial: 0, incorrect: 1, unanswered: 0,
      bySection: { VR: { earned: 0, possible: 1 } },
    },
    {
      earned: 1, possible: 1.5, correct: 1, partial: 0, incorrect: 0, unanswered: 0,
      bySection: { VR: { earned: 1, possible: 1.5 } },
    },
    {
      earned: null, possible: 1, correct: 0, partial: 0, incorrect: 1, unanswered: 0,
      bySection: { VR: { earned: 0, possible: 1 } },
    },
    {
      earned: 1, possible: 1, correct: 1, partial: 0, incorrect: 1, unanswered: 0,
      bySection: { VR: { earned: 1, possible: 1 } },
    },
    {
      earned: 0, possible: 1, correct: 0, partial: 1, incorrect: 0, unanswered: 0,
      bySection: { VR: { earned: 0, possible: 1 } },
    },
    {
      // Internally plausible, but incompatible with this attempt's four
      // persisted unanswered review questions and responses.
      earned: 1, possible: 4, correct: 1, partial: 0, incorrect: 0, unanswered: 3,
      bySection: { VR: { earned: 1, possible: 4 } },
    },
  ];

  for (const payload of hostileScores) {
    hostileScore = payload;
    await page.goto(`/results/${attemptId}`);
    const grade = page.locator('.attempt-summary > div').filter({ hasText: 'Grade' });
    await expect(grade.locator('strong')).toHaveText('Unavailable');
    await expect(page.getByRole('button', { name: 'Retry Incorrect Questions' })).toHaveCount(0);
    const performance = page.locator('.performance-row').filter({ hasText: 'My Performance' });
    await expect(performance.locator('.unavailable-bar')).toHaveText('Unavailable');
    await expect(performance.locator('b')).toHaveCount(0);

    await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
    await expect(page.locator('.unit-breakdown .result-unavailable')).toHaveText('Unit performance is unavailable for this attempt.');
    await expect(page.locator('.unit-breakdown > div')).toHaveCount(0);
  }
});

test('Results and Review recover from an initial attempt-load failure without a document reload', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  let destination: 'results' | 'review' = 'results';
  const failures = { results: 0, review: 0 };
  const allowLoad = { results: false, review: false };
  await page.route(`**/api/attempts/${attemptId}`, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    if (!allowLoad[destination]) {
      failures[destination] += 1;
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: `Synthetic ${destination} load failed` }),
      });
      return;
    }
    await route.continue();
  });

  await page.goto(`/results/${attemptId}`);
  await expect(page.getByRole('alert')).toHaveText('Synthetic results load failed');
  allowLoad.results = true;
  await page.getByRole('button', { name: 'TRY AGAIN' }).click();
  await expect(page.getByRole('heading', { name: 'Verbal Reasoning #1' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/results/${attemptId}$`));

  destination = 'review';
  await page.goto(`/review/${attemptId}/1`);
  await expect(page.getByRole('alert')).toHaveText('Synthetic review load failed');
  allowLoad.review = true;
  await page.getByRole('button', { name: 'TRY AGAIN' }).click();
  await expect(page.getByRole('heading', { name: /MedEntry QBank \(Verbal Reasoning #1\)/ })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/1$`));
  expect(failures.results).toBeGreaterThanOrEqual(1);
  expect(failures.review).toBeGreaterThanOrEqual(1);
});

test('Results shows unavailable date and timing instead of rendering malformed attempt metadata', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  await page.route(`**/api/attempts/${attemptId}`, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json() as { submittedAt?: string; elapsedSeconds: number; timingVersion?: number };
    body.submittedAt = 'not-a-date';
    body.elapsedSeconds = -5;
    body.timingVersion = 1;
    await route.fulfill({ response, json: body });
  });

  await page.goto(`/results/${attemptId}`);
  const date = page.locator('.attempt-summary > div').filter({ hasText: 'Date' });
  const timing = page.locator('.attempt-summary > div').filter({ hasText: 'Time Taken' });
  await expect(date.locator('strong')).toHaveText('Unavailable');
  await expect(timing.locator('strong')).toHaveText('Unavailable');
  await expect(page.locator('.attempt-summary')).not.toContainText('Invalid Date');
});

test('Results exposes partial-credit retries without hijacking a newer route after a delayed response', async ({ page, request }) => {
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'DM', questionCount: 1, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as { id: string };
  expect((await request.patch(`http://127.0.0.1:4173/api/attempts/${attempt.id}`, {
    data: { response: { questionId: 'fx-dm-01', value: { s1: 'Yes' } } },
  })).ok()).toBeTruthy();
  expect((await request.post(`http://127.0.0.1:4173/api/attempts/${attempt.id}/submit`)).ok()).toBeTruthy();

  await page.goto(`/results/${attempt.id}`);
  const retry = page.getByRole('button', { name: 'Retry Incorrect Questions' });
  await expect(page.getByText('0.2 / 1')).toBeVisible();
  await expect(retry).toBeVisible();
  await page.goto(`/review/${attempt.id}/1`);
  await expect(page.getByText('Your answer was partially correct')).toBeVisible();
  await page.goto(`/results/${attempt.id}`);

  let releaseRetry!: () => void;
  let retryStarted!: () => void;
  let retryCompleted!: () => void;
  const retryGate = new Promise<void>((resolve) => { releaseRetry = resolve; });
  const started = new Promise<void>((resolve) => { retryStarted = resolve; });
  const completed = new Promise<void>((resolve) => { retryCompleted = resolve; });
  await page.route(`**/api/attempts/${attempt.id}/retry`, async (route) => {
    retryStarted();
    await retryGate;
    await route.fulfill({ response: await route.fetch() });
    retryCompleted();
  });

  await retry.click();
  await started;
  await expect(retry).toHaveAttribute('aria-busy', 'true');
  await page.getByRole('button', { name: 'KEEP PRACTICING' }).click();
  await expect(page).toHaveURL(/\/ucat\/qbank\/practice\/subtest$/);
  releaseRetry();
  await completed;
  await expect(page).toHaveURL(/\/ucat\/qbank\/practice\/subtest$/);
  const reconciled = page.locator('.incomplete-banner');
  await expect(reconciled).toContainText('1 incomplete QBank practice attempt');
  await expect(reconciled.getByRole('button', { name: 'CONTINUE' })).toBeVisible();
});

test('History omits the dead retry action for a fully correct practice result', async ({ page, request }) => {
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as { id: string; label: string };
  expect((await request.patch(`http://127.0.0.1:4173/api/attempts/${attempt.id}`, {
    data: { response: { questionId: 'fx-vr-01', value: 'C' } },
  })).ok()).toBeTruthy();
  expect((await request.post(`http://127.0.0.1:4173/api/attempts/${attempt.id}/submit`)).ok()).toBeTruthy();

  await page.goto('/ucat/qbank/history');
  const completed = page.locator('.history-row', { hasText: attempt.label });
  await expect(completed).toContainText('1/1');
  await expect(completed.getByRole('button', { name: 'REVIEW' })).toBeVisible();
  await expect(completed.getByRole('button', { name: 'RETRY' })).toHaveCount(0);
});

test('History does not fabricate a zero score when submitted score data is unavailable', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  await page.route('**/api/bootstrap', async (route) => {
    const response = await route.fetch();
    const body = await response.json() as { attempts: Array<{ id: string; score?: unknown }> };
    body.attempts = body.attempts.map((attempt) => attempt.id === attemptId
      ? Object.fromEntries(Object.entries(attempt).filter(([key]) => key !== 'score')) as typeof attempt
      : attempt);
    await route.fulfill({ response, json: body });
  });

  await page.goto('/ucat/qbank/history');
  const completed = page.locator('.history-row', { hasText: 'Verbal Reasoning #1' });
  await expect(completed.locator('.history-score')).toHaveText('Score unavailable');
  await expect(completed.locator('.history-score')).not.toHaveText('0/8');
});

test('failed automatic review marks remain not reviewed instead of becoming false local successes', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  let failedMarks = 0;
  await page.route(`**/api/attempts/${attemptId}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    failedMarks += 1;
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Review status write failed' }) });
  });

  await page.goto(`/review/${attemptId}/1`);
  await expect(page.getByRole('alert')).toHaveText('Review status could not be saved.');
  await page.getByRole('button', { name: 'NEXT' }).click();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/2$`));
  await expect.poll(() => failedMarks).toBe(2);
  await page.getByRole('button', { name: 'Filters (0)' }).click();
  const notReviewed = page.getByRole('listbox', { name: 'Filters' }).getByRole('option', { name: /Not yet reviewed/ });
  await expect(notReviewed).toContainText('8');
  await notReviewed.click();
  await expect(page.locator('.review-pagination > div button')).toHaveCount(8);
});

test('a failed automatic review mark retries after leaving and returning to the question', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  let firstQuestionWrites = 0;
  await page.route(`**/api/attempts/${attemptId}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const body = route.request().postDataJSON() as { reviewMeta?: { questionId?: string; reviewed?: boolean } };
    if (body.reviewMeta?.questionId === 'fx-vr-01' && body.reviewMeta.reviewed === true) {
      firstQuestionWrites += 1;
      if (firstQuestionWrites === 1) {
        await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Synthetic review mark failed' }) });
        return;
      }
    }
    await route.fulfill({ response: await route.fetch() });
  });

  await page.goto(`/review/${attemptId}/1`);
  await expect(page.getByRole('alert')).toHaveText('Review status could not be saved.');
  await page.getByRole('button', { name: 'NEXT' }).click();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/2$`));
  await expect.poll(async () => {
    const response = await request.get(`http://127.0.0.1:4173/api/attempts/${attemptId}`);
    const body = await response.json() as { reviewMeta?: Record<string, { reviewed?: boolean }> };
    return body.reviewMeta?.['fx-vr-02']?.reviewed;
  }).toBe(true);

  await page.getByRole('button', { name: 'PREV' }).click();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/1$`));
  await expect.poll(() => firstQuestionWrites).toBe(2);
  await expect.poll(async () => {
    const response = await request.get(`http://127.0.0.1:4173/api/attempts/${attemptId}`);
    const body = await response.json() as { reviewMeta?: Record<string, { reviewed?: boolean }> };
    return body.reviewMeta?.['fx-vr-01']?.reviewed;
  }).toBe(true);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('a delayed note save cannot close the notes panel for a newer question', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  await page.goto(`/review/${attemptId}/2`);

  let releaseSave!: () => void;
  let markStarted!: () => void;
  let markCompleted!: () => void;
  const saveGate = new Promise<void>((resolve) => { releaseSave = resolve; });
  const started = new Promise<void>((resolve) => { markStarted = resolve; });
  const completed = new Promise<void>((resolve) => { markCompleted = resolve; });
  await page.route(`**/api/attempts/${attemptId}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    markStarted();
    const response = await route.fetch();
    await saveGate;
    await route.fulfill({ response });
    markCompleted();
  });

  await page.getByRole('button', { name: 'My Notes' }).click();
  const note = page.getByPlaceholder('Add a note for this question');
  await note.fill('Delayed note for question two.');
  await page.getByRole('button', { name: 'ADD NOTE' }).click();
  await started;
  await expect(page.getByRole('button', { name: 'Close notes' })).toBeDisabled();
  await expect(note).toBeDisabled();

  await page.getByRole('button', { name: 'PREV' }).click();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/1$`));
  const newerNote = page.getByPlaceholder('Add a note for this question');
  await expect(newerNote).toBeVisible();
  await expect(newerNote).toHaveValue('');
  releaseSave();
  await completed;
  await expect(newerNote).toBeVisible();
  await expect(newerNote).toBeFocused();
});

test('rapid bookmark toggles stay deterministic while the first write is delayed', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  await page.goto(`/review/${attemptId}/1`);
  await expect(page.getByRole('button', { name: 'Bookmark question' })).toHaveAttribute('aria-pressed', 'false');
  await expect.poll(async () => {
    const response = await request.get(`http://127.0.0.1:4173/api/attempts/${attemptId}`);
    const body = await response.json() as { reviewMeta?: Record<string, { reviewed?: boolean }> };
    return body.reviewMeta?.['fx-vr-01']?.reviewed;
  }).toBe(true);

  let releaseFirst!: () => void;
  let firstStarted!: () => void;
  let writesCompleted!: () => void;
  const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve; });
  const started = new Promise<void>((resolve) => { firstStarted = resolve; });
  const completed = new Promise<void>((resolve) => { writesCompleted = resolve; });
  const bookmarkWrites: boolean[] = [];
  await page.route(`**/api/attempts/${attemptId}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const body = route.request().postDataJSON() as { reviewMeta?: { bookmarked?: boolean } };
    if (typeof body.reviewMeta?.bookmarked !== 'boolean') return route.continue();
    bookmarkWrites.push(body.reviewMeta.bookmarked);
    if (bookmarkWrites.length === 1) {
      firstStarted();
      await firstGate;
    }
    await route.fulfill({ response: await route.fetch() });
    if (bookmarkWrites.length === 2) writesCompleted();
  });

  const bookmark = page.getByRole('button', { name: 'Bookmark question' });
  await bookmark.click();
  await started;
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
  await bookmark.click();
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
  releaseFirst();
  await completed;
  expect(bookmarkWrites).toEqual([true, false]);

  const persistedResponse = await request.get(`http://127.0.0.1:4173/api/attempts/${attemptId}`);
  const persisted = await persistedResponse.json() as { reviewMeta?: Record<string, { bookmarked?: boolean }> };
  expect(persisted.reviewMeta?.['fx-vr-01']?.bookmarked).toBe(false);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Bookmark question' })).toHaveAttribute('aria-pressed', 'false');
});

test('Review matches retained shell and preserves filters, notes, bookmarks, answers and navigation', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  await page.goto(`/review/${attemptId}/999`);
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/8$`));

  await page.goto(`/review/${attemptId}/3`);
  await expect(page.getByRole('heading', { name: 'MedEntry QBank (Verbal Reasoning #1) - 8 Questions' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'UCAT View' })).not.toBeChecked();
  await expect(page.locator('.breadcrumb')).toContainText('MedEntry QBank (Verbal Reasoning #1) - 8 Questions');
  await expect(page.getByText('You did not answer the question')).toBeVisible();
  await expect(page.getByText('Correct Answer', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Explain Answer' })).toBeVisible();

  const observedOutcomeStyles = await page.locator('.review-answer').evaluate((answer) => {
    const badge = answer.querySelector<HTMLElement>('.review-option-copy b')!;
    const unanswered = answer.querySelector<HTMLElement>('.explanation-block > .incorrect-feedback')!;
    const badgeStyle = getComputedStyle(badge);
    const unansweredStyle = getComputedStyle(unanswered);
    return {
      badge: {
        background: badgeStyle.backgroundColor,
        color: badgeStyle.color,
        font: `${badgeStyle.fontWeight} ${badgeStyle.fontSize}/${badgeStyle.lineHeight}`,
        padding: badgeStyle.padding,
        radius: badgeStyle.borderRadius,
      },
      unanswered: {
        color: unansweredStyle.color,
        font: `${unansweredStyle.fontWeight} ${unansweredStyle.fontSize}/${unansweredStyle.lineHeight}`,
        margin: unansweredStyle.margin,
      },
    };
  });
  expect(observedOutcomeStyles).toEqual({
    badge: {
      background: 'rgb(138, 195, 74)',
      color: 'rgb(255, 255, 255)',
      font: '400 12px/16px',
      padding: '4px',
      radius: '6px',
    },
    unanswered: {
      color: 'rgb(242, 71, 58)',
      font: '600 16px/24px',
      margin: '8px 0px 0px 16px',
    },
  });

  const geometry = await reviewGeometry(page);
  expect(geometry.main).toEqual({ x: 80, y: 88, width: 1328, height: 780 });
  expect(geometry.headingHeight).toBe(108);
  expect(geometry.questionBarHeight).toBe(40);
  expect(geometry.paginationHeight).toBe(54);
  expect(geometry.splitRatio).toBeGreaterThan(0.6);
  expect(geometry.splitRatio).toBeLessThan(0.62);
  expect(geometry.prevX).toBeLessThan(130);
  expect(geometry.nextRight).toBeGreaterThan(1360);

  const reviewDivider = page.getByRole('separator', { name: 'Resize review columns' });
  await expect(reviewDivider).toHaveAttribute('aria-valuenow', '61');
  await reviewDivider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(reviewDivider).toHaveAttribute('aria-valuenow', '63');
  await page.keyboard.press('ArrowLeft');
  await expect(reviewDivider).toHaveAttribute('aria-valuenow', '61');

  const compactRail = page.locator('.review-icon-rail');
  const sessionMark = page.getByRole('img', { name: 'Review session status' });
  await expect(sessionMark).toHaveText('');
  const compactChrome = await page.locator('.review-screen').evaluate((screen) => {
    const rail = screen.querySelector<HTMLElement>('.review-icon-rail')!.getBoundingClientRect();
    const mark = screen.querySelector<HTMLElement>('[data-review-session-mark]')!;
    const clock = mark.querySelector<HTMLElement>(':scope > span')!.getBoundingClientRect();
    const dot = mark.querySelector<HTMLElement>(':scope > span > i')!.getBoundingClientRect();
    const chevron = mark.querySelector<SVGElement>('.review-session-chevron')!.getBoundingClientRect();
    return {
      railWidth: Math.round(rail.width),
      clock: { width: Math.round(clock.width), height: Math.round(clock.height), radius: getComputedStyle(mark.querySelector(':scope > span')!).borderRadius },
      dot: { width: Math.round(dot.width), height: Math.round(dot.height), background: getComputedStyle(mark.querySelector(':scope > span > i')!).backgroundColor },
      chevron: { width: Math.round(chevron.width), height: Math.round(chevron.height), radius: getComputedStyle(mark.querySelector('.review-session-chevron')!).borderRadius },
      text: mark.textContent,
    };
  });
  expect(compactChrome).toEqual({
    railWidth: 48,
    clock: { width: 24, height: 24, radius: '50%' },
    dot: { width: 5, height: 5, background: 'rgb(242, 71, 58)' },
    chevron: { width: 16, height: 16, radius: '50%' },
    text: '',
  });
  await expect(compactRail.locator(':scope > a')).toHaveCount(10);
  await expect(compactRail.locator(':scope > button')).toHaveCount(1);
  await expect(compactRail.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  await expect(compactRail.getByRole('link', { name: 'QBank' })).toHaveAttribute('href', '/ucat/qbank/practice/subtest');
  expect(await compactRail.locator('[data-shell-icon]').evaluateAll((icons) => icons.map((icon) => icon.getAttribute('data-shell-icon')))).toEqual([
    'home', 'calendar', 'chat', 'live-teaching', 'learn', 'qbank',
    'analytics', 'skill-trainers', 'interviews', 'university-admissions', 'community',
  ]);
  for (const name of ['Help unavailable in review', 'Saved items unavailable in review', 'Notifications unavailable in review', 'Account menu unavailable in review']) {
    await expect(page.getByRole('button', { name })).toBeDisabled();
  }

  const retainedContentStyling = await page.locator('.review-content').evaluate((content) => {
    const stimulus = content.querySelector<HTMLElement>('.review-stimulus')!;
    const handle = content.querySelector<HTMLElement>('.review-divider > span')!;
    const stimulusStyle = getComputedStyle(stimulus);
    const handleStyle = getComputedStyle(handle);
    const handleBox = handle.getBoundingClientRect();
    return {
      passageFontSize: stimulusStyle.fontSize,
      passageLineHeight: stimulusStyle.lineHeight,
      handleWidth: Math.round(handleBox.width),
      handleHeight: Math.round(handleBox.height),
      handleBorderWidth: handleStyle.borderTopWidth,
      handleBorderRadius: handleStyle.borderRadius,
    };
  });
  expect(retainedContentStyling).toEqual({
    passageFontSize: '16px',
    passageLineHeight: '20px',
    handleWidth: 16,
    handleHeight: 24,
    handleBorderWidth: '1px',
    handleBorderRadius: '4px',
  });

  const maiCard = await page.locator('.mai-card').evaluate((card) => {
    const prompt = card.querySelector<HTMLElement>('strong')!;
    const button = card.querySelector<HTMLElement>('button')!;
    const avatar = card.querySelector<HTMLElement>('[data-mai-avatar="assistant"]')!;
    const avatarBox = avatar.getBoundingClientRect();
    return {
      promptHeight: Math.round(prompt.getBoundingClientRect().height),
      buttonHeight: Math.round(button.getBoundingClientRect().height),
      buttonWhiteSpace: getComputedStyle(button).whiteSpace,
      avatar: {
        width: Math.round(avatarBox.width),
        height: Math.round(avatarBox.height),
        radius: getComputedStyle(avatar).borderRadius,
        text: avatar.textContent,
        iconCount: avatar.querySelectorAll('svg').length,
      },
    };
  });
  expect(maiCard).toEqual({
    promptHeight: 18,
    buttonHeight: 38,
    buttonWhiteSpace: 'nowrap',
    avatar: { width: 38, height: 38, radius: '50%', text: '', iconCount: 1 },
  });

  const filterControl = page.getByRole('button', { name: 'Filters (0)' });
  await expect(filterControl.locator('svg')).toHaveCount(1);
  await expect(filterControl.locator('svg')).toHaveClass(/lucide-chevron-down/);

  for (const width of [1440, 1024, 900, 769, 768, 600, 390]) {
    await page.setViewportSize({ width, height: 900 });
    if (width <= 600) await expect(page.locator('.review-divider')).toBeHidden();
    else await expect(page.locator('.review-divider')).toBeVisible();
    if (width <= 600) await expect(compactRail).toBeHidden();
    else {
      await expect(compactRail).toBeVisible();
      expect(Math.round((await compactRail.boundingBox())!.width)).toBe(48);
    }
    const containment = await page.locator('.mai-card').evaluate((card) => {
      const cardBox = card.getBoundingClientRect();
      const promptBox = card.querySelector<HTMLElement>('strong')!.getBoundingClientRect();
      const buttonBox = card.querySelector<HTMLElement>('button')!.getBoundingClientRect();
      const answer = card.closest<HTMLElement>('.review-answer')!;
      const answerBox = answer.getBoundingClientRect();
      const widest = Array.from(answer.querySelectorAll<HTMLElement>('*')).reduce((current, element) => element.getBoundingClientRect().right > current.getBoundingClientRect().right ? element : current);
      const descendantRight = widest.getBoundingClientRect().right;
      return {
        promptLeft: promptBox.left,
        promptRight: promptBox.right,
        buttonLeft: buttonBox.left,
        buttonRight: buttonBox.right,
        cardLeft: cardBox.left,
        cardRight: cardBox.right,
        answerOverflow: descendantRight - answerBox.right,
        overflowing: `${widest.tagName}.${widest.className}: ${widest.textContent?.trim().slice(0, 60)}`,
      };
    });
    expect(containment.promptLeft).toBeGreaterThanOrEqual(containment.cardLeft);
    expect(containment.buttonLeft).toBeGreaterThanOrEqual(containment.promptRight);
    expect(containment.buttonRight).toBeLessThanOrEqual(containment.cardRight + 0.5);
    expect(containment.answerOverflow, containment.overflowing).toBeLessThanOrEqual(1);
  }

  await page.setViewportSize({ width: 1280, height: 720 });
  const compactGeometry = await page.locator('.review-main').evaluate((main) => {
    const box = main.getBoundingClientRect();
    const title = main.querySelector<HTMLElement>('.review-heading h1')!;
    const titleBox = title.getBoundingClientRect();
    const titleStyle = getComputedStyle(title);
    const filters = main.querySelector<HTMLElement>('.review-controls > button:last-child')!.getBoundingClientRect();
    const hideAnswers = main.querySelector<HTMLElement>('.review-controls > button:nth-child(2)')!.getBoundingClientRect();
    return {
      main: { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) },
      titleX: Math.round(titleBox.x),
      titleY: Math.round(titleBox.y),
      titleFont: `${titleStyle.fontWeight} ${titleStyle.fontSize}/${titleStyle.lineHeight}`,
      hideAnswers: { x: Math.round(hideAnswers.x), y: Math.round(hideAnswers.y), width: Math.round(hideAnswers.width), height: Math.round(hideAnswers.height) },
      filters: { x: Math.round(filters.x), y: Math.round(filters.y), width: Math.round(filters.width), height: Math.round(filters.height) },
    };
  });
  expect(compactGeometry).toEqual({
    main: { x: 48, y: 56, width: 1232, height: 664 },
    titleX: 104,
    titleY: 148,
    titleFont: '600 24px/32px',
    hideAnswers: { x: 904, y: 125, width: 135, height: 42 },
    filters: { x: 1048, y: 125, width: 176, height: 42 },
  });

  await page.setViewportSize({ width: 768, height: 1024 });
  await expect(page.locator('.review-icon-rail')).toHaveCSS('width', '48px');
  await expect(page.locator('.review-divider')).toBeVisible();
  expect(await page.locator('.review-screen').evaluate((screen) => screen.scrollWidth <= screen.clientWidth)).toBe(true);

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileMain = await page.locator('.review-main').boundingBox();
  expect(mobileMain && { x: Math.round(mobileMain.x), width: Math.round(mobileMain.width) }).toEqual({ x: 16, width: 358 });
  await expect(page.locator('.review-controls')).toBeHidden();
  await expect(page.locator('.review-divider')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Report', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to results' })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole('button', { name: 'Hide Answers' }).click();
  await expect(page.getByRole('button', { name: 'Show Answers' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Correct Answer', { exact: true })).toBeHidden();
  await expect(page.getByText('You did not answer the question')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Explain Answer' })).toBeHidden();
  await page.getByRole('button', { name: 'Show Answers' }).click();

  await page.getByRole('button', { name: 'Bookmark question' }).click();
  await expect(page.getByRole('button', { name: 'Bookmark question' })).toHaveAttribute('aria-pressed', 'true');
  const notesTrigger = page.getByRole('button', { name: 'My Notes' });
  await expect(notesTrigger).toHaveAttribute('aria-expanded', 'false');
  await notesTrigger.click();
  await expect(notesTrigger).toHaveAttribute('aria-expanded', 'true');
  const noteInput = page.getByPlaceholder('Add a note for this question');
  await expect(noteInput).toBeFocused();
  await noteInput.fill('Re-read the return-policy sentence.');
  await page.getByRole('button', { name: 'ADD NOTE' }).click();
  await expect(page.getByPlaceholder('Add a note for this question')).toBeHidden();

  await page.reload();
  await expect(page.getByRole('button', { name: 'Bookmark question' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'My Notes' }).click();
  await expect(page.getByPlaceholder('Add a note for this question')).toHaveValue('Re-read the return-policy sentence.');
  await page.getByRole('button', { name: 'Close notes' }).click();
  await expect(page.getByRole('button', { name: 'My Notes' })).toBeFocused();

  const reportTrigger = page.getByRole('button', { name: 'Report', exact: true });
  await reportTrigger.click();
  const reportDialog = page.getByRole('dialog', { name: 'Report a question' });
  await expect(reportDialog).toBeVisible();
  await expect(reportDialog.getByRole('button', { name: 'CLOSE' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(reportDialog.getByRole('button', { name: 'CLOSE' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(reportDialog).toBeHidden();
  await expect(reportTrigger).toBeFocused();

  let metadataWrite = 0;
  await page.route(`**/api/attempts/${attemptId}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    metadataWrite += 1;
    const response = await route.fetch();
    if (metadataWrite === 1) await new Promise((resolve) => setTimeout(resolve, 180));
    await route.fulfill({ response });
  });
  await page.getByRole('button', { name: 'Bookmark question' }).click();
  await page.locator('.review-metadata select').selectOption({ label: 'Knowledge gap' });
  await expect(page.getByRole('button', { name: 'Bookmark question' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.review-metadata select')).toHaveValue('Knowledge gap');
  expect(metadataWrite).toBe(2);

  await page.getByRole('button', { name: 'Filters (0)' }).click();
  const filter = page.getByRole('listbox', { name: 'Filters' });
  await page.keyboard.press('Escape');
  await expect(filter).toBeHidden();
  await expect(page.getByRole('button', { name: 'Filters (0)' })).toBeFocused();
  await page.getByRole('button', { name: 'Filters (0)' }).click();
  await expect(filter.getByRole('option', { name: 'Over-Time' })).toBeDisabled();
  await expect(filter.getByRole('option', { name: /Incorrect/ })).toContainText('1');
  await expect(filter.getByRole('option', { name: /Flagged/ })).toContainText('0');
  await expect(filter.getByRole('option', { name: /Not yet reviewed/ })).toBeEnabled();
  await filter.getByRole('option', { name: /Not yet reviewed/ }).click();
  await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/1$`));
  await expect(page.locator('.review-pagination > div button')).toHaveCount(6);
  await expect(page.getByRole('button', { name: 'PREV' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'NEXT' })).toBeEnabled();
  await page.getByRole('button', { name: 'NEXT' }).click();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/2$`));
  await expect(page.locator('.review-pagination > div button')).toHaveCount(6);
  await expect(page.locator('.review-pagination > div').getByRole('button', { name: '1', exact: true })).toBeVisible();
  await expect(page.locator('.review-pagination > div').getByRole('button', { name: '2', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'NEXT' })).toBeEnabled();

  await page.getByRole('button', { name: 'Filters (1)' }).click();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.locator('.review-pagination > div').getByRole('button', { name: '1', exact: true }).click();
  await page.getByRole('button', { name: 'Filters (0)' }).click();
  await filter.getByRole('option', { name: /Incorrect/ }).click();
  await expect(page.getByRole('button', { name: 'Filters (1)' })).toBeFocused();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/2$`));
  await expect(page.locator('.review-pagination > div button')).toHaveCount(1);
  await expect(page.getByText('Your answer was incorrect')).toBeVisible();

  await page.getByRole('button', { name: 'Filters (1)' }).click();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await page.locator('.review-pagination > div').getByRole('button', { name: '1', exact: true }).click();
  await page.getByRole('button', { name: 'NEXT' }).click();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/2$`));
  await expect(page.getByText('Your answer was incorrect')).toBeVisible();

  const before = await page.locator('.review-stimulus').boundingBox();
  const divider = await page.locator('.review-divider').boundingBox();
  expect(before).not.toBeNull();
  expect(divider).not.toBeNull();
  await page.mouse.move(divider!.x + divider!.width / 2, divider!.y + 100);
  await page.mouse.down();
  await page.mouse.move(700, divider!.y + 100);
  await page.mouse.up();
  await expect.poll(async () => Math.round((await page.locator('.review-stimulus').boundingBox())?.width ?? 0)).toBe(620);
});

test('Review keeps single-choice and TFCT answer-state badges below option text and outside poll columns', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);

  for (const questionNumber of [1, 2]) {
    await page.goto(`/review/${attemptId}/${questionNumber}`);
    await expect(page.locator('.correct-answer-badge')).toHaveText('Correct Answer');
    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 960, height: 627 },
      { width: 390, height: 800 },
    ]) {
      await page.setViewportSize(viewport);
      await expectCorrectBadgePlacement(page);
    }
  }

  await page.goto(`/review/${attemptId}/2`);
  await expect(page.locator('.your-answer-badge')).toHaveText('Your Answer');
  const answerBadgeStyles = await page.locator('.review-answer').evaluate((answer) => {
    const style = (selector: string) => {
      const element = answer.querySelector<HTMLElement>(selector)!;
      const computed = getComputedStyle(element);
      const bounds = element.getBoundingClientRect();
      return {
        background: computed.backgroundColor,
        color: computed.color,
        font: `${computed.fontWeight} ${computed.fontSize}/${computed.lineHeight}`,
        padding: computed.padding,
        radius: computed.borderRadius,
        height: bounds.height,
        width: bounds.width,
      };
    };
    return {
      selected: style('.your-answer-badge'),
      correct: style('.correct-answer-badge'),
    };
  });
  expect(answerBadgeStyles.selected).toMatchObject({
    background: 'rgb(242, 71, 58)',
    color: 'rgb(255, 255, 255)',
    font: '400 12px/16px',
    padding: '4px',
    radius: '6px',
    height: 24,
  });
  expect(answerBadgeStyles.correct).toMatchObject({
    background: 'rgb(138, 195, 74)',
    color: 'rgb(255, 255, 255)',
    font: '400 12px/16px',
    padding: '4px',
    radius: '6px',
    height: 24,
  });
  expect(answerBadgeStyles.selected.width).toBeGreaterThan(70);
  expect(answerBadgeStyles.selected.width).toBeLessThan(90);
  expect(answerBadgeStyles.correct.width).toBeGreaterThan(85);
  expect(answerBadgeStyles.correct.width).toBeLessThan(105);
});

test('Review matches the measured unanswered five-statement DM state responsively', async ({ page, request }) => {
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'DM', questionCount: 1, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as { id: string };
  expect((await request.post(`http://127.0.0.1:4173/api/attempts/${attempt.id}/submit`)).ok()).toBeTruthy();

  await page.goto(`/review/${attempt.id}/1`);
  const statements = page.locator('.review-statement');
  await expect(statements).toHaveCount(5);
  await expect(statements.locator('b', { hasText: 'Correct Answer' })).toHaveCount(5);
  await expect(statements.locator('.unanswered-statement-feedback')).toHaveCount(5);
  await expect(statements.locator('.unanswered-statement-feedback')).toHaveText(Array(5).fill('You did not answer the question'));
  await expect(statements.locator(':scope > h4', { hasText: 'Explanation:' })).toHaveCount(5);

  for (const viewport of [
    { width: 960, height: 627 },
    { width: 390, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    const measured = await page.locator('.review-answer').evaluate((answer) => {
      const badge = answer.querySelector<HTMLElement>('.review-statement b')!;
      const feedback = answer.querySelector<HTMLElement>('.unanswered-statement-feedback')!;
      const badgeStyle = getComputedStyle(badge);
      const feedbackStyle = getComputedStyle(feedback);
      const badgeBounds = badge.getBoundingClientRect();
      return {
        badge: {
          background: badgeStyle.backgroundColor,
          color: badgeStyle.color,
          font: `${badgeStyle.fontWeight} ${badgeStyle.fontSize}/${badgeStyle.lineHeight}`,
          padding: badgeStyle.padding,
          radius: badgeStyle.borderRadius,
          height: badgeBounds.height,
          width: badgeBounds.width,
        },
        feedback: {
          color: feedbackStyle.color,
          font: `${feedbackStyle.fontWeight} ${feedbackStyle.fontSize}/${feedbackStyle.lineHeight}`,
          marginLeft: feedbackStyle.marginLeft,
        },
        overflow: answer.scrollWidth - answer.clientWidth,
        documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(measured.badge).toMatchObject({
      background: 'rgb(138, 195, 74)',
      color: 'rgb(255, 255, 255)',
      font: '400 12px/16px',
      padding: '4px',
      radius: '6px',
      height: 24,
    });
    expect(measured.badge.width).toBeGreaterThan(85);
    expect(measured.badge.width).toBeLessThan(105);
    expect(measured.feedback).toEqual({
      color: 'rgb(242, 71, 58)',
      font: '600 16px/24px',
      marginLeft: '24px',
    });
    expect(measured.overflow).toBeLessThanOrEqual(1);
    expect(measured.documentOverflow).toBeLessThanOrEqual(1);
  }
});

test('Results and Review redirect unfinished attempts to the active question flow', async ({ page, request }) => {
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as { id: string };

  await page.goto(`/results/${attempt.id}`);
  await expect(page).toHaveURL(new RegExp(`/attempt/${attempt.id}$`));
  await page.goto(`/review/${attempt.id}/1`);
  await expect(page).toHaveURL(new RegExp(`/attempt/${attempt.id}$`));
});

test('Review renders only explicitly classified private question and explanation media', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  const requestedPaths: string[] = [];
  page.on('request', (browserRequest) => requestedPaths.push(new URL(browserRequest.url()).pathname));
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z8wAAAABJRU5ErkJggg==', 'base64');
  await page.route(`**/api/attempts/${attemptId}/imported-assets/question/vr/question.png`, async (route) => route.fulfill({ status: 200, contentType: 'image/png', body: pixel }));
  await page.route(`**/api/attempts/${attemptId}/imported-assets/explanation/vr/explanation.png`, async (route) => route.fulfill({ status: 200, contentType: 'image/png', body: pixel }));
  await page.route(`**/api/attempts/${attemptId}`, async (route) => {
    const response = await route.fetch();
    if (route.request().method() !== 'GET') return route.fulfill({ response });
    const body = await response.json() as { review?: Array<{ assets?: Array<{ path: string; role: string; view?: string }> }> };
    if (!body.review?.[0]) return route.fulfill({ response, json: body });
    const otherAttemptId = '22222222-2222-4222-8222-222222222222';
    body.review[0].assets = [
      { path: `/api/attempts/${attemptId}/imported-assets/question/vr/question.png`, role: 'question', view: 'Synthetic review chart' },
      { path: `/api/attempts/${attemptId}/imported-assets/question/vr/missing.png`, role: 'question' },
      { path: `/api/attempts/${attemptId}/imported-assets/explanation/vr/explanation.png`, role: 'explanation', view: 'Synthetic worked solution' },
      { path: `/api/attempts/${attemptId}/imported-assets/source-capture/vr/capture.png`, role: 'source-capture', view: 'Hidden source capture' },
      { path: `/api/attempts/${otherAttemptId}/imported-assets/question/vr/other.png`, role: 'question', view: 'Hidden other attempt' },
      { path: `/api/attempts/${attemptId}/imported-assets/question/vr/query.png?raw=1`, role: 'question', view: 'Hidden query media' },
      { path: `/api/attempts/${attemptId}/imported-assets/QUESTION/vr/case.png`, role: 'question', view: 'Hidden wrong case' },
      { path: `/api/attempts/${attemptId}/imported-assets/question/vr/mismatch.png`, role: 'explanation', view: 'Hidden role mismatch' },
      { path: '/api/imported-assets/vr/unscoped.png', role: 'question', view: 'Hidden unscoped media' },
      { path: 'https://example.invalid/unsafe.png', role: 'explanation', view: 'Hidden external media' },
    ];
    await route.fulfill({ response, json: body });
  });

  await page.goto(`/review/${attemptId}/1`);
  const questionMedia = page.getByRole('group', { name: 'Question images' });
  const explanationMedia = page.getByRole('group', { name: 'Explanation images' });
  await expect(questionMedia.getByRole('img', { name: 'Synthetic review chart' })).toBeVisible();
  await expect(questionMedia.getByRole('img', { name: 'Question image 2 unavailable' })).toBeVisible();
  await expect(explanationMedia.getByRole('img', { name: 'Synthetic worked solution' })).toBeVisible();
  await expect(page.getByRole('img', { name: /Hidden source capture|Hidden other attempt|Hidden query media|Hidden wrong case|Hidden role mismatch|Hidden unscoped media|Hidden external media/ })).toHaveCount(0);

  for (const width of [1280, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const group of [questionMedia, explanationMedia]) {
      const overflow = await group.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        return Array.from(element.querySelectorAll<HTMLElement>('img, [role="img"]')).some((child) => {
          const childBounds = child.getBoundingClientRect();
          return childBounds.left < bounds.left - 0.5 || childBounds.right > bounds.right + 0.5;
        });
      });
      expect(overflow).toBe(false);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  }

  expect(requestedPaths).not.toContain(`/api/attempts/${attemptId}/imported-assets/source-capture/vr/capture.png`);
  expect(requestedPaths).not.toContain('/api/imported-assets/vr/unscoped.png');
  expect(requestedPaths).not.toContain('/unsafe.png');
});

async function submittedPractice(request: APIRequestContext) {
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 8, mode: 'timed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json();

  for (const [questionId, value] of [['fx-vr-01', 'C'], ['fx-vr-02', 'False']]) {
    const saved = await request.patch(`http://127.0.0.1:4173/api/attempts/${attempt.id}`, {
      data: { response: { questionId, value } },
    });
    expect(saved.ok()).toBeTruthy();
  }

  const submitted = await request.post(`http://127.0.0.1:4173/api/attempts/${attempt.id}/submit`);
  expect(submitted.ok()).toBeTruthy();
  return attempt.id as string;
}

async function reviewGeometry(page: Page) {
  return page.locator('.review-main').evaluate((main) => {
    const round = (box: DOMRect) => ({
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.round(box.width),
      height: Math.round(box.height),
    });
    const mainBox = main.getBoundingClientRect();
    const heading = main.querySelector<HTMLElement>('.review-heading')!.getBoundingClientRect();
    const questionBar = main.querySelector<HTMLElement>('.review-questionbar')!.getBoundingClientRect();
    const content = main.querySelector<HTMLElement>('.review-content')!.getBoundingClientRect();
    const stimulus = main.querySelector<HTMLElement>('.review-stimulus')!.getBoundingClientRect();
    const pagination = main.querySelector<HTMLElement>('.review-pagination')!.getBoundingClientRect();
    const prev = main.querySelector<HTMLElement>('.review-pagination > button:first-child')!.getBoundingClientRect();
    const next = main.querySelector<HTMLElement>('.review-pagination > button:last-child')!.getBoundingClientRect();
    return {
      main: round(mainBox),
      headingHeight: Math.round(heading.height),
      questionBarHeight: Math.round(questionBar.height),
      paginationHeight: Math.round(pagination.height),
      splitRatio: stimulus.width / content.width,
      prevX: Math.round(prev.x),
      nextRight: Math.round(next.right),
    };
  });
}

async function expectCorrectBadgePlacement(page: Page) {
  const placement = await page.locator('.review-option', { has: page.locator('.correct-answer-badge') }).evaluate((row) => {
    const optionText = row.querySelector<HTMLElement>('.review-option-copy > span')!.getBoundingClientRect();
    const copy = row.querySelector<HTMLElement>('.review-option-copy')!.getBoundingClientRect();
    const badge = row.querySelector<HTMLElement>('.correct-answer-badge')!.getBoundingClientRect();
    const poll = row.querySelector<HTMLElement>('em')!.getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    return {
      badgeTop: badge.top,
      badgeLeft: badge.left,
      badgeRight: badge.right,
      optionTextBottom: optionText.bottom,
      optionTextLeft: optionText.left,
      copyRight: copy.right,
      pollLeft: poll.left,
      rowRight: rowBox.right,
      contentRight: row.closest<HTMLElement>('.review-answer')!.getBoundingClientRect().right,
      documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  expect(placement.badgeTop).toBeGreaterThanOrEqual(placement.optionTextBottom - 0.5);
  expect(Math.abs(placement.badgeLeft - placement.optionTextLeft)).toBeLessThanOrEqual(1);
  expect(placement.badgeRight).toBeLessThanOrEqual(placement.copyRight + 0.5);
  expect(placement.badgeRight).toBeLessThanOrEqual(placement.pollLeft + 0.5);
  expect(placement.rowRight).toBeLessThanOrEqual(placement.contentRight + 0.5);
  expect(placement.documentOverflow).toBeLessThanOrEqual(1);
}
