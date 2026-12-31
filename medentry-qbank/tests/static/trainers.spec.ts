import { expect, test } from '@playwright/test';
import { trainerIds } from '../../src/trainers/model.js';
import { emptyStore, finishRound, storeKey } from '../../src/trainers/progress.js';
import { scoreRound, startRound } from '../../src/trainers/catalogue.js';
import { equations } from '../../src/trainers/quantitative.js';

const root = '/medentry-qbank-phase-1/ucat/skill-trainers';

test('Saved scores match the review answers, even after changing settings and reloading', async ({ page }) => {
  const id = 'arithmetic';
  const store = emptyStore();
  const now = Date.UTC(2026, 11, 2, 12);
  const round = startRound(id, store, 198, now);
  round.elapsedMs = round.limitMs + 123;
  round.data = Object.fromEntries(equations(round.seed, 1).map(({ answer }, i) => ['answer' + i, String(answer)]));
  const valid = finishRound(store, round, scoreRound(round), now + round.elapsedMs).history[0];
  const damaged = { ...valid, started: now - 500, elapsedMs: round.limitMs, data: {} };
  const key = storeKey(id);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(root);
  await page.evaluate(([key, state]) => localStorage.setItem(key, state), [key, JSON.stringify({ ...store, history: [valid, damaged] })]);
  await page.goto(root + '/arithmetic-trainer');
  await expect(page.getByText(/saved results could not be verified/)).toBeVisible();
  await page.getByRole('button', { name: 'Level and timing' }).click();
  await page.getByLabel('Time allowance').selectOption('1.5');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByRole('button', { name: 'Progress', exact: true }).click();
  const marks = page.getByRole('group', { name: 'Review scores' }).getByRole('button');
  await expect(marks).toHaveCount(1);
  await marks.focus();
  await expect(page.getByRole('tooltip')).toContainText('Less than 1 second over target');
  await page.keyboard.press('Enter');
  const results = page.locator('.tr-results');
  await expect(results).toContainText('10 / 10 correct answers');
  await expect(results).toContainText('Less than 1 second over target');
  await expect(results).toContainText('Beginner');
  await expect.poll(() => results.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  expect(await page.evaluate(k => JSON.parse(localStorage.getItem(k)!), key))
    .toMatchObject({ pace: 1.5, history: [valid], unverifiedHistory: [damaged] });
});

test('Graph points identify and open the saved round across ranges and narrow screens', async ({ page }) => {
  const store = { ...emptyStore(), automatic: false };
  const now = Date.UTC(2026, 11, 2, 12);
  for (let i = 0; i < 22; i++) {
    const round = startRound('arithmetic', store, 37 + i, now + i);
    round.elapsedMs = 5000;
    equations(round.seed, round.level).forEach(({ answer }, j) => {
      if (j < i % 11) round.data['answer' + j] = String(answer);
    });
    // Deliberately use identical completion dates. Review must use the round identity.
    store.history = finishRound(store, round, scoreRound(round), now + 6000).history;
  }
  await page.goto(root);
  await page.evaluate(([key, state]) => localStorage.setItem(key, state),
    [storeKey('arithmetic'), JSON.stringify(store)]);
  await page.goto(root + '/arithmetic-trainer');
  const progress = page.getByRole('button', { name: 'Progress', exact: true });
  await progress.click();
  const dialog = page.getByRole('dialog', { name: 'Performance Graph' });
  const marks = dialog.getByRole('group', { name: 'Review scores' }).getByRole('button');
  await expect(marks).toHaveCount(10);
  await marks.last().hover();
  const tip = dialog.getByRole('tooltip');
  await expect(tip).toContainText('Correct responses: 10/10');
  await expect(tip).toContainText('250 points');
  await marks.last().press('ArrowLeft');
  await expect(tip).toContainText('Correct responses: 9/10');
  // The pointer is still over the last score. Leaving the plot should
  // restore the keyboard selection even when the other point has moved.
  await page.mouse.move(1, 1);
  await expect(marks.nth(8)).toBeFocused();
  await expect(tip).toContainText('Correct responses: 9/10');
  await marks.first().hover();
  await expect(tip).toContainText('Correct responses: 1/10');
  await page.mouse.move(1, 1);
  await expect(tip).toContainText('Correct responses: 9/10');
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await dialog.getByRole('combobox').selectOption('20');
  await expect(marks).toHaveCount(20);
  await marks.last().hover();
  await expect(tip).toContainText('Correct responses: 10/10');
  await page.setViewportSize({ width: 320, height: 720 });
  await marks.first().focus();
  await expect(tip).toContainText('Correct responses: 2/10');
  await expect.poll(() => dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.tr-results')).toContainText('2 / 10 correct answers');
  const results = page.locator('.tr-results').getByRole('group', { name: 'Review scores' });
  await expect(results.getByRole('button')).toHaveCount(3);
  await results.getByRole('button').first().click();
  await expect(page.locator('.tr-results')).toContainText('0 / 10 correct answers');
  await page.reload();
  await progress.click();
  await expect(dialog.getByRole('region', { name: 'Saved attempts' }).getByRole('button')).toHaveCount(22);
});

for (const id of trainerIds) {
  test('Published trainer starts and resumes after a direct reload: ' + id, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(root);
    const cards = page.locator('.skill-trainer-card');
    await expect(cards).toHaveCount(8);
    const route = root + '/' + id + '-trainer';
    const card = page.locator('.skill-trainer-card[href="' + route + '"]');
    await expect(card).toHaveAccessibleDescription(/Level:\s*N\/A/);
    const icon = await card.locator('.sidebar-catalogue-icon').boundingBox();
    const title = await card.locator('h2').boundingBox();
    expect(icon!.x + icon!.width).toBeLessThan(title!.x);
    await card.click();
    await expect(page).toHaveURL(route);
    const stats = page.locator('.tr-page > .tr-stats > *');
    await expect(stats).toHaveCount(3);
    const boxes = await stats.evaluateAll(nodes => nodes.map(node => {
      const { x, width, height } = node.getBoundingClientRect();
      return [x, width, height];
    }));
    expect(boxes).toEqual(Array(3).fill([40, 310, 78]));
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('Tips and Tricks').click();
    const tips = page.getByRole('dialog', { name: 'Tips and Tricks' });
    await expect(tips).toHaveCSS('width', '358px');
    await expect(tips.getByRole('link')).toHaveCount(id === 'graph-table' ? 4 : 1);
    expect(await tips.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
    if (id === 'syllogisms') {
      await expect(tips.locator('dt')).toHaveCount(13);
      await expect(tips).toContainText('More than one but fewer than all');
    }
    if (id === 'graph-table') {
      await expect(tips.getByRole('link', { name: 'arithmetic trainer' })).toHaveAttribute('href', root + '/arithmetic-trainer');
    }
    await button('Close').click();
    await expect(tips).toHaveCount(0);
    await button('Level and timing').hover();
    const guide = page.getByRole('tooltip');
    await expect(guide).toBeVisible();
    const hint = await guide.boundingBox();
    const start = await button('START').boundingBox();
    expect(hint!.y + hint!.height).toBeLessThan(start!.y);
    await button('START').click();
    await button('Pause').click();
    await expect(button('RESUME')).toBeVisible();
    await page.reload();
    await button('RESUME').click();
    await expect(button('Pause')).toBeVisible();
    await expect(page.locator('.tr-board:not(.tr-preview)')).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole('link', { name: 'Exit and save' }).click();
    await expect(page).toHaveURL(root);
    await expect(card).toContainText('Resume');
    await page.setViewportSize({ width: 320, height: 640 });
    await page.reload();
    await expect(card).toHaveAccessibleDescription(/Level:.*Resume/);
    await expect(cards.filter({ hasText: 'Resume' })).toHaveCount(1);
    await card.focus();
    await expect(card).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(route);
    await expect(button('RESUME')).toBeVisible();
    await expect(button('START')).toHaveCount(0);
  });
}
