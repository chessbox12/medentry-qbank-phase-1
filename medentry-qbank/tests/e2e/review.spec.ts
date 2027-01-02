import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import type { Attempt } from '../../src/types.js';

// Each case resets its own fixture. Keep one worker and run sequentially,
// but retry failures individually so they cannot skip every later review.
test.describe.configure({ mode: 'default' });

// QR's reason selector also has an "Incorrect calculation performed" option.
// Scope checks to the result filter, including after moving it into the drawer.
function resultOption(page: Page, name: RegExp) {
  return page.getByRole('listbox', { name: 'Filters', exact: true }).getByRole('option', { name });
}

test.beforeEach(async ({ request }) => {
  const response = await request.post('http://127.0.0.1:4173/api/test/reset');
  expect(response.ok()).toBeTruthy();
});

async function chooseDifferentQuestionType(page: Page) {
  const menu = page.getByRole('dialog', { name: 'Keep practicing' });
  await expect(menu.getByRole('radio', { name: 'Same Question Type' })).toBeChecked();
  await menu.getByRole('radio', { name: 'Different Question Type' }).check();
  await menu.getByRole('button', { name: 'GO' }).click();
}

for (const [activityType, definitionId, tab, path] of [
  ['practice', null, 'Practice', '/ucat/qbank/history'],
  ['subtest', 'phase1-vr-mock', 'Subtest Mocks', '/ucat/qbank/history/subtest'],
  ['subtest', 'phase1-dm-mock', 'Subtest Mocks', '/ucat/qbank/history/subtest?subtest=2'],
  ['subtest', 'phase1-qr-mock', 'Subtest Mocks', '/ucat/qbank/history/subtest?subtest=3'],
  ['subtest', 'phase1-sjt-mock', 'Subtest Mocks', '/ucat/qbank/history/subtest?subtest=5'],
  ['full', 'phase1-full-rehearsal', 'Full Mocks', '/ucat/qbank/history/full-exam'],
] as const) {
  test(`Results and question Review return to the submitted ${definitionId ?? activityType} in History`, async ({ page, request }) => {
    const base = 'http://127.0.0.1:4173/api/attempts';
    const data = definitionId ? { activityType, definitionId } : { activityType, section: 'VR', questionCount: 4, mode: 'untimed' };
    const created = await request.post(base, { data });
    expect(created.ok()).toBeTruthy();
    const { id } = await created.json();
    if (activityType === 'full') {
      for (let section = 0; section < 3; section++) {
        expect((await request.post(`${base}/${id}/section/submit`)).ok()).toBeTruthy();
        expect((await request.post(`${base}/${id}/section/begin`)).ok()).toBeTruthy();
      }
    }
    const submitted = await request.post(`${base}/${id}/submit`);
    expect(submitted.ok()).toBeTruthy();
    const { label } = await submitted.json();
    const history = page.locator('.breadcrumb').getByRole('link', { name: 'History', exact: true });
    const checkHistory = async () => {
      await expect(history).toHaveAttribute('href', path);
      await history.press('Enter');
      await expect(page).toHaveURL(path);
      await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('.history-row', { hasText: label }).getByRole('button', { name: 'REVIEW' })).toBeVisible();
    };
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/results/${id}`);
    await checkHistory();
    await page.goBack();
    await expect(page).toHaveURL(`/results/${id}`);
    await page.locator('.timing-chart a').first().click();
    await expect(page).toHaveURL(`/review/${id}/1`);
    await checkHistory();
  });
}

test('Subtest Results pairs Review with a guarded local retry on desktop and mobile', async ({ page, request }) => {
  const base = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(base, { data: { activityType: 'subtest', definitionId: 'phase1-vr-mock' } });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json();
  const saved = await request.post(`${base}/${id}/submit`);
  expect(saved.ok()).toBeTruthy();
  const attempt = await saved.json() as Attempt;
  const actions = page.getByRole('navigation', { name: 'Next steps' });
  const review = actions.getByRole('link', { name: 'REVIEW QUESTIONS' });
  const retry = actions.getByRole('button', { name: 'RETRY', exact: true });
  await page.goto(`/results/${id}`);
  await expect(review).toHaveAttribute('href', `/review/${id}/1`);
  await expect(retry).toBeEnabled();
  await expect(page.locator('.result-retry')).toHaveCount(0);
  await expect(actions.getByText('KEEP PRACTICING')).toHaveCount(0);
  for (const [width, height, x, buttonWidth] of [[1280, 720, 312, 197.5], [390, 844, 40, 310]]) {
    await page.setViewportSize({ width, height });
    const box = (await review.boundingBox())!;
    expect(box).toMatchObject({ x, width: buttonWidth, height: 50 });
    expect(await retry.boundingBox()).toMatchObject({ x, y: box.y + 66, width: buttonWidth, height: 50 });
    await expect(retry).toHaveCSS('letter-spacing', '1.2px');
    await expect(retry).toHaveCSS('border-color', 'rgb(242, 71, 58)');
    await expect(review).toHaveCSS('background-color', 'rgb(242, 71, 58)');
  }
  const possible = attempt.review!.length;
  const perfect = {
    ...attempt, responses: Object.fromEntries(attempt.review!.map(q => [q.id, q.correct])),
    score: { possible, earned: possible, correct: possible, incorrect: 0, unanswered: 0, partial: 0,
      bySection: { VR: { possible, earned: possible } } },
  };
  for (const [record, reason] of [[perfect, /All questions were correct/], [{ ...attempt, bankVersion: 'obsolete' }, /unavailable/],
    [{ ...attempt, score: null }, /unavailable/]] as const) {
    await page.route(`**/api/attempts/${id}`, route => route.fulfill({ json: record }));
    await page.reload();
    await expect(retry).toBeDisabled();
    await expect(retry).toHaveAccessibleDescription(reason);
    await expect(review).toBeVisible();
    await page.unroute(`**/api/attempts/${id}`);
  }
  await page.reload();
  await expect(retry).toBeEnabled();
  const response = page.waitForResponse(`**/api/attempts/${id}/retry`);
  await retry.click();
  const next = await (await response).json() as Attempt;
  expect(next).toMatchObject({ activityType: 'practice', mode: 'untimed' });
  await expect(page).toHaveURL(`/attempt/${next.id}`);
});

test('Keep Practicing closes only on a layout change and retains the choice without starting an attempt', async ({ page, request }) => {
  const id = await submittedPractice(request);
  let starts = 0;
  page.on('request', req => {
    if (req.method() === 'POST' && new URL(req.url()).pathname === '/api/attempts') starts++;
  });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/results/${id}`);
  const trigger = page.getByRole('button', { name: 'KEEP PRACTICING' });
  const menu = page.getByRole('dialog', { name: 'Keep practicing' });
  const same = menu.getByRole('radio', { name: 'Same Question Type' });
  const other = menu.getByRole('radio', { name: 'Different Question Type' });
  const go = menu.getByRole('button', { name: 'GO' });
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toHaveCSS('color', 'rgb(32, 32, 32)');
  const beforeHover = await trigger.boundingBox();
  await trigger.hover();
  await expect(trigger).toHaveCSS('background-color', 'rgb(218, 64, 52)');
  await expect(trigger).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(trigger).toHaveCSS('box-shadow', 'none');
  await expect(trigger).toHaveCSS('transform', 'none');
  expect(await trigger.boundingBox()).toEqual(beforeHover);
  await trigger.press('Enter');
  await expect(same).toBeChecked();
  await expect(same).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(other).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await expect(other).toBeChecked();
  await expect(other).toBeFocused();
  await trigger.press('Enter');
  await expect(menu).toHaveCount(0);
  await trigger.press('Enter');
  await page.getByRole('heading', { name: 'Attempt Details' }).click();
  await expect(menu).toHaveCount(0);
  await trigger.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  let stacked = false;
  for (const width of [1280, 769, 640, 639, 390, 640, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    if (stacked !== (width < 640)) {
      stacked = !stacked;
      await expect(menu).toHaveCount(0);
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
      await expect(trigger).toBeFocused();
      await expect(trigger).toBeInViewport({ ratio: 1 });
      await trigger.press('Enter');
    }
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(other).toBeFocused();
    await expect(other).toBeChecked();
    await expect.poll(async () => {
      const box = (await menu.boundingBox())!;
      const button = (await trigger.boundingBox())!;
      return [box.width, box.height, box.x - (stacked ? button.x : button.x + button.width), box.y - button.y];
    }).toEqual([256, 140, stacked ? 0 : 14, stacked ? -144 : -48]);
    const box = (await menu.boundingBox())!;
    expect(await go.boundingBox()).toEqual({ x: box.x + 25, y: box.y + 89, width: 55.3125, height: 34 });
    expect(await same.boundingBox()).toMatchObject({ x: box.x + 25, y: box.y + 27, width: 16, height: 16 });
    expect(await other.boundingBox()).toMatchObject({ x: box.x + 25, y: box.y + 55, width: 16, height: 16 });
    await expect(go).toBeInViewport();
    await expect(page).toHaveURL(`/results/${id}`);
  }
  await same.check();
  await go.click();
  await expect(page).toHaveURL('/ucat/qbank/practice/time');
  await expect(page.getByRole('button', { name: 'START PRACTICE' })).toBeVisible();
  expect(starts).toBe(0);
});

test('Changing Results layout while GO is checking cancels the late redirect even after reopening', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/results/${id}`);
  const trigger = page.getByRole('button', { name: 'KEEP PRACTICING' });
  const retry = page.getByRole('button', { name: 'Retry Incorrect Questions' });
  const menu = page.getByRole('dialog', { name: 'Keep practicing' });
  const go = menu.getByRole('button', { name: 'GO' });
  const other = menu.getByRole('radio', { name: 'Different Question Type' });
  await expect(retry).toBeVisible();
  await trigger.click();
  await other.check();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    await pending;
    await route.fulfill({ response, json: { ...await response.json(), bankVersion: 'updated-while-checking' } });
  }, { times: 1 });
  try {
    await go.click();
    await expect(go).toHaveAttribute('aria-busy', 'true');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toBeInViewport({ ratio: 1 });
    await trigger.press('Enter');
    await expect(other).toBeFocused();
    await expect(other).toBeChecked();
    await expect(go).toHaveAttribute('aria-busy', 'false');
    release();
    // The updated bank proves the delayed response reached the app.
    await expect(retry).toHaveCount(0);
    await expect(page).toHaveURL(`/results/${id}`);
    await expect(other).toBeChecked();
    await go.click();
    await expect(page).toHaveURL('/ucat/qbank/practice/subtest');
  } finally { release(); }
});

test('GO rechecks the bank at click time and dismissal cancels late setup', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.goto(`/results/${id}`);
  const trigger = page.getByRole('button', { name: 'KEEP PRACTICING' });
  await expect(page.getByRole('button', { name: 'Retry Incorrect Questions' })).toBeVisible();
  await trigger.click();
  const menu = page.getByRole('dialog', { name: 'Keep practicing' });
  const go = menu.getByRole('button', { name: 'GO' });
  const current = await (await request.get('http://127.0.0.1:4173/api/bootstrap')).json();
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let reads = 0;
  await page.route('**/api/bootstrap', async route => {
    if (++reads === 1) {
      await pending;
      return route.fulfill({ json: current });
    }
    return route.fulfill({ json: { ...current, bankVersion: 'synthetic-changed' } });
  });
  try {
    await go.click();
    await expect(go).toHaveAttribute('aria-busy', 'true');
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    const finished = page.waitForResponse('**/api/bootstrap');
    release();
    await finished;
    await trigger.click();
    await go.click();
    await expect(menu.getByRole('status')).toContainText('This question type is unavailable');
    await expect(page).toHaveURL(`/results/${id}`);
    await expect(page.getByRole('button', { name: 'Retry Incorrect Questions' })).toHaveCount(0);
    expect(reads).toBe(2);
  } finally { release(); }
});

test('Stale Results preserve saved review, block retry and offer a different setup if the same type is unavailable', async ({ page, request }) => {
  const id = await submittedPractice(request);
  const attempt = await (await request.get(`http://127.0.0.1:4173/api/attempts/${id}`)).json() as Attempt;
  await page.route(`**/api/attempts/${id}`, route => route.request().method() === 'GET'
    ? route.fulfill({ json: { ...attempt, bankVersion: 'synthetic-retired-bank' } }) : route.continue());
  await page.goto(`/results/${id}`);
  await expect(page.locator('.attempt-summary').getByRole('status')).toContainText('Retry is unavailable');
  await expect(page.getByRole('button', { name: 'Retry Incorrect Questions' })).toHaveCount(0);
  await page.getByRole('link', { name: 'REVIEW QUESTIONS' }).click();
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 1');
  await page.goBack();
  await page.getByRole('button', { name: 'KEEP PRACTICING' }).click();
  const menu = page.getByRole('dialog', { name: 'Keep practicing' });
  await menu.getByRole('button', { name: 'GO' }).click();
  await expect(menu.getByRole('status')).toContainText('This question type is unavailable');
  await expect(page).toHaveURL(`/results/${id}`);
  await chooseDifferentQuestionType(page);
  await expect(page).toHaveURL('/ucat/qbank/practice/subtest');
});

