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
      await expect(page.locator('.setup-rail .setup-step').first()).toBeHidden();
      await expect(page.getByRole('button', { name: 'Subtest', exact: true })).toBeVisible();
    }

    await expectNoHorizontalOverflow(page);
  }
});

test('Practice preserves non-default timing choices and validates the actual start after resizing', async ({ page, request }) => {
  const api = 'http://127.0.0.1:4173/api';
  expect((await request.post(`${api}/test/reset`)).ok()).toBeTruthy();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  const timed = page.getByRole('tab', { name: 'TIMED', exact: true });
  const untimed = page.getByRole('tab', { name: 'UNTIMED', exact: true });
  const eight = page.getByRole('button', { name: '4 mins, 0 seconds — 8 Questions', exact: true });
  const units = page.getByRole('spinbutton', { name: 'Number of units' });
  const start = page.getByRole('button', { name: 'START PRACTICE' });
  await eight.click();
  for (const width of [1024, 769, 768, 390, 1440]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(timed).toHaveAttribute('aria-selected', 'true');
    await expect(eight).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('tabpanel').getByRole('button', { pressed: true })).toHaveCount(1);
    await expect(start).toBeEnabled();
    await expectNoHorizontalOverflow(page);
  }

  await timed.press('End');
  await expect(untimed).toBeFocused();
  await units.fill('0');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(units).toHaveValue('0');
  await expect(units).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('status')).toHaveText('Number of units must be at least 1.');
  await expect(start).toBeDisabled();
  await units.fill('2');
  for (const viewport of [
    { width: 844, height: 390 }, { width: 1024, height: 768 },
    { width: 1920, height: 1080 }, { width: 768, height: 900 }, { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(untimed).toHaveAttribute('aria-selected', 'true');
    await expect(units).toHaveValue('2');
    await expect(units).toHaveAttribute('aria-invalid', 'false');
    await expect(page.getByText('8 Questions', { exact: true })).toBeVisible();
    await expect(start).toBeEnabled();
    await start.click({ trial: true });
    await expectNoHorizontalOverflow(page);
  }

  const created = page.waitForResponse((response) => response.url().endsWith('/api/attempts') && response.request().method() === 'POST');
  await start.click();
  const response = await created;
  expect(response.status()).toBe(201);
  const attempt = await response.json() as { id: string };
  try {
    expect(response.request().postDataJSON()).toMatchObject({ activityType: 'practice', section: 'VR', mode: 'untimed', questionCount: 8 });
    await expect(page).toHaveURL(new RegExp(`/attempt/${attempt.id}$`));
    await expect(page.locator('.exam-status')).toContainText('1 of 8');
    await expect(page.locator('.exam-status')).toContainText('Time elapsed');
  } finally {
    await page.close();
    expect((await request.delete(`${api}/attempts/${attempt.id}`)).ok()).toBeTruthy();
  }
});

