import { expect, test, type APIRequestContext, type Locator, type Page, type Route } from '@playwright/test';
import type { Bootstrap } from '../../src/types.js';

// Each case resets the database. Keep investigating after an isolated failure.
test.describe.configure({ mode: 'default' });

let createdAttemptId: string | undefined;

const fixtureLabels = new Map([
  ['Interpreting Information', 'Conclusions Yes/No - Interpreting Information'],
  ['Syllogisms', 'Conclusions Yes/No - Syllogisms'],
  ['Logical Puzzles', 'Logic Games'],
  ['Rates', 'Good Use of the Calculator'],
  ['Tables', 'Stimulus - Table'],
]);
const visibleName = (key: string) => fixtureLabels.get(key) ?? key;

test.beforeEach(async ({ request }) => {
  createdAttemptId = undefined;
  expect((await request.post('http://127.0.0.1:4173/api/test/reset')).status()).toBe(204);
});

test.afterEach(async ({ request }) => {
  if (createdAttemptId) await removeAttempt(request, createdAttemptId);
});

test('Practice desktop switches stay aligned with single-line labels and keyboard-accessible help', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/practice/subtest');
  for (const [name, y, iconX] of [['Power Up with AI', 358, 502], ['Retry incorrect', 430, 501]] as const) {
    const control = page.getByRole('checkbox', { name, exact: true });
    const text = page.locator('.switch-row > span').filter({ hasText: name });
    const help = page.getByRole('button', { name: 'About ' + name });
    await expect(control).toBeEnabled();
    await expect.poll(() => roundedBox(control)).toEqual({ x: 312, y, width: 40, height: 24 });
    await expect(text).toHaveCSS('font-size', '16px');
    await expect(text).toHaveCSS('line-height', '20px');
    await expect(text).toHaveCSS('font-weight', '400');
    await expect.poll(() => roundedBox(text)).toMatchObject({ x: 368, y, height: 24 });
    await expect.poll(() => roundedBox(help)).toMatchObject({ width: 36, height: 36 });
    const icon = await roundedBox(help.locator('svg'));
    expect(icon).toMatchObject({ y: y + 5, width: 14, height: 14 });
    expect(Math.abs(icon.x - iconX)).toBeLessThanOrEqual(2);
    await control.press('Tab');
    await expect(help).toBeFocused();
    await help.press('Enter');
    await expect(help).toHaveAttribute('aria-expanded', 'true');
    await help.press('Enter');
    await expect(help).toHaveAttribute('aria-expanded', 'false');
    await expect(control).not.toBeChecked();
  }
});

test('Practice matches the retained unfinished banner, setup steps and switches as the rail changes', async ({ page, request }) => {
  // Retrying a four-question timed set requires four distinct prior misses.
  await submitUnanswered(request, 'VR', 4);
  const response = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  expect(response.status()).toBe(201);
  createdAttemptId = (await response.json() as { id: string }).id;
  await page.setViewportSize({ width: 1440, height: 1130 });
  await page.goto('/ucat/qbank/practice/subtest');
  const banner = page.locator('.incomplete-banner');
  const steps = page.locator('.setup-step');
  const switches = page.locator('.switch-row > i');
  await expect(banner).toContainText('You have 1 incomplete QBank practice attempt.');
  await expect.poll(() => roundedBox(banner)).toEqual({ x: 568, y: 104, width: 816, height: 54 });
  await expect(banner).toHaveCSS('background-color', 'rgb(254, 242, 242)');
  await expect.poll(() => roundedBox(steps.first())).toMatchObject({ y: 174, height: 48 });
  await expect.poll(() => roundedBox(switches.first())).toEqual({ x: 312, y: 358, width: 40, height: 24 });
  await expect.poll(() => roundedBox(switches.last())).toEqual({ x: 312, y: 430, width: 40, height: 24 });
  await expect(switches.first()).toHaveCSS('background-color', 'rgb(215, 218, 223)');
  await expect.poll(() => roundedBox(page.locator('.switch-row > span').first())).toMatchObject({ x: 368, height: 24 });

  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step');
  await expect(steps.nth(1)).toHaveCSS('background-color', 'rgb(242, 242, 242)');
  await expect.poll(() => roundedBox(steps.first())).toMatchObject({ y: 174, height: 68 });
  await expect.poll(() => roundedBox(steps.nth(1))).toMatchObject({ y: 242, height: 48 });
  await expect.poll(() => roundedBox(steps.nth(1).locator('span').first())).toEqual({ x: 308, y: 260, width: 12, height: 12 });
  await expect.poll(() => roundedBox(switches.first())).toMatchObject({ y: 378 });
  await expect.poll(() => roundedBox(switches.last())).toMatchObject({ y: 450 });
  const retry = page.getByRole('checkbox', { name: 'Retry incorrect' });
  await retry.press('Space');
  await expect(retry).toBeChecked();
  await expect(switches.last()).toHaveCSS('background-color', 'rgb(242, 71, 58)');
  await expect(switches.last()).toHaveCSS('outline-style', 'solid');

  for (const width of [1024, 769, 768, 390, 320, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expectNoHorizontalOverflow(page);
    await expect.poll(() => banner.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const setup = element.closest('.practice-page')!.querySelector('.practice-layout')!.getBoundingClientRect();
      return bounds.bottom <= setup.top && element.scrollWidth <= element.clientWidth;
    })).toBe(true);
    if (width > 768) {
      await expect(retry).toBeChecked();
      await expect.poll(() => page.locator('.switch-row').evaluateAll((rows) =>
        rows.every((row) => row.scrollWidth <= row.clientWidth))).toBe(true);
    } else {
      await expect(page.locator('.setup-step').first()).toBeHidden();
      const options = page.getByRole('button', { name: 'Practice options' });
      await options.click();
      await expect(retry).toBeVisible();
      await expect(retry).toBeChecked();
      await options.click();
      await expect(retry).toBeHidden();
    }
  }
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  await page.mouse.move(0, 0);
  await expect(page.locator('.size-grid button.selected')).toHaveCSS('box-shadow', /15px.*6px/);
});

test('QR timing tabs follow the unfinished attempt banner through mobile and desktop resizing', async ({ page, request }) => {
  const response = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'QR', questionCount: 4, mode: 'untimed' },
  });
  expect(response.status()).toBe(201);
  createdAttemptId = (await response.json() as { id: string }).id;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Quantitative Reasoning/ }).click();
  await page.getByRole('button', { name: 'All Quantitative Reasoning Question Types' }).click();
  const banner = page.locator('.incomplete-banner');
  const back = page.locator('.practice-mobile-back');
  const title = page.getByRole('heading', { name: 'Time', exact: true });
  const timed = page.getByRole('tab', { name: 'TIMED', exact: true });
  const untimed = page.getByRole('tab', { name: 'UNTIMED', exact: true });
  await expect(timed).toHaveAttribute('aria-selected', 'true');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => roundedBox(banner)).toEqual({ x: 32, y: 136, width: 326, height: 116 });
  await expect.poll(() => roundedBox(banner.locator('span'))).toEqual({ x: 41, y: 145, width: 308, height: 56 });
  await expect.poll(() => roundedBox(banner.locator('.primary'))).toEqual({ x: 41, y: 209, width: 107, height: 34 });
  await expect.poll(() => roundedBox(banner.locator('.outline'))).toEqual({ x: 156, y: 209, width: 78, height: 34 });
  await expect(back).toHaveAccessibleName('Category');
  await expect.poll(() => roundedBox(back)).toEqual({ x: 40, y: 268, width: 310, height: 20 });
  await expect.poll(() => roundedBox(title)).toEqual({ x: 40, y: 312, width: 310, height: 24 });
  await expect.poll(() => roundedBox(timed)).toEqual({ x: 40, y: 424, width: 93, height: 50 });
  await expect.poll(() => roundedBox(untimed)).toEqual({ x: 133, y: 424, width: 114, height: 50 });
  const start = page.getByRole('button', { name: 'START PRACTICE' });
  const units = page.getByLabel('Number of units');
  await expect.poll(() => documentBox(start)).toEqual({ x: 40, y: 1260, width: 194, height: 48 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBe(1348);
  await untimed.click();
  await expect(untimed).toHaveAttribute('aria-selected', 'true');
  await expect.poll(() => documentBox(units)).toEqual({ x: 40, y: 714, width: 160, height: 50 });
  await expect.poll(() => documentBox(start)).toEqual({ x: 40, y: 828, width: 194, height: 48 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight)).toBe(916);
  await expectNoHorizontalOverflow(page);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(back).toBeHidden();
  await expect.poll(() => roundedBox(title)).toEqual({ x: 568, y: 174, width: 656, height: 24 });
  await expect.poll(() => roundedBox(timed)).toEqual({ x: 568, y: 262, width: 93, height: 50 });
  await expect.poll(() => roundedBox(untimed)).toEqual({ x: 661, y: 262, width: 114, height: 50 });
  await expect.poll(() => documentBox(units)).toEqual({ x: 568, y: 480, width: 160, height: 50 });
  await expect.poll(() => documentBox(start)).toEqual({ x: 568, y: 594, width: 194, height: 48 });
  await expectNoHorizontalOverflow(page);
});

function documentBox(locator: Locator) {
  return locator.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      x: Math.round(rect.left + window.scrollX), y: Math.round(rect.top + window.scrollY),
      width: Math.round(rect.width), height: Math.round(rect.height),
    };
  });
}

test('Category warnings follow topic progress and can be inspected without selecting a topic', async ({ page }) => {
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const state = await response.json();
    const counts = { 'Reading Comprehension': 20, 'T/F/CT': 20 };
    state.categories.VR = Object.keys(counts);
    state.categoryCounts.VR = counts;
    state.categoryProgress = { VR: { 'Reading Comprehension': 16, 'T/F/CT': 20 } };
    await route.fulfill({ response, json: state });
  });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  const almost = page.getByRole('button', { name: 'Reading Comprehension', exact: true });
  const done = page.getByRole('button', { name: 'T/F/CT', exact: true });
  const tip = page.getByRole('tooltip');
  await expect(almost.locator('.topic-warning')).toHaveCSS('color', 'rgb(32, 32, 32)');
  await expect(done.locator('.topic-warning')).toHaveCSS('color', 'rgb(242, 71, 58)');
  await expect(done.locator('svg')).toHaveCSS('width', '16px');
  await expect(done.locator('svg')).toHaveCSS('color', 'rgb(242, 71, 58)');
  await almost.locator('svg').hover();
  await expect(tip).toContainText('16 of 20');
  await expect(tip).toHaveCSS('width', '280px');
  await page.mouse.move(0, 0);
  await expect(tip).toHaveCount(0);
  await done.focus();
  await expect(tip).toContainText('20 of 20');
  await page.setViewportSize({ width: 320, height: 680 });
  await expectNoHorizontalOverflow(page);
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await done.locator('svg').click();
  await expect(tip).toBeInViewport({ ratio: 1 });
  await expect.poll(() => tip.evaluate(el => {
    const card = el.closest('.practice-page')!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return box.left >= card.left && box.right <= card.right;
  })).toBe(true);
  await expect(page).toHaveURL(/practice\/category$/);
  await done.click();
  await expect(page).toHaveURL(/practice\/time$/);
});

test('VR pending Category keeps wrapped labels padded and preserves keyboard navigation on resize', async ({ page, request }) => {
  const response = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  expect(response.status()).toBe(201);
  createdAttemptId = (await response.json() as { id: string }).id;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.mouse.move(0, 0);
  const all = page.getByRole('button', { name: 'All Verbal Reasoning Question Types' });
  const reading = page.getByRole('button', { name: 'Reading Comprehension', exact: true });
  await expect(reading.locator('.topic-warning')).toHaveCount(0);
  await expect.poll(() => documentBox(page.getByRole('heading', { name: 'Category' }))).toMatchObject({ y: 312, height: 24 });
  await expect.poll(() => documentBox(all)).toEqual({ x: 40, y: 352, width: 310, height: 98 });
  await expect.poll(() => documentBox(all.locator('span'))).toEqual({ x: 65, y: 377, width: 260, height: 48 });
  await expect.poll(() => documentBox(reading)).toEqual({ x: 40, y: 466, width: 310, height: 74 });
  await reading.hover();
  await expect(reading).toHaveCSS('border-top-color', 'rgb(220, 38, 38)');
  await expect(reading).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -2)');
  await page.mouse.move(0, 0);
  await expect(reading).toHaveCSS('border-top-color', 'rgb(224, 224, 224)');
  await all.focus();
  for (const width of [320, 768, 1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(all).toBeFocused();
    await expectNoHorizontalOverflow(page);
    await expect.poll(() => all.evaluate(button => {
      const text = button.querySelector('span')!;
      return Math.round(button.getBoundingClientRect().height - text.getBoundingClientRect().height);
    })).toEqual(50);
  }
  await all.press('Enter');
  await expect(page.getByRole('tab', { name: 'TIMED', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Category', exact: true }).click();
  await expect.poll(() => documentBox(all)).toEqual({ x: 40, y: 352, width: 310, height: 98 });
});

test('QR Category and Time reflow around a two-digit pending count', async ({ page, request }) => {
  const response = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'QR', questionCount: 4, mode: 'untimed' },
  });
  expect(response.status()).toBe(201);
  createdAttemptId = (await response.json() as { id: string }).id;
  await page.route('**/api/bootstrap', async (route) => {
    const response = await route.fetch();
    const body = await response.json() as Bootstrap;
    const pending = body.attempts.find((attempt) => attempt.id === createdAttemptId)!;
    body.attempts = Array.from({ length: 12 }, (_, index) => ({ ...pending, id: `pending-${index}` }));
    await route.fulfill({ response, json: body });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Quantitative Reasoning/ }).click();
  await page.mouse.move(0, 0);
  const banner = page.locator('.incomplete-banner');
  const title = page.getByRole('heading', { name: 'Category', exact: true });
  const prompt = page.getByText('Please select at least 4 categories', { exact: true });
  const all = page.getByRole('button', { name: 'All Quantitative Reasoning Question Types' });
  const first = page.locator('.category-option').first();
  await expect(banner).toContainText('12 incomplete QBank practice attempts');
  await expect(banner).toHaveCSS('flex-wrap', 'wrap');
  await expect(all).toHaveCSS('padding', '24px');
  await expect(all).toHaveCSS('font-weight', '600');
  await expect(all).toHaveCSS('line-height', '24px');
  for (const { width, x, y, cardWidth, cardHeight } of [
    { width: 390, x: 40, y: 312, cardWidth: 310, cardHeight: 98 },
    { width: 600, x: 40, y: 292, cardWidth: 520, cardHeight: 74 },
    { width: 768, x: 40, y: 250, cardWidth: 688, cardHeight: 74 },
    { width: 1280, x: 568, y: 174, cardWidth: 656, cardHeight: 74 },
  ]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => roundedBox(title)).toMatchObject({ x, y, height: 24 });
    await expect.poll(() => roundedBox(prompt)).toMatchObject({ x, y: y + 32, height: 24 });
    await expect.poll(() => roundedBox(all)).toEqual({ x, y: y + 72, width: cardWidth, height: cardHeight });
    if (width === 390 || width === 1280) {
      const optionY = y + 72 + cardHeight + 16;
      await expect.poll(() => roundedBox(first)).toEqual({ x, y: optionY, width: cardWidth, height: 76 });
      await expect.poll(() => roundedBox(first.getByRole('checkbox'))).toEqual({
        x: width === 390 ? 53 : 605, y: optionY + 30, width: 16, height: 16,
      });
      await expect.poll(() => roundedBox(first.locator('span'))).toMatchObject({ x: width === 390 ? 93 : 645 });
      await expect.poll(() => roundedBox(page.locator('.category-continue'))).toMatchObject({ x, width: 160, height: 50 });
    }
    if (width === 390) await expect.poll(() => roundedBox(all.locator('span'))).toEqual({ x: 65, y: 409, width: 260, height: 48 });
    await expectNoHorizontalOverflow(page);
  }
  await all.click();
  await expect(page).toHaveURL(/practice\/time$/);
  for (const { width, y } of [{ width: 600, y: 292 }, { width: 768, y: 250 }]) {
    await page.setViewportSize({ width, height: 844 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => roundedBox(page.getByRole('heading', { name: 'Time', exact: true }))).toMatchObject({ x: 40, y });
    await expectNoHorizontalOverflow(page);
  }
});

