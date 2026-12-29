import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import type { Attempt } from '../../src/types.js';

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ request }) => {
  const response = await request.post('http://127.0.0.1:4173/api/test/reset');
  expect(response.ok()).toBeTruthy();
});

test('Results places one pair of actions after performance below 640px and keeps the selected view', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/results/${id}`);
  const review = page.getByRole('link', { name: 'REVIEW QUESTIONS' });
  const keep = page.getByRole('button', { name: 'KEEP PRACTICING' });
  const question = page.getByRole('button', { name: 'QUESTION', exact: true });
  await expect(review).toHaveCount(1);
  await expect(keep).toHaveCount(1);
  await expect.poll(() => question.evaluate(el => Math.round(el.getBoundingClientRect().left))).toBe(109);
  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  for (const width of [320, 639, 640, 667, 768, 769, 820, 959, 960, 1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.getByRole('heading', { name: 'Performance by unit' })).toBeVisible();
    await expect.poll(() => page.locator('.results-layout').evaluate(el => {
      const detail = el.querySelector('.result-detail')!.getBoundingClientRect();
      const actions = el.querySelector('.result-actions')!.getBoundingClientRect();
      return actions.top >= detail.bottom;
    })).toBe(width < 640);
    if (width < 640) {
      await expect(review).toHaveCSS('width', `${width - 64}px`);
      await expect(keep).toHaveCSS('height', '50px');
    }
    await expect(review).toHaveCount(1);
  }
  await review.click();
  await expect(page).toHaveURL(`/review/${id}/1`);
  await page.goBack();
  await keep.click();
  await expect(page).toHaveURL(/practice\/subtest$/);
});

test('Results keeps the grouping through Review, resets on reload and scopes it to the current visit', async ({ page, request }) => {
  const id = await submittedPractice(request);
  const grouped = page.getByRole('button', { name: 'GROUP BY UNIT' });
  const question = page.getByRole('button', { name: 'QUESTION', exact: true });
  const number = (n: number) => page.locator('.unit-questions').getByRole('link', { name: new RegExp(`^Review Question ${n}:`) });
  await page.goto(`/results/${id}`);
  await grouped.click();
  await number(6).press('Enter');
  await expect(page).toHaveURL(`/review/${id}/6`);
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 6');
  await page.goBack();
  await expect(grouped).toHaveAttribute('aria-pressed', 'true');
  await expect(number(6)).toBeVisible();
  await page.setViewportSize({ width: 640, height: 800 });
  await number(4).click();
  await expect(page).toHaveURL(`/review/${id}/4`);
  await page.getByRole('button', { name: 'NEXT', exact: true }).click();
  await expect(page).toHaveURL(`/review/${id}/5`);
  await page.getByRole('link', { name: 'Back to results' }).click();
  await expect(grouped).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: 'REVIEW QUESTIONS' })).toHaveAttribute('href', `/review/${id}/5`);
  await page.reload();
  await expect(question).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('link', { name: 'REVIEW QUESTIONS' })).toHaveAttribute('href', `/review/${id}/5`);
  await grouped.click();
  await page.getByRole('button', { name: 'KEEP PRACTICING' }).click();
  await expect(page).toHaveURL(/practice\/subtest$/);
  await page.goBack();
  await expect(question).toHaveAttribute('aria-pressed', 'true');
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
  await expect(page.getByRole('group', { name: 'Per-question outcomes' })).toHaveAccessibleDescription(/Question 1: correct.*Question 2: incorrect.*Question 3: unanswered/);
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
  const actions = page.getByRole('navigation', { name: 'Next steps' });
  const openReview = actions.getByRole('link', { name: 'REVIEW QUESTIONS' });
  const keepPracticing = actions.getByRole('button', { name: 'KEEP PRACTICING' });
  expect(await openReview.boundingBox()).toMatchObject({ x: 312, width: 237, height: 48 });
  expect(await keepPracticing.boundingBox()).toMatchObject({ x: 312, width: 237, height: 50 });
  const question = page.getByRole('button', { name: 'QUESTION', exact: true });
  const unit = page.getByRole('button', { name: 'GROUP BY UNIT', exact: true });
  await expect(question).toHaveCSS('font-size', '12px');
  await expect(question).toHaveCSS('font-weight', '600');
  await expect(question).toHaveCSS('letter-spacing', '1.2px');
  await expect(question).toHaveCSS('color', 'rgb(32, 32, 32)');
  await expect(question).toHaveCSS('border-right-color', 'rgb(242, 71, 58)');
  await expect(unit).toHaveCSS('color', 'rgb(160, 160, 160)');
  await expect(unit).toHaveCSS('border-left-width', '0px');
  expect(await question.boundingBox()).toEqual({ x: 1135, y: 206, width: 106, height: 34 });
  expect(await unit.boundingBox()).toEqual({ x: 1241, y: 206, width: 141, height: 34 });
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
    { width: 900, height: 800 },
    { width: 769, height: 800 },
    { width: 768, height: 900 },
    { width: 640, height: 800 },
    { width: 639, height: 800 },
    { width: 600, height: 800 },
    { width: 390, height: 800 },
    { width: 320, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    const containment = await page.locator('.results-page').evaluate((pageCard) => {
      const box = pageCard.getBoundingClientRect();
      const summary = pageCard.querySelector<HTMLElement>('.attempt-summary')!.getBoundingClientRect();
      const detail = pageCard.querySelector<HTMLElement>('.result-detail')!.getBoundingClientRect();
      const segment = pageCard.querySelector<HTMLElement>('.result-segment')!.getBoundingClientRect();
      const chart = pageCard.querySelector<HTMLElement>('.timing-chart')!.getBoundingClientRect();
      const actions = pageCard.querySelector<HTMLElement>('.result-actions')!;
      const buttons = [...actions.querySelectorAll<HTMLElement>('.button')];
      const legend = pageCard.querySelector<HTMLElement>('.chart-legend')!;
      return {
        cardLeft: box.left,
        cardRight: box.right,
        summaryRight: summary.right,
        summaryTop: summary.top,
        summaryBottom: summary.bottom,
        detailLeft: detail.left,
        detailTop: detail.top,
        segmentLeft: segment.left,
        segmentRight: segment.right,
        chartLeft: chart.left,
        chartRight: chart.right,
        actionsRight: actions.getBoundingClientRect().right,
        buttonOverflow: Math.max(...buttons.map(button => button.scrollWidth - button.clientWidth)),
        legendOverflow: legend.scrollWidth - legend.clientWidth,
        documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(containment.documentOverflow).toBeLessThanOrEqual(1);
    expect(containment.segmentLeft).toBeGreaterThanOrEqual(containment.cardLeft - 0.5);
    expect(containment.segmentRight).toBeLessThanOrEqual(containment.cardRight + 0.5);
    expect(containment.chartLeft).toBeGreaterThanOrEqual(containment.cardLeft - 0.5);
    expect(containment.chartRight).toBeLessThanOrEqual(containment.cardRight + 0.5);
    expect(containment.buttonOverflow).toBeLessThanOrEqual(1);
    expect(containment.legendOverflow).toBeLessThanOrEqual(1);
    if (viewport.width >= 640) {
      expect(containment.summaryTop).toBe(containment.detailTop);
      expect(containment.detailLeft - containment.summaryRight).toBeCloseTo(24, 0);
      expect(containment.actionsRight).toBe(containment.summaryRight);
      expect(containment.segmentLeft).toBeGreaterThanOrEqual(containment.detailLeft);
      expect(containment.chartLeft).toBeGreaterThanOrEqual(containment.detailLeft);
      expect(containment.summaryTop).toBe(viewport.width >= 769 ? 204 : 188);
    } else {
      expect(containment.summaryBottom).toBeLessThanOrEqual(containment.detailTop + 0.5);
    }
  }

  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  await expect(page.getByRole('button', { name: 'GROUP BY UNIT' })).toHaveAttribute('aria-pressed', 'true');
  await expect(question).toHaveCSS('color', 'rgb(160, 160, 160)');
  await expect(question).toHaveCSS('border-right-width', '0px');
  await expect(unit).toHaveCSS('border-left-width', '1px');
  await expect(unit).toHaveCSS('color', 'rgb(32, 32, 32)');
  await expect(unit).toHaveCSS('border-left-color', 'rgb(242, 71, 58)');
  await expect(page.getByRole('heading', { name: 'Performance by unit' })).toBeVisible();
  await expect(page.getByText(/Verbal Reasoning · Reading Comprehension/).first()).toBeVisible();
  const units = page.locator('.unit-breakdown > div');
  await expect(units).toHaveCount(2);
  await expect(units.locator('strong')).toHaveText(['1 / 4', '0 / 4']);
  await expect(units.locator('small')).toHaveText(Array(2).fill('Verbal Reasoning · Reading Comprehension / T/F/CT'));
});

test('Results opens the exact submitted question from its bar, number and keyboard selection', async ({ page, request }) => {
  const id = await submittedPractice(request);
  const attempt = await (await request.get(`http://127.0.0.1:4173/api/attempts/${id}`)).json() as Attempt;
  const chart = page.getByRole('group', { name: 'Per-question outcomes' });
  const links = chart.getByRole('link');
  await page.goto(`/results/${id}`);
  await expect(links).toHaveCount(8);
  for (let index = 0; index < 8; index++) {
    await expect(links.nth(index)).toHaveAttribute('href', `/review/${id}/${index + 1}`);
  }
  const checkQuestion = async (number: number) => {
    await expect(page).toHaveURL(`/review/${id}/${number}`);
    await expect(page.locator('.review-questionbar strong')).toHaveText(`Question ${number}`);
    await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText(String(number));
    await expect(page.locator('.review-answer h2')).toHaveText(attempt.review![number - 1].prompt);
    await page.goBack();
    await expect(page.getByRole('link', { name: 'REVIEW QUESTIONS', exact: true })).toHaveAttribute('href', `/review/${id}/${number}`);
  };
  await chart.getByRole('link', { name: 'Review Question 2: incorrect' }).locator('span').click();
  await checkQuestion(2);
  await links.nth(5).locator('small').click();
  await checkQuestion(6);
  await chart.press('End');
  await expect(links.last()).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(links.nth(6)).toBeFocused();
  await page.keyboard.press('Enter');
  await checkQuestion(7);
  await chart.press('Home');
  await expect(links.first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(links.nth(1)).toBeFocused();
});

