import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkPearsonPopup } from '../pearson-check.js';

test.describe.configure({ mode: 'serial' });
const evidence = resolve(process.cwd(), 'evaluation/local');
mkdirSync(evidence, { recursive: true });

async function settleCapture(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolveFrame) => requestAnimationFrame(() => resolveFrame()));
    const finite = document.getAnimations().filter(animation =>
      animation.playState === 'running' && Number.isFinite(animation.effect?.getComputedTiming().endTime),
    );
    await Promise.all(finite.map(animation => animation.finished));
  });
}

test.beforeAll(async ({ request }) => {
  const response = await request.post('http://127.0.0.1:4173/api/test/reset');
  expect(response.ok()).toBeTruthy();
});

test('shell and all four QBank destinations render at desktop and mobile sizes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await expect(page).toHaveURL(/practice\/subtest/);
  await expect(page.getByRole('heading', { name: 'Practice' })).toBeVisible();
  for (const label of ['Calendar', 'Chat with Mai', 'Live Teaching', 'Learn', 'Practice', 'Subtest Mocks', 'Full Mocks', 'History', 'Analytics', 'Skill Trainers', 'Interviews', 'University Admissions', 'Community']) {
    await expect(page.getByText(label, { exact: true }).first()).toBeVisible();
  }
  await expect(page.locator('.subtest-grid button')).toHaveCount(4);
  expect(await page.locator('.subtest-grid').evaluate((element) => getComputedStyle(element).display)).toBe('flex');
  expect((await practiceCardBoxes(page)).filter((card, _index, cards) => Math.abs(card.y - cards[0].y) < 2)).toHaveLength(2);
  await page.waitForTimeout(350);
  await page.screenshot({ path: resolve(evidence, 'practice-desktop.png'), fullPage: true });
  await page.getByRole('link', { name: 'Subtest Mocks' }).click();
  await expect(page.getByRole('heading', { name: 'Subtest Mocks' })).toBeVisible();
  await expect(page.getByText('VR Subtest Mock 1', { exact: true })).toBeVisible();
  await page.waitForTimeout(350);
  await page.screenshot({ path: resolve(evidence, 'subtest-mocks-desktop.png'), fullPage: true });
  await page.getByRole('link', { name: 'Full Mocks' }).click();
  await expect(page.getByRole('heading', { name: 'Full Mocks' })).toBeVisible();
  await expect(page.getByText('Full Diagnostic Mock', { exact: true })).toBeVisible();
  await expect(page.getByText('Full Mock 1', { exact: true })).toBeVisible();
  await page.getByRole('button',{name:'About Full Diagnostic Mock',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('no verified question set');
  await page.getByRole('button',{name:'GOT IT'}).click();
  await page.getByRole('button', { name: 'Rehearsal guide' }).click();
  await expect(page.getByRole('dialog', { name: 'How to use mocks' })).toContainText('original practice questions');
  await page.getByRole('button', { name: 'GOT IT' }).click();
  await page.getByRole('button', { name: 'Percentile' }).click();
  await expect(page.getByRole('img', { name: 'Overall Percentile performance chart' })).toBeVisible();
  await expect(page.locator('.chart-empty')).toHaveCount(0);
  await page.getByRole('button', { name: 'Scaled Score' }).click();
  await expect(page.getByRole('heading', { name: 'Official VUE Practice Tests' })).toBeVisible();
  await expect(page.locator('.vue-row')).toHaveCount(4);
  await checkPearsonPopup(page, 'A');
  await expect(page.locator('.vue-row').first().getByRole('button', { name: /enter results/i })).toBeEnabled();
  await page.waitForTimeout(350);
  await page.screenshot({ path: resolve(evidence, 'full-mocks-desktop.png'), fullPage: true });
  await page.getByRole('link', { name: 'History' }).click();
  await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/practice/subtest');
  await expect(page.getByRole('button', { name: /Verbal Reasoning/ })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.screenshot({ path: resolve(evidence, 'practice-mobile.png'), fullPage: true });
  for (const route of ['/ucat/qbank/subtest-mocks', '/ucat/qbank/full-exam-mocks', '/ucat/qbank/history']) {
    await page.goto(route);
    await expectNoHorizontalOverflow(page);
  }
});

test('Mock launch failures recover without an unhandled rejection', async ({ page, request }) => {
  await page.goto('/ucat/qbank/subtest-mocks');
  await page.route('**/api/attempts', async (route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary start failure' }) }));
  const attemptButton = page.getByRole('button', { name: 'ATTEMPT', exact: true }).last();
  await attemptButton.click();
  await expect(page.getByRole('alert')).toHaveText('Temporary start failure');
  await expect(attemptButton).toBeEnabled();
  await page.unroute('**/api/attempts');
  await attemptButton.click();
  await expect(page).toHaveURL(/\/attempt\//);
  const id = page.url().split('/').pop()!;
  expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${id}`)).ok()).toBeTruthy();
});

test('Practice reflows at the live MedEntry breakpoints without a refresh', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/ucat/qbank/practice/subtest');
  const cases = [
    { width: 1920, height: 1080, pageX: 288, pageWidth: 1600, columns: 4, cardWidth: 256 },
    { width: 1440, height: 900, pageX: 288, pageWidth: 1120, columns: 3, cardWidth: 256 },
    { width: 1280, height: 800, pageX: 288, pageWidth: 960, columns: 2, cardWidth: 256 },
    { width: 1024, height: 768, pageX: 288, pageWidth: 704, columns: 1, cardWidth: 256 },
    { width: 800, height: 700, pageX: 288, pageWidth: 480, columns: 1, cardWidth: 256 },
    { width: 768, height: 700, pageX: 16, pageWidth: 736, columns: 2, cardWidth: 256 },
    { width: 640, height: 700, pageX: 16, pageWidth: 608, columns: 2, cardWidth: 256 },
    { width: 500, height: 700, pageX: 16, pageWidth: 468, columns: 1, cardWidth: 420 },
    { width: 390, height: 844, pageX: 16, pageWidth: 358, columns: 1, cardWidth: 310 },
  ];

  for (const expected of cases) {
    await page.setViewportSize({ width: expected.width, height: expected.height });
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(expected.width);
    const pageBox = await page.locator('.practice-page').boundingBox();
    expect(Math.round(pageBox?.x ?? -1)).toBe(expected.pageX);
    expect(Math.round(pageBox?.width ?? -1)).toBe(expected.pageWidth);
    const cards = await practiceCardBoxes(page);
    expect(cards.filter((card) => Math.abs(card.y - cards[0].y) < 2)).toHaveLength(expected.columns);
    expect(Math.round(cards[0].width)).toBe(expected.cardWidth);
    expect(Math.round(cards[0].height)).toBe(158);
    await expectNoHorizontalOverflow(page);
  }

  expect(await page.locator('.practice-page').evaluate((element) => getComputedStyle(element).fontSize)).toBe('16px');
  expect(await page.locator('.home-row span').evaluate((element) => getComputedStyle(element).fontSize)).toBe('14px');
  await expect(page.locator('.section-bubble svg')).toHaveCount(4);
});

test('Practice Category matches live geometry and hover with an unfinished attempt', async ({ page, request }) => {
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'timed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };
  try {
    await page.setViewportSize({ width: 1440, height: 1130 });
    await page.goto('/ucat/qbank/practice/subtest');
    await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
    await expect(page).toHaveURL(/practice\/category$/);
    await page.mouse.move(0, 0);
    const reading = page.getByRole('button', { name: 'Reading Comprehension', exact: true });
    await expect(reading).toBeVisible();
    await expect(page.locator('.incomplete-banner')).toContainText('You have 1 incomplete QBank practice attempt.');
    await settleCapture(page);
    const geometry = await page.evaluate(() => {
      const pageCard = document.querySelector<HTMLElement>('.practice-page')!.getBoundingClientRect();
      const heading = document.querySelector<HTMLElement>('.practice-heading')!.getBoundingClientRect();
      const category = document.querySelector<HTMLElement>('.setup-content-category > h2')!.getBoundingClientRect();
      const first = document.querySelector<HTMLElement>('.category-card')!.getBoundingClientRect();
      const second = document.querySelectorAll<HTMLElement>('.category-card')[1].getBoundingClientRect();
      return {
        page: { x: pageCard.x, y: pageCard.y, width: pageCard.width },
        heading: { x: heading.x, y: heading.y, width: heading.width, height: heading.height },
        category: { x: category.x, y: category.y, height: category.height },
        first: { x: first.x, y: first.y, width: first.width, height: first.height },
        second: { x: second.x, y: second.y, width: second.width, height: second.height },
      };
    });
    expect(geometry.page).toEqual({ x: 288, y: 88, width: 1120 });
    expect(geometry.heading).toEqual({ x: 288, y: 88, width: 1120, height: 86 });
    expect(geometry.category).toEqual({ x: 568, y: 174, height: 24 });
    expect(geometry.first).toEqual({ x: 568, y: 214, width: 816, height: 74 });
    expect(geometry.second).toEqual({ x: 568, y: 304, width: 816, height: 74 });
    await expect(reading).toHaveCSS('border-top-color', 'rgb(224, 224, 224)');
    await reading.hover();
    await expect(reading).toHaveCSS('border-top-color', 'rgb(220, 38, 38)');
    await settleCapture(page);
    expect(await reading.boundingBox()).toEqual({ x: 568, y: 302, width: 816, height: 74 });
    const tfct = page.getByRole('button', { name: 'T/F/CT', exact: true });
    expect(await tfct.boundingBox()).toEqual({ x: 568, y: 394, width: 816, height: 74 });
    await expect(reading).toHaveCSS('font-weight', '600');
    await expect(reading).toHaveCSS('line-height', '24px');
    await expect(reading).toHaveCSS('border-radius', '6px');
    await page.screenshot({ path: resolve(evidence, 'practice-category.png') });
    await page.mouse.move(0, 0);
    await expect(reading).toHaveCSS('transform', 'none');
    expect(await reading.boundingBox()).toEqual(geometry.second);
    await page.setViewportSize({ width: 390, height: 844 });
    await reading.hover();
    const allTypes = page.getByRole('button', { name: /All Verbal Reasoning/ });
    await expect.poll(() => allTypes.boundingBox()).toEqual({ x: 40, y: 352, width: 310, height: 98 });
    await expect.poll(() => reading.boundingBox()).toEqual({ x: 40, y: 464, width: 310, height: 74 });
    await expect.poll(() => tfct.boundingBox()).toEqual({ x: 40, y: 556, width: 310, height: 74 });
    for (const card of [allTypes, reading, tfct]) {
      await expect(card).toHaveCSS('font-size', '16px');
      await expect(card).toHaveCSS('font-weight', '600');
      await expect(card).toHaveCSS('line-height', '24px');
    }
    await expectNoHorizontalOverflow(page);
    await page.mouse.move(0, 0);
    await page.setViewportSize({ width: 1440, height: 1130 });
    await settleCapture(page);
    await expect.poll(() => allTypes.boundingBox()).toEqual(geometry.first);
    await expect.poll(() => reading.boundingBox()).toEqual(geometry.second);
    await expect(reading).toHaveCSS('border-top-color', 'rgb(224, 224, 224)');
  } finally {
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).ok()).toBeTruthy();
  }
});

test('Practice preserves answers, flags, position and score across reload', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: /All Verbal Reasoning/ }).click();
  await expect(page.getByRole('tab', { name: 'TIMED', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.size-grid button')).toHaveCount(11);
  const timedGrid = await page.locator('.size-grid').evaluate((element) => ({ columns: getComputedStyle(element).gridTemplateColumns.split(' ').length }));
  expect(timedGrid.columns).toBe(4);
  await expect.poll(async () => Math.round((await page.locator('.size-grid button').first().boundingBox())?.height ?? 0)).toBe(102);
  await page.waitForTimeout(450);
  await page.screenshot({ path: resolve(evidence, 'practice-time.png'), fullPage: true });
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  await expect(page.getByText('How many questions / units would you like to practice?')).toBeVisible();
  await expect(page.getByLabel('Number of units')).toHaveValue('1');
  await expect(page.getByText('4 Questions', { exact: true })).toBeVisible();
  await page.waitForTimeout(450);
  await page.screenshot({ path: resolve(evidence, 'practice-untimed.png'), fullPage: true });
  await page.getByRole('tab', { name: 'TIMED', exact: true }).click();
  await page.getByRole('button', { name: /4 mins, 0 seconds — 8 Questions/ }).click();
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await expect(page.locator('.exam-status')).toContainText('1 of 8');
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto('/ucat/qbank/practice/subtest');
  await expect(page.locator('.incomplete-banner')).toContainText('You have 1 incomplete QBank practice attempt.');
  await expect.poll(async () => Math.round((await page.locator('.practice-heading').boundingBox())?.height ?? 0)).toBe(134);
  await page.getByRole('button', { name: 'CONTINUE' }).click();
  await expect(page.locator('.exam-status')).toContainText('1 of 8');
  await page.setViewportSize({ width: 1280, height: 900 });
  await expectExamChrome(page);
  await expect(page.locator('.exam-title')).toContainText('MedEntry QBank');
  await expect(page.locator('.question-divider')).toHaveCount(1);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.screenshot({ path: resolve(evidence, 'active-vr-1600.png'), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  const activeDivider = await page.locator('.question-divider').boundingBox();
  const activeStimulus = await page.locator('.stimulus-pane').boundingBox();
  expect(activeDivider).not.toBeNull();
  expect(activeStimulus).not.toBeNull();
  await page.mouse.move(activeDivider!.x + 4, activeDivider!.y + 120);
  await page.mouse.down();
  await page.mouse.move(700, activeDivider!.y + 120);
  await page.mouse.up();
  await expect.poll(async () => (await page.locator('.stimulus-pane').boundingBox())?.width ?? 0).toBeLessThan(activeStimulus!.width);
  await page.getByRole('button', { name: 'Question timing' }).click();
  await page.getByRole('button', { name: 'TIMING TRAINER' }).click();
  await expect(page.locator('.pace-track strong')).toHaveText('Q1');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close question tools' }).click();
  await page.locator('.option-row', { hasText: 'A foundation pays part of the annual cost.' }).locator('input').check();
  await page.getByRole('button', { name: 'Flag for review' }).click();
  await page.getByRole('button', { name: /Next/i }).click();
  await page.reload();
  await expect(page.locator('.exam-status')).toContainText('2 of 8');
  await page.getByRole('button', { name: /Prev/i }).click();
  await expect(page.locator('.option-row', { hasText: 'A foundation pays part of the annual cost.' }).locator('input')).toBeChecked();
  await page.setViewportSize({ width: 768, height: 700 });
  await expect(page.locator('.question-divider')).toBeHidden();
  const mobilePanes = await page.locator('.question-layout').evaluate((element) => ({
    columns: getComputedStyle(element).gridTemplateColumns,
    width: element.getBoundingClientRect().width,
  }));
  expect(mobilePanes.columns.split(' ')).toHaveLength(1);
  expect(Math.round(Number.parseFloat(mobilePanes.columns))).toBe(Math.round(mobilePanes.width));
  await expectNoHorizontalOverflow(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(page.locator('.question-divider')).toBeVisible();
  await page.getByRole('button', { name: /Navigator/i }).click();
  const navigator = page.getByRole('dialog', { name: 'Navigator' });
  await expect(navigator).toBeVisible();
  await expect(navigator.getByText('- select a question to go to it')).toBeVisible();
  await expect(navigator.getByRole('button', { name: 'Question 1', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(navigator.getByRole('button', { name: 'Close', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(navigator.getByRole('button', { name: 'Question 1', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(navigator).toBeHidden();
  await expect(page.getByRole('button', { name: /Navigator/i })).toBeFocused();
  await page.getByRole('button', { name: /Navigator/i }).click();
  await navigator.getByRole('button', { name: 'Question 5', exact: true }).click();
  await expect(page.getByText(/Researchers studying urban heat/)).toBeVisible();
  await page.getByRole('button', { name: /Quit Question Bank/i }).click();
  const quitDialog = page.getByRole('dialog', { name: 'Quit QBank Attempt' });
  await expect(quitDialog).toContainText('Are you sure you would like to quit?');
  await quitDialog.getByRole('button', { name: 'Continue attempt' }).click();
  await expect(quitDialog).toBeHidden();
  await page.getByRole('button', { name: /Navigator/i }).click();
  await navigator.getByRole('button', { name: 'Question 8', exact: true }).click();
  await expect(page.locator('.exam-status')).toContainText('8 of 8');
  await page.getByRole('button', { name: /Next/i }).click();
  await expect(page.getByRole('heading', { name: 'Verbal Reasoning Review Prescore' })).toBeVisible();
  await page.getByRole('button', { name: 'End Review' }).click();
  const endReview = page.getByRole('dialog', { name: 'End Review' });
  await expect(endReview).toContainText('You have chosen to end the current review, but have 7 incomplete questions. If you click Yes, you will NOT be able to return to this review.');
  await expect(endReview).toContainText('Are you sure you want to end this review?');
  await endReview.getByRole('button', { name: 'No', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Verbal Reasoning Review Prescore' })).toBeVisible();
  await page.getByRole('button', { name: 'End Review' }).click();
  await endReview.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page).toHaveURL(/results/);
  await expect(page.getByText('1 / 8')).toBeVisible();
  await expect(page.getByText(/Time on questions · longest/)).toBeVisible();
  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  await expect(page.getByRole('heading', { name: 'Performance by unit' })).toBeVisible();
  await expect(page.getByText(/Verbal Reasoning · Reading Comprehension/).first()).toBeVisible();
  await page.getByRole('button', { name: 'QUESTION', exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  const matchedResultGeometry = await page.locator('.page-card.results-page').evaluate((result) => ({
    x: result.getBoundingClientRect().x,
    width: result.getBoundingClientRect().width,
  }));
  expect(matchedResultGeometry).toEqual({ x: 288, width: 1120 });
  const resultSegmentGeometry = await page.locator('.result-segment').evaluate((segment) => ({
    x: segment.getBoundingClientRect().x,
    y: segment.getBoundingClientRect().y,
    width: segment.getBoundingClientRect().width,
    height: segment.getBoundingClientRect().height,
  }));
  expect(resultSegmentGeometry).toEqual({ x: 1135, y: 206, width: 248, height: 35 });
  await expect(page.getByRole('button', { name: 'QUESTION', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await settleCapture(page);
  await page.screenshot({ path: resolve(evidence, 'practice-results.png') });
  await page.getByRole('link', { name: 'REVIEW QUESTIONS' }).click();
  await expect(page.getByText('Correct Answer', { exact: true })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Compact navigation' }).locator('svg')).toHaveCount(11);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.review-pagination > div').getByRole('button', { name: '3', exact: true }).click();
  await expect(page.getByText('You did not answer the question')).toBeVisible();
  const matchedReviewGeometry = await page.locator('.review-main').evaluate((main) => {
    const content = main.querySelector<HTMLElement>('.review-content')!;
    const stimulus = main.querySelector<HTMLElement>('.review-stimulus')!;
    return {
      mainX: main.getBoundingClientRect().x,
      mainWidth: main.getBoundingClientRect().width,
      splitRatio: stimulus.getBoundingClientRect().width / content.getBoundingClientRect().width,
    };
  });
  expect(matchedReviewGeometry.mainX).toBe(80);
  expect(matchedReviewGeometry.mainWidth).toBeGreaterThan(1300);
  expect(matchedReviewGeometry.splitRatio).toBeCloseTo(0.6, 4);
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('3');
  await settleCapture(page);
  await page.screenshot({ path: resolve(evidence, 'answer-review.png'), fullPage: true });
  await page.locator('.review-pagination > div').getByRole('button', { name: '1', exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.locator('.toggle-control', { hasText: 'UCAT View' }).click();
  await expect(page.getByLabel('UCAT View')).toBeChecked();
  await expect(page.locator('.review-heading')).toBeVisible();
  await expect(page.locator('.review-heading h1')).toBeVisible();
  await page.locator('.toggle-control', { hasText: 'UCAT View' }).click();
  await expect(page.getByLabel('UCAT View')).not.toBeChecked();
  await expect(page.locator('.review-heading')).toBeVisible();
  await page.getByRole('button', { name: 'Hide Answers' }).click();
  await expect(page.getByText('Correct Answer', { exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Show Answers' }).click();
  await page.getByRole('button', { name: 'Bookmark question' }).click();
  await expect(page.getByRole('button', { name: 'Bookmark question' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'My Notes' }).click();
  await page.getByPlaceholder('Add a note for this question').fill('Compare the final sentence with option C.');
  await page.getByRole('button', { name: 'ADD NOTE' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'My Notes' }).click();
  await expect(page.getByPlaceholder('Add a note for this question')).toHaveValue('Compare the final sentence with option C.');
  await page.getByRole('button', { name: 'Close notes' }).click();
  await expect(page.getByRole('button', { name: 'Bookmark question' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.review-divider')).toBeVisible();
  const divider = await page.locator('.review-divider-track').boundingBox();
  const stimulusBefore = await page.locator('.review-stimulus').boundingBox();
  expect(divider).not.toBeNull();
  expect(stimulusBefore).not.toBeNull();
  await page.mouse.move(divider!.x + divider!.width / 2, divider!.y + 80);
  await page.mouse.down();
  await page.mouse.move(700, divider!.y + 80);
  await page.mouse.up();
  await expect.poll(async () => (await page.locator('.review-stimulus').boundingBox())?.width ?? 0).toBeLessThan(stimulusBefore!.width);
  // The old 84% was a fixture, never a measured cohort answer rate.
  const reviewOptions = page.locator('.review-option');
  await expect(reviewOptions).toHaveCount(4);
  await expect(page.getByText('84%', { exact: true })).toHaveCount(0);
  await expect(reviewOptions.locator('em')).toHaveText(Array(4).fill('Poll unavailable'));
  await expect(reviewOptions.locator('em small')).toHaveCount(0);
  for (const row of await reviewOptions.all()) {
    await expect(row.getByText('Poll unavailable', { exact: true })).toBeVisible();
  }
  await expect(reviewOptions.nth(2)).toHaveClass(/chosen/);
  await expect(reviewOptions.nth(2).getByText('Correct Answer', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Filters (0)' }).click();
  await page.locator('.review-filter-popover').getByRole('option', { name: /Flagged/ }).click();
  await expect(page.locator('.review-pagination > div button')).toHaveCount(1);
  await page.getByRole('button', { name: 'Filters (1)' }).click();
  await page.locator('.review-filter-popover').getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('.review-pagination > div button')).toHaveCount(8);
  await page.getByRole('button', { name: 'Open calculator' }).click();
  for (const value of ['4', '+', '4', '=']) await page.locator('.calculator-grid button', { hasText: new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).click();
  await expect(page.locator('.calculator-display')).toHaveText('8');
  await page.getByRole('button', { name: 'Close calculator' }).click();
  await page.getByRole('button', { name: 'Report' }).click();
  await expect(page.getByRole('dialog')).toContainText('No report has been sent');
  await page.getByRole('button', { name: 'CLOSE' }).click();
  await page.getByRole('button', { name: 'ASK MAI' }).click();
  await expect(page.getByRole('dialog')).toContainText('Mai is not connected');
  await page.getByRole('button', { name: 'CLOSE' }).click();
  await page.setViewportSize({ width: 640, height: 800 });
  await expectReviewWithinViewport(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
  await expectReviewWithinViewport(page);
  await page.getByRole('link', { name: 'Back to results' }).click();
  await expect(page).toHaveURL(/results/);
  await expectNoHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await page.getByRole('navigation', { name: 'Mobile QBank navigation' }).getByRole('link', { name: 'History' }).click();
  await expect(page).toHaveURL(/qbank\/history/);
  await page.getByRole('button', { name: 'QUESTIONS', exact: true }).click();
  await expect(page.locator('.question-history-row').first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('Practice category and Retry Incorrect controls constrain the fixture query', async ({ page, request }) => {
  const endpoint = 'http://127.0.0.1:4173/api/attempts';
  const seeded = await request.post(endpoint, {
    data: { activityType: 'practice', section: 'VR', mode: 'untimed', questionCount: 8 },
  });
  expect(seeded.ok()).toBeTruthy();
  const seed = await seeded.json();
  expect((await request.post(`${endpoint}/${seed.id}/submit`)).ok()).toBeTruthy();
  await page.goto('/ucat/qbank/practice/subtest');
  await expect(page.getByRole('checkbox', {name:'Power Up with AI'})).toBeEnabled();
  await page.locator('.switch-row', { hasText: 'Retry incorrect' }).click();
  await expect(page.getByRole('checkbox', { name: 'Retry incorrect', exact: true })).toBeChecked();
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: 'T/F/CT', exact: true }).click();
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await expect(page.getByText('Streets with mature trees were, on average, cooler in the afternoon than nearby streets without tree cover.')).toBeVisible();
  const id = page.url().split('/').pop()!;
  const attempt = await (await request.get(`http://127.0.0.1:4173/api/attempts/${id}`)).json();
  expect(attempt.questionIds.VR).toEqual(['fx-vr-05-v2', 'fx-vr-06', 'fx-vr-07-v2', 'fx-vr-08-v2']);
  // Completed history is immutable, including the seed for Retry Incorrect.
  expect((await request.delete(`${endpoint}/${seed.id}`)).status()).toBe(409);
  expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${id}`)).ok()).toBeTruthy();
});

test('DM supports two five-statement renderers, correction, partial completion and single choice', async ({ page }) => {
  await startPractice(page, 'Decision Making', 5, true);
  const first = page.locator('.yesno-target').first();
  const bank = page.locator('.yesno-bank');
  await bank.getByText('Yes', { exact: true }).dragTo(first);
  await expect(first).toHaveText('Yes');
  await bank.getByText('No', { exact: true }).click();
  await first.click();
  await page.locator('.yesno-target').nth(1).press('y');
  await page.getByRole('button', { name: /Navigator/i }).click();
  let navigator = page.getByRole('dialog', { name: 'Navigator' });
  await expect(navigator.locator('tbody tr').first()).toContainText('Incomplete');
  await navigator.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: /Next/i }).click();
  await page.locator('.option-row', { hasText: 'Ali, Bea, Chen, Dia' }).locator('input').check();
  await page.getByRole('button', { name: /Prev/i }).click();
  await expect(first).toHaveText('No');
  await page.getByRole('button', { name: /Navigator/i }).click();
  navigator = page.getByRole('dialog', { name: 'Navigator' });
  await navigator.getByRole('button', { name: 'Question 5', exact: true }).click();
  await expect(page.locator('.statement-row')).toHaveCount(5);
  await page.getByRole('button', { name: /Next/i }).click();
  await page.getByRole('button', { name: 'End Review' }).click();
  await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
  await page.getByRole('link', { name: 'REVIEW QUESTIONS' }).click();
  await page.getByRole('button', { name: '5' }).click();
  await expect(page.locator('.review-statement')).toHaveCount(5);
  await expect(page.locator('.review-statement').last()).toContainText('54 bus users is fewer than 72 train users');
  const statements = page.locator('.review-statement');
  const badges = statements.locator('b');
  const hide = page.getByRole('button', { name: 'Hide Answers', exact: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(badges).toHaveCount(5);
  await hide.click();
  await expect(badges).toHaveCount(0);
  await expect(statements.locator('h4, p')).toHaveCount(0);
  await expect(statements.first().locator(':scope > div')).toHaveCSS('height', '85px');
  await page.getByRole('button', { name: 'Show Answers', exact: true }).click();
  await expect(badges).toHaveCount(5);

  for (const width of [1280, 1024, 1023, 390, 1280]) {
    await page.setViewportSize({ width, height: width === 1280 ? 720 : 844 });
    await settleCapture(page);
    const rows = await statements.evaluateAll(items => items.map(item => {
      const text = item.querySelector('strong')!.getBoundingClientRect();
      const choices = item.querySelector('div')!.getBoundingClientRect();
      const [yes, no] = [...item.querySelectorAll('i')].map(el => el.getBoundingClientRect());
      const badge = item.querySelector('b')!.getBoundingClientRect();
      const feedback = item.querySelector('p')!.getBoundingClientRect();
      return {
        gap: choices.left - text.right, top: choices.top - text.top,
        stackGap: choices.top - text.bottom, indent: text.left - item.getBoundingClientRect().left,
        labelOffset: badge.left - choices.left, height: choices.height,
        sameColumn: yes.left === no.left && no.top > yes.bottom,
        below: feedback.top >= Math.max(choices.bottom, text.bottom),
        overflow: item.scrollWidth - item.clientWidth,
      };
    }));
    for (const row of rows) {
      expect(row).toMatchObject({ indent: 16, sameColumn: true, below: true, height: 125, labelOffset: width < 640 ? 24 : 36 });
      expect(row.overflow).toBeLessThanOrEqual(1);
      if (width >= 1024) expect(row).toMatchObject({ gap: 16, top: 0 });
      else expect(row.stackGap).toBe(16);
    }
    await expectNoHorizontalOverflow(page);
  }
  await page.getByRole('button', { name: '1', exact: true }).click();
  await page.reload();
  await expect(statements.locator('.chosen')).toHaveCount(2);
  await expect(statements.first().locator('.chosen')).toContainText('No');
  await expect(statements.nth(1).locator('.chosen')).toContainText('Yes');
});

test('QR renders tables, percentage text, scrolling, calculator and untimed mode', async ({ page, request }) => {
  await startPractice(page, 'Quantitative Reasoning', 4, false);
  await expect(page.getByRole('table', { name: 'Journeys by transport mode (thousands)' })).toBeVisible();
  await expect(page.locator('.question-layout')).not.toHaveClass(/split/);
  await expect(page.locator('.question-divider')).toHaveCount(0);
  await expectExamChrome(page);
  await page.getByRole('button', { name: 'Open calculator' }).click();
  for (const value of ['4', '4', '-', '3', '1', '=']) await page.locator('.calculator-grid button', { hasText: new RegExp(`^${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).click();
  await expect(page.locator('.calculator-display')).toHaveText('13');
  await page.locator('.calculator header button').click();
  await page.getByRole('button', { name: /Next/i }).click();
  await expect(page.getByText(/reduced by 25%/)).toBeVisible();
  await page.route('**/api/attempts/**', async (route) => {
    if (route.request().method() === 'PATCH') await new Promise((resolveDelay) => setTimeout(resolveDelay, 600));
    await route.continue();
  });
  await page.locator('.option-row', { hasText: '$90' }).locator('input').check();
  await page.waitForTimeout(1100);
  await finishOrdinary(page);
  await expect(page.getByText('1 / 4')).toBeVisible();
  const resultId = page.url().split('/').pop()!;
  const submitted = await (await request.get(`http://127.0.0.1:4173/api/attempts/${resultId}`)).json();
  expect(submitted.elapsedSeconds).toBeGreaterThanOrEqual(1);
});

test('Subtest Mocks submit manually and expire once with stable identity', async ({ page, request }) => {
  test.setTimeout(60_000);
  await page.goto('/ucat/qbank/subtest-mocks');
  await page.getByRole('button', { name: 'ATTEMPT', exact: true }).last().click();
  await expect(page.getByText(/VR Subtest Mock 1 — Phase 1 Rehearsal/)).toBeVisible();
  await finishOrdinary(page);
  await expect(page.getByRole('heading', { name: /VR Subtest Mock 1/ })).toBeVisible();
  await page.goto('/ucat/qbank/subtest-mocks');
  await page.locator('.mock-row.rehearsal').getByRole('button', { name: 'RETRY', exact: true }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  const id = page.url().split('/').pop()!;
  expect((await request.post(`http://127.0.0.1:4173/api/test/expire/${id}`)).ok()).toBeTruthy();
  await page.reload();
  await expect(page).toHaveURL(/results/);
  await expect(page.getByRole('heading', { name: /VR Subtest Mock 1/ })).toBeVisible();
});

test('Full Mock locks all four sections, survives transition refresh, finalises exactly once', async ({ page, request }) => {
  await page.goto('/ucat/qbank/full-exam-mocks');
  await page.locator('.mock-row', { hasText: 'Full Diagnostic Mock — Phase 1 Rehearsal' }).getByRole('button', { name: 'ATTEMPT', exact: true }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  const id = page.url().split('/').pop()!;
  await page.goto('/ucat/qbank/full-exam-mocks');
  await page.getByRole('button', { name: 'LAUNCH NEXT MOCK (P1FD)' }).click();
  await expect(page).toHaveURL(new RegExp(`/attempt/${id}$`));
  const duplicateStart = await request.post('http://127.0.0.1:4173/api/attempts', { data: { activityType: 'full', definitionId: 'phase1-full-rehearsal' } });
  expect((await duplicateStart.json()).id).toBe(id);
  await endFullSection(page, 'Verbal Reasoning');
  await page.reload();
  await expect(page.getByText('Your answers are locked. Refreshing or using Back will not reopen this section.')).toBeVisible();
  await page.getByRole('button', { name: 'START NEXT SECTION' }).click();
  await expect(page.locator('.statement-row')).toHaveCount(5);
  await endFullSection(page, 'Decision Making');
  await page.getByRole('button', { name: 'START NEXT SECTION' }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await endFullSection(page, 'Quantitative Reasoning');
  await page.getByRole('button', { name: 'START NEXT SECTION' }).click();
  await page.locator('.option-row', { hasText: 'A very appropriate thing to do' }).locator('input').check();
  await page.getByRole('button', { name: 'Navigator', exact: true }).click();
  const navigator = page.getByRole('dialog', { name: 'Question Navigator' });
  await expect(navigator).toBeVisible();
  await navigator.getByRole('button', { name: 'END REVIEW' }).click();
  await expect(page.getByRole('heading', { name: 'Submit full mock?' })).toBeVisible();
  await page.getByRole('button', { name: 'SUBMIT' }).click();
  await expect(page).toHaveURL(/results/);
  await expect(page.getByRole('heading', { name: 'Section breakdown' })).toBeVisible();
  const first = await request.post(`http://127.0.0.1:4173/api/attempts/${id}/submit`);
  const second = await request.post(`http://127.0.0.1:4173/api/attempts/${id}/submit`);
  expect((await first.json()).submittedAt).toBe((await second.json()).submittedAt);
  await page.screenshot({ path: resolve(evidence, 'full-mock-results.png'), fullPage: true });
});

test('History survives a new browser context and reopens every activity type', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:5173/ucat/qbank/history');
  await expect(page.getByText(/Verbal Reasoning #1/)).toBeVisible();
  await expect(page.getByLabel('From date')).toBeVisible();
  await expect(page.getByLabel('To date')).toBeVisible();
  await expect.poll(async () => Math.round((await page.locator('.history-filter').boundingBox())?.width ?? 0)).toBe(223);
  await page.waitForTimeout(350);
  await page.screenshot({ path: resolve(evidence, 'history-desktop.png'), fullPage: true });
  await page.getByRole('button', { name: 'QUESTIONS' }).click();
  await expect(page.locator('.question-history-row').first()).toBeVisible();
  await expect(page.locator('.question-history-row').first()).toContainText('Attempt:');
  await page.locator('.question-history-row').first().click();
  await expect(page).toHaveURL(/\/review\//);
  await page.goBack();
  await page.getByRole('button', { name: 'ATTEMPTS' }).click();
  await page.getByLabel('From date').fill('2099-01-01');
  await expect(page.getByRole('heading', { name: 'No matching attempts' })).toBeVisible();
  await page.getByRole('button', { name: 'CLEAR' }).click();
  await expect(page.getByText(/Verbal Reasoning #1/)).toBeVisible();
  await page.getByRole('tab', { name: 'Subtest Mocks' }).click();
  await expect(page.getByText(/VR Subtest Mock 1/).first()).toBeVisible();
  await page.getByRole('tab', { name: 'Full Mocks' }).click();
  await expect(page.getByText(/Full Diagnostic Mock/)).toBeVisible();
  await page.getByRole('button', { name: 'REVIEW' }).click();
  await expect(page.getByRole('heading', { name: /Full Diagnostic Mock/ })).toBeVisible();
  await page.screenshot({ path: resolve(evidence, 'history-reopen.png'), fullPage: true });
  await context.close();
});

async function startPractice(page: Page, section: string, count: number, timed: boolean) {
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: new RegExp(section) }).click();
  await page.getByRole('button', { name: new RegExp(`All ${section}`) }).click();
  if (!timed) {
    await page.getByRole('tab', { name: /untimed/i }).click();
    await expect(page.getByText(`${count} Questions`, { exact: true })).toBeVisible();
  } else {
    await page.getByRole('button', { name: new RegExp(`— ${count} Questions$`) }).click();
  }
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
}

async function finishOrdinary(page: Page) {
  await page.getByRole('button', { name: /Navigator/i }).click();
  const navigator = page.getByRole('dialog', { name: 'Navigator', exact: true });
  if (await navigator.count()) {
    await navigator.locator('tbody tr').last().getByRole('button').click();
    await page.getByRole('button', { name: /Next/i }).click();
    await page.getByRole('button', { name: 'End Review' }).click();
    await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(page).toHaveURL(/results/);
    return;
  }
  await page.getByRole('button', { name: 'END REVIEW' }).click();
  await page.getByRole('button', { name: 'SUBMIT' }).click();
  await expect(page).toHaveURL(/results/);
}

async function endFullSection(page: Page, currentSection: string) {
  await page.getByRole('button', { name: 'Navigator', exact: true }).click();
  const navigator = page.getByRole('dialog', { name: 'Question Navigator' });
  await expect(navigator).toBeVisible();
  await navigator.getByRole('button', { name: 'END REVIEW' }).click();
  await page.getByRole('button', { name: 'END SECTION' }).click();
  await expect(page.getByRole('heading', { name: currentSection })).toBeVisible();
  await expect(page.getByText('SECTION COMPLETE')).toBeVisible();
}

async function expectExamChrome(page: Page) {
  for (const [selector, expected] of [['.exam-header', 52], ['.exam-toolbar', 35], ['.exam-footer', 35]] as const) {
    await expect.poll(async () => Math.round((await page.locator(selector).boundingBox())?.height ?? 0)).toBe(expected);
  }
  const body = await page.locator('.exam-body').boundingBox();
  expect(Math.round(body?.y ?? 0)).toBe(87);
  expect(Math.round((page.viewportSize()?.height ?? 0) - (body?.y ?? 0) - (body?.height ?? 0))).toBe(35);
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth));
  expect(overflow).toBeLessThanOrEqual(1);
}

async function expectReviewWithinViewport(page: Page) {
  const metrics = await page.locator('.review-main').evaluate((main) => {
    const parent = main.getBoundingClientRect();
    const children = Array.from(main.children).map((child) => {
      const box = child.getBoundingClientRect();
      return { left: box.left, right: box.right };
    });
    return { parent: { left: parent.left, right: parent.right }, children, scrollWidth: main.scrollWidth, clientWidth: main.clientWidth };
  });
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  for (const child of metrics.children) {
    expect(child.left).toBeGreaterThanOrEqual(metrics.parent.left - 1);
    expect(child.right).toBeLessThanOrEqual(metrics.parent.right + 1);
  }
}

async function practiceCardBoxes(page: Page) {
  return page.locator('.subtest-card').evaluateAll((cards) => cards.map((card) => {
    const box = card.getBoundingClientRect();
    return { x: box.x, y: box.y, width: box.width, height: box.height };
  }));
}