test('Results fills the track proportionally through zero, small and full scores and keeps labels readable', async ({ page, request }) => {
  const single = async (correct: boolean) => {
    const created = await request.post('http://127.0.0.1:4173/api/attempts', {
      data: { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' },
    });
    expect(created.ok()).toBeTruthy();
    const { id } = await created.json() as Attempt;
    if (correct) {
      const saved = await request.patch(`http://127.0.0.1:4173/api/attempts/${id}`, {
        data: { response: { questionId: 'fx-vr-01', value: 'C' } },
      });
      expect(saved.ok()).toBeTruthy();
    }
    expect((await request.post(`http://127.0.0.1:4173/api/attempts/${id}/submit`)).ok()).toBeTruthy();
    return id;
  };
  const samples = [[await single(false), 0], [await submittedPractice(request), 13], [await single(true), 100]] as const;
  for (const [id, percent] of samples) {
    await page.goto(`/results/${id}`);
    const track = page.locator('.performance-row').first().locator('i');
    const label = track.locator('b > span');
    await expect(label).toHaveText(`${percent}%`);
    await expect(track).toHaveCSS('background-color', 'rgb(242, 242, 242)');
    await expect(track).toHaveCSS('border-radius', '6px');
    for (const width of [1280, 769, 390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const geometry = await track.evaluate(node => {
        const bounds = node.getBoundingClientRect();
        const fill = node.querySelector('b')!.getBoundingClientRect();
        const text = node.querySelector('b > span')!.getBoundingClientRect();
        return { width: bounds.width, height: bounds.height, fill: fill.width,
          left: text.left - bounds.left, right: text.right - bounds.left, heightLabel: text.height };
      });
      expect(geometry.height).toBe(24);
      expect(geometry.fill).toBeCloseTo(geometry.width * percent / 100, 1);
      expect(geometry.heightLabel).toBe(16);
      expect(geometry.left).toBeGreaterThanOrEqual(0);
      expect(geometry.right).toBeLessThanOrEqual(geometry.width);
      if (geometry.fill < 44) {
        expect(geometry.left - geometry.fill).toBeCloseTo(8, 1);
        await expect(label).toHaveCSS('color', 'rgb(32, 32, 32)');
      } else {
        expect(geometry.fill - geometry.right).toBeCloseTo(8, 1);
        await expect(label).toHaveCSS('color', 'rgb(255, 255, 255)');
      }
    }
  }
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
  await chooseDifferentQuestionType(page);
  await expect(page).toHaveURL(/practice\/subtest$/);
});

test('Results opens at the top from scrolled History and keeps tablet actions and grouped keyboard links usable', async ({ page, request }) => {
  const id = await submittedPractice(request);
  // Place the oldest saved record below the fold on the narrow desktop.
  for (let index = 0; index < 4; index++) await submittedPractice(request);
  await page.setViewportSize({ width: 769, height: 720 });
  await page.goto('/ucat/qbank/history');
  const entry = page.locator('.history-row', { hasText: 'Verbal Reasoning #1' }).getByRole('button', { name: 'REVIEW' });
  await entry.scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await entry.press('Enter');
  await expect(page).toHaveURL(`/results/${id}`);
  const summary = page.locator('.attempt-summary');
  await expect.poll(() => summary.getByRole('heading').boundingBox()).toEqual({ x: 312, y: 204, width: 75.25, height: 48 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const retry = summary.getByRole('button', { name: 'Retry Incorrect Questions' });
  await expect(retry).toHaveCSS('font-weight', '600');
  await expect(retry).toHaveCSS('line-height', '24px');
  await expect(retry).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(retry).toHaveCSS('transition-duration', '0s');
  expect(await retry.boundingBox()).toMatchObject({ x: 344, height: 72 });
  expect(await summary.locator('.result-retry').boundingBox()).toMatchObject({ x: 312, width: 75.25, height: 96 });
  const review = page.getByRole('link', { name: 'REVIEW QUESTIONS' });
  const keep = page.getByRole('button', { name: 'KEEP PRACTICING' });
  const first = (await review.boundingBox())!;
  expect(first).toMatchObject({ x: 312, width: 75.25, height: 64 });
  expect(await keep.boundingBox()).toEqual({ x: 312, y: first.y + first.height + 16, width: 75.25, height: 66 });
  const rows = page.locator('.performance-row');
  expect(await page.locator('.chart-axis-label').boundingBox()).toMatchObject({ y: 424, height: 19 });
  const legend = page.locator('.chart-legend > div');
  await expect(legend).toHaveText(['Correct', 'Partially Correct', 'Incorrect', 'Unanswered']);
  const colours = ['rgb(138, 195, 74)', 'rgb(255, 145, 2)', 'rgb(242, 71, 58)', 'rgb(215, 215, 215)'];
  for (let index = 0; index < 4; index++) {
    expect(await legend.nth(index).boundingBox()).toMatchObject({ x: 495.125, y: 463 + 35 * index, height: 19 });
    expect(await legend.nth(index).locator('span').boundingBox()).toMatchObject({ width: 16, height: 16 });
    await expect(legend.nth(index).locator('span')).toHaveCSS('background-color', colours[index]);
  }
  const marks = page.locator('.timing-chart a > span');
  expect(await marks.evaluateAll(items => items.map(item => getComputedStyle(item).backgroundColor)))
    .toEqual([colours[0], colours[2], ...Array(6).fill(colours[3])]);
  expect(await page.getByRole('heading', { name: 'Performance', exact: true }).boundingBox()).toMatchObject({ x: 436.25, y: 651 });
  expect(await rows.first().boundingBox()).toMatchObject({ x: 436.25, width: 276.75, height: 68 });
  expect(await rows.first().locator('span').first().boundingBox()).toMatchObject({ height: 40 });
  expect(Math.round((await rows.first().locator('i').boundingBox())!.x)).toBe(569);
  expect(await rows.last().boundingBox()).toMatchObject({ height: 52 });

  const group = page.getByRole('button', { name: 'GROUP BY UNIT' });
  await group.press('Space');
  const chart = page.getByRole('group', { name: 'Per-question outcomes' });
  await chart.press('End');
  await page.keyboard.press('ArrowLeft');
  const mark = chart.getByRole('link').nth(6);
  await expect(mark).toBeFocused();
  for (const width of [768, 769]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(mark).toBeFocused();
    await expect(mark).toBeInViewport({ ratio: 0.95 });
  }
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(`/review/${id}/7`);
  await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('7');
  await page.goBack();
  await expect(group).toHaveAttribute('aria-pressed', 'true');
  await expect(review).toHaveAttribute('href', `/review/${id}/7`);
  await review.press('Enter');
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 7');
});

test('Results wraps the legend at 324px and 425px without moving Performance or covering outcomes', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.goto(`/results/${id}`);
  const detail = page.locator('.result-detail');
  for (const [width, columns] of [[387, 1], [388, 2], [390, 2], [831, 1], [832, 2], [962, 2], [963, 3], [1024, 3], [1110, 3], [387, 1]]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => detail.evaluate((section) => {
      const box = section.getBoundingClientRect();
      const offset = (element: Element) => Math.round(element.getBoundingClientRect().top - box.top);
      const legend = Array.from(section.querySelectorAll('.chart-legend > div'));
      const marks = Array.from(section.querySelectorAll('.timing-chart a'));
      const notice = section.querySelector('.timing-unavailable')!.getBoundingClientRect();
      return {
        axis: offset(section.querySelector('.chart-axis-label')!),
        labels: legend.map(offset),
        step: Math.round(legend[1].getBoundingClientRect().left - legend[0].getBoundingClientRect().left),
        performance: offset(section.querySelector('h2')!),
        clearMarks: marks.filter(mark => mark.getBoundingClientRect().top >= notice.bottom).length,
      };
    })).toEqual({
      axis: columns === 1 ? 220 : 290,
      labels: columns === 1 ? [259, 294, 329, 364] : columns === 2 ? [329, 329, 364, 364] : [329, 329, 329, 364],
      step: columns === 1 ? 0 : columns === 2 ? 113 : 146,
      performance: 447,
      clearMarks: 8,
    });
  }
});

test('QR grouping keeps the reference frame and native keyboard selection across desktop and phone layouts', async ({ page, request }) => {
  const attempt = await submittedQrPractice(request);
  await page.setViewportSize({ width: 1280, height: 920 });
  await page.goto(`/results/${attempt.id}`);
  const frame = page.getByRole('group', { name: 'Results grouping' });
  const question = frame.getByRole('button', { name: 'QUESTION', exact: true });
  const unit = frame.getByRole('button', { name: 'GROUP BY UNIT' });
  await expect(frame).toHaveCSS('padding', '2px');
  await expect(frame).toHaveCSS('border-radius', '6px');
  await expect(question).toHaveCSS('line-height', '16px');
  await expect(unit).toHaveCSS('transition-duration', '0.15s');
  for (const [width, height, left] of [[1280, 920, 973], [1440, 900, 1133], [390, 844, 107]]) {
    await page.setViewportSize({ width, height });
    // A growing synthetic attempt number can cause the same second 32px
    // title line seen at 390px on the reference.
    const heading = page.locator('.results-page h1');
    await expect(heading).toHaveCSS('line-height', '32px');
    const titleHeight = await heading.evaluate(e => e.getBoundingClientRect().height);
    expect(width === 390 ? [32, 64] : [32]).toContain(titleHeight);
    await expect.poll(() => frame.evaluate(e => {
      const r = e.getBoundingClientRect();
      const detail = e.closest('.result-detail')!.getBoundingClientRect();
      return [r.left, r.top + scrollY, r.width, r.height, r.top - detail.top];
    })).toEqual([left, width === 390 ? 508 + titleHeight : 204, 251, 38, 0]);
    await expect.poll(() => frame.evaluate(e => {
      const r = e.getBoundingClientRect();
      return [...e.querySelectorAll('button')].map(button => {
        const b = button.getBoundingClientRect();
        return [b.x - r.x, b.y - r.y, b.width, b.height];
      });
    })).toEqual([[2, 2, 106, 34], [108, 2, 141, 34]]);
    await question.focus();
    await page.keyboard.press('Tab');
    await expect(unit).toBeFocused();
    await page.keyboard.press('Space');
    await expect(unit).toHaveAttribute('aria-pressed', 'true');
    await expect(question).toHaveAttribute('aria-pressed', 'false');
    for (const key of ['ArrowLeft', 'ArrowRight']) {
      await page.keyboard.press(key);
      await expect(unit).toBeFocused();
      await expect(unit).toHaveAttribute('aria-pressed', 'true');
    }
    const units = page.locator('.unit-breakdown');
    await expect(units.getByRole('status')).toHaveText('Unit grouping is unavailable for this attempt. Each question is listed separately.');
    await expect(units.locator('.unit-summary')).toHaveCount(4);
    await expect(units.locator('.unit-questions')).toHaveCount(0);
    for (let i = 0; i < 4; i++) {
      const entry = units.getByRole('link', { name: new RegExp('^Question ' + (i + 1)) });
      await expect(entry).toHaveAttribute('href', `/review/${attempt.id}/${i + 1}`);
      await expect(entry.locator('small')).toHaveText('Quantitative Reasoning · ' + attempt.review![i].category);
    }
    await page.keyboard.press('Shift+Tab');
    await expect(question).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(question).toHaveAttribute('aria-pressed', 'true');
    await expect(unit).toHaveAttribute('aria-pressed', 'false');
    await expect(units).toHaveCount(0);
  }
  await unit.click();
  const third = page.locator('.unit-summary').nth(2);
  await third.click();
  await expect(page).toHaveURL(`/review/${attempt.id}/3`);
  await expect(page.locator('.review-answer h2')).toHaveText(attempt.review![2].prompt);
  await page.goBack();
  await expect(third).toBeFocused();
  await expect(third).toBeInViewport({ ratio: 1 });
  await expect(unit).toHaveAttribute('aria-pressed', 'true');
});

test('QR Results never infer units from damaged group or category metadata', async ({ page, request }) => {
  const attempt = await submittedQrPractice(request);
  const review = attempt.review!.map((row, i) => ({
    ...row, category: i === 3 ? null : 'Tables', groupId: i < 2 ? '  ' : {},
  }));
  await page.route(`**/api/attempts/${attempt.id}`, route => route.fulfill({
    json: { ...attempt, review },
  }));
  await page.goto(`/results/${attempt.id}`);
  await expect(page.locator('.attempt-summary > div').filter({ hasText: 'Subtest' }).locator('strong')).toHaveText('Quantitative Reasoning');
  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  const units = page.locator('.unit-breakdown');
  await expect(units.getByRole('status')).toContainText('Each question is listed separately');
  await expect(units.locator('.unit-questions')).toHaveCount(0);
  await expect(units.locator('.unit-summary')).toHaveCount(4);
  await expect(units.locator('.unit-summary').last()).toContainText('Category unavailable');
  const marks = page.locator('.timing-chart a');
  for (let i = 0; i < 4; i++) {
    await expect(marks.nth(i)).toHaveAccessibleName(`Review Question ${i + 1}: unanswered`);
    await expect(units.locator('.unit-summary').nth(i)).toHaveAttribute('href', `/review/${attempt.id}/${i + 1}`);
  }
});

test('Results never coerce a malformed or missing subtest into a valid section', async ({ page, request }) => {
  const attempt = await submittedQrPractice(request);
  let section: unknown;
  await page.route(`**/api/attempts/${attempt.id}`, route => route.fulfill({ json: { ...attempt, section } }));
  for (section of [null, ['QR'], 'Unknown', 'constructor', undefined]) {
    await page.goto(`/results/${attempt.id}`);
    const details = page.locator('.attempt-summary > div');
    for (const name of ['Subtest', 'Grade']) {
      await expect(details.filter({ hasText: name }).locator('strong')).toHaveText('Unavailable');
    }
    await expect(page.getByRole('button', { name: 'Retry Incorrect Questions' })).toHaveCount(0);
    await expect(page.locator('.timing-chart a')).toHaveCount(4);
    await expect(page.locator('.timing-chart a').last()).toHaveAttribute('href', `/review/${attempt.id}/4`);
  }
});

test('Results and direct Review refuse shifted positions before creating links or marking questions reviewed', async ({ page, request }) => {
  const attempt = await submittedQrPractice(request);
  let review = attempt.review!;
  let writes = 0;
  await page.route(`**/api/attempts/${attempt.id}`, route => {
    if (route.request().method() === 'PATCH') writes++;
    return route.fulfill({ json: { ...attempt, review } });
  });
  for (review of [attempt.review!.slice(1), attempt.review!.slice().reverse(), [attempt.review![1], ...attempt.review!.slice(1)]]) {
    await page.goto(`/results/${attempt.id}`);
    await expect(page.getByText('Question outcomes are unavailable for this attempt.')).toBeVisible();
    await expect(page.locator('.timing-chart a, [data-review-link]')).toHaveCount(0);
    await page.goto(`/review/${attempt.id}/1`);
    await expect(page.getByText('Answer review is unavailable for this attempt.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to results' })).toHaveAttribute('href', `/results/${attempt.id}`);
  }
  expect(writes).toBe(0);
});

test('Results withholds a reordered score and restores the original question targets on clean reload', async ({ page, request }) => {
  const id = await submittedPractice(request);
  const endpoint = `**/api/attempts/${id}`;
  const saved = await (await request.get(`http://127.0.0.1:4173/api/attempts/${id}`)).json() as Attempt;
  expect(saved.review).toHaveLength(8);
  // Keep every answer, ID and subtotal intact. Only the review order differs.
  await page.route(endpoint, route => route.request().method() === 'GET'
    ? route.fulfill({ json: { ...saved, review: saved.review!.slice().reverse() } }) : route.continue());
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/results/${id}`);
  const grade = page.locator('.attempt-summary > div').filter({ hasText: 'Grade' }).locator('strong');
  const retry = page.getByRole('button', { name: 'Retry Incorrect Questions' });
  const review = page.getByRole('link', { name: 'REVIEW QUESTIONS' });
  const group = page.getByRole('button', { name: 'GROUP BY UNIT' });
  const chart = page.getByRole('group', { name: 'Per-question outcomes' });
  await expect(grade).toHaveText('Unavailable');
  await expect(page.locator('.performance-fill')).toHaveCount(0);
  await expect(retry).toHaveCount(0);
  await expect(review).toHaveCount(0);
  await expect(chart).toHaveCount(0);
  await group.click();
  await expect(page.locator('.unit-breakdown').getByRole('status')).toHaveText('Unit performance is unavailable for this attempt.');
  await expect(page.locator('[data-review-link]')).toHaveCount(0);

  await page.unroute(endpoint);
  await page.reload();
  await expect(grade).toHaveText(`${saved.score!.earned} / 8`);
  await expect(retry).toBeEnabled();
  await expect(review).toHaveAttribute('href', `/review/${id}/1`);
  await expect(chart.getByRole('link')).toHaveCount(8);
  await expect(chart.getByRole('link').last()).toHaveAttribute('href', `/review/${id}/8`);
  await group.click();
  const sixth = page.locator('.unit-questions').getByRole('link', { name: /^Review Question 6:/ });
  await sixth.press('Enter');
  await expect(page).toHaveURL(`/review/${id}/6`);
  await expect(page.locator('.review-answer h2')).toHaveText(saved.review![5].prompt);
});

test('Review skips unreadable flags and filters only exact saved IDs even after annotation writes', async ({ page, request }) => {
  const attempt = await submittedQrPractice(request);
  const ids = attempt.questionIds.QR;
  let flags: unknown;
  await page.route(`**/api/attempts/${attempt.id}`, route => route.request().method() === 'GET'
    ? route.fulfill({ json: { ...attempt, flags } }) : route.continue());
  const filters = page.getByRole('button', { name: /^Filters/ });
  const flagged = page.getByRole('option', { name: /Flagged/ });
  for (flags of [null, undefined, {}, ids[0]]) {
    await page.goto(`/review/${attempt.id}/1`);
    await filters.click();
    await expect(flagged).toBeDisabled();
    await expect(page.locator('.review-pagination > div button')).toHaveCount(ids.length);
  }
  flags = [ids[3], null, ids[1], ids[3], 'not-in-this-attempt'];
  await page.goto(`/review/${attempt.id}/1`);
  await filters.click();
  await expect(flagged).toContainText('2');
  await flagged.click();
  await expect(page).toHaveURL(`/review/${attempt.id}/2`);
  await page.keyboard.press('Alt+n');
  await expect(page).toHaveURL(`/review/${attempt.id}/4`);
  await expect(page.locator('.review-pagination > div button')).toHaveText(['2', '4']);
});

test('A null saved response stays unavailable while valid and omitted answers retain their own Review states', async ({ page, request }) => {
  const attempt = await submittedQrPractice(request);
  const [first, second, third] = attempt.review!;
  const wrong = third.options!.find(option => option.id !== third.correct)!;
  const responses = { [first.id]: null, [second.id]: second.correct, [third.id]: wrong.id };
  await page.route(`**/api/attempts/${attempt.id}`, async route => {
    // Preserve the damaged answer across real local review-metadata saves.
    const saved = await route.fetch();
    await route.fulfill({ response: saved, json: { ...await saved.json(), responses } });
  });
  await page.goto(`/results/${attempt.id}`);
  const grade = page.locator('.attempt-summary > div').filter({ hasText: 'Grade' });
  await expect(grade.locator('strong')).toHaveText('Unavailable');
  await expect(page.locator('.chart-legend .unavailable-dot')).toBeVisible();
  const links = page.locator('.timing-chart a');
  for (const [i, state] of ['unavailable', 'correct', 'incorrect', 'unanswered'].entries()) {
    await expect(links.nth(i)).toHaveAccessibleName(`Review Question ${i + 1}: ${state}`);
    await expect(links.nth(i).locator('span')).toHaveClass(state);
    await expect(links.nth(i)).toHaveAttribute('href', `/review/${attempt.id}/${i + 1}`);
  }
  await links.first().click();
  await expect(page.locator('.review-answer h2')).toHaveText(first.prompt);
  const unavailable = page.locator('.explanation-block .unavailable-feedback');
  await expect(unavailable).toHaveText('Your saved answer is unavailable.');
  await expect(page.locator('.review-option.chosen, .incorrect-feedback, .your-answer-badge')).toHaveCount(0);
  await page.getByRole('button', { name: 'Hide Answers' }).click();
  await expect(unavailable).toHaveCount(0);
  await page.getByRole('button', { name: 'Show Answers' }).click();
  await expect(unavailable).toBeVisible();
  const numbers = page.getByRole('group', { name: 'Question numbers' });
  await numbers.getByRole('button', { name: '2', exact: true }).click();
  await expect(page.locator('.explanation-block .correct-feedback')).toHaveText('You answered correctly');
  await expect(numbers.locator('.unanswered')).toHaveText(['4']);
  await page.getByRole('button', { name: 'Filters (0)' }).click();
  const incorrect = resultOption(page, /Incorrect/);
  await expect(incorrect.locator('small')).toHaveText('1');
  await incorrect.click();
  await expect(page).toHaveURL(`/review/${attempt.id}/3`);
  await expect(numbers.getByRole('button')).toHaveText(['3']);
  await expect(page.locator('.explanation-block .incorrect-feedback')).toHaveText('Your answer was incorrect');
  // Switching questions can leave the previous metadata save in flight.
  // Finish the real intercepted response before Playwright disposes the context.
  await page.unrouteAll({ behavior: 'wait' });
});

test('A missing or malformed response map keeps Results and Review reachable without inventing unanswered marks', async ({ page, request }) => {
  const attempt = await submittedQrPractice(request);
  let responses: unknown;
  await page.route(`**/api/attempts/${attempt.id}`, async route => {
    const saved = await route.fetch();
    await route.fulfill({ response: saved, json: { ...await saved.json(), responses } });
  });
  for (responses of [null, [], 'broken', undefined]) {
    await page.goto(`/results/${attempt.id}`);
    const grade = page.locator('.attempt-summary > div').filter({ hasText: 'Grade' });
    await expect(grade.locator('strong')).toHaveText('Unavailable');
    await expect(page.locator('.timing-chart .unavailable')).toHaveCount(4);
    await expect(page.locator('.timing-chart .unanswered')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Retry Incorrect Questions' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Review Question 3: unavailable' }).click();
    await expect(page).toHaveURL(`/review/${attempt.id}/3`);
    await expect(page.locator('.review-answer h2')).toHaveText(attempt.review![2].prompt);
    await expect(page.locator('.explanation-block .unavailable-feedback')).toBeVisible();
    await expect(page.locator('.review-pagination .unanswered, .incorrect-feedback')).toHaveCount(0);
    await page.getByRole('button', { name: 'Filters (0)' }).click();
    await expect(resultOption(page, /Incorrect/)).toBeDisabled();
  }
});

test('Damaged DM statement answers never produce false feedback or selected choices', async ({ page, request }) => {
  const base = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(base, {
    data: { activityType: 'practice', section: 'DM', questionCount: 1, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json();
  const submitted = await request.post(`${base}/${id}/submit`);
  expect(submitted.ok()).toBeTruthy();
  const question = (await submitted.json() as Attempt).review![0];
  let answer: unknown;
  await page.route(`**/api/attempts/${id}`, async route => {
    const saved = await route.fetch();
    await route.fulfill({ response: saved, json: { ...await saved.json(), responses: { [question.id]: answer } } });
  });
  for (answer of [null, { [question.statements![0].id]: null }, { unknown: 'Yes' }]) {
    await page.goto(`/review/${id}/1`);
    await expect(page.locator('.review-statements .unavailable-feedback')).toHaveCount(5);
    await expect(page.locator('.review-statements .chosen, .incorrect-feedback, .correct-feedback')).toHaveCount(0);
    await expect(page.locator('.explanation-block .unavailable-feedback')).toBeVisible();
    await expect(page.locator('.review-statement b', { hasText: 'Correct Answer' })).toHaveCount(5);
  }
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
  await chooseDifferentQuestionType(page);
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
  await expect(units.locator('small')).toHaveText(['Verbal Reasoning · Reading Comprehension', 'Verbal Reasoning · T/F/CT']);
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
  await expect(units.getByRole('status')).toHaveText('Questions without a saved unit are listed separately.');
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
  await resultOption(page, /Incorrect/).click();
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
  expect(reviewBox).toMatchObject({ x: 312, width: 197, height: 48 });
  const keepPracticing = page.getByRole('button', { name: 'KEEP PRACTICING' });
  expect(await keepPracticing.boundingBox()).toMatchObject({ x: 312, y: reviewBox.y + 64, width: 197, height: 50 });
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
  const number = bar.locator('strong');
  await expect(number).toHaveCSS('font-weight', '600');
  await expect(number).toHaveCSS('font-size', '16px');
  await expect(number).toHaveCSS('line-height', '24px');
  await expect(number).toHaveCSS('color', 'rgb(32, 32, 32)');
  const numberBox = (await number.boundingBox())!;
  let edge = numberBox.x + numberBox.width;
  for (const [name, size] of [['Bookmark question', 20], ['Open calculator', 24]] as const) {
    const button = bar.getByRole('button', { name });
    await expect(button).toHaveCSS('cursor', 'pointer');
    const box = (await button.boundingBox())!;
    expect(box).toMatchObject({ x: edge + 16, width: size, height: size });
    expect(box.y + size / 2).toBe(numberBox.y + 12);
    expect(await button.locator('svg').boundingBox()).toMatchObject({
      x: box.x + 2, y: box.y + 2, width: size - 4, height: size - 4,
    });
    edge = box.x + box.width;
  }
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
  await expect(number).toHaveCSS('color', 'rgb(255, 255, 255)');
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
    await expect(heading).toHaveCSS('color', 'rgb(32, 32, 32)');
    const label = page.locator('.review-questionbar strong');
    const tablet = width >= 640 && width <= 768;
    await expect(label).toHaveCSS('font-weight', '600');
    await expect(label).toHaveCSS('font-size', tablet ? '14px' : '16px');
    await expect(label).toHaveCSS('line-height', tablet ? '20px' : '24px');
    if (width <= 768) {
      expect(await heading.boundingBox()).toMatchObject({ x: 40, y: 132, width: width - 80 });
      expect(await label.boundingBox()).toMatchObject({ x: tablet ? 40 : 24 });
      await expect(page.locator('.review-mobile-back span')).toHaveCSS('text-overflow', 'ellipsis');
    }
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

for (const [width, height] of [[1280, 720], [390, 844]]) {
  test(`Review Back and Forward dismiss question dialogs without losing the calculator at ${width}px`, async ({ page, request }) => {
    const id = await submittedPractice(request);
    await page.setViewportSize({ width, height });
    await page.goto(`/review/${id}/1`);
    const question = page.locator('.review-questionbar strong');
    const report = page.getByRole('button', { name: 'Report', exact: true });
    const reportDialog = page.getByRole('dialog', { name: 'Report a question' });
    const message = reportDialog.getByRole('textbox', { name: 'Message' });
    const ask = page.getByRole('button', { name: 'ASK MAI', exact: true });
    const guide = page.getByRole('dialog', { name: 'Chat with Mai' });
    const calculator = page.getByRole('dialog', { name: 'Calculator' });
    await page.getByRole('button', { name: 'NEXT', exact: true }).click();
    await expect(question).toHaveText('Question 2');
    await page.getByRole('button', { name: 'Open calculator' }).click();
    await expect(calculator.getByRole('button', { name: 'Close calculator' })).toBeFocused();
    await page.keyboard.press('7');
    await report.press('Enter');
    await message.fill('Second question only');
    await page.keyboard.press('Alt+p');
    await expect(page).toHaveURL(`/review/${id}/2`);
    await page.goBack();
    await expect(question).toHaveText('Question 1');
    await expect(reportDialog).toHaveCount(0);
    await expect(report).toBeFocused();
    await expect(calculator.locator('.calculator-display')).toHaveText('7');
    await report.press('Enter');
    await expect(message).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(report).toBeFocused();

    await ask.press('Enter');
    await guide.getByRole('textbox', { name: 'Message' }).fill('First question only');
    await page.goForward();
    await expect(question).toHaveText('Question 2');
    await expect(guide).toHaveCount(0);
    await expect(reportDialog).toHaveCount(0);
    await expect(question).toBeFocused();
    await expect(question).toBeInViewport();
    await page.keyboard.press('Alt+c');
    await page.keyboard.press('+');
    await page.keyboard.press('1');
    await page.keyboard.press('Enter');
    await expect(calculator.locator('.calculator-display')).toHaveText('8');
    await page.keyboard.press('Escape');
    await expect(calculator).toHaveCount(0);
    await ask.press('Enter');
    await expect(guide.getByRole('textbox', { name: 'Message' })).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(ask).toBeFocused();
    await page.goBack();
    await expect(question).toHaveText('Question 1');
    await expect(guide).toHaveCount(0);
  });
}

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

async function longReview(page: Page, request: APIRequestContext, count = 44, correctNumber?: number) {
  const id = await submittedPractice(request);
  const record = await request.get(`http://127.0.0.1:4173/api/attempts/${id}`);
  const attempt = await record.json() as Attempt;
  const review = Array.from({ length: count }, (_, index) => ({
    ...attempt.review![index % 8],
    id: `synthetic-vr-${index + 1}`,
    groupId: `unit-${Math.floor(index / 4)}`,
    stimulus: 'Synthetic extended passage for scroll containment.\n'.repeat(60),
    explanation: 'Synthetic explanation for scroll containment. '.repeat(120),
  }));
  const answered = correctNumber === undefined ? undefined : review[correctNumber - 1];
  const earned = answered ? 1 : 0;
  const expanded: Attempt = {
    ...attempt, review, responses: answered ? { [answered.id]: answered.correct } : {},
    questionIds: { ...attempt.questionIds, VR: review.map((item) => item.id) },
    flags: [review[1].id, review[count - 2].id],
    reviewMeta: Object.fromEntries(review.map((item) => [item.id, { reviewed: true }])),
    score: { earned, possible: count, unanswered: count - earned, correct: earned, partial: 0, incorrect: 0, bySection: { VR: { earned, possible: count } } },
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

async function expectVisibleReturnLink(link: Locator) {
  await expect(link).toBeFocused();
  await expect(link).toBeInViewport({ ratio: 1 });
  await expect.poll(() => link.evaluate(node => {
    const box = node.getBoundingClientRect();
    const top = document.querySelector('.app-shell > .topbar')!.getBoundingClientRect().bottom;
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return box.top >= top && box.bottom <= document.documentElement.clientHeight && node.contains(hit);
  })).toBe(true);
}

test.describe('Fitted Results chart', () => {
  test.use({ hasTouch: true });

  test('36 QR questions match desktop and phone label density while all marks stay interactive', async ({ page, request }) => {
    const attempt = await submittedQrPractice(request);
    const review = Array.from({ length: 36 }, (_, index) => ({
      ...attempt.review![index % 4], id: `synthetic-qr-${index + 1}`, groupId: `unit-${Math.floor(index / 4)}`,
    }));
    const expanded: Attempt = {
      ...attempt, review, responses: {}, questionIds: { ...attempt.questionIds, QR: review.map(item => item.id) },
      reviewMeta: Object.fromEntries(review.map(item => [item.id, { reviewed: true }])),
      score: { earned: 0, possible: 36, unanswered: 36, correct: 0, partial: 0, incorrect: 0, bySection: { QR: { earned: 0, possible: 36 } } },
    };
    await page.route(`**/api/attempts/${attempt.id}`, route => route.fulfill({ json: expanded }));
    await page.goto(`/results/${attempt.id}`);
    const chart = page.getByRole('group', { name: 'Per-question outcomes' });
    const links = chart.getByRole('link');
    await expect(links).toHaveCount(36);
    for (const [width, height, stride] of [[1280, 720, 2], [390, 844, 5]]) {
      await page.setViewportSize({ width, height });
      await chart.evaluate(node => node.scrollIntoView({ block: 'center' }));
      const numbers = Array.from({ length: Math.ceil(36 / stride) }, (_, i) => String(1 + i * stride));
      await expect(chart.locator('a[data-tick] small')).toHaveText(numbers);
      await expect(chart.locator('a:not([data-tick]):not(:focus):not(:hover) small').first()).toBeHidden();
      expect(await chart.evaluate(node => node.scrollWidth)).toBe(await chart.evaluate(node => node.clientWidth));
      expect(await links.evaluateAll(nodes => nodes.every(node => {
        const check = (element: Element) => {
          const r = element.getBoundingClientRect();
          return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('a') === node;
        };
        return check(node.querySelector('span')!) && (!node.hasAttribute('data-tick') || check(node.querySelector('small')!));
      }))).toBe(true);
      const position = width === 390 ? 36 : 35;
      await links.nth(position - 1).locator('small').tap();
      await expect(page).toHaveURL(`/review/${attempt.id}/${position}`);
      await page.goBack();
      await expectVisibleReturnLink(links.nth(position - 1));
      await links.nth(7).locator('span').tap();
      await expect(page.locator('.review-questionbar strong')).toHaveText('Question 8');
      await page.goBack();
      await expectVisibleReturnLink(links.nth(7));
      await expect(links.nth(7).locator('small')).toBeVisible();
      await page.keyboard.press('ArrowRight');
      await expect(links.nth(8)).toBeFocused();
      await expect(links.nth(8).locator('small')).toBeVisible();
      await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
      await expect(page.locator('.unit-questions a')).toHaveCount(36);
    }
    await page.locator('.unit-questions a').nth(7).tap();
    await expect(page).toHaveURL(`/review/${attempt.id}/8`);
    await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText('8');
  });

  test('all 44 VR outcomes fit at narrow widths and a tap on the last unlabelled bar opens its saved position', async ({ page, request }) => {
    const id = await longReview(page, request);
    await page.goto(`/results/${id}`);
    const chart = page.getByRole('group', { name: 'Per-question outcomes' });
    const links = chart.getByRole('link');
    await expect(links).toHaveCount(44);
    for (const width of [320, 769, 1280, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => chart.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
      await chart.evaluate(node => node.scrollIntoView({ block: 'center' }));
      await expect(links.first()).toBeInViewport({ ratio: 1 });
      await expect(links.last()).toBeInViewport({ ratio: 1 });
    }
    await links.last().locator('span').tap();
    await expect(page).toHaveURL(`/review/${id}/44`);
    await page.goBack();
    await expectVisibleReturnLink(links.last());
  });
});

test('Results keeps first and last bars and numbers clickable while an oversized chart scrollbar is active', async ({ page, request }) => {
  const id = await longReview(page, request, 88);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/results/${id}`);
  const chart = page.getByRole('group', { name: 'Per-question outcomes' });
  const links = chart.getByRole('link');
  await expect(links).toHaveCount(88);
  for (const [width, height] of [[1280, 720], [390, 844], [769, 720]]) {
    await page.setViewportSize({ width, height });
    // Alternate ends to require a fresh wheel scroll before every click.
    for (const [position, selector] of [[88, 'span'], [1, 'small'], [88, 'small'], [1, 'span']] as const) {
      await expect.poll(() => chart.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true);
      await chart.evaluate(node => node.scrollIntoView({ block: 'center' }));
      const bounds = (await chart.boundingBox())!;
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.mouse.wheel(position === 88 ? 4000 : -4000, 0);
      const link = links.nth(position - 1);
      await expect(link).toBeInViewport({ ratio: 1 });
      const hits = await link.evaluate(node => {
        const box = node.getBoundingClientRect();
        const plot = node.parentElement!.getBoundingClientRect();
        return {
          clearance: plot.bottom - box.bottom,
          targets: ['span', 'small'].map(selector => {
            const rect = node.querySelector(selector)!.getBoundingClientRect();
            const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
            return hit?.closest('a') === node;
          }),
        };
      });
      expect(hits.clearance).toBeGreaterThanOrEqual(20);
      expect(hits.targets).toEqual([true, true]);
      await link.locator(selector).click();
      await expect(page).toHaveURL(`/review/${id}/${position}`);
      await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText(String(position));
      await page.goBack();
      await expectVisibleReturnLink(link);
      const restored = await link.evaluate(node => {
        const mark = node.getBoundingClientRect();
        const plot = node.parentElement!.getBoundingClientRect();
        return { left: mark.left - plot.left, right: plot.right - mark.right };
      });
      expect(restored.left).toBeGreaterThanOrEqual(0);
      expect(restored.right).toBeGreaterThanOrEqual(0);
    }
    await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  }
});

test('Results reserves scrollbar space only during overflow and adapts to text scaling', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/results/${id}`);
  const chart = page.getByRole('group', { name: 'Per-question outcomes' });
  const mark = chart.getByRole('link').first();
  await expect(chart.getByRole('link')).toHaveCount(8);
  await expect(mark).toHaveCSS('margin-bottom', '0px');
  const before = await chart.boundingBox();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(mark).toHaveCSS('margin-bottom', '0px');
  await chart.evaluate(node => node.style.fontSize = '24px');
  await expect.poll(() => chart.evaluate(node => node.scrollWidth > node.clientWidth)).toBe(true);
  await expect(mark).toHaveCSS('margin-bottom', '20px');
  await chart.evaluate(node => node.style.removeProperty('font-size'));
  await expect(mark).toHaveCSS('margin-bottom', '0px');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => chart.boundingBox()).toEqual(before);
  await expect(mark).toHaveCSS('margin-bottom', '0px');
});

test('Review filter keys skip unavailable choices and release shortcuts after Tab or an outside click', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/review/${id}/1`);
  const filters = page.getByRole('button', { name: /^Filters/ });
  const incorrect = resultOption(page, /Incorrect/);
  const unreviewed = page.getByRole('option', { name: /Not yet reviewed/ });
  await filters.press('ArrowDown');
  await expect(incorrect).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(unreviewed).toBeFocused();
  await page.keyboard.press('Home');
  await expect(incorrect).toBeFocused();
  await page.keyboard.press('End');
  await expect(unreviewed).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('button', { name: 'Bookmark question' })).toBeFocused();
  await page.keyboard.press('Alt+n');
  await expect(page).toHaveURL(`/review/${id}/2`);
  await filters.press('ArrowUp');
  await expect(unreviewed).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(incorrect).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(filters).toBeFocused();
  await expect(filters).toHaveText('Filters (1)');
  await filters.click();
  await page.locator('.review-heading h1').click();
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.review-pagination > div button')).toHaveText(['2']);
});

test('Review drawer keyboard navigation leaves Escape available for each layer', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/review/${id}/1`);
  const launcher = page.getByRole('button', { name: 'Open review filters' });
  await launcher.press('Enter');
  const filters = page.getByRole('button', { name: /^Filters/ });
  await filters.press('ArrowUp');
  await expect(resultOption(page, /Incorrect/)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(filters).toBeFocused();
  await expect(filters).toHaveAttribute('aria-expanded', 'false');
  await page.keyboard.press('Escape');
  await expect(launcher).toBeFocused();
  await expect(page).toHaveURL(`/review/${id}/1`);
});

test('Review shortcuts navigate within the filtered rail and reopen neither the current page nor the calculator', async ({ page, request }) => {
  const id = await longReview(page, request);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/review/${id}/1`);
  const current = page.locator('.review-pagination [aria-current="page"]');
  const filters = page.getByRole('button', { name: /^Filters/ });
  const calculator = page.getByRole('dialog', { name: 'Calculator' });
  await expect(page.getByRole('button', { name: 'NEXT', exact: true })).toHaveAttribute('aria-keyshortcuts', 'Alt+N');
  await expect(page.getByRole('button', { name: 'PREV', exact: true })).toHaveAttribute('aria-keyshortcuts', 'Alt+P');
  await expect(page.getByRole('button', { name: 'Open calculator' })).toHaveAttribute('aria-keyshortcuts', 'Alt+C');
  await filters.press('Alt+n');
  await expect(current).toHaveText('2');
  await page.keyboard.press('Alt+p');
  await expect(current).toHaveText('1');
  await page.keyboard.press('Alt+c');
  await expect(calculator).toBeVisible();
  await page.keyboard.press('7');
  await page.keyboard.press('Alt+c');
  await expect(calculator).toHaveCount(1);
  await expect(calculator.locator('.calculator-display')).toHaveText('7');
  await page.getByRole('button', { name: 'Open calculator' }).click();
  await page.keyboard.press('-');
  await page.keyboard.press('2');
  await page.keyboard.press('Alt+c');
  await page.keyboard.press('Enter');
  await expect(calculator.locator('.calculator-display')).toHaveText('5');
  await filters.press('Alt+c');
  await page.keyboard.press('+');
  await page.keyboard.press('1');
  await page.keyboard.press('Enter');
  await expect(calculator.locator('.calculator-display')).toHaveText('6');
  await calculator.getByRole('button', { name: 'Close calculator' }).click();
  await filters.click();
  await page.getByRole('option', { name: /Flagged/ }).click();
  await expect(page.locator('.review-pagination > div button')).toHaveText(['2', '43']);
  await expect(current).toHaveText('2');
  await filters.dispatchEvent('keydown', { code: 'KeyN', key: 'Dead', altKey: true, bubbles: true, cancelable: true });
  await expect(page).toHaveURL(`/review/${id}/43`);
  await page.keyboard.press('Alt+n');
  await page.keyboard.press('Alt+p');
  await expect(current).toHaveText('2');
  await expect(page).toHaveURL(`/review/${id}/2`);
  await page.keyboard.press('Alt+p');
  await page.goBack();
  await expect(current).toHaveText('43');
});

test('Review shortcuts leave typing, open menus, dialogs and handled keystrokes alone', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/review/${id}/2`);
  const current = page.locator('.review-pagination [aria-current="page"]');
  const filters = page.getByRole('button', { name: /^Filters/ });
  const unchanged = async () => {
    await page.keyboard.press('Alt+n');
    await expect(current).toHaveText('2');
    await page.keyboard.press('Alt+c');
    await expect(page.locator('.calculator')).toHaveCount(0);
    await expect(page).toHaveURL(`/review/${id}/2`);
  };
  await filters.click();
  await expect(page.getByRole('listbox')).toBeVisible();
  await unchanged();
  await page.keyboard.press('Escape');
  await filters.evaluate(button => button.addEventListener('keydown', event => {
    if ((event as KeyboardEvent).altKey) event.preventDefault();
  }));
  await unchanged();
  await page.getByRole('button', { name: 'My Notes' }).click();
  const note = page.getByPlaceholder('Add a note for this question');
  await note.fill('Unsaved note');
  await unchanged();
  await expect(note).toHaveValue('Unsaved note');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await expect(page.locator('.help-links')).toBeVisible();
  await unchanged();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Report', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Report a question' })).toBeVisible();
  await unchanged();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open review filters' }).click();
  await expect(page.getByRole('dialog', { name: 'Filter', exact: true })).toBeVisible();
  await unchanged();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Mobile QBank navigation' })).toBeVisible();
  await unchanged();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+p');
  await expect(current).toHaveText('1');
});