test('Results grouped questions retain their submitted positions even across nonconsecutive units', async ({ page, request }) => {
  const id = await submittedPractice(request);
  const attempt = await (await request.get(`http://127.0.0.1:4173/api/attempts/${id}`)).json() as Attempt;
  const review = attempt.review!.map((question, index) => ({
    ...question, groupId: index === 7 ? undefined : `unit-${index % 2}`,
  }));
  await page.route(`**/api/attempts/${id}`, (route) => route.request().method() === 'GET'
    ? route.fulfill({ json: { ...attempt, review } }) : route.continue());
  await page.goto(`/results/${id}`);
  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  const units = page.locator('.unit-breakdown');
  await expect(units.getByRole('group', { name: 'Unit 1' }).getByRole('link')).toHaveText(['1', '3', '5', '7']);
  await expect(units.getByRole('group', { name: 'Unit 2' }).getByRole('link')).toHaveText(['2', '4', '6']);
  await expect(units.getByRole('link', { name: /^Unit 2/ })).toHaveAttribute('href', `/review/${id}/2`);
  await expect(units.getByRole('link', { name: /^Question 8/ })).toHaveAttribute('href', `/review/${id}/8`);
  const chart = page.getByRole('group', { name: 'Per-question outcomes' });
  await expect(chart.getByRole('link')).toHaveCount(8);
  await expect(chart.getByRole('link').nth(5)).toHaveAccessibleName('Review Unit 2 · Question 6: unanswered');
  await expect(chart.getByRole('link').nth(6)).toHaveAccessibleName('Review Unit 1 · Question 7: unanswered');
  await expect(chart.getByRole('link').nth(7)).toHaveAccessibleName('Review Question 8: unanswered');
  await page.setViewportSize({ width: 390, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  await units.getByRole('link', { name: 'Review Question 6: unanswered' }).click();
  await expect(page).toHaveURL(`/review/${id}/6`);
  await expect(page.locator('.review-answer h2')).toHaveText(review[5].prompt);
  await page.reload();
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('6');
  await page.getByRole('link', { name: 'Back to results' }).click();
  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  await units.getByRole('link', { name: /^Unit 2/ }).click();
  await expect(page).toHaveURL(`/review/${id}/2`);
  await expect(page.locator('.review-answer h2')).toHaveText(review[1].prompt);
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

test('Completed History opens responsive Results and UCAT View recolours Review without moving its controls or panes', async ({ page, request }) => {
  const id = await submittedPractice(request);
  const desktop = { width: 1280, height: 720 };
  await page.setViewportSize(desktop);
  await page.goto('/ucat/qbank/history');
  await page.locator('.history-row', { hasText: 'Verbal Reasoning #1' }).getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL(`/results/${id}`);
  const review = page.getByRole('link', { name: 'REVIEW QUESTIONS' });
  await expect(review).toHaveCSS('text-decoration-line', 'none');
  await expect(review).toHaveCSS('background-color', 'rgb(242, 71, 58)');
  const reviewBox = (await review.boundingBox())!;
  expect(reviewBox).toMatchObject({ x: 312, width: 198, height: 48 });
  const keepPracticing = page.getByRole('button', { name: 'KEEP PRACTICING' });
  expect(await keepPracticing.boundingBox()).toMatchObject({ x: 312, y: reviewBox.y + 64, width: 198, height: 50 });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await review.boundingBox()).toMatchObject({ x: 32, width: 326, height: 48 });
  expect(await keepPracticing.boundingBox()).toMatchObject({ x: 32, width: 326 });
  await page.setViewportSize(desktop);
  await review.click();
  await expect(page).toHaveURL(`/review/${id}/1`);

  const toggle = page.getByRole('switch', { name: 'UCAT View' });
  const bar = page.locator('.review-questionbar');
  const group = page.locator('.review-display-group');
  const report = bar.getByRole('button', { name: 'Report' });
  const fullscreen = bar.getByRole('button', { name: 'Enter fullscreen' });
  await expect(toggle).not.toBeChecked();
  await expect(bar).toHaveCSS('background-color', 'rgb(249, 249, 249)');
  await expect(report).toHaveCSS('color', 'rgb(255, 145, 2)');
  await expect(group).toHaveCSS('border-color', 'rgb(160, 160, 160)');
  expect(await group.boundingBox()).toMatchObject({ x: 751, width: 289, height: 43 });
  expect(await group.locator('.toggle-control i').boundingBox()).toMatchObject({ x: 764, width: 40, height: 24 });
  expect(await group.locator(':scope > span').boundingBox()).toMatchObject({ x: 903, width: 1, height: 24 });
  await expect(group.locator('.toggle-control')).toHaveCSS('gap', '16px');
  await expect(group.getByRole('button', { name: 'Hide Answers' })).toHaveCSS('font-weight', '500');
  const right = (await bar.boundingBox())!;
  expect(await report.boundingBox()).toMatchObject({ x: right.x + right.width - 141, width: 85, height: 20 });
  await expect(report).toHaveCSS('border-right', '2px solid rgb(224, 224, 224)');
  await expect(bar.locator(':scope > div:last-child > span')).toHaveCSS('border-left', '2px solid rgb(224, 224, 224)');
  expect(await fullscreen.locator('svg').boundingBox()).toMatchObject({ x: right.x + right.width - 40, width: 16, height: 16 });
  const layout = () => page.locator('.review-main').evaluate((main) => {
    const selectors = ['.breadcrumb', 'h1', '.review-controls', '.review-questionbar', '.review-stimulus', '.review-answer', '.review-pagination'];
    return selectors.map((selector) => main.querySelector(selector)!.getBoundingClientRect().toJSON());
  });
  const normal = await layout();
  await group.locator('.toggle-control').click();
  await expect(toggle).toBeChecked();
  await expect(group.locator('.toggle-control i')).toHaveCSS('background-color', 'rgb(242, 71, 58)');
  await expect(bar).toHaveCSS('background-color', 'rgb(43, 108, 165)');
  await expect(bar.getByRole('button', { name: 'Open calculator' }).locator('svg')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(report).toHaveCSS('color', 'rgb(255, 145, 2)');
  await expect(fullscreen).toHaveAttribute('aria-pressed', 'false');
  expect(await layout()).toEqual(normal);
  await toggle.press('Space');
  await expect(toggle).not.toBeChecked();
  await expect(bar).toHaveCSS('background-color', 'rgb(249, 249, 249)');
  expect(await layout()).toEqual(normal);
});

test('Review resizes the heading and toolbar and preserves the icon-only answer control', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.goto(`/review/${id}/1`);
  const heading = page.locator('.review-heading h1');
  const group = page.locator('.review-display-group');
  const toggle = group.getByRole('switch', { name: 'UCAT View' });
  const filters = page.getByRole('button', { name: 'Filters (0)' });
  const hide = group.getByRole('button', { name: 'Hide Answers' });
  const show = group.getByRole('button', { name: 'Show Answers' });
  const explanation = page.getByRole('heading', { name: 'Explain Answer' });

  for (const [width, font, line, filterWidth, answerWidth] of [
    [1280, 24, 32, 176, 135],
    [1279, 24, 32, 128, 135],
    [1024, 24, 32, 128, 135],
    [1023, 16, 24, 128, 40],
    [769, 16, 24, 128, 40],
    [768, 20, 28, 0, 0],
    [640, 20, 28, 0, 0],
    [639, 16, 24, 0, 0],
    [390, 16, 24, 0, 0],
  ]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(heading).toHaveCSS('font-size', `${font}px`);
    await expect(heading).toHaveCSS('line-height', `${line}px`);
    if (!filterWidth) {
      await expect(page.locator('.review-controls')).toBeHidden();
      continue;
    }
    await expect(toggle).toBeVisible();
    await expect(filters).toHaveCSS('width', `${filterWidth}px`);
    await expect(group).toHaveCSS('width', answerWidth === 40 ? '194px' : '289px');
    await expect(hide).toHaveCSS('width', `${answerWidth}px`);
    if (answerWidth === 40) {
      await expect(hide.locator('span')).toBeHidden();
      const box = (await hide.boundingBox())!;
      const icon = (await hide.locator('svg').boundingBox())!;
      expect(icon.x + icon.width / 2).toBe(box.x + box.width / 2);
      expect(icon.y + icon.height / 2).toBe(box.y + box.height / 2);
      await hide.click();
      await expect(show).toHaveAttribute('aria-pressed', 'true');
      await expect(explanation).toBeHidden();
      await show.press('Space');
      await expect(hide).toHaveAttribute('aria-pressed', 'false');
      await expect(explanation).toBeVisible();
    } else {
      await expect(hide.locator('span')).toBeVisible();
    }
  }
  await page.reload();
  await expect(heading).toHaveCSS('font-size', '16px');
  const mobileBar = page.locator('.review-questionbar');
  expect(await mobileBar.boundingBox()).toMatchObject({ x: 16, width: 346, height: 84 });
  expect(await mobileBar.getByRole('button', { name: 'Report' }).boundingBox()).toMatchObject({ x: 271, width: 83 });
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(hide.locator('span')).toBeVisible();
  await expect(filters).toHaveCSS('width', '176px');
});

test('Review restores hidden answers and a restricted rail through the mobile drawer without losing the current question', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/review/${id}/4`);
  const open = page.getByRole('button', { name: 'Open review filters' });
  const drawer = page.getByRole('dialog', { name: 'Filter', exact: true });
  const filters = page.getByRole('button', { name: /^Filters \(\d\)$/ });
  const options = page.getByRole('listbox', { name: 'Filters' });
  const incorrect = options.getByRole('option', { name: /Incorrect/ });
  const show = page.getByRole('button', { name: 'Show Answers' });
  const hide = page.getByRole('button', { name: 'Hide Answers' });
  const numbers = page.locator('.review-pagination > div button');
  const explanation = page.locator('.explanation-block');
  const reading = page.locator('.review-content');
  await hide.click();
  await expect(show).toHaveCSS('width', '141px');
  await expect(show.locator('svg')).toHaveClass(/lucide-eye-off/);
  expect(await page.locator('.toggle-control i').boundingBox()).toMatchObject({ x: 758 });
  await filters.click();
  await incorrect.click();
  await expect(page).toHaveURL(`/review/${id}/2`);
  await expect(numbers).toHaveText(['2']);
  await expect(explanation).toHaveCount(0);
  await page.setViewportSize({ width: 769, height: 844 });
  await expect(show).toHaveCSS('width', '40px');
  await expect(open).toBeHidden();
  await filters.click();
  await expect(incorrect).toHaveAttribute('aria-selected', 'true');
  await page.setViewportSize({ width: 768, height: 844 });
  await expect(open).toBeFocused();
  await expect(page.locator('#review-result-filter')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await open.boundingBox()).toEqual({ x: 0, y: 780, width: 48, height: 48 });
  expect(await open.locator('svg').boundingBox()).toMatchObject({ width: 16, height: 16 });
  await expect(numbers).toHaveText(['2']);
  const position = await reading.evaluate((node) => { node.scrollTop = 48; return node.scrollTop; });
  expect(position).toBeGreaterThan(0);
  await open.press('Enter');
  const toggle = drawer.getByRole('switch', { name: 'UCAT View' });
  await expect(toggle).toBeFocused();
  await expect(drawer).toHaveCSS('background-color', 'rgba(32, 32, 32, 0.4)');
  expect(await drawer.locator('.review-filter-drawer').boundingBox()).toEqual({ x: 0, y: 56, width: 262, height: 788 });
  expect(await drawer.getByRole('button', { name: 'Close review filters' }).boundingBox()).toEqual({ x: 240, y: 780, width: 48, height: 48 });
  expect(await drawer.getByRole('heading').boundingBox()).toMatchObject({ x: 24, y: 80, height: 24 });
  expect(await drawer.locator('.toggle-control i').boundingBox()).toEqual({ x: 24, y: 120, width: 40, height: 24 });
  expect(await show.boundingBox()).toEqual({ x: 24, y: 168, width: 214, height: 38 });
  expect(await filters.boundingBox()).toEqual({ x: 24, y: 250, width: 214, height: 46 });
  await toggle.press('Space');
  await expect(page.locator('.review-questionbar')).toHaveCSS('background-color', 'rgb(43, 108, 165)');
  await show.click();
  await expect(explanation).toBeVisible();
  await expect(drawer).toBeVisible();
  await expect(hide).toHaveAttribute('aria-pressed', 'false');
  await expect(filters).toHaveText('Filters (1)');
  await filters.click();
  await expect(options.getByRole('option')).toHaveCount(3);
  await expect(options.getByRole('option', { name: 'Over-Time' })).toBeDisabled();
  await expect(options.getByRole('option', { name: /Flagged/ })).toBeDisabled();
  await expect(incorrect).toHaveAttribute('aria-selected', 'true');
  expect(await incorrect.boundingBox()).toMatchObject({ width: 212, height: 40 });
  await incorrect.click();
  await expect(incorrect).toHaveAttribute('aria-selected', 'false');
  await expect(filters).toHaveText('Filters (0)');
  await expect(numbers).toHaveCount(8);
  await page.mouse.click(350, 400);
  await expect(drawer).toBeHidden();
  await expect(open).toBeFocused();
  await expect(page).toHaveURL(`/review/${id}/2`);
  expect(await reading.evaluate((node) => node.scrollTop)).toBe(position);
  const prev = page.getByRole('button', { name: 'PREV' });
  expect((await prev.boundingBox())!.x).toBeGreaterThanOrEqual(48);
  await prev.click();
  await expect(page).toHaveURL(`/review/${id}/1`);

  await open.click();
  await hide.click();
  await filters.click();
  await incorrect.click();
  await expect(page).toHaveURL(`/review/${id}/2`);
  await expect(incorrect).toHaveAttribute('aria-selected', 'true');
  await page.setViewportSize({ width: 768, height: 844 });
  await expect(drawer).toBeVisible();
  await page.setViewportSize({ width: 769, height: 844 });
  await expect(filters).toBeFocused();
  await expect(filters).toHaveText('Filters (1)');
  await expect(options).toBeHidden();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole('switch', { name: 'UCAT View' })).toBeChecked();
  await expect(show).toHaveAttribute('aria-pressed', 'true');
  await expect(explanation).toHaveCount(0);
  await expect(numbers).toHaveText(['2']);
  await page.reload();
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('2');
  await expect(numbers).toHaveCount(8);
  await expect(explanation).toBeVisible();
});

test('Review Escape closes the mobile filter drawer without disturbing the open calculator', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/review/${id}/2`);
  const calculator = page.getByRole('dialog', { name: 'Calculator' });
  const display = calculator.locator('.calculator-display');
  const close = calculator.getByRole('button', { name: 'Close calculator' });
  const open = page.getByRole('button', { name: 'Open review filters' });
  const drawer = page.getByRole('dialog', { name: 'Filter', exact: true });
  await page.getByRole('button', { name: 'Open calculator' }).click();
  await expect(close).toBeFocused();
  await page.keyboard.press('7');
  await expect(display).toHaveText('7');
  await open.click();
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(open).toBeFocused();
  await expect(calculator).toBeVisible();
  await expect(display).toHaveText('7');
  await close.click();
  await expect(calculator).toBeHidden();
});

test('Review clears a desktop-only filter on mobile and handles Escape in nested controls and fallback fullscreen', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 769, height: 844 });
  await page.goto(`/review/${id}/1`);
  await page.evaluate(() => Object.defineProperty(document, 'fullscreenEnabled', { value: false, configurable: true }));
  const enter = page.getByRole('button', { name: 'Enter fullscreen' });
  const open = page.getByRole('button', { name: 'Open review filters' });
  const activeFilters = page.getByRole('button', { name: 'Filters (1)' });
  const numbers = page.locator('.review-pagination > div button');
  await enter.click();
  await page.getByRole('button', { name: 'Filters (0)' }).click();
  await page.getByRole('option', { name: /Not yet reviewed/ }).click();
  await expect(page).toHaveURL(`/review/${id}/2`);
  await expect(numbers).toHaveCount(7);
  await activeFilters.click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.setViewportSize({ width: 768, height: 844 });
  await expect(open).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(enter).toBeVisible();
  await expect(numbers).toHaveCount(7);
  await enter.click();
  await open.click();
  await activeFilters.click();
  await expect(page.getByRole('option', { name: /Not yet reviewed/ })).toHaveCount(0);
  const clear = page.getByRole('button', { name: 'Clear filters' });
  await clear.press('Escape');
  await expect(activeFilters).toBeFocused();
  await expect(clear).toBeHidden();
  await activeFilters.click();
  await clear.click();
  await expect(numbers).toHaveCount(8);
  await expect(page.getByRole('button', { name: 'Filters (0)' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(open).toBeFocused();
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(enter).toBeVisible();
  await expect(page).toHaveURL(`/review/${id}/2`);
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

async function longReview(page: Page, request: APIRequestContext) {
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
    flags: [review[1].id, review[42].id],
    reviewMeta: Object.fromEntries(review.map((item) => [item.id, { reviewed: true }])),
    score: { earned: 0, possible: 44, unanswered: 44, correct: 0, partial: 0, incorrect: 0, bySection: { VR: { earned: 0, possible: 44 } } },
  };
  await page.route(`**/api/attempts/${id}`, (route) => route.fulfill({ json: expanded }));
  return id;
}

test('Grouped VR chart keeps all 44 marks in submission order through keyboard, resize and Back', async ({ page, request }) => {
  const id = await longReview(page, request);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/results/${id}`);
  const group = page.getByRole('button', { name: 'GROUP BY UNIT' });
  const chart = page.getByRole('group', { name: 'Per-question outcomes' });
  const marks = chart.getByRole('link');
  await group.click();
  await expect(marks).toHaveCount(44);
  expect(await marks.evaluateAll(links => links.map(link => link.getAttribute('href'))))
    .toEqual(Array.from({ length: 44 }, (_, index) => `/review/${id}/${index + 1}`));
  await expect(marks.last()).toHaveAccessibleName('Review Unit 11 · Question 44: unanswered');
  await chart.press('End');
  await expect(marks.last()).toBeFocused();
  await page.setViewportSize({ width: 640, height: 900 });
  await chart.scrollIntoViewIfNeeded();
  await expect(marks.last()).toBeInViewport({ ratio: 0.95 });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/review/${id}/44`);
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 44');
  await page.goBack();
  await expect(group).toHaveAttribute('aria-pressed', 'true');
  await expect(marks).toHaveCount(44);
  await marks.nth(5).locator('span').click();
  await expect(page).toHaveURL(`/review/${id}/6`);
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 6');
});

test('Review keeps the directions fixed and only scrolls overflowing question numbers', async ({ page, request }) => {
  const id = await longReview(page, request);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/review/${id}/1`);
  const footer = page.locator('.review-pagination');
  const prev = footer.getByRole('button', { name: 'PREV' });
  const next = footer.getByRole('button', { name: 'NEXT' });
  const rail = footer.getByRole('group', { name: 'Question numbers' });
  const numbers = rail.getByRole('button');
  await expect(numbers).toHaveCount(44);
  await expect.poll(() => footer.boundingBox()).toEqual({ x: 80, y: 618, width: 1168, height: 70 });
  expect(await prev.boundingBox()).toMatchObject({ x: 104, width: 63 });
  expect(await next.boundingBox()).toMatchObject({ x: 1153, width: 71 });
  const bounds = (await rail.boundingBox())!;
  expect(bounds.x).toBe(183);
  expect(Math.abs(bounds.width - 953)).toBeLessThanOrEqual(1);
  expect(await rail.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
  for (const direction of [prev, next]) {
    await expect(direction).toHaveCSS('font-size', '12px');
    await expect(direction).toHaveCSS('font-weight', '600');
    await expect(direction).toHaveCSS('line-height', '16px');
    await expect(direction).toHaveCSS('letter-spacing', '1.2px');
    await expect(direction).toHaveCSS('color', 'rgb(32, 32, 32)');
    expect(await direction.locator('svg').boundingBox()).toMatchObject({ width: 12, height: 12 });
  }
  await expect(prev).toBeDisabled();
  await expect(prev).toHaveCSS('opacity', '0.25');
  await expect(next).toBeEnabled();
  const first = numbers.first();
  const second = numbers.nth(1);
  expect(await first.boundingBox()).toMatchObject({ x: 183, width: 36, height: 36 });
  expect(await second.boundingBox()).toMatchObject({ x: 227, width: 36, height: 36 });
  await expect(first).toHaveCSS('background-color', 'rgb(242, 71, 58)');
  await expect(first).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(second).toHaveCSS('border', '1px solid rgb(242, 71, 58)');
  await expect(second).toHaveCSS('border-radius', '4px');
  await expect(second).toHaveCSS('font-size', '16px');
  await expect(second).toHaveCSS('font-weight', '400');
  await expect(second).toHaveCSS('background-color', 'rgb(254, 237, 235)');
  await second.hover();
  await expect(second).toHaveCSS('background-color', 'rgb(254, 237, 235)');
  await expect(second).toHaveCSS('color', 'rgb(0, 0, 0)');
  await second.click();
  await expect(second).toHaveAttribute('aria-current', 'page');
  await expect(first).toHaveCSS('background-color', 'rgb(254, 237, 235)');
  await expect(prev).toBeEnabled();
  await expect(prev).toHaveCSS('opacity', '1');

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(footer).toHaveCSS('height', '70px');
  await page.getByRole('button', { name: 'Filters (0)' }).click();
  await page.getByRole('option', { name: /Flagged/ }).click();
  await expect(numbers).toHaveText(['2', '43']);
  await expect(footer).toHaveCSS('height', '54px');
  await next.press('Enter');
  await expect(page).toHaveURL(`/review/${id}/43`);
  await expect(next).toBeDisabled();
  await expect(numbers.last()).toBeFocused();
  await page.getByRole('button', { name: 'Filters (1)' }).click();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(footer).toHaveCSS('height', '70px');
  await expect(numbers.nth(42)).toBeInViewport({ ratio: 1 });
  await expect(next).toBeEnabled();
  await next.press('Enter');
  await expect(numbers.last()).toHaveAttribute('aria-current', 'page');
  await expect(numbers.last()).toBeFocused();
  await expect(next).toHaveCSS('opacity', '0.25');
});

test('Review keeps reading and navigation reachable through short landscape rotations', async ({ page, request }) => {
  const id = await longReview(page, request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/review/${id}/1`);
  const footer = page.locator('.review-pagination');
  const content = page.locator('.review-content');
  const selected = footer.locator('[aria-current="page"]');
  await expect(footer).toHaveCSS('height', '110px');

  await page.setViewportSize({ width: 667, height: 320 });
  await expect.poll(() => page.locator('.review-main').boundingBox()).toEqual({ x: 16, y: 72, width: 635, height: 320 });
  await expect(page.locator('.review-heading')).toHaveCSS('height', '132px');
  await expect(page.locator('.review-questionbar')).toHaveCSS('height', '40px');
  await expect(page.locator('.review-questionbar')).toHaveCSS('width', '623px');
  await expect(content).toHaveCSS('width', '623px');
  await expect(content).toHaveCSS('height', '78px');
  await expect(footer).toHaveCSS('height', '70px');
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(408);
  expect(await content.evaluate((node) => {
    node.scrollTop = node.scrollHeight;
    return node.scrollTop;
  })).toBeGreaterThan(0);
  await footer.scrollIntoViewIfNeeded();
  await expect(footer).toBeInViewport({ ratio: 1 });
  await footer.getByRole('button', { name: 'NEXT' }).click();
  await expect(selected).toHaveText('2');
  await expect.poll(() => content.evaluate((node) => node.scrollTop)).toBe(0);
  await footer.getByRole('button', { name: 'PREV' }).click();
  await expect(selected).toHaveText('1');

  await page.setViewportSize({ width: 844, height: 390 });
  await expect(page.locator('.review-divider')).toBeVisible();
  await expect(page.locator('.review-heading')).toHaveCSS('height', '124px');
  await expect(page.locator('.review-questionbar')).toHaveCSS('height', '40px');
  await expect(content).toHaveCSS('height', '36px');
  for (const pane of ['.review-stimulus', '.review-answer']) {
    const region = page.locator(pane);
    await expect(region).toHaveCSS('height', '36px');
    expect(await region.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
      return node.scrollTop;
    })).toBeGreaterThan(0);
  }
  await footer.getByRole('button', { name: 'NEXT' }).click();
  await expect(selected).toHaveText('2');
  for (const pane of ['.review-stimulus', '.review-answer']) {
    await expect.poll(() => page.locator(pane).evaluate((node) => node.scrollTop)).toBe(0);
  }
  await page.getByRole('button', { name: 'Filters (0)' }).click();
  await page.getByRole('option', { name: /Flagged/ }).click();
  await page.getByRole('button', { name: 'Filters (1)' }).click();
  const list = page.locator('.review-heading > .review-filter-popover');
  const clear = list.getByRole('button', { name: 'Clear filters' });
  await expect(list).toBeInViewport({ ratio: 1 });
  await expect(clear).toHaveCSS('height', '38px');
  await clear.scrollIntoViewIfNeeded();
  expect(await list.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
  await expect(clear).toBeInViewport({ ratio: 1 });
  await clear.click();
  await expect(footer.locator('div button')).toHaveCount(44);
  await page.reload();
  await expect(selected).toHaveText('2');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(footer).toHaveCSS('height', '110px');
  await expect(selected).toBeInViewport({ ratio: 1 });
});

