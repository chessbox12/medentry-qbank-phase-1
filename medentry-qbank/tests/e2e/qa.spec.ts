import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

test.describe.configure({ mode: 'serial' });

test('Practice changes from the desktop shell to the mobile shell at the observed 768px breakpoint', async ({ page }) => {
  await page.setViewportSize({ width: 769, height: 900 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.evaluate(() => {
    sessionStorage.removeItem('practice-section');
    sessionStorage.removeItem('practice-categories');
  });
  await page.reload();
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await expect(page).toHaveURL(/practice\/category$/);

  for (const expected of [
    { width: 769, pageX: 288, pageWidth: 449, cardWidth: 241, desktop: true },
    { width: 768, pageX: 16, pageWidth: 736, cardWidth: 688, desktop: false },
    { width: 767, pageX: 16, pageWidth: 735, cardWidth: 687, desktop: false },
  ]) {
    await page.setViewportSize({ width: expected.width, height: 900 });
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(expected.width);
    await expect.poll(() => roundedBox(page.locator('.practice-page'))).toEqual({
      x: expected.pageX,
      width: expected.pageWidth,
    });
    await expect.poll(async () => Math.round((await page.locator('.category-card').first().boundingBox())?.width ?? -1)).toBe(expected.cardWidth);

    if (expected.desktop) {
      await expect(page.locator('.sidebar')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Open QBank navigation' })).toBeHidden();
      await expect(page.locator('.setup-rail')).toHaveCSS('display', 'block');
    } else {
      await expect(page.locator('.sidebar')).toBeHidden();
      await expect(page.getByRole('button', { name: 'Open QBank navigation' })).toBeVisible();
      await expect(page.locator('.setup-rail')).toBeHidden();
      await expect(page.getByRole('button', { name: 'Subtest', exact: true })).toBeVisible();
    }

    await expectNoHorizontalOverflow(page);
  }
});

test('Practice rejects malformed or cross-subtest persisted setup instead of crashing or bypassing steps', async ({ page }) => {
  await page.goto('/ucat/qbank/practice/subtest');
  await page.evaluate(() => {
    sessionStorage.setItem('practice-section', 'VR');
    sessionStorage.setItem('practice-categories', JSON.stringify({ legacyCategory: 'Reading Comprehension' }));
  });
  await page.goto('/ucat/qbank/practice/time');
  await expect(page).toHaveURL(/practice\/category$/);
  await expect(page.getByRole('heading', { name: 'Category' })).toBeVisible();

  await page.evaluate(() => {
    sessionStorage.setItem('practice-section', 'VR');
    sessionStorage.setItem('practice-categories', JSON.stringify(['Tables']));
  });
  await page.goto('/ucat/qbank/practice/time');
  await expect(page).toHaveURL(/practice\/category$/);
  await expect(page.getByRole('heading', { name: 'Category' })).toBeVisible();
});

test('Review help card remains horizontally contained through the desktop-to-mobile boundary', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  await page.goto(`/review/${attemptId}/1`);

  for (const width of [1440, 1024, 900, 769, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByText('Need help with this question or solution?')).toBeVisible();
    const containment = await page.locator('.mai-card').evaluate((card) => {
      const cardBox = card.getBoundingClientRect();
      const promptBox = card.querySelector<HTMLElement>('strong')!.getBoundingClientRect();
      const buttonBox = card.querySelector<HTMLElement>('button')!.getBoundingClientRect();
      const answer = card.closest<HTMLElement>('.review-answer')!;
      const answerBox = answer.getBoundingClientRect();
      const descendantRight = Math.max(...Array.from(answer.querySelectorAll<HTMLElement>('*')).map((element) => element.getBoundingClientRect().right));
      return {
        promptLeft: promptBox.left,
        promptRight: promptBox.right,
        buttonLeft: buttonBox.left,
        buttonRight: buttonBox.right,
        cardLeft: cardBox.left,
        cardRight: cardBox.right,
        answerOverflow: descendantRight - answerBox.right,
      };
    });
    expect(containment.promptLeft).toBeGreaterThanOrEqual(containment.cardLeft);
    expect(containment.buttonLeft).toBeGreaterThanOrEqual(containment.promptRight);
    expect(containment.buttonRight).toBeLessThanOrEqual(containment.cardRight + 0.5);
    expect(containment.answerOverflow).toBeLessThanOrEqual(1);
  }
});

test('Results remains contained through the desktop-to-mobile width band', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  await page.goto(`/results/${attemptId}`);

  for (const width of [1440, 1024, 960, 900, 769, 768, 600, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByRole('heading', { name: 'Verbal Reasoning #1' })).toBeVisible();
    const containment = await page.locator('.results-layout').evaluate((layout) => {
      const layoutBox = layout.getBoundingClientRect();
      const summaryBox = layout.querySelector<HTMLElement>('.attempt-summary')!.getBoundingClientRect();
      const detail = layout.querySelector<HTMLElement>('.result-detail')!;
      const detailBox = detail.getBoundingClientRect();
      const descendantRight = Math.max(detailBox.right, ...Array.from(detail.querySelectorAll<HTMLElement>('*')).map((element) => element.getBoundingClientRect().right));
      return {
        layoutLeft: layoutBox.left,
        layoutRight: layoutBox.right,
        summaryLeft: summaryBox.left,
        summaryRight: summaryBox.right,
        summaryBottom: summaryBox.bottom,
        detailLeft: detailBox.left,
        detailRight: detailBox.right,
        detailTop: detailBox.top,
        descendantRight,
      };
    });
    expect(containment.summaryLeft).toBeGreaterThanOrEqual(containment.layoutLeft - 0.5);
    expect(containment.detailRight).toBeLessThanOrEqual(containment.layoutRight + 0.5);
    expect(containment.descendantRight).toBeLessThanOrEqual(containment.layoutRight + 1);
    expect(containment.summaryRight <= containment.detailLeft + 0.5 || containment.summaryBottom <= containment.detailTop + 0.5).toBeTruthy();
    await expectNoHorizontalOverflow(page);
  }
});

test('Results keeps missing score and legacy timing data explicitly unavailable', async ({ page, request }) => {
  const attemptId = await submittedPractice(request);
  await page.route(`**/api/attempts/${attemptId}`, async (route) => {
    const response = await route.fetch();
    const body = await response.json() as Record<string, unknown>;
    delete body.score;
    body.review = [];
    body.timingVersion = null;
    body.elapsedSeconds = 0;
    await route.fulfill({ response, json: body });
  });

  await page.goto(`/results/${attemptId}`);
  const summary = page.locator('.attempt-summary');
  await expect(summary).toContainText('GradeUnavailable');
  await expect(summary).toContainText('Time TakenUnavailable for this legacy attempt');
  await expect(summary.getByRole('button', { name: 'Retry Incorrect Questions' })).toHaveCount(0);
  await expect(page.getByText('Question outcomes are unavailable for this attempt.')).toBeVisible();
  await expect(page.getByRole('img', { name: 'Per-question outcomes' })).toHaveCount(0);
  const myPerformance = page.locator('.performance-row').filter({ hasText: 'My Performance' });
  await expect(myPerformance).toContainText('Unavailable');
  await expect(myPerformance.locator('b')).toHaveCount(0);

  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  await expect(page.getByText('Unit performance is unavailable for this attempt.')).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('Mock instructions contain focus and restore it to the trigger on dismissal', async ({ page }) => {
  await page.goto('/ucat/qbank/full-exam-mocks');
  const trigger = page.getByRole('button', { name: 'How to use mocks' });
  await trigger.click();
  const close = page.getByRole('button', { name: 'GOT IT' });
  await expect(close).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'How to use mocks' })).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('Observed sidebar links, not only deep links, open every truthful boundary page', async ({ page }) => {
  const destinations = [
    ['Calendar', '/ucat/calendar'],
    ['Chat with Mai', '/ucat/chatbot'],
    ['Learn', '/ucat/learn'],
    ['Skill Trainers', '/ucat/skill-trainers'],
    ['Community', '/community'],
  ] as const;
  await page.goto('/ucat/qbank/practice/subtest');
  for (const [label, route] of destinations) {
    await page.getByRole('link', { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${route}$`));
    await expect(page.getByRole('heading', { name: label, exact: true })).toBeVisible();
  }
  await page.close();
});

test('Calendar remains an isolated numeric month shell with truthful navigation and responsive controls', async ({ page }) => {
  const dataRequests: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'fetch' || request.resourceType() === 'xhr') {
      dataRequests.push(new URL(request.url()).pathname);
    }
  });

  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/ucat/calendar');
  const labels = await page.evaluate(() => {
    const today = new Date();
    const format = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
    return {
      current: format.format(today),
      previous: format.format(new Date(today.getFullYear(), today.getMonth() - 1, 1)),
      next: format.format(new Date(today.getFullYear(), today.getMonth() + 1, 1)),
    };
  });
  const monthHeading = page.locator('.calendar-month-navigation h2');

  await expect(monthHeading).toHaveText(labels.current);
  await expect(page.getByRole('table', { name: labels.current })).toBeVisible();
  const cellText = await page.locator('.calendar-grid tbody td').allTextContents();
  expect(cellText).toHaveLength(42);
  expect(cellText.every((value) => /^\d{1,2}$/.test(value.trim()))).toBeTruthy();
  await expect(page.locator('.calendar-grid').getByRole('button')).toHaveCount(0);
  await expect(page.locator('.calendar-grid').getByRole('link')).toHaveCount(0);
  await expect(page.locator('.calendar-page').getByRole('button', { name: /create|add|edit|move|delete|schedule/i })).toHaveCount(0);

  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(monthHeading).toHaveText(labels.previous);
  await expect(page.getByRole('button', { name: 'TODAY' })).toBeEnabled();
  await page.getByRole('button', { name: 'WEEK' }).click();
  await expect(page.getByRole('button', { name: 'WEEK' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'MONTH', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.calendar-grid')).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Week view is not yet verified' })).toBeVisible();

  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(monthHeading).toHaveText(labels.current);
  await expect(page.getByRole('button', { name: 'MONTH', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'WEEK' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('table', { name: labels.current })).toBeVisible();
  await expect(page.getByRole('button', { name: 'TODAY' })).toBeDisabled();

  await page.getByRole('button', { name: 'Next month' }).click();
  await expect(monthHeading).toHaveText(labels.next);
  await expect(page.getByRole('button', { name: 'TODAY' })).toBeEnabled();
  await page.getByRole('button', { name: 'TODAY' }).click();
  await expect(monthHeading).toHaveText(labels.current);
  await expect(page.getByRole('button', { name: 'TODAY' })).toBeDisabled();

  await expect(page.getByRole('link', { name: 'Calendar', exact: true })).toHaveClass(/active/);
  for (const width of [1024, 769, 768, 480, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(monthHeading).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous month' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next month' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'MONTH', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'WEEK' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }

  expect(dataRequests.filter((pathname) => pathname !== '/api/bootstrap')).toEqual([]);
});

async function roundedBox(locator: import('@playwright/test').Locator) {
  const box = await locator.boundingBox();
  return {
    x: Math.round(box?.x ?? -1),
    width: Math.round(box?.width ?? -1),
  };
}

async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
}

async function submittedPractice(request: APIRequestContext) {
  expect((await request.post('http://127.0.0.1:4173/api/test/reset')).ok()).toBeTruthy();
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as { id: string };
  expect((await request.post(`http://127.0.0.1:4173/api/attempts/${attempt.id}/submit`)).ok()).toBeTruthy();
  return attempt.id;
}