for (const count of [44, 88]) {
  test(`A repeated selection takes one Back to its chart mark even when saving the page fails (${count} questions)`, async ({ page, request }) => {
    await checkRepeatedSelection(page, request, count);
  });
}

async function checkRepeatedSelection(page: Page, request: APIRequestContext, count: number) {
  const id = await longReview(page, request, count);
  const key = `qbank:review-position:${id}`;
  await page.addInitScript(positionKey => {
    localStorage.setItem(positionKey, '2');
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === positionKey) throw new DOMException('Synthetic storage quota', 'QuotaExceededError');
      return set.call(this, name, value);
    };
  }, key);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/results/${id}`);
  const resume = page.getByRole('link', { name: 'REVIEW QUESTIONS' });
  const chart = page.getByRole('group', { name: 'Per-question outcomes' });
  const mark = chart.getByRole('link').last();
  const selected = page.locator('.review-pagination [aria-current="page"]');
  await expect(resume).toHaveAttribute('href', `/review/${id}/2`);
  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  await chart.press('End');
  await expect(mark).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(selected).toHaveText(String(count));
  await selected.click();
  await selected.press('Enter');
  await page.goBack();
  await expect(page).toHaveURL(`/results/${id}`);
  await expectVisibleReturnLink(mark);
  await expect(page.getByRole('button', { name: 'GROUP BY UNIT' })).toHaveAttribute('aria-pressed', 'true');
  // A complete subtest fits the plot. Only the oversized fallback must scroll.
  if (count === 44) {
    expect(await chart.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
    expect(await chart.evaluate(node => node.scrollLeft)).toBe(0);
    await expect(mark.locator('small')).toBeVisible();
  } else {
    expect(await chart.evaluate(node => node.scrollWidth - node.clientWidth)).toBeGreaterThan(0);
    await expect.poll(() => chart.evaluate(node => node.scrollLeft)).toBeGreaterThan(0);
  }
  await expect(resume).toHaveAttribute('href', `/review/${id}/${count}`);
  expect(await page.evaluate(name => localStorage.getItem(name), key)).toBe('2');
  await page.keyboard.press('ArrowLeft');
  await expect(chart.getByRole('link').nth(count - 2)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(selected).toHaveText(String(count - 1));
  await page.getByRole('link', { name: 'Back to results' }).click();
  await expect(resume).toHaveAttribute('href', `/review/${id}/${count - 1}`);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await resume.click();
  await expect(selected).toHaveText(String(count - 1));
}

test('Forward restores an untouched breadcrumb Results entry after a grouping change on the earlier page', async ({ page, request }) => {
  const id = await longReview(page, request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/results/${id}`);
  const grouped = page.getByRole('button', { name: 'GROUP BY UNIT' });
  const individual = page.getByRole('button', { name: 'QUESTION', exact: true });
  const entry = page.getByRole('group', { name: 'Unit 11', exact: true }).getByRole('link').last();
  const current = page.locator('.review-questionbar strong');
  await grouped.click();
  await entry.press('Enter');
  await expect(current).toHaveText('Question 44');
  await page.getByRole('link', { name: 'Back to results' }).click();
  await expect(grouped).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(current).toHaveText('Question 44');
  await page.goBack();
  await expectVisibleReturnLink(entry);
  await individual.click();
  await expect(individual).toHaveAttribute('aria-pressed', 'true');
  await page.goForward();
  await expect(current).toHaveText('Question 44');
  await page.goForward();
  await expect(grouped).toHaveAttribute('aria-pressed', 'true');
  await expect(entry).toBeVisible();
  await expect(entry).not.toBeFocused();
  await page.reload();
  await expect(individual).toHaveAttribute('aria-pressed', 'true');
});