test('DM reserves the warning width only on topics approaching completion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const state = await response.json() as Bootstrap;
    const progress = { 'Interpreting Information': 16, Syllogisms: 20 };
    state.categoryCounts.DM = { ...state.categoryCounts.DM, 'Interpreting Information': 20, Syllogisms: 20 };
    state.categoryProgress = { DM: progress };
    await route.fulfill({ response, json: state });
  });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Decision Making/ }).click();
  for (const i of [0, 1]) {
    const option = page.locator('.category-option').nth(i);
    await expect(option.locator('.topic-warning svg')).toHaveCSS('width', '16px');
    await expect.poll(() => roundedBox(option.locator('input + span'))).toMatchObject({ x: 93, width: 220, height: 48 });
    await option.locator('input').focus();
    await expect(page.getByRole('tooltip')).toContainText(i ? '20 of 20' : '16 of 20');
    await expect(option.locator('input')).not.toBeChecked();
  }
  await expectNoHorizontalOverflow(page);
});

test('DM keeps up to four specific categories through Back, resize, reload and an untimed start', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 920 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Decision Making/ }).click();
  await page.mouse.move(0, 0);
  const options = page.locator('.category-option input');
  const next = page.locator('.category-continue');
  const all = page.getByRole('button', { name: 'All Decision Making Question Types' });
  const summary = page.locator('.setup-step').nth(1);
  await expect(page.getByText('Please select 1-4 categories', { exact: true })).toBeVisible();
  await expect(options).toHaveCount(5);
  await expect.poll(() => roundedBox(all)).toMatchObject({ x: 568, width: 656, height: 74 });
  await expect.poll(() => roundedBox(page.locator('.category-option').first())).toMatchObject({ x: 568, width: 656, height: 76 });
  await expect(next).toBeDisabled();
  await options.first().press('Space');
  await expect(next).toBeEnabled();
  const chosen = ['Interpreting Information', 'Syllogisms', 'Logical Puzzles', 'Probability'];
  await expect(page.locator('.category-option span')).toHaveText([...chosen.map(visibleName), 'Venn Diagrams']);
  await expect(summary).toContainText(visibleName(chosen[0]));
  await expect(options.first()).toBeFocused();
  await expect.poll(() => roundedBox(page.locator('.category-option span').first())).toMatchObject({ x: 645, height: 24 });
  // Avenir Next and Arial give the second label different natural widths.
  // Compare the mobile text with its own unwrapped desktop measurement.
  const freshLabels = page.locator('.category-option input + span');
  const second = await freshLabels.nth(1).boundingBox();
  expect(second!.height).toBe(24);
  expect(second!.width).toBeGreaterThan(220);
  for (let i = 1; i < 4; i++) {
    await options.nth(i).check();
    await expect(next).toBeEnabled();
    await expect(summary).toContainText('Multiple Categories');
  }
  await options.nth(4).check();
  await expect(next).toBeDisabled();
  await page.goto('/ucat/qbank/practice/time');
  await expect(page).toHaveURL(/practice\/category$/);
  await expect(page.locator('.category-option input:checked')).toHaveCount(5);
  await options.nth(4).uncheck();
  await next.click();
  await expect(page).toHaveURL(/practice\/time$/);
  await expect(summary).toContainText('Multiple Categories');
  await expect(page.getByRole('button', { name: 'START PRACTICE' })).toBeDisabled();
  await page.goBack();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.category-option input:checked')).toHaveCount(4);
  await expect(options.nth(4)).not.toBeChecked();
  await expect.poll(() => roundedBox(all)).toMatchObject({ x: 40, width: 310, height: 98 });
  await expect(page.locator('.category-option .topic-warning')).toHaveCount(0);
  await expect.poll(() => roundedBox(freshLabels.first())).toMatchObject({ x: 93, width: 244, height: 48 });
  await expect.poll(() => roundedBox(freshLabels.nth(1))).toMatchObject({
    x: 93, width: Math.min(244, Math.round(second!.width)), height: second!.width > 244 ? 48 : 24,
  });
  await options.first().focus();
  for (const width of [320, 1024, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(options.first()).toBeFocused();
    await expectNoHorizontalOverflow(page);
  }
  await expectNoHorizontalOverflow(page);
  await next.click();
  await expect(page).toHaveURL(/practice\/time$/);
  await page.reload();
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  const questions = page.getByLabel('Number of questions');
  await expect(questions).toHaveValue('1');
  await expect(questions).toHaveAttribute('max', '4');
  await expect(page.locator('.untimed-question-count')).toHaveText('1 Question');
  await questions.fill('0');
  await expect(page.getByRole('status')).toHaveText('Number of questions must be at least 1.');
  await questions.fill('4');
  await expect(page.locator('.untimed-question-count')).toHaveText('4 Questions');
  const started = await startAndReadAttempt(page);
  createdAttemptId = started.id;
  expect(started.request).toMatchObject({ section: 'DM', mode: 'untimed', questionCount: 4, categories: chosen });
  expect(new Set(started.attempt.questionIds.DM).size).toBe(4);
});

test('Practice orders public DM and QR labels independently of bank order and keeps mixed keys distinct', async ({ page }) => {
  const topics = {
    DM: ['Conclusions Yes/No - Interpreting Information', 'Syllogisms', 'Logical Puzzles',
      'Probability', 'Recognising Assumptions', 'Venn Diagrams'],
    QR: ['Effective Noteboard Use', 'Eyeballing Data', 'Fractions', 'Rates',
      'Logical Reasoning Principles', 'Mean/Median/Mode', 'Mental Maths', 'Percentage Increase/Decrease',
      'Percentages', 'Ratios', 'Rounding/estimating', 'Speed/Time/Distance', 'Stimulus - Graph (Bar or Line)',
      'Stimulus - Graph (Pie)', 'Tables', 'Stimulus - Text only', 'Unit Conversions'],
  };
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const data = await response.json() as Bootstrap;
    for (const code of ['DM', 'QR'] as const) {
      const keys = ['Other', ...topics[code].slice().reverse(), 'Empty', '   '];
      if (code === 'DM') keys.push('Interpreting Information');
      data.categories[code] = keys;
      data.categoryCounts[code] = Object.fromEntries(keys.map(key => [key, key === 'Empty' ? 0 : 1]));
    }
    await route.fulfill({ response, json: data });
  });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Decision Making/ }).click();
  const labels = page.locator('.category-option span');
  await expect(labels).toHaveText([...topics.DM.map(visibleName), 'Other', 'Interpreting Information']);
  await page.getByRole('checkbox', { name: topics.DM[0], exact: true }).check();
  await expect(page.getByRole('checkbox', { name: 'Interpreting Information', exact: true })).not.toBeChecked();
  await page.reload();
  await expect(page.getByRole('checkbox', { name: topics.DM[0], exact: true })).toBeChecked();
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Quantitative Reasoning/ }).click();
  await expect(labels).toHaveText([...topics.QR.map(visibleName), 'Other']);
  for (const key of ['Rates', 'Tables', 'Speed/Time/Distance', 'Mean/Median/Mode']) {
    await page.getByRole('checkbox', { name: visibleName(key), exact: true }).check();
  }
  await page.locator('.category-continue').click();
  await expect(page).toHaveURL(/practice\/time$/);
  await page.reload();
  await expect(page.locator('.setup-step').nth(1)).toContainText('Good Use of the Calculator, Stimulus - Table, Speed/Time/Distance, Mean/Median/Mode');
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('practice-categories')!)))
    .toEqual(['Rates', 'Tables', 'Speed/Time/Distance', 'Mean/Median/Mode']);
  await expectNoHorizontalOverflow(page);
});

test('DM drops stale and duplicate choices without counting reserved questions or restricting All', async ({ page }) => {
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const body = await response.json() as Bootstrap;
    body.categories.DM = ['A', 'B', 'C', 'D', 'E', 'F', 'Empty', 'A'];
    body.categoryCounts.DM = { A: 5, B: 5, C: 4, D: 1, E: 1, F: 2, Empty: 0 };
    body.fixtureCounts.DM = 18;
    body.practiceAvailability = { DM: { count: 15, categoryCounts: { A: 2, B: 5, C: 4, D: 1, E: 1, F: 2 } } };
    await route.fulfill({ response, json: body });
  });
  await page.addInitScript(() => {
    sessionStorage.setItem('practice-section', 'DM');
    sessionStorage.setItem('practice-category-scope', 'specific');
    sessionStorage.setItem('practice-categories', JSON.stringify(['A', 'B', 'B', 'Empty', 'Retired']));
  });
  await page.goto('/ucat/qbank/practice/time');
  await expect(page).toHaveURL(/practice\/category$/);
  await expect(page.locator('.category-option span')).toHaveText(['A', 'B', 'C', 'D', 'E', 'F']);
  await expect(page.locator('.category-option input:checked')).toHaveCount(2);
  await page.locator('.category-continue').click();
  await expect(page.locator('.size-grid button:not(:disabled)')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'START PRACTICE' })).toBeEnabled();
  expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('practice-categories')!))).toEqual(['A', 'B']);
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  const questions = page.getByLabel('Number of questions');
  await expect(questions).toHaveAttribute('max', '7');
  await page.locator('.setup-step').nth(1).click();
  await page.getByRole('checkbox', { name: 'B', exact: true }).uncheck();
  await page.locator('.category-continue').click();
  await expect(page.getByRole('tab', { name: 'UNTIMED', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(questions).toHaveAttribute('max', '2');
  await page.locator('.setup-step').nth(1).click();
  await page.getByRole('button', { name: 'All Decision Making Question Types' }).click();
  await expect(page.locator('.setup-step').nth(1)).toContainText('All Question Types');
  await expect(questions).toHaveAttribute('max', '15');
  await page.getByRole('tab', { name: 'TIMED', exact: true }).click();
  await expect(page.locator('.size-grid button:not(:disabled)')).toHaveCount(3);
});

test('SJT pending Category reserves padding for a wrapped All label on phones', async ({ page, request }) => {
  const response = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'SJT', questionCount: 5, mode: 'untimed' },
  });
  expect(response.status()).toBe(201);
  createdAttemptId = (await response.json() as { id: string }).id;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Situational Judgement/ }).click();
  await page.mouse.move(0, 0);
  const cards = page.locator('.category-card');
  for (const [index, y, height] of [[0, 352, 98], [1, 466, 74], [2, 556, 74]]) {
    await expect.poll(() => documentBox(cards.nth(index))).toEqual({ x: 40, width: 310, y, height });
  }
  await cards.nth(1).click();
  await expect(page).toHaveURL(/practice\/time$/);
});

test('QR specific selection gates Time at four and submits only checked categories', async ({ page }) => {
  const names = ['A', 'B', 'C', 'D', 'E'];
  await page.route('**/api/bootstrap', async (route) => {
    const response = await route.fetch();
    const body = await response.json() as Bootstrap;
    body.categories.QR = names;
    body.categoryCounts.QR = { A: 1, B: 1, C: 1, D: 1, E: 4 };
    body.fixtureCounts.QR = 8;
    await route.fulfill({ response, json: body });
  });
  const payloads: unknown[] = [];
  await page.route('**/api/attempts', async (route) => {
    payloads.push(route.request().postDataJSON());
    await route.fulfill({ status: 503, json: { error: 'Synthetic QR submission stopped' } });
  });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Quantitative Reasoning/ }).click();
  const options = page.locator('.category-option input');
  const next = page.locator('.setup-content-category').getByRole('button', { name: 'CONTINUE' });
  await expect(options).toHaveCount(5);
  await expect(next).toBeDisabled();
  await expect(next).toHaveCSS('opacity', '0.25');
  for (let index = 0; index < 3; index++) {
    await options.nth(index).check();
    await expect(next).toBeDisabled();
    await expect(page).toHaveURL(/practice\/category$/);
  }
  await page.goto('/ucat/qbank/practice/time');
  await expect(page).toHaveURL(/practice\/category$/);
  await expect(page.locator('.category-option input:checked')).toHaveCount(3);
  await options.nth(3).press('Space');
  await expect(next).toBeEnabled();
  await options.nth(4).check();
  await expect(next).toBeEnabled();
  await options.nth(4).uncheck();
  await next.click();
  await expect(page).toHaveURL(/practice\/time$/);
  await expect(page.locator('.size-grid button:not(:disabled)')).toHaveCount(1);
  await page.goBack();
  await expect(page.locator('.category-option input:checked')).toHaveCount(4);
  await expect(options.nth(4)).not.toBeChecked();
  await options.first().uncheck();
  await expect(next).toBeDisabled();
  await options.first().check();
  await next.click();
  await expect(page).toHaveURL(/practice\/time$/);
  await page.reload();
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await expect(page.getByRole('alert')).toHaveText('Synthetic QR submission stopped');
  expect(payloads).toEqual([expect.objectContaining({ section: 'QR', categories: ['B', 'C', 'D', 'A'], questionCount: 4 })]);
});