test('Review keeps keyboard focus and the selected question reachable across the two-row mobile footer', async ({ page, request }) => {
  const id = await longReview(page, request);
  await page.setViewportSize({ width: 1280, height: 844 });
  await page.goto(`/review/${id}/1`);
  const footer = page.locator('.review-pagination');
  const prev = footer.getByRole('button', { name: 'PREV' });
  const next = footer.getByRole('button', { name: 'NEXT' });
  const rail = footer.getByRole('group', { name: 'Question numbers' });
  const numbers = rail.getByRole('button');
  await numbers.first().press('End');
  await expect(numbers.last()).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  const focused = numbers.nth(42);
  await expect(focused).toBeFocused();
  await expect(numbers.first()).toHaveAttribute('aria-current', 'page');
  for (const [width, height] of [[768, 70], [767, 118], [640, 118], [639, 110], [600, 110], [390, 110]]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(footer).toHaveCSS('height', `${height}px`);
    await expect(focused).toBeFocused();
    await expect(focused).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    expect((await prev.boundingBox())!.x).toBeGreaterThanOrEqual(48);
  }
  expect(await footer.boundingBox()).toEqual({ x: 16, y: 734, width: 358, height: 110 });
  expect(await prev.boundingBox()).toMatchObject({ y: 736, height: 48 });
  expect(await next.boundingBox()).toMatchObject({ y: 736, height: 48 });
  expect(await rail.boundingBox()).toEqual({ x: 32, y: 784, width: 326, height: 60 });
  expect(await focused.boundingBox()).toMatchObject({ y: 792, width: 36, height: 36 });
  await page.keyboard.press('ArrowRight');
  await expect(numbers.last()).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/review/${id}/44`);
  await page.reload();
  await expect(numbers.last()).toHaveAttribute('aria-current', 'page');
  await expect(numbers.last()).toBeInViewport({ ratio: 1 });
  await expect(next).toBeDisabled();
  await numbers.last().press('Home');
  await expect(numbers.first()).toBeFocused();
  await expect(numbers.first()).toBeInViewport({ ratio: 1 });
  const launcher = (await page.getByRole('button', { name: 'Open review filters' }).boundingBox())!;
  expect((await numbers.first().boundingBox())!.x).toBeGreaterThanOrEqual(launcher.x + launcher.width);
  await numbers.nth(1).click();
  await expect(page).toHaveURL(`/review/${id}/2`);
  await prev.click();
  await expect(numbers.first()).toHaveAttribute('aria-current', 'page');
  await expect(numbers.first()).toBeFocused();
  await expect(prev).toBeDisabled();
  await page.setViewportSize({ width: 768, height: 844 });
  await expect(footer).toHaveCSS('height', '70px');
  await expect(numbers.first()).toBeInViewport({ ratio: 1 });
});

test('44-question Results and Review keep the last outcome accessible and reset scroll on question changes', async ({ page, request }) => {
  const id = await longReview(page, request);
  await page.goto(`/results/${id}`);
  const chart = page.getByRole('group', { name: 'Per-question outcomes' });
  await expect(chart.locator('small')).toHaveCount(44);
  await chart.press('End');
  const last = chart.getByRole('link').last();
  await expect(last).toBeFocused();
  await page.setViewportSize({ width: 390, height: 800 });
  await chart.scrollIntoViewIfNeeded();
  await expect(last).toBeFocused();
  await expect(last).toBeInViewport({ ratio: 0.95 });
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/review/${id}/44`);
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('44');
  await page.goBack();
  await expect(chart.locator('small')).toHaveCount(44);
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await chart.scrollIntoViewIfNeeded();
    await chart.press('End');
    await expect(chart.locator('small').last()).toBeInViewport({ ratio: 0.95 });
    await expect(chart.getByRole('link').last()).toBeFocused();
    await expect(chart.getByRole('link').last()).toHaveAttribute('href', `/review/${id}/44`);
    await chart.press('Home');
    await expect(chart.locator('small').first()).toBeInViewport({ ratio: 0.95 });
    await expect(chart.getByRole('link').first()).toBeFocused();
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
    const hideAnswers = main.querySelector<HTMLElement>('.review-display-group > button')!.getBoundingClientRect();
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