test('Repeated Back and Forward restore the grouping and keyboard origin of each Results entry', async ({ page, request }) => {
  const id = await longReview(page, request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/results/${id}`);
  const grouped = page.getByRole('button', { name: 'GROUP BY UNIT' });
  const individual = page.getByRole('button', { name: 'QUESTION', exact: true });
  const entry = page.getByRole('group', { name: 'Unit 11', exact: true }).getByRole('link').last();
  const mark = page.getByRole('group', { name: 'Per-question outcomes' }).getByRole('link').nth(5);
  const current = page.locator('.review-questionbar strong');
  await grouped.click();
  await entry.press('Enter');
  await expect(current).toHaveText('Question 44');
  await page.goBack();
  await expectVisibleReturnLink(entry);
  await page.goForward();
  await expect(current).toHaveText('Question 44');
  await page.getByRole('link', { name: 'Back to results' }).click();
  await expect(grouped).toHaveAttribute('aria-pressed', 'true');
  await individual.click();
  await mark.press('Enter');
  await expect(current).toHaveText('Question 6');
  await page.goBack();
  await expectVisibleReturnLink(mark);
  await page.goBack();
  await expect(current).toHaveText('Question 44');
  await page.goBack();
  await expect(grouped).toHaveAttribute('aria-pressed', 'true');
  await expectVisibleReturnLink(entry);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goForward();
  await expect(current).toHaveText('Question 44');
  await page.goForward();
  await expect(individual).toHaveAttribute('aria-pressed', 'true');
  await expectVisibleReturnLink(mark);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('[data-review-link="mark-7"]')).toBeFocused();
});

test('Back does not refocus a deep Results row after user input during the reload', async ({ page, request }) => {
  const id = await longReview(page, request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/results/${id}`);
  const grouped = page.getByRole('button', { name: 'GROUP BY UNIT' });
  const entry = page.getByRole('group', { name: 'Unit 11', exact: true }).getByRole('link').last();
  await grouped.click();
  await entry.click();
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 44');
  let release!: () => void;
  const paused = new Promise<void>(resolve => { release = resolve; });
  // StrictMode can mount Results twice. Hold every request during the
  // simulated stall so the duplicate response cannot race the Home key.
  await page.route(`**/api/attempts/${id}`, async route => {
    await paused;
    await route.fallback();
  });
  try {
    await page.goBack();
    await expect(page.getByText('Loading result…')).toBeVisible();
    await page.keyboard.press('Home');
  } finally {
    release();
  }
  await expect(grouped).toHaveAttribute('aria-pressed', 'true');
  await expect(entry).not.toBeFocused();
  await expect(entry).not.toBeInViewport();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test.describe('Long mobile review navigation', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test('A saved answer in the last unit survives touch navigation, rotation and reload', async ({ page, request }) => {
    const id = await longReview(page, request, 44, 42);
    await page.goto(`/results/${id}`);
    await page.getByRole('button', { name: 'GROUP BY UNIT' }).tap();
    const unit = page.getByRole('group', { name: 'Unit 11', exact: true });
    await unit.getByRole('link', { name: 'Review Question 42: correct' }).tap();
    const selected = page.locator('.review-option.chosen');
    const current = page.locator('.review-pagination [aria-current="page"]');
    await expect(page).toHaveURL(`/review/${id}/42`);
    await expect(current).toHaveText('42');
    await expect(selected.locator('.correct-answer-badge')).toHaveCount(1);
    const answer = await selected.locator('.review-option-copy > span').innerText();
    await page.setViewportSize({ width: 844, height: 390 });
    await page.reload();
    await expect(current).toHaveText('42');
    await expect(selected.locator('.review-option-copy > span')).toHaveText(answer);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'NEXT', exact: true }).tap();
    await expect(current).toHaveText('43');
    await expect(selected).toHaveCount(0);
    await page.getByRole('button', { name: 'PREV', exact: true }).tap();
    await expect(current).toHaveText('42');
    await expect(selected.locator('.review-option-copy > span')).toHaveText(answer);
  });

  test('Tapping the last grouped marks and a non-first unit entry opens each submitted position', async ({ page, request }) => {
    const id = await longReview(page, request);
    await page.goto(`/results/${id}`);
    const grouped = page.getByRole('button', { name: 'GROUP BY UNIT' });
    const chart = page.getByRole('group', { name: 'Per-question outcomes' });
    const marks = chart.getByRole('link');
    const unit = page.getByRole('group', { name: 'Unit 11', exact: true });
    const entry = unit.getByRole('link', { name: 'Review Question 42: unanswered' });
    const finalEntry = unit.getByRole('link', { name: 'Review Question 44: unanswered' });
    const summary = page.locator('.unit-summary').last();
    const resume = page.getByRole('link', { name: 'REVIEW QUESTIONS' });
    await grouped.tap();
    // At 390px, the fitted 44-question chart labels every sixth mark.
    // Question 41 is a bar target, while 43 has a visible number to tap.
    await expect(chart.locator('a[data-tick] small')).toHaveText(['1', '7', '13', '19', '25', '31', '37', '43']);
    for (const [target, number, origin] of [
      [marks.last().locator('span'), 44, marks.last()],
      [marks.nth(42).locator('small'), 43, marks.nth(42)],
      [marks.nth(40).locator('span'), 41, marks.nth(40)],
      [finalEntry, 44, finalEntry],
      [summary, 41, summary],
      [entry, 42, entry],
      [resume, 42, resume],
    ] as const) {
      await target.tap();
      await expect(page).toHaveURL(`/review/${id}/${number}`);
      await expect(page.locator('.review-questionbar strong')).toHaveText(`Question ${number}`);
      const active = page.locator('.review-pagination [aria-current="page"]');
      await expect(active).toHaveText(String(number));
      await expect(active).toBeInViewport({ ratio: 1 });
      await active.tap();
      await page.goBack();
      await expect(grouped).toHaveAttribute('aria-pressed', 'true');
      await expectVisibleReturnLink(origin);
    }
    await expect(page.getByRole('link', { name: 'REVIEW QUESTIONS' })).toHaveAttribute('href', `/review/${id}/42`);
    await finalEntry.tap();
    await page.getByRole('link', { name: 'Back to results' }).tap();
    await expect(grouped).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
    await expect(finalEntry).not.toBeFocused();
  });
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
  expect(bounds).toMatchObject({ y: 620, height: 68 });
  expect(await rail.evaluate(node => node.scrollWidth)).toBe(1928);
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
  expect(await first.boundingBox()).toMatchObject({ x: 183, y: 636, width: 36, height: 36 });
  expect(await second.boundingBox()).toMatchObject({ x: 227, width: 36, height: 36 });
  await expect(first).toHaveCSS('background-color', 'rgb(242, 71, 58)');
  await expect(first).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(second).toHaveCSS('border', '1px solid rgb(242, 71, 58)');
  await expect(second).toHaveCSS('border-radius', '4px');
  await expect(second).toHaveCSS('font-size', '16px');
  await expect(second).toHaveCSS('line-height', '24px');
  await expect(second).toHaveCSS('font-weight', '400');
  await expect(second).toHaveCSS('background-color', 'rgb(254, 237, 235)');
  await second.hover();
  await expect(second).toHaveCSS('background-color', 'rgb(254, 237, 235)');
  await expect(second).toHaveCSS('color', 'rgb(0, 0, 0)');
  // A wheel gesture in the strip above the numbers must scroll just the rail.
  await page.mouse.move(bounds.x + 48, bounds.y + 5);
  await page.mouse.wheel(220, 0);
  await expect.poll(() => rail.evaluate(node => node.scrollLeft)).toBeGreaterThan(0);
  expect(await prev.boundingBox()).toMatchObject({ x: 104, width: 63 });
  expect(await next.boundingBox()).toMatchObject({ x: 1153, width: 71 });
  await page.mouse.wheel(-500, 0);
  await expect.poll(() => rail.evaluate(node => node.scrollLeft)).toBe(0);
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
  const resultsDocument = await page.evaluate(() => performance.timeOrigin);
  allowLoad.results = true;
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('alert')).toHaveText('Synthetic results load failed');
  await page.getByRole('button', { name: 'TRY AGAIN' }).click();
  await expect(page.getByRole('heading', { name: 'Verbal Reasoning #1' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/results/${attemptId}$`));
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(resultsDocument);

  destination = 'review';
  await page.goto(`/review/${attemptId}/1`);
  await expect(page.getByRole('alert')).toHaveText('Synthetic review load failed');
  const reviewDocument = await page.evaluate(() => performance.timeOrigin);
  allowLoad.review = true;
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(page.getByRole('alert')).toHaveText('Synthetic review load failed');
  await page.getByRole('button', { name: 'TRY AGAIN' }).click();
  await expect(page.getByRole('heading', { name: /MedEntry QBank \(Verbal Reasoning #1\)/ })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/review/${attemptId}/1$`));
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(reviewDocument);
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

test.describe('Results in a time zone west of UTC', () => {
  test.use({ timezoneId: 'America/Los_Angeles' });

  test('Results rejects damaged timestamps and unsafe seconds while preserving local days and offsets on reload', async ({ page, request }) => {
    const attempt = await submittedQrPractice(request);
    let metadata = { submittedAt: '2026-02-30T12:10:15Z', elapsedSeconds: Number.MAX_SAFE_INTEGER + 1 };
    await page.route(`**/api/attempts/${attempt.id}`, route => route.fulfill({
      json: { ...attempt, ...metadata, timingVersion: 1 },
    }));
    const details = page.locator('.attempt-summary > div');
    const date = details.filter({ hasText: 'Date' }).locator('strong');
    const time = details.filter({ hasText: 'Time Taken' }).locator('strong');
    await page.goto(`/results/${attempt.id}`);
    await expect(date).toHaveText('Unavailable');
    await expect(time).toHaveText('Unavailable');

    // The two valid clocks represent midnight on the 26th locally, then
    // 00:20 in Melbourne (05:20 the previous day in Los Angeles).
    const [local, offset] = await page.evaluate(() => [new Date(2026, 11, 26), new Date(2026, 11, 25, 5, 20)]
      .map(d => d.toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })));
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [submittedAt, elapsedSeconds, expectedDate, expectedTime] of [
      ['2026-12-26', 0, local, '0 seconds'],
      ['2026-12-26 (broken)', 61, 'Unavailable', '1 min, 1 second'],
      ['2026-12-26 00:20:00+1100', 1.5, offset, 'Unavailable'],
      ['0', 2, 'Unavailable', '2 seconds'],
    ] as const) {
      metadata = { submittedAt, elapsedSeconds };
      await page.reload();
      await expect(date).toHaveText(expectedDate);
      await expect(time).toHaveText(expectedTime);
      await expect(page.locator('.timing-chart a').first()).toHaveAttribute('href', `/review/${attempt.id}/1`);
    }
  });
});