test('QR Continue confirms the visible selection after a saved category disappears or empties', async ({ page }) => {
  const visible = ['A', 'B', 'C', 'D', 'E'];
  await page.route('**/api/bootstrap', async (route) => {
    const response = await route.fetch();
    const body = await response.json() as Bootstrap;
    body.categories.QR = [...visible, 'Empty'];
    body.categoryCounts.QR = { A: 1, B: 1, C: 1, D: 1, E: 1, Empty: 0 };
    body.fixtureCounts.QR = 5;
    await route.fulfill({ response, json: body });
  });
  await page.goto('/ucat/qbank/practice/subtest');
  for (const stale of ['Missing', 'Empty']) {
    const saved = [...visible, stale];
    await page.evaluate((categories) => {
      sessionStorage.setItem('practice-section', 'QR');
      sessionStorage.setItem('practice-category-scope', 'specific');
      sessionStorage.setItem('practice-categories', JSON.stringify(categories));
    }, saved);
    await page.goto('/ucat/qbank/practice/time');
    await expect(page).toHaveURL(/practice\/category$/);
    await expect(page.locator('.category-option input:checked')).toHaveCount(5);
    await expect(page.locator('.category-option span')).toHaveText(visible);
    await expect(page.getByRole('button', { name: 'START PRACTICE' })).toHaveCount(0);
    const next = page.locator('.category-continue');
    await expect(next).toBeEnabled();
    await next.click();
    await expect(page).toHaveURL(/practice\/time$/);
    await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('practice-categories') ?? '[]'))).toEqual(visible);
    await page.reload();
    await expect(page.getByRole('button', { name: 'START PRACTICE' })).toBeEnabled();
    await expect(page).toHaveURL(/practice\/time$/);
  }
});

test('QR banks below four usable categories retain All without an impossible minimum prompt', async ({ page }) => {
  let empty = false;
  await page.route('**/api/bootstrap', async (route) => {
    const response = await route.fetch();
    const body = await response.json() as Bootstrap;
    body.categories.QR = ['A', 'B', 'C', 'Empty'];
    body.categoryCounts.QR = empty ? {} : { A: 1, B: 1, C: 1, Empty: 0 };
    body.fixtureCounts.QR = empty ? 0 : 3;
    await route.fulfill({ response, json: body });
  });
  await page.addInitScript(() => {
    sessionStorage.setItem('practice-section', 'QR');
    sessionStorage.setItem('practice-category-scope', 'specific');
    sessionStorage.setItem('practice-categories', JSON.stringify(['A', 'B', 'C', 'Empty']));
  });
  await page.goto('/ucat/qbank/practice/time');
  await expect(page).toHaveURL(/practice\/category$/);
  const all = page.getByRole('button', { name: 'All Quantitative Reasoning Question Types' });
  await expect(all).toBeEnabled();
  await expect(page.locator('.category-prompt, .category-option, .category-continue')).toHaveCount(0);
  await all.click();
  await expect(page).toHaveURL(/practice\/time$/);
  await expect(page.getByRole('button', { name: 'START PRACTICE' })).toBeDisabled();
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  await expect(page.locator('.untimed-question-count')).toHaveText('3 Questions');
  empty = true;
  await page.reload();
  await expect(page).toHaveURL(/practice\/category$/);
  await expect(all).toBeDisabled();
  await expect(page.getByRole('status')).toHaveText('No practice categories are available for this subtest.');
});

test('a small bank cannot submit a hidden timed count or an empty untimed category', async ({ page }) => {
  await page.route('**/api/bootstrap', async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    body.fixtureCounts.VR = 3;
    body.categories.VR = ['Available', 'Empty'];
    body.categoryCounts.VR = { Available: 3, Empty: 0 };
    delete body.practiceSelection?.VR;
    await route.fulfill({ response, json: body });
  });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  const start = page.getByRole('button', { name: 'START PRACTICE' });
  await expect(page.locator('.size-grid button:not(:disabled)')).toHaveCount(0);
  await expect(page.locator('.size-grid button.selected')).toHaveCount(0);
  await expect(start).toBeDisabled();
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  await expect(page.locator('.untimed-question-count')).toHaveText('3 Questions');
  await expect(start).toBeEnabled();
  await page.locator('.setup-step').nth(1).click();
  await page.getByRole('button', { name: 'Empty', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('No practice units are available for this selection.');
  await expect(start).toBeDisabled();
});

test('Category and timing states reflow and mobile Start recovers from failure', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.evaluate(() => {
    sessionStorage.removeItem('practice-section');
    sessionStorage.removeItem('practice-categories');
  });
  await page.evaluate(() => {
    sessionStorage.setItem('practice-section', 'VR');
    sessionStorage.setItem('practice-categories', JSON.stringify({ legacyCategory: 'Reading Comprehension' }));
  });
  await page.goto('/ucat/qbank/practice/time');
  await expect(page).toHaveURL(/practice\/category$/);
  await expect(page.getByRole('heading', { name: 'Category' })).toBeVisible();
  await page.evaluate(() => {
    sessionStorage.removeItem('practice-section');
    sessionStorage.removeItem('practice-categories');
  });
  await page.goto('/ucat/qbank/practice/time');
  await expect(page).toHaveURL(/practice\/subtest$/);

  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await expect(page).toHaveURL(/practice\/category$/);
  await page.goto('/ucat/qbank/practice/time');
  await expect(page).toHaveURL(/practice\/category$/);
  await expect(page.getByRole('heading', { name: 'Category' })).toBeVisible();
  await expect(page.locator('.category-card')).toHaveCount(3);
  await expect.poll(async () => roundedBox(page.locator('.category-card').first())).toEqual({
    x: 568,
    y: 218,
    width: 816,
    height: 74,
  });
  await expect(page.locator('.category-card').first()).toHaveCSS('border-top-width', '1px');
  await expect(page.locator('.category-card').first()).toHaveCSS('border-radius', '6px');

  for (const viewport of [
    { width: 1024, height: 768, pageX: 288, pageWidth: 704, railWidth: 256, cardWidth: 400, compact: false },
    { width: 769, height: 700, pageX: 288, pageWidth: 449, railWidth: 160, cardWidth: 241, compact: false },
    { width: 768, height: 700, pageX: 16, pageWidth: 736, railWidth: 0, cardWidth: 688, compact: true },
    { width: 600, height: 800, pageX: 16, pageWidth: 568, railWidth: 0, cardWidth: 520, compact: true },
    { width: 390, height: 844, pageX: 16, pageWidth: 358, railWidth: 0, cardWidth: 310, compact: true },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expect.poll(async () => roundedBox(page.locator('.practice-page'))).toMatchObject({ x: viewport.pageX, width: viewport.pageWidth });
    if (!viewport.compact) await expect.poll(async () => Math.round((await page.locator('.setup-rail').boundingBox())?.width ?? -1)).toBe(viewport.railWidth);
    if (viewport.compact) {
      await expect(page.locator('.setup-rail .setup-step').first()).toBeHidden();
      await expect(page.getByRole('button', { name: 'Subtest', exact: true })).toBeVisible();
    } else {
      await expect(page.locator('.setup-rail')).toHaveCSS('display', 'block');
      await expect(page.locator('.practice-mobile-back')).toBeHidden();
    }
    await expect.poll(async () => Math.round((await page.locator('.category-card').first().boundingBox())?.width ?? -1)).toBe(viewport.cardWidth);
    await expect.poll(async () => Math.round((await page.locator('.category-card').first().boundingBox())?.height ?? -1)).toBe(74);
    await expectInsidePracticePage(page, page.locator('.category-card').last());
    await expectNoHorizontalOverflow(page);
  }

  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  await expect(page).toHaveURL(/practice\/time$/);
  await expect(page.getByRole('tab', { name: 'TIMED', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.size-grid button')).toHaveCount(11);
  await expectGridColumns(page.locator('.size-grid'), 2);
  await expectInsidePracticePage(page, page.getByRole('button', { name: 'START PRACTICE' }));
  await expectNoHorizontalOverflow(page);

  await page.setViewportSize({ width: 769, height: 700 });
  await expectGridColumns(page.locator('.size-grid'), 2);
  await expectInsidePracticePage(page, page.locator('.size-grid button').first());
  await expectNoHorizontalOverflow(page);

  await page.setViewportSize({ width: 768, height: 700 });
  await expectGridColumns(page.locator('.size-grid'), 2);
  await expect.poll(async () => Math.round((await page.locator('.size-grid button').first().boundingBox())?.height ?? -1)).toBe(78);
      await expect(page.locator('.setup-rail .setup-step').first()).toBeHidden();
  await page.getByRole('button', { name: 'Category', exact: true }).click();
  await expect(page).toHaveURL(/practice\/category$/);
  const allCategories = page.getByRole('button', { name: 'All Verbal Reasoning Question Types' });
  await expect(allCategories).toHaveClass(/selected/);
  await allCategories.click();
  await expect(page).toHaveURL(/practice\/time$/);
  await expectNoHorizontalOverflow(page);

  await page.setViewportSize({ width: 1440, height: 900 });
  await expectGridColumns(page.locator('.size-grid'), 4);
  await expect.poll(async () => Math.round((await page.locator('.size-grid button').first().boundingBox())?.height ?? -1)).toBe(78);
  const eightQuestions = page.getByRole('button', { name: /4 mins, 0 seconds — 8 Questions/ });
  await eightQuestions.click();
  await expect(eightQuestions).toHaveClass(/selected/);

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
  const units = page.getByLabel('Number of units');
  const start = page.getByRole('button', { name: 'START PRACTICE' });
  await expect.poll(async () => roundedBox(page.getByRole('heading', { name: 'How many questions / units would you like to practice?' }))).toEqual({ x: 568, y: 416, width: 656, height: 24 });
  await expect.poll(async () => roundedBox(units)).toEqual({ x: 568, y: 480, width: 160, height: 50 });
  await expect.poll(async () => roundedBox(page.getByText('4 Questions', { exact: true }))).toEqual({ x: 568, y: 534, width: 656, height: 20 });
  await expect.poll(async () => roundedBox(start)).toEqual({ x: 568, y: 594, width: 194, height: 48 });
  await expect(units).toHaveCSS('border-color', 'rgb(160, 160, 160)');
  await expect(units).toHaveCSS('padding', '12px 16px');
  await expect(start).toHaveCSS('font-size', '12px');
  await expect(start).toHaveCSS('line-height', '16px');
  await expect(units).toHaveValue('1');
  await expect(units).toHaveAttribute('aria-invalid', 'false');
  await units.fill('2');
  await expect(page.getByText('8 Questions', { exact: true })).toBeVisible();
  await expect(start).toBeEnabled();

  await units.fill('0');
  await expect(units).toHaveValue('0');
  await expect(units).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('status')).toHaveText('Number of units must be at least 1.');
  await expect(start).toBeDisabled();

  await units.fill('1.5');
  await expect(units).toHaveValue('1.5');
  await expect(page.getByRole('status')).toHaveText('Number of units must be a whole number.');
  await expect(start).toBeDisabled();

  await units.fill('');
  await expect(units).toHaveValue('');
  await expect(page.getByRole('status')).toHaveText('Enter the number of units.');
  await expect(start).toBeDisabled();

  await units.fill('999');
  await expect(units).toHaveValue('999');
  await expect(page.getByRole('status')).toHaveText('Max questions limit is 8.');
  await expect(start).toBeDisabled();

  await page.getByRole('tab', { name: 'TIMED', exact: true }).click();
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  await expect(units).toHaveValue('1');
  await units.press('ArrowUp');
  await expect(units).toHaveValue('2');
  await expect(units).toHaveAttribute('aria-invalid', 'false');
  await expect(units).toHaveAttribute('aria-describedby', 'practice-unit-question-count');
  await expect(page.getByText('8 Questions', { exact: true })).toBeVisible();
  await expect(start).toBeEnabled();

  await page.setViewportSize({ width: 390, height: 844 });
  const timedTab = page.getByRole('tab', { name: 'TIMED', exact: true });
  const untimedTab = page.getByRole('tab', { name: 'UNTIMED', exact: true });
  await expect(untimedTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.setup-content-time .choice-row')).toHaveCSS('flex-direction', 'row');
  await expect.poll(async () => {
    const [timedBox, untimedBox] = await Promise.all([timedTab.boundingBox(), untimedTab.boundingBox()]);
    return {
      sameRow: Math.round(timedBox?.y ?? -1) === Math.round(untimedBox?.y ?? -2),
      ordered: (untimedBox?.x ?? -1) > (timedBox?.x ?? Number.MAX_SAFE_INTEGER),
    };
  }).toEqual({ sameRow: true, ordered: true });
  await expectInsidePracticePage(page, units);
  await expectInsidePracticePage(page, page.getByRole('button', { name: 'START PRACTICE' }));
  await expectNoHorizontalOverflow(page);

  let rejectStart = true;
  await page.route('**/api/attempts', async (route) => {
    if (route.request().method() === 'POST' && rejectStart) {
      rejectStart = false;
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Temporary practice start failure' }),
      });
      return;
    }
    await route.continue();
  });

  await start.click();
  await expect(page.locator('.error-text')).toHaveText('Temporary practice start failure');
  await expect(start).toBeEnabled();
  await units.fill('1');
  await expect(page.getByRole('alert')).toHaveCount(0);
  await units.fill('2');

  const responsePromise = page.waitForResponse((response) => response.url().endsWith('/api/attempts') && response.request().method() === 'POST' && response.ok());
  await start.click();
  const response = await responsePromise;
  const attempt = await response.json() as { id: string };
  createdAttemptId = attempt.id;
  await expect(page).toHaveURL(new RegExp(`/attempt/${attempt.id}$`));
  await expect(page.locator('.exam-status')).toContainText('1 of 8');
  await expect(page.locator('.exam-status')).toContainText('Time elapsed');
});

test('Practice step and control transitions stay coherent and honor reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.evaluate(() => {
    sessionStorage.removeItem('practice-section');
    sessionStorage.removeItem('practice-categories');
    sessionStorage.removeItem('practice-category-scope');
  });
  await page.reload();

  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await expect(page).toHaveURL(/practice\/category$/);
  const categoryContent = page.locator('.setup-content-category');
  await expect(categoryContent).toHaveCSS('animation-name', 'setup-enter');
  await expect(categoryContent).toHaveCSS('animation-duration', '0.3s');
  await expect(page.locator('.category-card').first()).toHaveCSS('transition-duration', '0.3s');
  const category = page.locator('.category-card').nth(1);
  // Chrome may serialize the same alignment as flow-start in this flex row.
  await expect(category).toHaveCSS('justify-content', /^(flex|flow)-start$/);
  await expect(category).toHaveCSS('column-gap', '8px');
  await expect(category.locator('svg')).toHaveCount(0);
  await category.hover();
  await expect(category).toHaveCSS('transform', 'matrix(1, 0, 0, 1, 0, -2)');

  const retryTrack = page.locator('.switch-row > i').last();
  await expect(retryTrack).toHaveCSS('transition-property', 'background-color');
  await expect(retryTrack).toHaveCSS('transition-duration', '0.2s');
  const retryThumbTransition = await retryTrack.evaluate((element) => {
    const style = getComputedStyle(element, '::after');
    return { property: style.transitionProperty, duration: style.transitionDuration };
  });
  expect(retryThumbTransition).toEqual({ property: 'transform', duration: '0.2s' });

  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  await expect(page).toHaveURL(/practice\/time$/);
  const timedPanel = page.getByRole('tabpanel', { name: 'TIMED' });
  await expect(timedPanel).toHaveCSS('animation-name', 'mode-enter');
  await expect(timedPanel).toHaveCSS('animation-duration', '0.28s');
  await expect(page.getByRole('tab', { name: 'TIMED', exact: true })).toHaveCSS('transition-duration', '0.25s, 0.25s');
  await expect(page.getByRole('button', { name: 'START PRACTICE' })).toHaveCSS('transition-duration', '0.2s, 0.2s, 0.2s, 0.2s, 0.2s');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(timedPanel).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.size-grid button').first()).toHaveCSS('transition-duration', '0s');
  await expect(page.getByRole('tab', { name: 'TIMED', exact: true })).toHaveCSS('transition-duration', '0s');
  await expect(retryTrack).toHaveCSS('transition-duration', '0s');
  const reducedThumbDuration = await retryTrack.evaluate((element) => getComputedStyle(element, '::after').transitionDuration);
  expect(reducedThumbDuration).toBe('0s');
});