test('Practice links open History and both mock catalogues without starting attempts or losing the setup route', async ({ page }) => {
  const writes: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/attempts') && request.method() !== 'GET') writes.push(`${request.method()} ${path}`);
  });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByText('View previous attempts', { exact: true }).click();
  await expect(page).toHaveURL(/\/ucat\/qbank\/history$/);
  await expect(page.getByRole('heading', { name: 'QBank History' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/practice\/subtest$/);
  await page.getByRole('button', { name: /Decision Making/ }).click();
  await page.getByRole('button', { name: 'All Decision Making Question Types' }).click();
  for (const [label, route, width] of [
    ['Subtest Mock', '/ucat/qbank/subtest-mocks', 1440],
    ['Full Mock', '/ucat/qbank/full-exam-mocks', 390],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await page.getByRole('tabpanel').getByText(label, { exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${route}$`));
    await expect(page.getByRole('heading', { name: `${label}s`, exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/practice\/time$/);
    await expect(page.getByRole('button', { name: '5 mins, 17 seconds — 5 Questions', exact: true })).toBeEnabled();
    await expectNoHorizontalOverflow(page);
  }
  expect(writes).toEqual([]);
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

test('Review tour reveals the actual question rail above the fold on short landscape screens', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 667, height: 320 });
  await page.goto(`/review/${id}/4`);
  const help = page.getByRole('button', { name: 'Help', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Page Tour' });
  await help.click();
  await page.getByRole('button', { name: 'Page Tour' }).click();
  const finish = dialog.getByRole('button', { name: 'GOT IT' });
  const next = dialog.getByRole('button', { name: 'NEXT' });
  await expect(next).toBeVisible();
  for (let step = 0; step < 9 && !await finish.isVisible(); step++) await next.click();
  await expect(finish).toBeVisible();
  for (const [width, height] of [[667, 320], [390, 844], [568, 320], [769, 320], [667, 320]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => dialog.evaluate((tour) => {
      const footer = document.querySelector('.review-pagination')!.getBoundingClientRect();
      const header = document.querySelector('.review-topbar')!.getBoundingClientRect();
      const mask = tour.querySelector('.tour-window')!.getBoundingClientRect();
      const card = tour.querySelector('.tour-card')!.getBoundingClientRect();
      return {
        reachable: footer.top >= header.bottom - 1 && footer.bottom <= innerHeight + 1,
        highlighted: mask.top <= footer.top + 1 && mask.bottom >= footer.bottom - 1
          && mask.left <= footer.left + 1 && mask.right >= footer.right - 1,
        uncovered: card.bottom <= footer.top || card.top >= footer.bottom,
        inside: card.top >= 0 && card.left >= 0 && card.bottom <= innerHeight + 1 && card.right <= innerWidth + 1,
      };
    })).toEqual({ reachable: true, highlighted: true, uncovered: true, inside: true });
    await expect(finish).toBeInViewport();
  }
  await finish.click();
  await expect(dialog).toBeHidden();
  await expect(help).toBeFocused();
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 4');
  await expect(page).toHaveURL(`/review/${id}/4`);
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

test('DM Results keeps summary, details and actions separate through a phone round trip', async ({ page, request }) => {
  const attemptId = await submittedPractice(request, 'DM');
  await page.goto(`/results/${attemptId}`);
  const layout = page.locator('.results-layout');
  await expect(page.getByRole('heading', { name: 'Decision Making #1' })).toBeVisible();
  const loadedAt = await page.evaluate(() => performance.timeOrigin);
  for (const width of [1440, 1024, 960, 900, 769, 768, 600, 390, 320, 1440]) {
    await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
    await expectNoHorizontalOverflow(page);
    const boxes = await layout.evaluate(container =>
      ['.attempt-summary', '.result-detail', '.result-actions'].map(selector => {
        const { left, right, top, bottom } = container.querySelector(selector)!.getBoundingClientRect();
        return { selector, left, right, top, bottom };
      }),
    );
    for (const [i, a] of boxes.entries()) {
      expect(a.right, `${a.selector} width at ${width}px`).toBeGreaterThan(a.left);
      expect(a.bottom, `${a.selector} height at ${width}px`).toBeGreaterThan(a.top);
      for (const b of boxes.slice(i + 1)) {
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        expect(Math.min(overlapX, overlapY), `${a.selector} and ${b.selector} at ${width}px`).toBeLessThanOrEqual(0.5);
      }
    }
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(loadedAt);
  }
});

test.describe('Mobile result question selection', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('tapping a result number opens that exact exam question even after reviewing another one', async ({ page, request }) => {
    expect((await request.post('http://127.0.0.1:4173/api/test/reset')).ok()).toBeTruthy();
    await page.goto('/ucat/qbank/practice/subtest');
    await page.getByRole('button', { name: /Verbal Reasoning/ }).tap();
    await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).tap();
    await page.getByRole('button', { name: /4 mins, 0 seconds — 8 Questions/ }).tap();
    await page.getByRole('button', { name: 'START PRACTICE' }).tap();
    await expect(page.locator('.exam-status')).toContainText('1 of 8');
    const attemptId = new URL(page.url()).pathname.split('/').at(-1);
    const prompts = new Map<number, string>();
    for (const number of [6, 8]) {
      await page.getByRole('button', { name: 'Navigator', exact: true }).tap();
      const dialog = page.getByRole('dialog', { name: 'Navigator' });
      await dialog.getByRole('button', { name: `Question ${number}`, exact: true }).tap();
      await expect(page.locator('.exam-status')).toContainText(`${number} of 8`);
      prompts.set(number, await page.locator('.answer-pane h2').innerText());
      if (number === 6) await page.locator('.option-row').first().tap();
    }
    expect(prompts.get(6)).not.toBe(prompts.get(8));
    await page.getByRole('button', { name: 'Next', exact: true }).tap();
    await page.getByRole('button', { name: 'End Review' }).tap();
    await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).tap();
    await expect(page).toHaveURL(`/results/${attemptId}`);
    await page.getByRole('button', { name: 'GROUP BY UNIT' }).tap();
    await expect(page.getByRole('heading', { name: 'Performance by unit' })).toBeVisible();
    await page.getByRole('button', { name: 'QUESTION', exact: true }).tap();

    for (const [number, prompt] of prompts) {
      await page.locator('.timing-chart').getByText(String(number), { exact: true }).tap();
      await expect(page).toHaveURL(`/review/${attemptId}/${number}`);
      await expect(page.locator('.review-questionbar strong')).toHaveText(`Question ${number}`);
      await expect(page.locator('.review-answer h2')).toHaveText(prompt);
      await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText(String(number));
      await page.reload();
      await expect(page.locator('.review-answer h2')).toHaveText(prompt);
      await expectNoHorizontalOverflow(page);
      await page.getByRole('link', { name: 'Back to results' }).tap();
      await expect(page).toHaveURL(`/results/${attemptId}`);
    }
  });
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
  await expect(summary.getByRole('link', { name: 'REVIEW QUESTIONS' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Per-question outcomes' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Per-question outcomes' })).toHaveCount(0);
  await expect(page.locator('.timing-chart')).toHaveCount(0);
  const myPerformance = page.locator('.performance-row').filter({ hasText: 'My Performance' });
  await expect(myPerformance).toContainText('Unavailable');
  await expect(myPerformance.locator('b')).toHaveCount(0);

  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  await expect(page.getByText('Unit performance is unavailable for this attempt.')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.goto(`/review/${attemptId}/1`);
  await page.getByRole('link', { name: 'Back to results' }).click();
  await expect(page).toHaveURL(`/results/${attemptId}`);
  await expect(page.getByText('Question outcomes are unavailable for this attempt.')).toBeVisible();
});

test('Full Mocks keeps the availability message clear of the launch controls during resize', async ({ page }) => {
  await page.goto('/ucat/qbank/full-exam-mocks');
  const metric = page.getByRole('button', { name: 'Percentile', exact: true });
  const section = page.getByRole('button', { name: 'Quantitative Reasoning', exact: true });
  await metric.click();
  await section.click();
  const notice = page.getByText(/Quantitative Reasoning Percentile data is unavailable/);
  const launch = page.getByRole('button', { name: /LAUNCH NEXT MOCK/ });
  for (const width of [1440, 1024, 1023, 769, 768, 390, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(metric).toHaveAttribute('aria-pressed', 'true');
    await expect(section).toHaveAttribute('aria-pressed', 'true');
    await expect(notice).toBeVisible();
    await expect(launch).toBeEnabled();
    // Check the actual lines of text, since the chart background intentionally
    // sits behind both the notice and the rehearsal controls.
    await expect.poll(() => notice.evaluate((message) => {
      const text = document.createRange();
      text.selectNodeContents(message);
      const lines = Array.from(text.getClientRects()).filter((line) => line.width && line.height);
      const controls = Array.from(document.querySelectorAll('.launch-panel > *'));
      if (!lines.length || !controls.length) return ['missing notice text or launch controls'];
      return controls.filter((control) => {
        const box = control.getBoundingClientRect();
        return lines.some((line) => line.left < box.right && line.right > box.left && line.top < box.bottom && line.bottom > box.top);
      }).map((control) => control.className || control.tagName);
    }), { message: `Launch elements obscuring the availability text at ${width}px` }).toEqual([]);
    await launch.click({ trial: true });
    await expectNoHorizontalOverflow(page);
  }
});

test('Mock instructions contain focus and restore it to the trigger on dismissal', async ({ page }) => {
  await page.goto('/ucat/qbank/full-exam-mocks');
  const trigger = page.getByRole('button', { name: 'Rehearsal guide' });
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

test('Calendar keeps month and week dates isolated with truthful navigation and responsive controls', async ({ page }) => {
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
  const week = page.getByRole('button', { name: 'WEEK', exact: true });
  await week.click();
  await expect(week).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'MONTH', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.calendar-grid')).toHaveCount(0);
  const weekGrid = page.locator('.calendar-week-grid');
  const days = weekGrid.locator('thead th[aria-label]');
  await expect(days).toHaveCount(7);
  await expect(days.first()).toContainText('Sun');
  await expect(days.last()).toContainText('Sat');
  const rows = weekGrid.locator('tbody tr');
  await expect(rows).toHaveCount(48);
  await expect(rows.first()).toHaveAttribute('data-time', '00:00');
  await expect(rows.last()).toHaveAttribute('data-time', '23:30');
  await expect(weekGrid.locator('tbody td')).toHaveCount(336);
  expect((await weekGrid.locator('tbody td').allTextContents()).every(value => !value.trim())).toBe(true);
  await expect(page.getByRole('status').filter({ hasText: 'No personal events are loaded' })).toBeVisible();
  const beforeWeek = await days.allTextContents();
  await page.getByRole('button', { name: 'Next week', exact: true }).click();
  await expect(week).toHaveAttribute('aria-pressed', 'true');
  await expect(days.first()).not.toHaveText(beforeWeek[0]);
  await page.getByRole('button', { name: 'Previous week', exact: true }).click();
  await expect(days).toHaveText(beforeWeek);
  await page.getByRole('button', { name: 'MONTH', exact: true }).click();
  await expect(monthHeading).toHaveText(labels.previous);
  await expect(weekGrid).toHaveCount(0);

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

async function submittedPractice(request: APIRequestContext, section: 'VR' | 'DM' = 'VR') {
  expect((await request.post('http://127.0.0.1:4173/api/test/reset')).ok()).toBeTruthy();
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section, questionCount: section === 'DM' ? 5 : 4, mode: 'timed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as { id: string };
  expect((await request.post(`http://127.0.0.1:4173/api/attempts/${attempt.id}/submit`)).ok()).toBeTruthy();
  return attempt.id;
}