test('Results opens the new retry while History is pending and keeps edits after a refresh failure', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.goto(`/results/${id}`);
  const retry = page.getByRole('button', { name: 'Retry Incorrect Questions' });
  await expect(retry).toBeEnabled();

  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/bootstrap', async route => {
    await gate;
    await route.fulfill({ status: 503, json: { error: 'History temporarily unavailable' } });
  });
  try {
    const refresh = page.waitForRequest('**/api/bootstrap');
    const created = page.waitForResponse(`**/api/attempts/${id}/retry`);
    await retry.click();
    const next = await (await created).json() as Attempt;
    await refresh;
    await expect(page).toHaveURL(`/attempt/${next.id}`);
    const count = next.questionIds.VR.length;
    expect(count).toBeGreaterThan(1);
    await expect(page.locator('.exam-status')).toContainText(`1 of ${count}`);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('.option-row').first().click();
    const answer = page.getByRole('radio').first();
    await expect(answer).toBeChecked();
    const failed = page.waitForResponse('**/api/bootstrap');
    release();
    expect((await failed).status()).toBe(503);
    await expect(answer).toBeChecked();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('.exam-status')).toContainText(`2 of ${count}`);
    await expect(page).toHaveURL(`/attempt/${next.id}`);
  } finally {
    release();
  }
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
  await expect(page.locator('.timing-chart span.partial')).toHaveCSS('background-color', 'rgb(255, 145, 2)');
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
  await chooseDifferentQuestionType(page);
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
    return body.reviewMeta?.['fx-vr-02-v2']?.reviewed;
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