test('Subtest cards preserve measured row counts and proportions through no-refresh resize', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.evaluate(() => {
    sessionStorage.removeItem('practice-section');
    sessionStorage.removeItem('practice-categories');
    sessionStorage.removeItem('practice-category-scope');
  });
  await page.reload();

  const cards = page.locator('.subtest-card');
  await expect(cards).toHaveCount(4);
  for (const heading of await page.locator('.subtest-card strong').all()) {
    await expect.poll(async () => Math.round((await heading.boundingBox())?.height ?? -1)).toBe(48);
  }

  for (const viewport of [
    { width: 1920, height: 1080, firstRow: 4, cardWidth: 256 },
    { width: 1440, height: 900, firstRow: 3, cardWidth: 256 },
    { width: 1280, height: 800, firstRow: 2, cardWidth: 256 },
    { width: 1024, height: 768, firstRow: 1, cardWidth: 256 },
    { width: 769, height: 700, firstRow: 1, cardWidth: 256 },
    { width: 768, height: 900, firstRow: 2, cardWidth: 256 },
    { width: 640, height: 800, firstRow: 2, cardWidth: 256 },
    { width: 639, height: 800, firstRow: 1, cardWidth: 559 },
    { width: 600, height: 800, firstRow: 1, cardWidth: 520 },
    { width: 390, height: 844, firstRow: 1, cardWidth: 310 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect.poll(() => page.evaluate(() => innerWidth)).toBe(viewport.width);
    await expect.poll(async () => Math.round((await cards.first().boundingBox())?.width ?? -1)).toBe(viewport.cardWidth);
    await expect.poll(async () => Math.round((await cards.first().boundingBox())?.height ?? -1)).toBe(158);
    await expect.poll(async () => {
      const boxes = await cards.evaluateAll((elements) => elements.map((element) => {
        const box = element.getBoundingClientRect();
        return { y: Math.round(box.y) };
      }));
      const firstY = boxes[0]?.y;
      return boxes.filter((box) => box.y === firstY).length;
    }).toBe(viewport.firstRow);
    await expectInsidePracticePage(page, cards.last());
    await expectNoHorizontalOverflow(page);
  }
});

test('direct Time loads keep the section-specific duration selected through reload and Back', async ({ page, request }) => {
  test.setTimeout(90_000);
  const bootstrapResponse = await request.get('http://127.0.0.1:4173/api/bootstrap');
  expect(bootstrapResponse.ok()).toBeTruthy();
  const bootstrap = await bootstrapResponse.json() as {
    categories: Record<'VR' | 'DM' | 'QR' | 'SJT', string[]>;
  };
  const cases = [
    { code: 'VR' as const, name: 'Verbal Reasoning', questions: 4 },
    { code: 'DM' as const, name: 'Decision Making', questions: 5 },
    { code: 'QR' as const, name: 'Quantitative Reasoning', questions: 4 },
    { code: 'SJT' as const, name: 'Situational Judgement', questions: 5 },
  ];

  for (const item of cases) {
    await page.goto('/ucat/qbank/practice/subtest');
    await page.evaluate(({ code, categories }) => {
      sessionStorage.setItem('practice-section', code);
      sessionStorage.setItem('practice-categories', JSON.stringify(categories));
      sessionStorage.setItem('practice-category-scope', 'all');
    }, { code: item.code, categories: bootstrap.categories[item.code] });
    await page.goto('/ucat/qbank/practice/time');

    const expected = timingChoices(item.code)[0];
    const expectedOption = page.getByRole('button', {
      name: `${formatDuration(expected.durationSeconds)} — ${item.questions} Questions`,
    });
    await expect(expectedOption).toHaveClass(/selected/);
    await expect(expectedOption).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.size-grid button[aria-pressed="true"]')).toHaveCount(1);
    const adaptive = page.getByRole('checkbox', { name: 'Power Up with AI' });
    await expect(adaptive).toBeEnabled();
    await page.getByRole('button', {name: 'About Power Up with AI'}).click();
    await expect(page.getByText(/Local adaptation uses/)).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/practice\/time$/);
    await expect(expectedOption).toHaveClass(/selected/);
    await expect(expectedOption).toHaveAttribute('aria-pressed', 'true');

    await page.locator('.setup-step').nth(1).click();
    await expect(page).toHaveURL(/practice\/category$/);
    await expect(page.getByRole('button', { name: `All ${item.name} Question Types` })).toHaveClass(/selected/);
    await page.goBack();
    await expect(page).toHaveURL(/practice\/time$/);
    await expect(expectedOption).toHaveClass(/selected/);

    let submitted: Record<string, unknown> | undefined;
    const rejectStart = async (route: Route) => {
      submitted = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Synthetic direct-load assertion' }),
      });
    };
    await page.route('**/api/attempts', rejectStart);
    await page.getByRole('button', { name: 'START PRACTICE' }).click();
    await expect(page.getByRole('alert')).toHaveText('Synthetic direct-load assertion');
    expect(submitted).toMatchObject({
      activityType: 'practice',
      section: item.code,
      categories: bootstrap.categories[item.code],
      questionCount: item.questions,
      mode: 'timed',
    });
    await page.unroute('**/api/attempts', rejectStart);

    const retryIncorrect = page.getByRole('checkbox', { name: 'Retry incorrect' });
    await retryIncorrect.check();
    await page.locator('.setup-step').nth(1).click();
    await expect(page).toHaveURL(/practice\/category$/);
    await page.goBack();
    await expect(page).toHaveURL(/practice\/time$/);
    await expect(retryIncorrect).toBeChecked();
  }
});

test('timed option grid follows the measured two, three, four and five-column breakpoints without refresh', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.evaluate(() => {
    sessionStorage.removeItem('practice-section');
    sessionStorage.removeItem('practice-categories');
    sessionStorage.removeItem('practice-category-scope');
  });
  await page.reload();
  await page.getByRole('button', { name: /Situational Judgement/ }).click();
  await page.getByRole('button', { name: 'All Situational Judgement Question Types' }).click();
  await expect(page.locator('.size-grid button')).toHaveCount(7);
  await expect(page.getByRole('button', { name: '1 min, 53 seconds — 5 Questions' })).toHaveClass(/selected/);

  for (const viewport of [
    { width: 1920, height: 1080, columns: 5, gridX: 568, gridWidth: 1296, cardWidth: 246, cardHeight: 78 },
    { width: 1440, height: 900, columns: 4, gridX: 568, gridWidth: 816, cardWidth: 192, cardHeight: 78 },
    { width: 1280, height: 800, columns: 4, gridX: 568, gridWidth: 656, cardWidth: 152, cardHeight: 102 },
    { width: 1024, height: 768, columns: 3, gridX: 568, gridWidth: 400, cardWidth: 123, cardHeight: 126 },
    { width: 768, height: 900, columns: 2, gridX: 40, gridWidth: 688, cardWidth: 336, cardHeight: 78 },
    { width: 600, height: 800, columns: 2, gridX: 40, gridWidth: 520, cardWidth: 252, cardHeight: 78 },
    { width: 390, height: 844, columns: 2, gridX: 40, gridWidth: 310, cardWidth: 147, cardHeight: 102 },
  ]) {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await expect.poll(() => page.evaluate(() => ({ width: innerWidth, height: innerHeight }))).toEqual({ width: viewport.width, height: viewport.height });
    await expectGridColumns(page.locator('.size-grid'), viewport.columns);
    await expect(page.locator('.size-grid')).toHaveCSS('gap', '16px');
    await expect.poll(async () => roundedBox(page.locator('.size-grid'))).toMatchObject({ x: viewport.gridX, width: viewport.gridWidth });
    await expect.poll(async () => Math.round((await page.locator('.size-grid button').first().boundingBox())?.width ?? -1)).toBe(viewport.cardWidth);
    await expect.poll(async () => Math.round((await page.locator('.size-grid button').first().boundingBox())?.height ?? -1)).toBe(viewport.cardHeight);
    await expect(page.locator('.size-grid button').first()).toHaveClass(/selected/);
    await expectNoHorizontalOverflow(page);
  }

  const firstOption = page.locator('.size-grid button').first();
  await expect(firstOption).toHaveCSS('border-top-width', '1px');
  await expect(firstOption).toHaveCSS('border-radius', '6px');
  await expect(firstOption).toHaveCSS('transition-duration', '0.3s, 0.3s');
  await expect(firstOption).toHaveCSS('transition-property', 'border-color, box-shadow');
});

test('all four subtests preserve setup navigation and route timed and untimed selections', async ({ page, request }) => {
  test.setTimeout(90_000);
  const bootstrapResponse = await request.get('http://127.0.0.1:4173/api/bootstrap');
  expect(bootstrapResponse.ok()).toBeTruthy();
  const bootstrap = await bootstrapResponse.json() as {
    fixtureCounts: Record<'VR' | 'DM' | 'QR' | 'SJT', number>;
    categories: Record<'VR' | 'DM' | 'QR' | 'SJT', string[]>;
    categoryCounts: Record<'VR' | 'DM' | 'QR' | 'SJT', Record<string, number>>;
  };
  const attemptsToRemove: string[] = [];
  const sections = [
    { code: 'VR' as const, name: 'Verbal Reasoning', unitSize: 4 },
    { code: 'DM' as const, name: 'Decision Making', unitSize: 1 },
    { code: 'QR' as const, name: 'Quantitative Reasoning', unitSize: 4 },
    { code: 'SJT' as const, name: 'Situational Judgement', unitSize: 5 },
  ];

  try {
    for (const section of sections) {
      await page.goto('/ucat/qbank/practice/subtest');
      await page.evaluate(() => {
        sessionStorage.removeItem('practice-section');
        sessionStorage.removeItem('practice-categories');
      });
      await page.reload();

      const sectionCard = page.getByRole('button', { name: new RegExp(section.name) });
      await sectionCard.click();
      await expect(page).toHaveURL(/practice\/category$/);
      await expect(page.locator('.category-card')).toHaveCount(bootstrap.categories[section.code].length + 1);
      const multiSelect = section.code === 'QR' || section.code === 'DM';
      for (const category of bootstrap.categories[section.code]) {
        await expect(page.getByRole(multiSelect ? 'checkbox' : 'button', { name: visibleName(category), exact: true })).toBeVisible();
      }

      await page.goBack();
      await expect(page).toHaveURL(/practice\/subtest$/);
      await expect(page.getByRole('button', { name: new RegExp(section.name) })).toHaveClass(/selected/);
      await page.goForward();
      await expect(page).toHaveURL(/practice\/category$/);

      const chosen = bootstrap.categories[section.code].slice(0, section.code === 'QR' ? 4 : 1);
      if (multiSelect) {
        for (const category of chosen) await page.getByRole('checkbox', { name: visibleName(category), exact: true }).check();
        await page.locator('.setup-content-category').getByRole('button', { name: 'CONTINUE' }).click();
      } else await page.getByRole('button', { name: chosen[0], exact: true }).click();
      await expect(page).toHaveURL(/practice\/time$/);
      await expect(page.locator('.setup-step').nth(1)).toContainText(chosen.map(visibleName).join(', '));
      await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('practice-categories') ?? '[]'))).toEqual(chosen);
      const categoryQuestionCount = chosen.reduce((count, category) => count + bootstrap.categoryCounts[section.code][category], 0);
      const categoryChoices = timingChoices(section.code);
      await expect(page.locator('.size-grid button:not(:disabled)')).toHaveCount(categoryChoices.filter((choice) => choice.questions <= categoryQuestionCount).length);
      if (categoryChoices.some((choice) => choice.questions <= categoryQuestionCount)) await expect(page.getByRole('button', { name: 'START PRACTICE' })).toBeEnabled();
      else await expect(page.getByRole('button', { name: 'START PRACTICE' })).toBeDisabled();
      await page.goBack();
      await expect(page).toHaveURL(/practice\/category$/);

      const allCategories = page.getByRole('button', { name: `All ${section.name} Question Types` });
      await allCategories.click();
      await expect(page).toHaveURL(/practice\/time$/);
      await expect(page.locator('.setup-step').nth(1)).toContainText('All Question Types');

      await page.goBack();
      await expect(page).toHaveURL(/practice\/category$/);
      await expect(page.getByRole('button', { name: `All ${section.name} Question Types` })).toHaveClass(/selected/);
      await page.goForward();
      await expect(page).toHaveURL(/practice\/time$/);

      const fixtureCount = bootstrap.fixtureCounts[section.code];
      const unitSize = Math.min(section.unitSize, fixtureCount);
      const choices = timingChoices(section.code);
      const selectedChoice = choices[0];
      const durationSeconds = selectedChoice.durationSeconds;
      const duration = formatDuration(durationSeconds);
      const timedTab = page.getByRole('tab', { name: 'TIMED', exact: true });
      const untimedTab = page.getByRole('tab', { name: 'UNTIMED', exact: true });

      await expect(timedTab).toHaveAttribute('aria-selected', 'true');
      await expect(timedTab).toHaveAttribute('aria-controls', 'practice-panel-timed');
      await expect(timedTab).toHaveAttribute('tabindex', '0');
      await expect(untimedTab).toHaveAttribute('tabindex', '-1');
      await expect(page.getByRole('tabpanel', { name: 'TIMED', exact: true })).toBeVisible();
      await expect(page.getByRole('tabpanel', { name: 'UNTIMED', exact: true })).toHaveCount(0);
      const optionButtons = page.locator('.size-grid button');
      await expect(optionButtons).toHaveCount(choices.length);
      await expect(page.locator('.size-grid button:not(:disabled)')).toHaveCount(choices.filter((choice) => choice.questions <= fixtureCount).length);
      await expect.poll(() => optionButtons.evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')))).toEqual(
        choices.map((choice) => `${formatDuration(choice.durationSeconds)} — ${choice.questions} Questions${choice.questions > fixtureCount ? ' (unavailable)' : ''}`),
      );
      await expect(page.getByRole('button', { name: new RegExp(`^${escapeRegex(duration)} —`) })).toHaveClass(/selected/);
      await expect(page.getByRole('button', { name: new RegExp(`^${escapeRegex(duration)} —`) })).toHaveAttribute('aria-pressed', 'true');

      await timedTab.focus();
      await timedTab.press('End');
      await expect(untimedTab).toBeFocused();
      await expect(untimedTab).toHaveAttribute('aria-selected', 'true');
      await untimedTab.press('Home');
      await expect(timedTab).toBeFocused();
      await expect(timedTab).toHaveAttribute('aria-selected', 'true');

      await untimedTab.click();
      await expect(untimedTab).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('tabpanel', { name: 'TIMED', exact: true })).toHaveCount(0);
      await expect(page.getByRole('tabpanel', { name: 'UNTIMED', exact: true })).toBeVisible();
      const units = page.getByLabel(section.code === 'DM' ? 'Number of questions' : 'Number of units');
      const maxUnits = Math.max(1, Math.floor(fixtureCount / Math.max(1, unitSize)));
      const start = page.getByRole('button', { name: 'START PRACTICE' });
      await units.fill(String(maxUnits + 1));
      await expect(units).toHaveValue(String(maxUnits + 1));
      await expect(units).toHaveAttribute('aria-invalid', 'true');
      await expect(units).toHaveAttribute('aria-describedby', 'practice-unit-validation');
      await expect(page.getByRole('status')).toHaveText(`Max questions limit is ${maxUnits * unitSize}.`);
      await expect(start).toBeDisabled();

      await units.fill(String(maxUnits));
      await expect(units).toHaveValue(String(maxUnits));
      await expect(units).toHaveAttribute('aria-invalid', 'false');
      await expect(page.getByText(`${maxUnits * unitSize} Questions`, { exact: true })).toBeVisible();
      await expect(start).toBeEnabled();

      await timedTab.click();
      await expect(timedTab).toHaveAttribute('aria-selected', 'true');
      const timed = await startAndReadAttempt(page);
      attemptsToRemove.push(timed.id);
      expect(timed.request).toMatchObject({
        activityType: 'practice',
        section: section.code,
        mode: 'timed',
        questionCount: selectedChoice.questions,
      });
      expect(timed.request.categories).toEqual(bootstrap.categories[section.code]);
      expect(timed.attempt.section).toBe(section.code);
      expect(timed.attempt.mode).toBe('timed');
      expect(timed.attempt.questionIds[section.code]).toHaveLength(timed.request.questionCount);
      expect(timed.attempt.deadline).not.toBeNull();
      expect(Math.round((timed.attempt.deadline! - Date.now()) / 1000)).toBeGreaterThanOrEqual(durationSeconds - 2);
      expect(Math.round((timed.attempt.deadline! - Date.now()) / 1000)).toBeLessThanOrEqual(durationSeconds);
      expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${timed.id}`)).ok()).toBeTruthy();
      attemptsToRemove.splice(attemptsToRemove.indexOf(timed.id), 1);

      await page.goto('/ucat/qbank/practice/time');
      await untimedTab.click();
      await units.fill(String(maxUnits));
      const untimed = await startAndReadAttempt(page);
      attemptsToRemove.push(untimed.id);
      expect(untimed.request).toMatchObject({
        activityType: 'practice',
        section: section.code,
        mode: 'untimed',
        questionCount: maxUnits * unitSize,
      });
      expect(untimed.attempt.section).toBe(section.code);
      expect(untimed.attempt.mode).toBe('untimed');
      expect(untimed.attempt.deadline).toBeNull();
      expect(untimed.attempt.questionIds[section.code]).toHaveLength(maxUnits * unitSize);
      expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${untimed.id}`)).ok()).toBeTruthy();
      attemptsToRemove.splice(attemptsToRemove.indexOf(untimed.id), 1);
    }
  } finally {
    await Promise.all(attemptsToRemove.map((id) => request.delete(`http://127.0.0.1:4173/api/attempts/${id}`)));
  }
});

test('Quit keeps VR questions out of new Practice sets until unfinished attempts are cleared', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api';
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/practice/subtest');
  const selectVR = async () => {
    const vr = page.getByRole('button', { name: /^Verbal Reasoning/ });
    await expect(vr.locator('.progress-line')).toHaveText('0%');
    await vr.click();
    await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  };
  const four = page.getByRole('button', { name: /— 4 Questions/ });
  const eight = page.getByRole('button', { name: /— 8 Questions/ });
  const untimed = page.getByRole('tab', { name: 'UNTIMED', exact: true });
  const units = page.getByRole('spinbutton', { name: 'Number of units' });
  const start = page.getByRole('button', { name: 'START PRACTICE' });
  const reserved = new Set<string>();
  for (const availableUnits of [2, 1]) {
    await selectVR();
    await expect(four).toBeEnabled();
    if (availableUnits === 2) await expect(eight).toBeEnabled();
    else await expect(eight).toBeDisabled();
    await untimed.click();
    await expect(units).toHaveAttribute('max', String(availableUnits));
    await expect(units).toHaveValue('1');
    await expect(page.locator('.untimed-question-count')).toHaveText('4 Questions');
    const { id, attempt } = await startAndReadAttempt(page);
    expect(attempt.mode).toBe('untimed');
    expect(attempt.questionIds.VR).toHaveLength(4);
    for (const question of attempt.questionIds.VR) {
      expect(reserved.has(question)).toBe(false);
      reserved.add(question);
    }
    await page.getByRole('button', { name: 'Quit Question Bank' }).click();
    await page.getByRole('dialog', { name: 'Quit QBank Attempt' }).getByRole('button', { name: 'Quit', exact: true }).click();
    await expect(page).toHaveURL('/ucat/qbank/history');
    await expect(page.getByRole('button', { name: 'CONTINUE', exact: true })).toHaveCount(3 - availableUnits);
    expect(await (await request.get(`${root}/attempts/${id}`)).json()).toMatchObject({ status: 'active', submittedAt: null });
    await page.getByRole('link', { name: 'Practice', exact: true }).click();
  }
  await selectVR();
  await page.reload();
  const notice = page.getByRole('status').filter({ hasText: 'No questions remain for this selection' });
  await expect(notice).toBeVisible();
  await expect(four).toBeDisabled();
  await expect(eight).toBeDisabled();
  await expect(start).toBeDisabled();
  await untimed.click();
  await expect(notice).toBeVisible();
  await expect(units).toBeDisabled();
  await expect(start).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
  await page.locator('.incomplete-banner').getByRole('button', { name: 'CLEAR', exact: true }).click();
  await page.getByRole('dialog', { name: 'Clear unfinished attempts?' }).getByRole('button', { name: 'CLEAR' }).click();
  await expect(page.locator('.incomplete-banner')).toHaveCount(0);
  await expect(notice).toHaveCount(0);
  await expect(units).toHaveAttribute('max', '2');
  await expect(start).toBeEnabled();
  await page.getByRole('tab', { name: 'TIMED', exact: true }).click();
  await expect(eight).toBeEnabled();
  const cleared = await (await request.get(`${root}/bootstrap`)).json() as Bootstrap;
  expect(cleared.attempts).toHaveLength(0);
});

test('remaining counts respect categories without hiding prior mistakes or changing subtests', async ({ page, request }) => {
  await submitUnanswered(request, 'VR', 8);
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const data = await response.json() as Bootstrap;
    data.practiceAvailability = { VR: { count: 4, categoryCounts: { 'T/F/CT': 4 } } };
    data.practiceSelection = { VR: {
      all: { counts: [4], unitQuestionCounts: [4] },
      categories: { 'Reading Comprehension': { counts: [], unitQuestionCounts: [] } },
    } };
    await route.fulfill({ response, json: data });
  });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: 'Reading Comprehension', exact: true }).click();
  const start = page.getByRole('button', { name: 'START PRACTICE' });
  const retry = page.getByRole('checkbox', { name: 'Retry incorrect' });
  await expect(start).toBeDisabled();
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  await expect(start).toBeDisabled();
  await retry.check();
  await expect(page.locator('.untimed-question-count')).toHaveText('4 Questions');
  await retry.uncheck();
  await expect(start).toBeDisabled();
  await page.locator('.setup-step').nth(1).click();
  await page.getByRole('button', { name: 'T/F/CT', exact: true }).click();
  await expect(page.locator('.untimed-question-count')).toHaveText('4 Questions');
  await page.locator('.setup-step').first().click();
  await page.getByRole('button', { name: /^Decision Making/ }).click();
  await page.getByRole('button', { name: 'All Decision Making Question Types' }).click();
  await expect(page.getByRole('button', { name: /— 5 Questions/ })).toBeEnabled();
  await expect(start).toBeEnabled();
});

test('Retry incorrect starts only the single missed question in each subtest', async ({ page, request }) => {
  test.setTimeout(60_000);
  const subtests = [
    ['VR', 'Verbal Reasoning'], ['DM', 'Decision Making'],
    ['QR', 'Quantitative Reasoning'], ['SJT', 'Situational Judgement'],
  ] as const;
  for (const [section, name] of subtests) {
    const missed = await submitUnanswered(request, section, 1);
    expect(missed).toHaveLength(1);
    expect(await submitUnanswered(request, section, 1)).toEqual(missed);
    await page.goto('/ucat/qbank/practice/subtest');
    await page.getByRole('checkbox', { name: 'Retry incorrect' }).check();
    await page.getByRole('button', { name: new RegExp('^' + name) }).click();
    await page.getByRole('button', { name: `All ${name} Question Types` }).click();
    await expect(page.getByRole('status')).toHaveText('Choose Untimed to retry 1 incorrect question.');
    await expect(page.locator('.size-grid button:enabled')).toHaveCount(0);
    const start = page.getByRole('button', { name: 'START PRACTICE' });
    await expect(start).toBeDisabled();
    await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
    await expect(page.getByLabel(section === 'DM' ? 'Number of questions' : 'Number of units')).toHaveAttribute('max', '1');
    await expect(page.locator('.untimed-question-count')).toHaveText('1 Question');
    await expect(start).toBeEnabled();
    const result = await startAndReadAttempt(page);
    expect(result.request).toMatchObject({ activityType: 'practice', section, mode: 'untimed', questionCount: 1, retryQuestionIds: missed });
    expect(result.attempt.questionIds[section]).toEqual(missed);
    await removeAttempt(request, result.id);
  }
});

test('Retry incorrect counts a final partial unit and excludes mistakes from other categories', async ({ page, request }) => {
  const missed = await submitUnanswered(request, 'VR', 5);
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('checkbox', { name: 'Retry incorrect' }).check();
  await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  await expect(page.locator('.size-grid button:enabled')).toHaveCount(1);
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  const units = page.getByLabel('Number of units');
  await expect(units).toHaveAttribute('max', '2');
  await units.fill('3');
  await expect(page.getByRole('status')).toHaveText('Max questions limit is 5.');
  await expect(page.getByRole('button', { name: 'START PRACTICE' })).toBeDisabled();
  await units.fill('2');
  await expect(page.locator('.untimed-question-count')).toHaveText('5 Questions');
  const full = await startAndReadAttempt(page);
  expect(full.request).toMatchObject({ questionCount: 5, retryQuestionIds: missed });
  expect(full.attempt.questionIds.VR).toEqual(missed);
  await removeAttempt(request, full.id);

  await page.goto('/ucat/qbank/practice/category');
  await page.getByRole('checkbox', { name: 'Retry incorrect' }).check();
  await page.getByRole('button', { name: 'T/F/CT', exact: true }).click();
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  await expect(page.locator('.untimed-question-count')).toHaveText('1 Question');
  const filtered = await startAndReadAttempt(page);
  createdAttemptId = filtered.id;
  expect(filtered.request).toMatchObject({ questionCount: 1, retryQuestionIds: [missed[4]] });
  expect(filtered.attempt.questionIds.VR).toEqual([missed[4]]);
});