test('a damaged note or reason cannot crash review or fabricate bookmarks and reviewed status', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.route(`**/api/attempts/${id}`, async route => {
    if (route.request().method() !== 'GET') {
      await route.fulfill({ status: 503, json: { error: 'Synthetic write failure' } });
      return;
    }
    const response = await route.fetch();
    const snapshot = await response.json();
    snapshot.reviewMeta = {
      'fx-vr-01': { bookmarked: 'false', reviewed: 'false', note: { toString: 3 }, mistakeReason: { toString: 1 } },
      'fx-vr-02-v2': { bookmarked: true, reviewed: true, note: 'Intact note' },
    };
    await route.fulfill({ response, json: snapshot });
  });
  await page.goto(`/review/${id}/1`);
  await expect(page.getByRole('alert')).toHaveText('Review status could not be saved.');
  const bookmark = page.getByRole('button', { name: 'Bookmark question' });
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.review-metadata select')).toHaveValue('');
  await page.getByRole('button', { name: 'Filters (0)' }).click();
  await expect(page.getByRole('option', { name: /Not yet reviewed/ })).toContainText('7');
  await page.getByRole('button', { name: 'Filters (0)' }).click();
  await page.getByRole('button', { name: 'My Notes' }).click();
  const note = page.getByPlaceholder('Add a note for this question');
  await expect(note).toHaveValue('');
  await page.locator('.review-pagination > div button').nth(1).click();
  await expect(note).toHaveValue('Intact note');
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
});