test('Retry incorrect distinguishes empty, unavailable and stale counts without starting a session', async ({ page }) => {
  const starts: string[] = [];
  page.on('request', req => {
    if (req.method() === 'POST' && req.url().endsWith('/api/attempts')) starts.push(req.url());
  });
  for (const state of ['empty', 'unavailable', 'stale']) {
    // Strict Mode can issue two initial requests. The app accepts the latest
    // response, so every request in this scenario needs the same fixture.
    const bootstrap = async (route: Route) => {
      const response = await route.fetch();
      const data = await response.json() as Bootstrap;
      if (state === 'unavailable') delete data.retryAvailability;
      if (state === 'stale') data.retryAvailability = { VR: { count: 4, categoryCounts: { 'T/F/CT': 4 } } };
      await route.fulfill({ response, json: data });
    };
    await page.route('**/api/bootstrap', bootstrap);
    await page.goto('/ucat/qbank/practice/subtest');
    const retry = page.getByRole('checkbox', { name: 'Retry incorrect' });
    await retry.check();
    await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
    await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
    const start = page.getByRole('button', { name: 'START PRACTICE' });
    if (state === 'stale') {
      await start.click();
      await expect(page.getByRole('alert')).toContainText('practice history has changed');
    } else {
      const message = state === 'empty' ? 'No incorrect questions are available' : 'Retry counts are unavailable';
      await expect(page.getByRole('status')).toContainText(message);
      await expect(start).toBeDisabled();
      await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
      await expect(page.getByRole('status')).toContainText(message);
      await expect(start).toBeDisabled();
      await expect(page.getByLabel('Number of units')).toBeDisabled();
    }
    await retry.uncheck();
    await expect(start).toBeEnabled();
    await page.unroute('**/api/bootstrap', bootstrap);
  }
  expect(starts).toEqual([]);
});

test('Practice progress and Retry incorrect use only submitted Practice in the current bank', async ({ page, request }) => {
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  expect(created.status()).toBe(201);
  const current = await created.json() as { id: string; questionIds: { VR: string[] } };
  expect((await request.post(`http://127.0.0.1:4173/api/attempts/${current.id}/submit`)).ok()).toBeTruthy();
  const bootstrap = await (await request.get('http://127.0.0.1:4173/api/bootstrap')).json() as Bootstrap;
  const summary = bootstrap.attempts.find((attempt) => attempt.id === current.id)!;
  expect(summary.status).toBe('submitted');
  const stale = {
    ...summary, id: 'synthetic-older-practice', bankVersion: `${bootstrap.bankVersion}-older`,
    questionIds: { ...summary.questionIds, VR: ['synthetic-old-question', current.questionIds.VR[0]] },
  };
  await page.route('**/api/bootstrap', async (route) => {
    const response = await route.fetch();
    const data = await response.json() as Bootstrap;
    await route.fulfill({ response, json: { ...data, attempts: [stale, ...data.attempts] } });
  });
  const details: string[] = [];
  const starts: string[][] = [];
  page.on('request', (req) => {
    const path = new URL(req.url()).pathname;
    if (req.method() === 'GET' && path.startsWith('/api/attempts/')) details.push(path);
    if (req.method() === 'POST' && path === '/api/attempts') starts.push(req.postDataJSON().retryQuestionIds);
  });
  await page.goto('/ucat/qbank/practice/subtest');
  const vr = page.getByRole('button', { name: /Verbal Reasoning/ });
  await expect(vr.locator('.progress-line')).toHaveText(`${Math.round(400 / bootstrap.fixtureCounts.VR)}%`);
  await page.getByRole('checkbox', { name: 'Retry incorrect' }).check();
  await vr.click();
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  const start = page.getByRole('button', { name: 'START PRACTICE' });
  await page.route(`**/api/attempts/${current.id}`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), bankVersion: stale.bankVersion } });
  }, { times: 1 });
  await start.click();
  await expect(page.getByRole('alert')).toContainText('practice history has changed');
  expect(starts).toEqual([]);
  expect(details).toEqual([`/api/attempts/${current.id}`]);

  const launched = page.waitForResponse((response) => response.url().endsWith('/api/attempts') && response.request().method() === 'POST');
  await start.click();
  const response = await launched;
  expect(response.status()).toBe(201);
  const retry = await response.json() as { id: string; questionIds: { VR: string[] } };
  createdAttemptId = retry.id;
  await expect(page).toHaveURL(new RegExp(`/attempt/${retry.id}$`));
  expect(details).not.toContain(`/api/attempts/${stale.id}`);
  expect(starts).toEqual([current.questionIds.VR]);
  expect([...retry.questionIds.VR].sort()).toEqual([...current.questionIds.VR].sort());
});

test('Practice hides cached progress and prevents retries after failed refresh until recovery', async ({ page, request }) => {
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  expect(created.status()).toBe(201);
  await page.goto('/ucat/qbank/practice/subtest');
  const retry = page.getByRole('checkbox', { name: 'Retry incorrect' });
  await retry.check();
  await expect(page.locator('.progress-line')).toHaveCount(4);
  await page.locator('.incomplete-banner').getByRole('button', { name: 'CLEAR' }).click();
  await page.route('**/api/bootstrap', (route) => route.fulfill({
    status: 503, json: { error: 'Synthetic refresh unavailable' },
  }), { times: 1 });
  await page.getByRole('dialog').getByRole('button', { name: 'CLEAR' }).click();
  await expect(page.getByRole('alert')).toContainText('Synthetic refresh unavailable');
  await expect(page.locator('.progress-line')).toHaveCount(0);
  await expect(retry).toBeDisabled();
  await page.getByRole('button', { name: 'TRY AGAIN' }).click();
  await expect(page.locator('.progress-line')).toHaveCount(4);
  await expect(retry).toBeEnabled();
  await expect(retry).toBeChecked();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.incomplete-banner')).toHaveCount(0);
});

test('category and retry pools reject question counts they cannot honor', async ({ request }) => {
  const bootstrapResponse = await request.get('http://127.0.0.1:4173/api/bootstrap');
  expect(bootstrapResponse.ok()).toBeTruthy();
  const bootstrap = await bootstrapResponse.json() as {
    categories: Record<'VR' | 'DM' | 'QR' | 'SJT', string[]>;
    categoryCounts: Record<'VR' | 'DM' | 'QR' | 'SJT', Record<string, number>>;
  };
  const requestedCounts = { VR: 8, DM: 5, QR: 4, SJT: 5 } as const;

  for (const section of ['VR', 'DM', 'QR', 'SJT'] as const) {
    const category = bootstrap.categories[section][0];
    const eligible = bootstrap.categoryCounts[section][category];
    expect(requestedCounts[section]).toBeGreaterThan(eligible);
    const rejected = await request.post('http://127.0.0.1:4173/api/attempts', {
      data: { activityType: 'practice', section, categories: [category], questionCount: requestedCounts[section], mode: 'timed' },
    });
    expect(rejected.status()).toBe(400);
    expect(await rejected.json()).toEqual({ error: `Only ${eligible} eligible ${eligible === 1 ? 'question is' : 'questions are'} available for this selection.` });
  }

  const baseResponse = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  expect(baseResponse.status()).toBe(201);
  const base = await baseResponse.json() as { id: string; questionIds: Record<'VR', string[]> };
  try {
    const rejectedRetry = await request.post('http://127.0.0.1:4173/api/attempts', {
      data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed', retryQuestionIds: base.questionIds.VR.slice(0, 1) },
    });
    expect(rejectedRetry.status()).toBe(400);
    expect(await rejectedRetry.json()).toEqual({ error: 'Only 1 eligible question is available for this selection.' });
  } finally {
    await request.delete(`http://127.0.0.1:4173/api/attempts/${base.id}`);
  }
});

test('Category choices and persisted-state guards use bootstrap metadata', async ({ page }) => {
  const bootstrapCategory = 'Synthetic Bootstrap Category';
  await page.route('**/api/bootstrap', async (route) => {
    const response = await route.fetch();
    const body = await response.json() as {
      categories: Record<'VR' | 'DM' | 'QR' | 'SJT', string[]>;
    };
    await route.fulfill({
      response,
      json: {
        ...body,
        categories: { ...body.categories, VR: [bootstrapCategory] },
      },
    });
  });

  await page.goto('/ucat/qbank/practice/subtest');
  await page.evaluate(() => {
    sessionStorage.removeItem('practice-section');
    sessionStorage.removeItem('practice-categories');
  });
  await page.reload();
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await expect(page).toHaveURL(/practice\/category$/);
  await expect(page.locator('.category-card')).toHaveCount(2);
  await expect(page.getByRole('button', { name: bootstrapCategory, exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reading Comprehension', exact: true })).toHaveCount(0);

  await page.evaluate(() => {
    sessionStorage.setItem('practice-categories', JSON.stringify(['Reading Comprehension']));
  });
  const authoritativeBootstrap = page.waitForResponse('**/api/bootstrap');
  await page.goto('/ucat/qbank/practice/time');
  expect((await authoritativeBootstrap).ok()).toBeTruthy();
  await expect(page).toHaveURL(/practice\/category$/);
  await page.getByRole('button', { name: bootstrapCategory, exact: true }).click();
  await expect(page).toHaveURL(/practice\/time$/);
  await expect(page.locator('.setup-step').nth(1)).toContainText(bootstrapCategory);
  await expect.poll(() => page.evaluate(() => JSON.parse(sessionStorage.getItem('practice-categories') ?? '[]'))).toEqual([bootstrapCategory]);
});

test('Practice retries a failed load without losing the configured time route or keyboard focus', async ({ page }) => {
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  await expect(page).toHaveURL(/practice\/time$/);
  const fail = async (route: Route) => route.fulfill({ status: 503, json: { error: 'Temporary QBank failure' } });
  await page.route('**/api/bootstrap', fail);
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Temporary QBank failure');
  await expect(page.locator('.size-grid')).toHaveCount(0);
  const retry = page.getByRole('button', { name: 'TRY AGAIN' });
  await retry.focus();
  const failure = page.waitForResponse('**/api/bootstrap');
  await page.keyboard.press('Enter');
  expect((await failure).status()).toBe(503);
  await expect(retry).toBeFocused();
  await page.unroute('**/api/bootstrap', fail);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'START PRACTICE' })).toBeEnabled();
  await expect(page).toHaveURL(/practice\/time$/);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('Practice stays usable when the browser blocks session storage', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('Storage disabled', 'SecurityError'); } });
  });
  await page.goto('/ucat/qbank/practice/time');
  await expect(page).toHaveURL(/practice\/subtest$/);
  await page.getByRole('button', { name: /Quantitative Reasoning/ }).click();
  await page.getByRole('button', { name: 'All Quantitative Reasoning Question Types' }).click();
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  await expect(page.getByRole('button', { name: 'START PRACTICE' })).toBeEnabled();
  await expect(page.locator('.setup-content')).toHaveAttribute('data-section', 'QR');
  await page.reload();
  await expect(page).toHaveURL(/practice\/subtest$/);
  await expect(page.getByRole('button', { name: /Quantitative Reasoning/ })).toBeVisible();
});

test('direct Time validation waits for authoritative Bootstrap category metadata', async ({ page }) => {
  const bootstrapCategory = 'Delayed Authoritative Category';
  let releaseBootstrap!: () => void;
  let markBootstrapStarted!: () => void;
  const bootstrapGate = new Promise<void>((resolve) => { releaseBootstrap = resolve; });
  const bootstrapStarted = new Promise<void>((resolve) => { markBootstrapStarted = resolve; });

  await page.addInitScript(({ category }) => {
    sessionStorage.setItem('practice-section', 'VR');
    sessionStorage.setItem('practice-categories', JSON.stringify([category]));
    sessionStorage.setItem('practice-category-scope', 'specific');
  }, { category: bootstrapCategory });
  await page.route('**/api/bootstrap', async (route) => {
    const response = await route.fetch();
    const body = await response.json() as {
      categories: Record<'VR' | 'DM' | 'QR' | 'SJT', string[]>;
      categoryCounts: Record<'VR' | 'DM' | 'QR' | 'SJT', Record<string, number>>;
      practiceSelection?: Record<string, unknown>;
    };
    markBootstrapStarted();
    await bootstrapGate;
    await route.fulfill({
      response,
      json: {
        ...body,
        categories: { ...body.categories, VR: [bootstrapCategory] },
        categoryCounts: { ...body.categoryCounts, VR: { [bootstrapCategory]: 4 } },
        practiceSelection: {
          ...body.practiceSelection,
          VR: {
            all: { counts: [4], unitQuestionCounts: [4] },
            categories: { [bootstrapCategory]: { counts: [4], unitQuestionCounts: [4] } },
          },
        },
      },
    });
  });

  const navigation = page.goto('/ucat/qbank/practice/time');
  await bootstrapStarted;
  await navigation;
  await expect(page).toHaveURL(/practice\/time$/);
  await expect(page.getByText('Loading QBank…')).toBeVisible();
  await expect(page.locator('.category-card')).toHaveCount(0);
  releaseBootstrap();

  await expect(page).toHaveURL(/practice\/time$/);
  await expect(page.getByRole('heading', { name: 'Time' })).toBeVisible();
  await expect(page.locator('.setup-step').nth(1)).toContainText(bootstrapCategory);
  await expect(page.getByRole('button', { name: /— 4 Questions/ })).toBeEnabled();
});

test('Practice setup rail exposes current and keyboard-operable completed steps', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.evaluate(() => {
    sessionStorage.removeItem('practice-section');
    sessionStorage.removeItem('practice-categories');
    sessionStorage.removeItem('practice-category-scope');
  });
  await page.reload();

  const steps = page.locator('.setup-step');
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toHaveAttribute('aria-current', 'step');
  await expect(steps.nth(1)).toBeDisabled();

  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await expect(page).toHaveURL(/practice\/category$/);
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step');
  await expect(steps.nth(1)).toBeDisabled();
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();

  await expect(page).toHaveURL(/practice\/time$/);
  await expect(steps.nth(2)).toHaveAttribute('aria-current', 'step');
  await expect(steps.nth(1)).toBeEnabled();
  await steps.nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/practice\/category$/);
  await steps.nth(0).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/practice\/subtest$/);
});

test('completed Practice steps keep their summaries, keyboard focus and untimed length on return', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/practice/subtest');
  const rail = page.locator('.setup-rail');
  const subtest = rail.getByRole('button', { name: /^1 Subtest/ });
  const category = rail.getByRole('button', { name: /^2 Category/ });
  const time = rail.getByRole('button', { name: /^3 Time/ });
  const current = async (control: Locator, route: string) => {
    await expect(page).toHaveURL('/ucat/qbank/practice/' + route);
    await expect(rail.locator('[aria-current="step"]')).toHaveCount(1);
    await expect(control).toHaveAttribute('aria-current', 'step');
    await expect(control).toBeFocused();
  };
  await expect(category).toBeDisabled();
  await expect(time).toBeDisabled();
  await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
  await expect(time).toBeDisabled();
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  const untimed = page.getByRole('tab', { name: 'UNTIMED', exact: true });
  await untimed.click();
  const length = page.getByLabel('Number of units');
  await length.fill('2');
  await category.press('Enter');
  await current(category, 'category');
  await expect(category).toContainText('All Question Types');
  await expect.poll(() => roundedBox(category.locator('small'))).toMatchObject({ x: 332, y: 256, height: 20 });
  await expect.poll(() => roundedBox(time.locator('span').last())).toMatchObject({ x: 332, y: 324, height: 20 });
  await subtest.press('Space');
  await current(subtest, 'subtest');
  await expect(subtest).toContainText('Verbal Reasoning');
  await expect(category).toContainText('All Question Types');
  await category.click();
  await current(category, 'category');
  await time.press('Enter');
  await current(time, 'time');
  await expect(untimed).toHaveAttribute('aria-selected', 'true');
  await expect(length).toHaveValue('2');
  // Repeating the current step must not insert a duplicate Back destination.
  await time.press('Space');
  await page.goBack();
  await expect(page).toHaveURL(/practice\/category$/);
  await time.click();
  await expect(length).toHaveValue('2');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(rail.locator('.setup-step').first()).toBeHidden();
  await page.getByRole('button', { name: 'Category', exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await subtest.click();
  await page.getByRole('button', { name: /^Decision Making/ }).click();
  await expect(time).toBeDisabled();
  await expect(category).not.toContainText('All Question Types');
  await page.locator('.category-option input').first().check();
  await expect(time).toBeDisabled();
  await page.locator('.category-continue').click();
  await expect(page.getByRole('tab', { name: 'TIMED', exact: true })).toHaveAttribute('aria-selected', 'true');
  await category.press('Enter');
  await page.locator('.category-option input').first().uncheck();
  await expect(time).toBeDisabled();
});

test('a timed Practice opens question one while the history refresh is still pending', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  const timed = page.getByRole('tab', { name: 'TIMED', exact: true });
  const untimed = page.getByRole('tab', { name: 'UNTIMED', exact: true });
  await untimed.click();
  const units = page.getByRole('spinbutton');
  await units.fill('2');
  await untimed.press('End');
  await untimed.click();
  await expect(units).toHaveValue('2');
  await untimed.press('Home');
  const eight = page.getByRole('button', { name: /— 8 Questions$/ });
  await eight.click();
  await timed.press('Home');
  await timed.dispatchEvent('keydown', { key: 'ArrowLeft', altKey: true });
  await expect(timed).toHaveAttribute('aria-selected', 'true');
  await expect(eight).toHaveAttribute('aria-pressed', 'true');

  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/bootstrap', async route => {
    await gate;
    await route.fulfill({ status: 503, json: { error: 'History temporarily unavailable' } });
  });
  try {
    const refresh = page.waitForRequest('**/api/bootstrap');
    const result = await startAndReadAttempt(page);
    createdAttemptId = result.id;
    await refresh;
    expect(result.request).toMatchObject({ mode: 'timed', section: 'VR', questionCount: 8 });
    expect(result.attempt.questionIds.VR).toHaveLength(8);
    expect(result.attempt.deadline).not.toBeNull();
    await expect(page.locator('.exam-status')).toContainText('1 of 8');
    await expect(page.getByRole('timer')).toContainText('Time remaining');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.option-row').first().click();
    const answer = page.getByRole('radio').first();
    await expect(answer).toBeChecked();
    const failed = page.waitForResponse('**/api/bootstrap');
    release();
    expect((await failed).status()).toBe(503);
    await expect(answer).toBeChecked();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('.exam-status')).toContainText('2 of 8');
  } finally {
    release();
  }
});

for (const destination of ['Category', 'History'] as const) {
  test(`returning from ${destination} while Practice is being created cannot start a second attempt`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/ucat/qbank/practice/subtest');
    await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
    await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let posts = 0;
    await page.route('**/api/attempts', async route => {
      if (route.request().method() !== 'POST') return route.continue();
      posts++;
      await gate;
      const response = await route.fetch();
      createdAttemptId = (await response.json()).id;
      await route.fulfill({ response });
    });
    const start = page.getByRole('button', { name: 'START PRACTICE' });
    try {
      await start.click();
      await expect.poll(() => posts).toBe(1);
      await expect(start).toBeDisabled();
      if (destination === 'History') {
        await page.getByRole('link', { name: 'History', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'QBank History' })).toBeVisible();
        await page.goBack();
      } else {
        await page.goBack();
        await expect(page.getByRole('heading', { name: 'Category' })).toBeVisible();
        await page.goForward();
      }
      await expect(page).toHaveURL(/practice\/time$/);
      await expect(start).toBeDisabled();
      await expect(page.getByRole('tab', { name: 'UNTIMED', exact: true })).toBeDisabled();
      release();
      await expect(page.locator('.incomplete-banner')).toContainText('1 incomplete QBank practice attempt');
      await expect(start).toBeEnabled();
      await expect(page).toHaveURL(/practice\/time$/);
      expect(posts).toBe(1);
    } finally {
      release();
    }
  });
}

test('a delayed Practice start cannot replace a newer client route', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.evaluate(() => {
    sessionStorage.removeItem('practice-section');
    sessionStorage.removeItem('practice-categories');
    sessionStorage.removeItem('practice-category-scope');
  });
  await page.reload();
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();

  let releaseCreate!: () => void;
  let markStarted!: () => void;
  let markCompleted!: () => void;
  let createdLabel = '';
  const createGate = new Promise<void>((resolve) => { releaseCreate = resolve; });
  const createStarted = new Promise<void>((resolve) => { markStarted = resolve; });
  const createCompleted = new Promise<void>((resolve) => { markCompleted = resolve; });
  await page.route('**/api/attempts', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    markStarted();
    await createGate;
    const response = await route.fetch();
    const attempt = await response.json() as { id: string; label: string };
    createdAttemptId = attempt.id;
    createdLabel = attempt.label;
    await route.fulfill({ response });
    markCompleted();
  });

  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await createStarted;
  await page.getByRole('link', { name: 'History', exact: true }).click();
  await expect(page).toHaveURL(/\/ucat\/qbank\/history$/);
  releaseCreate();
  await createCompleted;
  await page.waitForTimeout(150);
  await expect(page).toHaveURL(/\/ucat\/qbank\/history$/);
  await expect(page.locator('.history-row', { hasText: createdLabel })).toBeVisible();
});