test('My Notes scrolls below the answer and keeps the toolbar and pagination outside the editor', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/review/${id}/2`);
  const trigger = page.getByRole('button', { name: 'My Notes', exact: true });
  const editor = page.getByRole('textbox', { name: 'Note', exact: true });
  const save = page.getByRole('button', { name: 'ADD NOTE' });
  await trigger.click();
  await expect(page.getByRole('tab', { name: 'My Notes' })).toHaveAttribute('aria-selected', 'true');
  await expect(editor).toBeFocused();
  await editor.fill('Keep this draft during rotation.');
  for (const [width, height, x, fieldWidth, buttonWidth] of [[1280, 720, 104, 1108, 121], [390, 844, 40, 298, 298]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => editor.evaluate(input => {
      const field = input.getBoundingClientRect();
      const main = input.closest('main')!;
      const area = main.querySelector('.review-content')!.getBoundingClientRect();
      const tools = main.querySelector('.review-questionbar')!.getBoundingClientRect();
      const rail = main.querySelector('.review-pagination')!.getBoundingClientRect();
      const button = main.querySelector('#review-note-form button')!.getBoundingClientRect();
      return [field.x, field.width, field.height, button.width, button.height, button.top - field.bottom,
        Number(area.bottom <= field.top && field.top >= tools.bottom && button.bottom <= rail.top)];
    })).toEqual([x, fieldWidth, 130, buttonWidth, 50, 30, 1]);
    await expect(editor).toHaveValue('Keep this draft during rotation.');
    await expect(save).toBeInViewport();
  }
  await trigger.click();
  await expect(editor).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(editor).toHaveCount(0);
});

test('failed and unsaved note drafts stay with their question until saved or dismissed', async ({ page, request }) => {
  const id = await submittedPractice(request);
  let failed = false;
  await page.route(`**/api/attempts/${id}`, async route => {
    if (!failed && route.request().method() === 'PATCH' && route.request().postDataJSON().reviewMeta?.note) {
      failed = true;
      await route.fulfill({ status: 503, json: { error: 'Synthetic note failure' } });
    } else await route.continue();
  });
  await page.goto(`/review/${id}/2`);
  const notes = page.getByRole('button', { name: 'My Notes' });
  const note = page.getByPlaceholder('Add a note for this question');
  const save = page.getByRole('button', { name: 'ADD NOTE' });
  await notes.click();
  await note.fill('Question two retry');
  await save.click();
  await expect(page.getByRole('alert')).toHaveText('Synthetic note failure');
  await page.getByRole('button', { name: 'PREV' }).click();
  await expect(note).toHaveValue('');
  await note.fill('Question one draft');
  await page.locator('.review-pagination > div button').nth(1).click();
  await expect(note).toHaveValue('Question two retry');
  await save.click();
  await expect(note).toHaveCount(0);
  await page.getByRole('button', { name: 'PREV' }).click();
  await expect(page).toHaveURL(new RegExp(`/review/${id}/1$`));
  await notes.click();
  await expect(note).toHaveValue('Question one draft');
  await page.keyboard.press('Escape');
  await notes.click();
  await expect(note).toHaveValue('');
  await page.goto(`/review/${id}/2`);
  await notes.click();
  await expect(note).toHaveValue('Question two retry');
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

test('a delayed bookmark cannot change the rollback value for a shared question in a different attempt', async ({ page, request }) => {
  const first = await submittedPractice(request);
  const second = first + '-other';
  const response = await request.get('http://127.0.0.1:4173/api/attempts/' + first);
  const fixture = await response.json() as Attempt;
  const questionId = fixture.review![0].id;
  let releaseFirst!: () => void;
  let failSecond!: () => void;
  const firstGate = new Promise<void>(resolve => { releaseFirst = resolve; });
  const secondGate = new Promise<void>(resolve => { failSecond = resolve; });
  const writes: string[] = [];
  for (const id of [first, second]) {
    const reviewMeta = { [questionId]: { reviewed: true, bookmarked: false } };
    await page.route('**/api/attempts/' + id, async route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: { ...fixture, id, reviewMeta } });
      const body = route.request().postDataJSON();
      expect(body.reviewMeta).toEqual({ questionId, bookmarked: true });
      writes.push(id);
      if (id === first) {
        await firstGate;
        reviewMeta[questionId].bookmarked = true;
        return route.fulfill({ json: { ...fixture, id, reviewMeta } });
      }
      await secondGate;
      return route.fulfill({ status: 503, json: { error: 'Second bookmark failed' } });
    });
  }
  const bookmark = page.getByRole('button', { name: 'Bookmark question' });
  await page.goto('/review/' + first + '/1');
  await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
  try {
    await bookmark.click();
    await expect.poll(() => writes.slice()).toEqual([first]);
    // Keep the router mounted, as when navigating through session history.
    await page.evaluate(id => {
      history.pushState(history.state, '', '/review/' + id + '/1');
      window.dispatchEvent(new PopStateEvent('popstate', { state: history.state }));
      window.addEventListener('ucat:library-change', () => {
        document.body.dataset.bookmarkCommitted = 'true';
      }, { once: true });
    }, second);
    await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
    await bookmark.click();
    await expect.poll(() => writes.slice()).toEqual([first, second]);
    await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
    releaseFirst();
    await expect(page.locator('body')).toHaveAttribute('data-bookmark-committed', 'true');
    failSecond();
    await expect(page.getByRole('alert')).toHaveText('Second bookmark failed');
    await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
    await page.reload();
    await expect(bookmark).toHaveAttribute('aria-pressed', 'false');
    await page.goto('/review/' + first + '/1');
    await expect(bookmark).toHaveAttribute('aria-pressed', 'true');
  } finally {
    releaseFirst();
    failSecond();
  }
});

test('Completed VR Review measures passage, drag handle and prompt through the 768px switch', async ({ page, request }) => {
  const id = await longReview(page, request);
  await page.goto(`/review/${id}/1`);
  const content = page.locator('.review-content');
  const separator = page.getByRole('separator', { name: 'Resize review columns' });
  const paragraph = content.locator('.review-stimulus > p').first();
  const prompt = content.locator('.review-answer > h2');
  await expect(paragraph).toHaveCSS('color', 'rgb(32, 32, 32)');
  await expect(prompt).toHaveCSS('color', 'rgb(0, 0, 0)');
  for (const text of [paragraph, prompt]) {
    await expect(text).toHaveCSS('font-size', '16px');
    await expect(text).toHaveCSS('line-height', '20px');
  }
  for (const [width, height] of [[1440, 900], [1280, 720], [1024, 768], [769, 900], [768, 1024], [640, 900], [639, 900], [390, 844], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    const stacked = width <= 768;
    await expect(separator).toBeVisible({ visible: !stacked });
    await expect(page.locator('.review-controls')).toBeVisible({ visible: !stacked });
    const pane = await content.evaluate((group) => {
      const rect = (selector: string) => group.querySelector(selector)!.getBoundingClientRect().toJSON();
      const track = group.querySelector('.review-divider-track')!;
      return {
        group: group.getBoundingClientRect().toJSON(),
        passage: rect('.review-stimulus'),
        paragraph: rect('.review-stimulus > p'),
        next: rect('.review-stimulus > p + p'),
        handle: rect('.review-divider'),
        line: getComputedStyle(track, '::before').borderLeft,
        answer: rect('.review-answer'),
        prompt: rect('.review-answer > h2'),
      };
    });
    expect(pane.paragraph.y - pane.passage.y).toBe(20);
    expect(pane.next.y - pane.paragraph.bottom).toBe(16);
    if (stacked) {
      expect(pane.passage).toMatchObject({ x: 16, width: width - 44 });
      expect(pane.paragraph).toMatchObject({ x: 40, width: width - 92 });
      expect(pane.answer).toMatchObject({ x: 16, width: width - 44 });
      expect(pane.prompt).toMatchObject({ x: 32, width: width - 76, y: pane.answer.y });
      await expect(content.locator('.review-answer')).toHaveCSS('margin-top', width >= 640 ? '24px' : '0px');
    } else {
      expect(pane.group).toMatchObject({ x: 80, width: width - 124 });
      expect(pane.passage.width / pane.group.width).toBeCloseTo(0.6, 4);
      expect(pane.paragraph).toMatchObject({ x: 104, width: pane.passage.width - 60 });
      expect(pane.line).toBe('2px solid rgb(229, 231, 235)');
      expect(pane.handle).toMatchObject({ x: pane.passage.right - 2, y: pane.group.y + 208, width: 24, height: 24 });
      expect(pane.answer.x - pane.passage.right).toBe(18);
      expect(pane.prompt).toMatchObject({ x: pane.answer.x + 16, y: pane.group.y + 24, width: pane.answer.width - 44 });
    }
  }
});

test('Narrow Review choices keep their text, poll and Ask Mai action separate at the divider limit', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.goto(`/review/${id}/2`);
  const divider = page.getByRole('separator', { name: 'Resize review columns' });
  const pane = page.locator('.review-answer');
  const rows = pane.locator('.review-option');
  const ask = pane.getByRole('button', { name: 'ASK MAI' });
  for (const width of [769, 900]) {
    await page.setViewportSize({ width, height: 900 });
    await divider.press('End');
    await expect(divider).toHaveAttribute('aria-valuenow', '68');
    await expect(rows.first()).toBeVisible();
    for (const hidden of [false, true]) {
      if (hidden) await page.getByRole('button', { name: 'Hide Answers' }).click();
      await expect(pane.locator('.review-poll-unavailable')).toHaveCount(hidden ? 0 : await rows.count());
      await expect(ask).toHaveCount(hidden ? 0 : 1);
      const sizes = await rows.evaluateAll(options => options.map(row => {
        const box = row.getBoundingClientRect();
        const copy = row.querySelector('.review-option-copy')!.getBoundingClientRect();
        const poll = row.querySelector('.review-poll-unavailable')?.getBoundingClientRect();
        return {
          width: copy.width, gap: box.right - copy.right,
          stacked: !poll || (poll.top >= copy.bottom && poll.right <= box.right + 0.5),
        };
      }));
      for (const size of sizes) {
        expect(size.width).toBeGreaterThan(100);
        expect(Math.abs(size.gap)).toBeLessThan(1);
        expect(size.stacked).toBe(true);
      }
      expect(await pane.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      if (hidden) {
        await page.getByRole('button', { name: 'Show Answers' }).click();
      } else {
        const prompt = (await pane.locator('.mai-card strong').boundingBox())!;
        const action = (await ask.boundingBox())!;
        expect(prompt.width).toBeGreaterThan(100);
        expect(action.y).toBeGreaterThanOrEqual(prompt.y + prompt.height);
        await ask.click();
        await expect(page.getByRole('dialog', { name: 'Chat with Mai' })).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(ask).toBeFocused();
      }
    }
    await divider.press('Home');
    await expect(divider).toHaveAttribute('aria-valuenow', '32');
    await expectCorrectBadgePlacement(page);
  }
});

test('Review divider keeps the grab offset and ignores other pointers until release or cancellation', async ({ page, request }) => {
  const id = await submittedPractice(request);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/review/${id}/1`);
  const track = page.locator('.review-divider-track');
  const handle = page.getByRole('separator', { name: 'Resize review columns' });
  const passage = page.locator('.review-stimulus');
  const width = async () => (await passage.boundingBox())!.width;
  const capture = async () => {
    const box = (await handle.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await track.evaluate((node) => {
      node.addEventListener('pointerdown', event => {
        node.setAttribute('data-test-pointer', String((event as PointerEvent).pointerId));
      }, { once: true });
    });
    await page.mouse.down();
    const owner = Number(await track.getAttribute('data-test-pointer'));
    expect(await track.evaluate((node, pointerId) => node.hasPointerCapture(pointerId), owner)).toBe(true);
    return { x, y, owner };
  };
  const initial = await width();
  const { x, y, owner } = await capture();
  await page.mouse.move(x, y + 40);
  expect(await width()).toBe(initial);
  const other = { pointerId: owner + 1, pointerType: 'touch', clientX: x - 120, clientY: y, button: 0 };
  await track.dispatchEvent('pointerdown', other);
  await track.dispatchEvent('pointermove', { ...other, clientX: x - 180 });
  await track.dispatchEvent('pointerup', other);
  await track.dispatchEvent('pointercancel', other);
  expect(await width()).toBe(initial);
  await page.mouse.move(x - 80, y);
  await expect.poll(width).toBeCloseTo(initial - 80, 1);
  await track.dispatchEvent('pointercancel', { pointerId: owner, pointerType: 'mouse' });
  expect(await track.evaluate((node, pointerId) => node.hasPointerCapture(pointerId), owner)).toBe(false);
  await page.mouse.move(x - 140, y);
  await page.mouse.up();
  expect(await width()).toBeCloseTo(initial - 80, 1);

  const second = await capture();
  await page.mouse.move(second.x + 20, second.y);
  await expect.poll(width).toBeCloseTo(initial - 60, 1);
  await track.evaluate((node, pointerId) => node.releasePointerCapture(pointerId), second.owner);
  await page.mouse.move(second.x + 50, second.y);
  await page.mouse.up();
  expect(await width()).toBeCloseTo(initial - 60, 1);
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
  expect(geometry.splitRatio).toBeCloseTo(0.6, 4);
  expect(geometry.prevX).toBeLessThan(130);
  expect(geometry.nextRight).toBeGreaterThan(1360);

  const reviewDivider = page.getByRole('separator', { name: 'Resize review columns' });
  await expect(reviewDivider).toHaveAttribute('aria-valuenow', '60');
  await reviewDivider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(reviewDivider).toHaveAttribute('aria-valuenow', '62');
  await page.keyboard.press('ArrowLeft');
  await expect(reviewDivider).toHaveAttribute('aria-valuenow', '60');
  await page.keyboard.press('Home');
  await expect(reviewDivider).toHaveAttribute('aria-valuenow', '32');
  await page.keyboard.press('End');
  await expect(reviewDivider).toHaveAttribute('aria-valuenow', '68');
  for (let step = 0; step < 4; step++) await page.keyboard.press('ArrowLeft');
  await expect(reviewDivider).toHaveAttribute('aria-valuenow', '60');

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
  await expect(compactRail.locator(':scope > a')).toHaveCount(11);
  await expect(compactRail.locator(':scope > button')).toHaveCount(0);
  await expect(compactRail.getByRole('link',{name:'University Admissions'})).toHaveAttribute('href','/university-admission/new-guide');
  await expect(compactRail.getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/');
  await expect(compactRail.getByRole('link', { name: 'QBank' })).toHaveAttribute('href', '/ucat/qbank/practice/subtest');
  expect(await compactRail.locator('[data-shell-icon]').evaluateAll((icons) => icons.map((icon) => icon.getAttribute('data-shell-icon')))).toEqual([
    'home', 'calendar', 'chat', 'live-teaching', 'learn', 'qbank',
    'analytics', 'skill-trainers', 'interviews', 'university-admissions', 'community',
  ]);
  const help = page.getByRole('button', { name: 'Help', exact: true });
  await expect(help).toBeEnabled();
  await expect(help).toHaveAttribute('aria-expanded', 'false');
  await help.click();
  await expect(help).toHaveAttribute('aria-expanded', 'true');
  const choices = page.locator('#platform-help');
  await expect(choices.locator('button, a')).toHaveText(['Page Tour', 'Platform Tutorials', 'Contact MedEntry', 'Platform Updates']);
  await expect(choices.getByRole('button', { name: 'Page Tour' })).toBeEnabled();
  await expect(choices.getByRole('link')).toHaveCount(3);
  await page.keyboard.press('Escape');
  await expect(choices).toBeHidden();
  await expect(help).toHaveAttribute('aria-expanded', 'false');
  await expect(help).toBeFocused();
  await expect(page.getByRole('link', { name: 'My Library' })).toHaveAttribute('href', '/library/bookmarks');
  for (const [name, role] of [['Notifications', 'region'], ['Account menu', 'menu']] as const) {
    const trigger = page.getByRole('button', { name, exact: true });
    const panel = page.getByRole(role, { name, exact: true });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(panel).toBeVisible();
    await expect(help).toHaveAttribute('aria-expanded', 'false');
    await expect(choices).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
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
      handleBorderColor: handleStyle.borderTopColor,
      handleBackground: handleStyle.backgroundColor,
      handleBorderRadius: handleStyle.borderRadius,
    };
  });
  expect(retainedContentStyling).toEqual({
    passageFontSize: '16px',
    passageLineHeight: '20px',
    handleWidth: 16,
    handleHeight: 24,
    handleBorderWidth: '1px',
    handleBorderColor: 'rgb(43, 108, 165)',
    handleBackground: 'rgb(255, 255, 255)',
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
    promptHeight: 20,
    buttonHeight: 34,
    buttonWhiteSpace: 'nowrap',
    avatar: { width: 38, height: 38, radius: '50%', text: '', iconCount: 1 },
  });

  const filterControl = page.getByRole('button', { name: 'Filters (0)' });
  await expect(filterControl.locator('svg')).toHaveCount(1);
  await expect(filterControl.locator('svg')).toHaveClass(/lucide-chevron-down/);

  for (const width of [1440, 1024, 900, 769, 768, 600, 390]) {
    await page.setViewportSize({ width, height: 900 });
    if (width <= 768) await expect(page.locator('.review-divider')).toBeHidden();
    else await expect(page.locator('.review-divider')).toBeVisible();
    if (width <= 768) await expect(compactRail).toBeHidden();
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
  await expect(page.locator('.review-icon-rail')).toBeHidden();
  await expect(page.locator('.review-divider')).toBeHidden();
  await expect(page.locator('.review-content')).toHaveCSS('overflow-y', 'auto');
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
  await expect(reportDialog.getByRole('combobox', { name: 'Subject' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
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
  const startX = divider!.x + divider!.width / 2;
  await page.mouse.move(startX, divider!.y + divider!.height / 2);
  await page.mouse.down();
  await page.mouse.move(startX - 170, divider!.y + divider!.height / 2);
  await page.mouse.up();
  await expect.poll(async () => (await page.locator('.review-stimulus').boundingBox())!.width).toBeCloseTo(before!.width - 170, 1);
  await expect.poll(async () => Math.round((await page.locator('.review-stimulus').boundingBox())?.width ?? 0)).toBe(620);
});

test('Review ignores unverified legacy polls, including zero and missing entries, and hides the poll column with answers', async ({ page, request }) => {
  const id = await submittedPractice(request);
  const attempt = await (await request.get(`http://127.0.0.1:4173/api/attempts/${id}`)).json() as Attempt;
  const review = attempt.review!.map((question, index) => ({
    ...question, polls: index === 0 ? { A: 72, B: 0 } : undefined,
  }));
  await page.route(`**/api/attempts/${id}`, route => route.request().method() === 'GET'
    ? route.fulfill({ json: { ...attempt, review } }) : route.continue());
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const number of [1, 2]) {
    await page.goto(`/review/${id}/${number}`);
    const rows = page.locator('.review-option');
    const polls = rows.locator('em');
    const count = review[number - 1].options!.length;
    expect(count).toBeGreaterThan(2);
    await expect(rows).toHaveCount(count);
    await expect(polls).toHaveText(Array(count).fill('Poll unavailable'));
    await expect(polls.locator('small')).toHaveCount(0);
    for (const poll of await polls.all()) {
      await expect(poll).toBeVisible();
      expect(await poll.evaluate(cell => !cell.closest('[aria-hidden="true"]') && getComputedStyle(cell, '::before').content === 'none')).toBe(true);
    }
    await expectCorrectBadgePlacement(page);
    await page.getByRole('button', { name: 'Hide Answers' }).click();
    await expect(polls).toHaveCount(0);
    await expect(rows).toHaveCount(count);
    await page.getByRole('button', { name: 'Show Answers' }).click();
    await expect(polls).toHaveText(Array(count).fill('Poll unavailable'));
    await page.reload();
    await expect(polls).toHaveText(Array(count).fill('Poll unavailable'));
  }
});

test('Results and Review use source-neutral unavailable timing for imported and unattributed attempts', async ({ page, request }) => {
  const id = await submittedPractice(request);
  const attempt = await (await request.get(`http://127.0.0.1:4173/api/attempts/${id}`)).json() as Attempt;
  const snapshot = { ...attempt };
  await page.route(`**/api/attempts/${id}`, route => route.request().method() === 'GET'
    ? route.fulfill({ json: snapshot }) : route.continue());
  for (const version of ['local-import-synthetic', 'legacy-unattributed']) {
    snapshot.bankVersion = version;
    await page.goto(`/results/${id}`);
    await expect(page.locator('.timing-unavailable')).toHaveText('Per-question timing is unavailable for this attempt.');
    await expect(page.getByRole('group', { name: 'Per-question outcomes' })).toHaveAccessibleDescription(/^Per-question timing is unavailable for this attempt\./);
    await page.getByRole('link', { name: 'REVIEW QUESTIONS', exact: true }).click();
    const timing = page.locator('.review-metadata');
    await expect(timing).toContainText('Average Time');
    await expect(timing).not.toContainText('Fixture');
    await expect(timing.locator('strong')).toHaveText(['Unavailable', 'Unavailable']);
  }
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

test('Five-statement Practice Review reserves the answer gutter and keeps divider and display choices through resize', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'DM', questionCount: 5, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as Attempt;
  expect((await request.post(`${root}/${attempt.id}/submit`)).ok()).toBeTruthy();
  await page.goto(`/review/${attempt.id}/1`);
  const divider = page.getByRole('separator', { name: 'Resize review columns' });
  const prompt = page.locator('.review-stimulus > h2');
  const list = page.locator('.review-statements');
  const toggle = page.getByRole('switch', { name: 'UCAT View' });
  const numbers = page.getByRole('group', { name: 'Question numbers' });
  await expect(prompt).toHaveText(attempt.questions[0].prompt);
  await expect(page.locator('.review-answer > h2')).toHaveCount(0);
  const layout = () => list.evaluate(node => {
    const answer = node.getBoundingClientRect();
    const stimulus = document.querySelector('.review-stimulus')!.getBoundingClientRect();
    const panel = document.querySelector('.review-answer')!.getBoundingClientRect();
    return [stimulus.x, stimulus.width, answer.x, answer.width, answer.y - panel.y].map(Math.round);
  });
  for (const [width, x, stimulusWidth, answerX, answerWidth] of [
    [1440, 80, 526, 624, 760], [1280, 80, 462, 560, 664], [1024, 80, 360, 458, 510],
    [960, 80, 334, 432, 472], [769, 80, 258, 356, 357], [768, 16, 724, 16, 724],
    [390, 16, 346, 16, 346], [1280, 80, 462, 560, 664],
  ]) {
    await page.setViewportSize({ width, height: width === 1280 ? 720 : 844 });
    await expect(divider).toBeVisible({ visible: width > 768 });
    await expect.poll(layout).toEqual([x, stimulusWidth, answerX, answerWidth, 0]);
  }
  await expect(divider).toHaveAttribute('aria-valuenow', '40');
  await numbers.getByRole('button', { name: '2', exact: true }).click();
  await expect(page.locator('.review-answer > h2')).toHaveText(attempt.questions[1].prompt);
  await expect(divider).toHaveAttribute('aria-valuenow', '60');
  await numbers.getByRole('button', { name: '5', exact: true }).click();
  await expect(prompt).toHaveText(attempt.questions[4].prompt);
  await expect(divider).toHaveAttribute('aria-valuenow', '40');
  await divider.press('ArrowRight');
  await expect(divider).toHaveAttribute('aria-valuenow', '42');
  const adjusted = await layout();
  await toggle.press('Space');
  await expect(toggle).toBeChecked();
  await page.getByRole('button', { name: 'Hide Answers' }).click();
  await expect(list.locator('b')).toHaveCount(0);
  await expect.poll(layout).toEqual(adjusted);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open review filters' }).click();
  await expect(toggle).toBeChecked();
  await page.getByRole('button', { name: 'Show Answers' }).click();
  await expect(list.locator('b')).toHaveCount(5);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(divider).toHaveAttribute('aria-valuenow', '42');
  await expect.poll(layout).toEqual(adjusted);
  await numbers.getByRole('button', { name: '1', exact: true }).click();
  await expect(page.locator('.review-questionbar strong')).toHaveText('Question 1');
  await expect(divider).toHaveAttribute('aria-valuenow', '42');
  await page.reload();
  await expect(divider).toHaveAttribute('aria-valuenow', '40');
  await expect(toggle).not.toBeChecked();
  await expect(list.locator('b')).toHaveCount(5);
});

test('Grouped DM Results open the exact saved statements and keep choices when feedback is hidden', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'DM', questionCount: 5, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as Attempt;
  const question = attempt.questions[4];
  const answers = ['No', 'Yes', 'No', 'Yes', 'Yes'];
  const value = Object.fromEntries(question.statements!.map((s, i) => [s.id, answers[i]]));
  expect((await request.patch(`${root}/${attempt.id}`, {
    data: { response: { questionId: question.id, value } },
  })).ok()).toBeTruthy();
  expect((await request.post(`${root}/${attempt.id}/submit`)).ok()).toBeTruthy();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`/results/${attempt.id}`);
  await page.getByRole('button', { name: 'GROUP BY UNIT' }).click();
  await page.locator('.unit-breakdown a[data-review-link="unit-5"]').press('Enter');
  await expect(page).toHaveURL(`/review/${attempt.id}/5`);
  const rows = page.locator('.review-statement');
  const selected = rows.locator('.chosen');
  const badges = rows.locator('b');
  await expect(rows.locator('strong')).toHaveText(question.statements!.map(s => s.text));
  await expect(badges).toHaveCount(5);
  for (const width of [1280, 1024, 1023, 640, 639, 390, 1280]) {
    await page.setViewportSize({ width, height: width === 1280 ? 720 : 844 });
    const positions = await badges.evaluateAll(elements => elements.map(el => {
      const badge = el.getBoundingClientRect();
      const icon = el.parentElement!.querySelector('i')!.getBoundingClientRect();
      const pair = el.closest('[role="group"]')!.getBoundingClientRect();
      return [pair.height, badge.left - pair.left, badge.top - (icon.top + icon.height / 2)];
    }));
    expect(positions).toEqual(Array(5).fill([125, width < 640 ? 24 : 36, 20]));
  }
  await page.getByRole('button', { name: 'Hide Answers' }).click();
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(selected).toHaveText(answers);
    await expect(rows.locator('b, p, h4')).toHaveCount(0);
    await expect(selected.getByRole('img', { name: 'Your answer' })).toHaveCount(5);
    const measures = await rows.getByRole('group').evaluateAll(pairs => pairs.map(pair => {
      const [yes, no] = Array.from(pair.querySelectorAll('i'), icon => icon.getBoundingClientRect());
      return [pair.getBoundingClientRect().height, no.y - yes.y];
    }));
    expect(measures).toEqual(Array(5).fill([85, 49]));
  }
  await page.reload();
  await expect(badges).toHaveCount(5);
  await expect(rows.locator('.correct-feedback')).toHaveCount(3);
  await expect(rows.locator('.incorrect-feedback')).toHaveCount(2);
  await expect(selected.getByRole('img', { name: 'Your answer' })).toHaveCount(5);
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

async function submittedQrPractice(request: APIRequestContext): Promise<Attempt> {
  const base = 'http://127.0.0.1:4173/api/attempts';
  const start = await request.post(base, { data: {
    activityType: 'practice', section: 'QR', mode: 'untimed', questionCount: 4,
  } });
  expect(start.ok()).toBeTruthy();
  const { id } = await start.json();
  const saved = await request.post(`${base}/${id}/submit`);
  expect(saved.ok()).toBeTruthy();
  return saved.json();
}

async function submittedPractice(request: APIRequestContext) {
  const created = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 8, mode: 'timed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json();

  for (const [questionId, value] of [['fx-vr-01', 'C'], ['fx-vr-02-v2', 'B']]) {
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