test('a delayed stale Practice clear cannot replace a newer client route', async ({ page, request }) => {
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  expect(created.status()).toBe(201);
  const attempt = await created.json() as { id: string; label: string };
  expect((await request.post(`http://127.0.0.1:4173/api/test/stale/${attempt.id}`)).ok()).toBeTruthy();

  let releaseDelete!: () => void;
  let markStarted!: () => void;
  let markCompleted!: () => void;
  let releaseRefresh!: () => void;
  let markRefreshStarted!: () => void;
  let markRefreshCompleted!: () => void;
  const deleteGate = new Promise<void>((resolve) => { releaseDelete = resolve; });
  const deleteStarted = new Promise<void>((resolve) => { markStarted = resolve; });
  const deleteCompleted = new Promise<void>((resolve) => { markCompleted = resolve; });
  const refreshGate = new Promise<void>((resolve) => { releaseRefresh = resolve; });
  const refreshStarted = new Promise<void>((resolve) => { markRefreshStarted = resolve; });
  const refreshCompleted = new Promise<void>((resolve) => { markRefreshCompleted = resolve; });
  await page.route(`**/api/attempts/${attempt.id}`, async (route) => {
    if (route.request().method() !== 'DELETE') return route.continue();
    markStarted();
    await deleteGate;
    await route.fulfill({ response: await route.fetch() });
    markCompleted();
  });

  try {
    await page.goto('/ucat/qbank/practice/subtest');
    // Install the delay after initial hydration. Otherwise this can hold
    // the request that renders the restart button itself.
    const restart = page.locator('.incomplete-banner').getByRole('button', { name: 'CLEAR & RESTART' });
    await expect(restart).toBeVisible();
    let delayedRefresh = false;
    await page.route('**/api/bootstrap', async (route) => {
      if (delayedRefresh) return route.continue();
      delayedRefresh = true;
      const response = await route.fetch();
      markRefreshStarted();
      await refreshGate;
      try { await route.fulfill({ response }).catch(() => undefined); }
      finally { markRefreshCompleted(); }
    });
    await restart.click();
    await page.getByRole('dialog', { name: 'Restart with the updated question bank?' }).getByRole('button', { name: 'CLEAR & RESTART' }).click();
    await deleteStarted;
    releaseDelete();
    await deleteCompleted;
    await refreshStarted;
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await expect(page).toHaveURL(/\/ucat\/qbank\/history$/);
    releaseRefresh();
    await refreshCompleted;
    await expect(page).toHaveURL(/\/ucat\/qbank\/history$/);
    await expect(page.locator('.history-row', { hasText: attempt.label })).toHaveCount(0);
    expect((await request.get(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).status()).toBe(404);
  } finally {
    releaseDelete();
    releaseRefresh();
    await page.unroute(`**/api/attempts/${attempt.id}`).catch(() => undefined);
    await page.unroute('**/api/bootstrap').catch(() => undefined);
    await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`);
  }
});

test('stale unfinished Practice attempts require a safe restart instead of Continue', async ({ page, request }) => {
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  expect(created.status()).toBe(201);
  const attempt = await created.json() as { id: string; label: string };
  const markedStale = await request.post(`http://127.0.0.1:4173/api/test/stale/${attempt.id}`);
  expect(markedStale.ok()).toBeTruthy();

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/ucat/qbank/practice/subtest');
    const banner = page.locator('.incomplete-banner');
    await expect(banner).toContainText('older question bank');
    await expect(banner.getByRole('button', { name: 'CONTINUE' })).toHaveCount(0);
    await expect(banner.getByRole('button', { name: 'CLEAR & RESTART' })).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/ucat/qbank/history');
    const staleRow = page.locator('.history-row', { hasText: attempt.label });
    await expect(staleRow).toContainText('restart required');
    await expect(staleRow.getByRole('button', { name: 'CONTINUE' })).toHaveCount(0);
    await staleRow.getByRole('button', { name: 'CLEAR & RESTART' }).click();
    const restart = page.getByRole('dialog', { name: 'Restart with the updated question bank?' });
    await expect(restart.getByRole('button', { name: 'CANCEL' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(restart).toHaveCount(0);
    // An obsolete bank cannot return its questions, even after cancelling.
    // Check the history entry separately so an accidental deletion fails here.
    const retained = await request.get('http://127.0.0.1:4173/api/bootstrap');
    expect(retained.ok()).toBeTruthy();
    expect((await retained.json()).attempts).toContainEqual(expect.objectContaining({ id: attempt.id, status: 'active' }));
    const locked = await request.get(`http://127.0.0.1:4173/api/attempts/${attempt.id}`);
    expect(locked.status()).toBe(400);
    expect((await locked.json()).error).toContain('different question-bank version');
    await staleRow.getByRole('button', { name: 'CLEAR & RESTART' }).click();
    await restart.getByRole('button', { name: 'CLEAR & RESTART' }).click();
    await expect(page).toHaveURL(/practice\/subtest$/);
    await expect(page.locator('.incomplete-banner')).toHaveCount(0);
    expect((await request.get(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).status()).toBe(404);
  } finally {
    await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`);
  }
});

test('Practice confirmation contains focus and scroll on phones and closes on Back', async ({ page, request }) => {
  const response = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  createdAttemptId = (await response.json() as { id: string }).id;
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /Verbal Reasoning/ }).click();
  const trigger = page.locator('.incomplete-banner').getByRole('button', { name: 'CLEAR', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Clear unfinished attempts?' });
  const cancel = dialog.getByRole('button', { name: 'CANCEL' });
  const confirm = dialog.getByRole('button', { name: 'CLEAR' });
  const scrollStyles = () => page.evaluate(() => [document.documentElement.style.overflow, document.body.style.overflow]);
  const initialStyles = await scrollStyles();
  await trigger.click();
  await expect(cancel).toBeFocused();
  await expect.poll(scrollStyles).toEqual(['hidden', 'hidden']);
  await page.mouse.click(25, 27);
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  await expect(confirm).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cancel).toBeFocused();
  await page.setViewportSize({ width: 568, height: 240 });
  await expect.poll(() => dialog.evaluate(el => el.scrollWidth <= el.clientWidth && el.clientHeight <= innerHeight)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect.poll(scrollStyles).toEqual(initialStyles);
  await trigger.click();
  await expect(cancel).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/practice\/subtest$/);
  await expect(dialog).toHaveCount(0);
  await expect.poll(scrollStyles).toEqual(initialStyles);
  await expect(page.locator('.incomplete-banner')).toContainText('1 incomplete');
});

for (const partial of [false, true]) {
  test(`Practice reconciles peer clears and submissions ${partial ? 'before a scoped retry' : 'without a retry'}`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api/attempts';
    const create = async (section: 'VR' | 'DM' | 'SJT') => {
      const response = await request.post(root, { data: {
        activityType: 'practice', section, questionCount: section === 'VR' ? 4 : 1, mode: 'untimed',
      } });
      expect(response.status()).toBe(201);
      return (await response.json() as { id: string }).id;
    };
    const cleared = await create('VR');
    const submitted = await create('DM');
    const retry = partial ? await create('SJT') : null;
    await page.goto('/ucat/qbank/practice/subtest');
    const banner = page.locator('.incomplete-banner');
    await banner.getByRole('button', { name: 'CLEAR', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Clear unfinished attempts?' });
    const confirm = dialog.getByRole('button', { name: 'CLEAR', exact: true });
    await expect(dialog).toContainText(`This removes ${partial ? 3 : 2} unfinished attempts.`);
    expect((await request.delete(root + '/' + cleared)).status()).toBe(204);
    expect((await request.post(root + '/' + submitted + '/submit')).ok()).toBeTruthy();
    const later = await create('VR');
    const deletes: string[] = [];
    await page.route('**/api/attempts/*', async route => {
      if (route.request().method() !== 'DELETE') return route.continue();
      const id = route.request().url().split('/').at(-1)!;
      if (id === retry && !deletes.includes(id)) {
        deletes.push(id);
        return route.fulfill({ status: 503, json: { error: 'Temporary clear failure' } });
      }
      deletes.push(id);
      await route.continue();
    });
    await confirm.click();
    const notice = partial ? dialog.getByRole('alert') : page.locator('.setup-content').getByRole('alert');
    await expect(notice).toContainText('Your result has been kept');
    await expect(notice).toContainText('cleared in another tab');
    if (retry) {
      await expect(notice).toContainText('Temporary clear failure');
      await expect(dialog).toContainText('This removes 1 unfinished attempt.');
      await expect(dialog.getByRole('button', { name: 'CANCEL' })).toBeFocused();
      await confirm.click();
    }
    await expect(dialog).toHaveCount(0);
    await expect(banner).toContainText('1 incomplete QBank practice attempt.');
    expect(deletes.sort()).toEqual([cleared, submitted, ...(retry ? [retry, retry] : [])].sort());
    expect(await (await request.get(root + '/' + submitted)).json()).toMatchObject({ status: 'submitted' });
    expect(await (await request.get(root + '/' + later)).json()).toMatchObject({ status: 'active' });
    await removeAttempt(request, later);
  });
}

test('a peer clear still refreshes History after leaving the pending Practice dialog', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, { data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' } });
  expect(created.status()).toBe(201);
  const { id } = await created.json() as { id: string };
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/history');
  const rows = page.locator('.history-row');
  await expect(rows).toHaveCount(1);
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await page.locator('.incomplete-banner').getByRole('button', { name: 'CLEAR', exact: true }).click();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/attempts/' + id, async route => {
    if (route.request().method() !== 'DELETE') return route.continue();
    await gate;
    await route.continue();
  });
  try {
    const deleting = page.waitForRequest(req => req.method() === 'DELETE' && req.url().endsWith('/' + id));
    await page.getByRole('dialog').getByRole('button', { name: 'CLEAR', exact: true }).click();
    await deleting;
    await page.goBack();
    await expect(rows).toHaveCount(1);
    await removeAttempt(request, id);
    release();
    await expect(rows).toHaveCount(0);
    await expect(page).toHaveURL('/ucat/qbank/history');
  } finally {
    release();
  }
});

test('batch clear reconciles successful deletions before retrying a partial failure', async ({ page, request }) => {
  const createAttempt = async () => {
    const response = await request.post('http://127.0.0.1:4173/api/attempts', {
      data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
    });
    expect(response.status()).toBe(201);
    return response.json() as Promise<{ id: string }>;
  };
  const first = await createAttempt();
  const second = await createAttempt();
  const failFirstDelete = async (route: Route) => route.fulfill({
    status: 503,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'Temporary clear failure' }),
  });
  const failBootstrap = async (route: Route) => route.fulfill({
    status: 503,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'Temporary bootstrap failure' }),
  });

  try {
    await page.route(`**/api/attempts/${first.id}`, failFirstDelete);
    await page.goto('/ucat/qbank/practice/subtest');
    const banner = page.locator('.incomplete-banner');
    await expect(banner).toContainText('2 incomplete QBank practice attempts');
    await banner.getByRole('button', { name: 'CLEAR', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Clear unfinished attempts?' });
    await page.route('**/api/bootstrap', failBootstrap);
    await dialog.getByRole('button', { name: 'CLEAR', exact: true }).click();

    await expect(dialog.getByRole('alert')).toContainText('Temporary clear failure');
    await expect(dialog.getByRole('button', { name: 'CANCEL' })).toBeFocused();
    await expect(page.getByRole('alert')).toContainText('1 attempt was cleared; retry to clear the remaining 1.');
    await expect(page.getByRole('alert')).toContainText('QBank refresh also failed');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('This removes 1 unfinished attempt.');
    expect((await request.get(`http://127.0.0.1:4173/api/attempts/${first.id}`)).ok()).toBeTruthy();
    expect((await request.get(`http://127.0.0.1:4173/api/attempts/${second.id}`)).status()).toBe(404);

    await page.unroute(`**/api/attempts/${first.id}`, failFirstDelete);
    await page.unroute('**/api/bootstrap', failBootstrap);
    await dialog.getByRole('button', { name: 'CLEAR', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.locator('.incomplete-banner')).toHaveCount(0);
    expect((await request.get(`http://127.0.0.1:4173/api/attempts/${first.id}`)).status()).toBe(404);
  } finally {
    await page.unroute(`**/api/attempts/${first.id}`, failFirstDelete).catch(() => undefined);
    await page.unroute('**/api/bootstrap', failBootstrap).catch(() => undefined);
    await request.delete(`http://127.0.0.1:4173/api/attempts/${first.id}`);
    await request.delete(`http://127.0.0.1:4173/api/attempts/${second.id}`);
  }
});

test('untimed SJT shows the requested total and recovers at the seven-unit limit', async ({ page, request }) => {
  const response = await request.get('http://127.0.0.1:4173/api/bootstrap');
  expect(response.ok()).toBeTruthy();
  const data = await response.json() as Bootstrap;
  const categoryCounts = { Appropriateness: 35, Importance: 35 };
  data.fixtureCounts.SJT = 70;
  data.categories.SJT = Object.keys(categoryCounts);
  data.categoryCounts.SJT = categoryCounts;
  data.practiceAvailability = { ...data.practiceAvailability, SJT: { count: 70, categoryCounts } };
  await page.route('**/api/bootstrap', route => route.fulfill({ json: data }));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Situational Judgement/ }).click();
  await page.getByRole('button', { name: 'All Situational Judgement Question Types' }).click();
  await expect(page.locator('.size-grid button:enabled')).toHaveCount(7);
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  const units = page.getByLabel('Number of units');
  const count = page.locator('.untimed-question-count');
  const start = page.getByRole('button', { name: 'START PRACTICE' });
  const error = page.getByRole('status');
  await expect(units).toHaveAttribute('max', '7');
  await expect(count).toHaveText('5 Questions');
  await expect(start).toBeEnabled();
  const initial = await documentBox(start);
  await units.fill('8');
  await expect(units).toHaveValue('8');
  await expect(count).toHaveText('40 Questions');
  await expect(error).toHaveText('Max questions limit is 35');
  await expect(start).toBeDisabled();
  await expect.poll(() => documentBox(start)).toEqual({ ...initial, y: initial.y + 36 });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(count).toHaveText('40 Questions');
  await expectNoHorizontalOverflow(page);
  for (const input of ['', '0']) {
    await units.fill(input);
    await expect(units).toHaveValue(input);
    await expect(count).toHaveText('0 Question');
    await expect(error).toHaveText('The number of questions must be at least 1');
    await expect(start).toBeDisabled();
  }
  await units.fill('7');
  await expect(count).toHaveText('35 Questions');
  await expect(error).toHaveCount(0);
  await expect(start).toBeEnabled();
  await expectNoHorizontalOverflow(page);
});

test('untimed VR caps both whole passages and cumulative questions without limiting the timed combinations', async ({ page }) => {
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const data = await response.json() as Bootstrap;
    const totals = Array.from({ length: 13 }, (_, index) => (index + 1) * 4);
    data.practiceSelection = { VR: {
      all: { counts: totals, unitQuestionCounts: totals },
      categories: { 'Reading Comprehension': {
        counts: [4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48],
        unitQuestionCounts: [4, 12, 20, 28, 36, 40, 48],
      } },
    } };
    await route.fulfill({ response, json: data });
  });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: 'All Verbal Reasoning Question Types' }).click();
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  const units = page.getByLabel('Number of units');
  const start = page.getByRole('button', { name: 'START PRACTICE' });
  await expect(units).toHaveAttribute('max', '11');
  await units.fill('12');
  await expect(units).toHaveValue('12');
  await expect(page.locator('.untimed-question-count')).toHaveText('48 Questions');
  await expect(page.getByRole('status')).toHaveText('Max questions limit is 44.');
  await expect(start).toBeDisabled();
  await units.fill('11');
  await expect(page.locator('.untimed-question-count')).toHaveText('44 Questions');
  await expect(start).toBeEnabled();

  await page.locator('.setup-step').nth(1).click();
  await page.getByRole('button', { name: 'Reading Comprehension', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(units).toHaveAttribute('max', '6');
  await units.fill('7');
  await expect(page.locator('.untimed-question-count')).toHaveText('48 Questions');
  await expect(page.getByRole('status')).toHaveText('Max questions limit is 40.');
  await expect(start).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await units.fill('6');
  await expect(page.locator('.untimed-question-count')).toHaveText('40 Questions');
  await expect(start).toBeEnabled();
  await page.getByRole('tab', { name: 'TIMED', exact: true }).click();
  await expect(page.getByRole('button', { name: /— 44 Questions/ })).toBeEnabled();
});

test('private VR passage metadata disables impossible exact counts before Start', async ({ page }) => {
  await page.route('**/api/bootstrap', async (route) => {
    const response = await route.fetch();
    const bootstrap = await response.json() as Record<string, unknown>;
    bootstrap.practiceSelection = {
      VR: {
        all: { counts: [4, 12, 16], unitQuestionCounts: [4, 16] },
        categories: {},
      },
    };
    await route.fulfill({ response, json: bootstrap });
  });
  const startPayloads: Array<{ questionCount: number; mode: string }> = [];
  await page.route('**/api/attempts', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    startPayloads.push(route.request().postDataJSON() as { questionCount: number; mode: string });
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Synthetic start stopped before creation' }) });
  });

  await page.goto('/ucat/qbank/practice/subtest');
  await page.evaluate(() => {
    sessionStorage.setItem('practice-section', 'VR');
    sessionStorage.setItem('practice-categories', JSON.stringify(['Reading Comprehension', 'T/F/CT']));
    sessionStorage.setItem('practice-category-scope', 'all');
  });
  await page.goto('/ucat/qbank/practice/time');

  const four = page.getByRole('button', { name: /— 4 Questions/ });
  const eight = page.getByRole('button', { name: /— 8 Questions/ });
  const twelve = page.getByRole('button', { name: /— 12 Questions/ });
  await expect(four).toBeEnabled();
  await expect(four).toHaveClass(/selected/);
  await expect(eight).toBeDisabled();
  await expect(twelve).toBeEnabled();
  await twelve.click();
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await expect(page.getByRole('alert')).toHaveText('Synthetic start stopped before creation');
  expect(startPayloads).toHaveLength(1);
  expect(startPayloads[0]).toMatchObject({ questionCount: 12, mode: 'timed' });

  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  await expect(page.getByText('4 Questions', { exact: true })).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Number of units' }).fill('2');
  await expect(page.getByText('16 Questions', { exact: true })).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Number of units' }).fill('3');
  await expect(page.getByText('Max questions limit is 16.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'START PRACTICE' })).toBeDisabled();
});

async function expectGridColumns(locator: Locator, count: number) {
  await expect.poll(async () => locator.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(count);
}

async function expectInsidePracticePage(page: Page, locator: Locator) {
  const [pageBox, elementBox] = await Promise.all([
    page.locator('.practice-page').boundingBox(),
    locator.boundingBox(),
  ]);
  expect(pageBox).not.toBeNull();
  expect(elementBox).not.toBeNull();
  expect(elementBox!.x).toBeGreaterThanOrEqual(pageBox!.x);
  expect(elementBox!.x + elementBox!.width).toBeLessThanOrEqual(pageBox!.x + pageBox!.width + 0.5);
}

async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
}

async function roundedBox(locator: Locator) {
  const box = await locator.boundingBox();
  return {
    x: Math.round(box?.x ?? -1),
    y: Math.round(box?.y ?? -1),
    width: Math.round(box?.width ?? -1),
    height: Math.round(box?.height ?? -1),
  };
}

type StartedPractice = {
  id: string;
  request: {
    activityType: string;
    section: string;
    categories: string[];
    questionCount: number;
    mode: string;
  };
  attempt: {
    section: string;
    mode: string;
    deadline: number | null;
    questionIds: Record<string, string[]>;
  };
};

async function submitUnanswered(request: APIRequestContext, section: 'VR' | 'DM' | 'QR' | 'SJT', questionCount: number) {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const response = await request.post(root, { data: { activityType: 'practice', section, mode: 'untimed', questionCount } });
  expect(response.status()).toBe(201);
  const { id, questionIds } = await response.json() as { id: string; questionIds: Record<string, string[]> };
  expect((await request.post(`${root}/${id}/submit`)).ok()).toBeTruthy();
  return questionIds[section];
}

async function startAndReadAttempt(page: Page): Promise<StartedPractice> {
  const requestPromise = page.waitForRequest((candidate) => candidate.url().endsWith('/api/attempts') && candidate.method() === 'POST');
  const responsePromise = page.waitForResponse((candidate) => candidate.url().endsWith('/api/attempts') && candidate.request().method() === 'POST' && candidate.ok());
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  const [createRequest, createResponse] = await Promise.all([requestPromise, responsePromise]);
  const attempt = await createResponse.json() as StartedPractice['attempt'] & { id: string };
  await expect(page).toHaveURL(new RegExp(`/attempt/${attempt.id}$`));
  return {
    id: attempt.id,
    request: createRequest.postDataJSON() as StartedPractice['request'],
    attempt,
  };
}

function formatDuration(durationSeconds: number) {
  const minutes = Math.floor(durationSeconds / 60);
  const seconds = durationSeconds % 60;
  return `${minutes} ${minutes === 1 ? 'min' : 'mins'}, ${seconds} seconds`;
}

function timingChoices(section: 'VR' | 'DM' | 'QR' | 'SJT') {
  const definitions = {
    VR: { count: 11, step: 4, totalQuestions: 44, totalSeconds: 1320 },
    DM: { count: 7, step: 5, totalQuestions: 35, totalSeconds: 2220 },
    QR: { count: 9, step: 4, totalQuestions: 36, totalSeconds: 1560 },
    SJT: { count: 7, step: 5, totalQuestions: 35, totalSeconds: 791 },
  } as const;
  const definition = definitions[section];
  return Array.from({ length: definition.count }, (_, index) => {
    const questions = (index + 1) * definition.step;
    return { questions, durationSeconds: Math.round((questions * definition.totalSeconds) / definition.totalQuestions) };
  });
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function removeAttempt(request: APIRequestContext, id: string) {
  const response = await request.delete(`http://127.0.0.1:4173/api/attempts/${id}`);
  expect(response.ok()).toBeTruthy();
}
