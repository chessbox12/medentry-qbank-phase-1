import { test, expect } from '@playwright/test';
import { trainerIds } from '../../src/trainers/model.js';
import { scoreRound, startRound } from '../../src/trainers/catalogue.js';
import { equations } from '../../src/trainers/quantitative.js';
import { emptyStore, finishRound, storeKey } from '../../src/trainers/progress.js';

const root = '/ucat/skill-trainers';
for (const id of trainerIds) {
  test('Trainer lifecycle with reload, pause, restart and exit: ' + id, async ({ page }) => {
    await page.clock.install();
    await page.goto(root);
    const card = page.locator('.skill-trainer-card[href$="/' + id + '-trainer"]');
    const control = (name: string) => page.getByRole('button', { name, exact: true });
    await card.click();
    await control('Instructions').click();
    await expect(page.locator('#tr-instructions')).toBeVisible();
    await control('Tips and Tricks').click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await control('Progress').click();
    const graph = page.getByRole('dialog', { name: 'Performance Graph' });
    await expect(graph).toContainText('Complete a round');
    await expect(graph.getByRole('img', { name: 'No completed attempts' })).toBeVisible();
    await expect(graph.getByRole('combobox', { name: 'Attempts on graph' })).toHaveValue('10');
    await expect(graph.locator('.tr-stats')).toContainText(
      ['keyword-scanning', 'numeric-keypad'].includes(id) ? 'No. Attempts' : 'Total Questions');
    await control('Close dialog').click();
    await expect(control('Progress')).toBeFocused();
    await control('Rank').click();
    await expect(page.getByRole('dialog')).toContainText('Beginner');
    await expect(page.getByRole('dialog')).toContainText('Complete a round to see your average');
    await expect(page.getByLabel('Average practice points')).toHaveText('N/A');
    await control('Close dialog').click();
    await control('Level and timing').click();
    await page.getByRole('combobox', { name: 'Level' }).selectOption({ label: '7' });
    await page.getByRole('combobox', { name: 'Time allowance' }).selectOption({ label: 'Double time' });
    await control('Close dialog').click();
    await control('START').click();
    await page.clock.fastForward(3500);
    const timer = page.getByRole('timer');
    const before = await timer.count() ? await timer.getAttribute('aria-label') : null;
    await control('Pause').click();
    await page.clock.fastForward(15000);
    await page.reload();
    await expect(control('RESUME')).toBeVisible();
    await control('RESUME').click();
    if (before) await expect(timer).toHaveAttribute('aria-label', before);
    for (const width of [1440, 1024, 768, 390, 320, 1280]) {
      await page.setViewportSize({ width, height: 780 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await expect(control('Pause')).toBeVisible();
    }
    await page.getByRole('link', { name: 'Exit and save' }).click();
    await expect(card).toContainText('Resume');
    await card.click();
    await control('Restart').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Restart', exact: true }).click();
    await expect(control('Pause')).toBeVisible();
    await control('Restart').click();
    await control('Discard and return to setup').click();
    await expect(control('START')).toBeVisible();
    await page.reload();
    await expect(control('Level and timing')).toContainText('7');
    await control('Level and timing').click();
    await expect(page.getByRole('combobox', { name: 'Time allowance' })).toHaveValue('2');
    await control('Close dialog').click();
    await page.getByRole('main').getByRole('link', { name: 'Skill Trainers', exact: true }).click();
    await expect(page.locator('.skill-trainer-card')).toHaveCount(8);
    await expect(card).not.toContainText('Resume');
  });
}

test('Performance graph changes range, keeps all reviews and isolates the chosen attempt', async ({ page }) => {
  const id = 'arithmetic';
  const store = { ...emptyStore(), automatic: false };
  const now = Date.UTC(2026, 11, 1);
  // Newest first. The first two submissions share a wall-clock timestamp.
  for (let i = 0; i < 22; i++) {
    const round = startRound(id, store, 42 + i, now + i * 1000);
    round.elapsedMs = 3000;
    equations(round.seed, round.level).forEach(({ answer }, j) => {
      round.data['answer' + j] = j < i % 10 ? String(answer) : '';
    });
    store.history = finishRound(store, round, scoreRound(round), now + Math.max(1, i) * 1000 + 3000).history;
  }
  await page.goto(root);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [storeKey(id), JSON.stringify(store)]);
  await page.goto(root + '/arithmetic-trainer');
  await page.getByRole('button', { name: 'Rank', exact: true }).click();
  const leaderboard = page.getByRole('dialog', { name: 'Leaderboard - ANZ' });
  await expect(leaderboard.getByLabel('Average practice points')).toHaveText('112.5');
  await expect(leaderboard).toContainText('10 completed attempts');
  const help = leaderboard.getByRole('button', { name: 'About leaderboard points' });
  await help.hover();
  await expect(leaderboard.getByRole('tooltip')).toContainText('last 10');
  await help.press('Escape');
  await expect(leaderboard.getByRole('tooltip')).toHaveCount(0);
  for (const [width, innerWidth] of [[1280, 650], [390, 310], [320, 240]]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(leaderboard.locator('.tr-personal-score')).toHaveCSS('width', innerWidth + 'px');
    await expect.poll(() => leaderboard.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await leaderboard.getByRole('button', { name: 'Close', exact: true }).click();
  await page.setViewportSize({ width: 1280, height: 720 });
  const progress = page.getByRole('button', { name: 'Progress', exact: true });
  await progress.click();
  const dialog = page.getByRole('dialog', { name: 'Performance Graph' });
  const range = dialog.getByRole('combobox', { name: 'Attempts on graph' });
  const points = dialog.locator('.tr-evolution circle title');
  const reviews = dialog.getByRole('region', { name: 'Saved attempts' }).getByRole('button');
  const series = (count: number) => store.history.slice(0, count).reverse().map(r => r.points + ' points');
  await expect(points).toHaveText(series(10));
  await expect(reviews).toHaveCount(22);
  await range.selectOption({ label: 'Last 20 attempts' });
  await expect(points).toHaveText(series(20));
  await expect(dialog.locator('.tr-stats')).toContainText('220Total Questions');
  await expect(dialog.locator('.tr-stats')).toContainText('01:06Total Practice Time');
  for (const width of [1280, 768, 639, 390, 320, 1280]) {
    await page.setViewportSize({ width, height: 720 });
    await expect.poll(() => dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await expect(range).toHaveValue('20');
  }
  await page.keyboard.press('Escape');
  await expect(progress).toBeFocused();
  await progress.press('Enter');
  await expect(range).toHaveValue('10');
  await expect(points).toHaveText(series(10));
  await reviews.last().click();
  await expect(page.locator('.tr-results')).toContainText('0 / 10 correct answers');
  await expect(page.locator('.tr-results .tr-evolution circle')).toHaveCount(1);
  await expect(page.locator('.tr-sums-review li')).toHaveCount(10);
  await page.reload();
  await progress.click();
  await expect(reviews).toHaveCount(22);
  await expect(points).toHaveText(series(10));
});

for (const id of ['syllogisms', 'venn-diagram']) {
  test('Decision Making review, skipped question and answer changes: ' + id, async ({ page }) => {
    await page.goto(root + '/' + id + '-trainer');
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    await button('START').click();
    if (id === 'venn-diagram') {
      await button('Calculator').click();
      await expect(page.getByRole('dialog', { name: 'Calculator' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    await expect(button('NEXT')).toBeDisabled();
    await button('Skip').click();
    const options = page.getByRole('radio');
    for (const action of ['NEXT', 'FINISH']) {
      await expect(options).toHaveCount(id === 'syllogisms' ? 2 : 5);
      await options.first().check();
      await options.last().check();
      await expect(options.first()).not.toBeChecked();
      await button(action).click();
    }
    await expect(page.locator('.tr-solution')).toHaveCount(3);
    await expect(page.locator('.tr-solution').first()).toContainText('Skipped');
    const correct = await page.locator('.tr-solution .tr-good').count();
    await expect(page.locator('.tr-results')).toContainText(correct + ' / 3 correct answers');
    if (id === 'syllogisms') {
      await button('View Diagrams').click();
      await expect(page.locator('.tr-logic-diagram table')).toBeVisible();
    } else {
      await expect(page.locator('.tr-solution svg')).toHaveCount(3);
    }
    await button('TRY AGAIN').click();
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  });
}

test('Exit stops on a failed trainer save, then recovers the paused round', async ({ page }) => {
  const key = storeKey('syllogisms');
  await page.goto(root + '/syllogisms-trainer');
  await page.getByRole('button', { name: 'START', exact: true }).click();
  await page.evaluate(key => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key && sessionStorage.getItem('blockSave')) throw new DOMException('Full', 'QuotaExceededError');
      original.call(this, name, value);
    };
    sessionStorage.setItem('blockSave', '1');
  }, key);
  await page.getByRole('radio').first().check();
  await page.getByRole('link', { name: 'Exit and save' }).click();
  const warning = page.getByRole('dialog', { name: 'Progress could not be saved' });
  await expect(warning).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'RESUME' })).toBeVisible();
  await page.getByRole('link', { name: 'Exit and save' }).click();
  await page.evaluate(() => sessionStorage.removeItem('blockSave'));
  await warning.getByRole('link', { name: 'Retry save and exit' }).click();
  await expect(page).toHaveURL(new RegExp(root + '$'));
  await page.locator('.skill-trainer-card[href$="/syllogisms-trainer"]').click();
  await page.getByRole('button', { name: 'RESUME' }).click();
  await expect(page.getByRole('radio').first()).toBeChecked();
});

test('Exit can abandon in-memory work without replacing a damaged trainer save', async ({ page }) => {
  const key = storeKey('arithmetic');
  await page.goto(root);
  await page.evaluate(key => localStorage.setItem(key, '{bad'), key);
  await page.locator('.skill-trainer-card[href$="/arithmetic-trainer"]').click();
  await page.getByRole('button', { name: 'START', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  await page.goBack();
  const card = page.locator('.skill-trainer-card[href$="/arithmetic-trainer"]');
  await expect(card).toContainText('Resume');
  await card.click();
  await expect(page.getByRole('button', { name: 'RESUME' })).toBeVisible();
  await page.locator('.tr-crumb').getByRole('link').click();
  await page.getByRole('link', { name: 'Leave without saving' }).click();
  await expect(page).toHaveURL(new RegExp(root + '$'));
  await expect(card).not.toContainText('Resume');
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe('{bad');
});

test('Unknown trainers return to the catalogue', async ({ page }) => {
  await page.goto(root + '/unknown-trainer');
  await expect(page.locator('.skill-trainer-card')).toHaveCount(8);
  await expect(page).toHaveURL(new RegExp(root + '$'));
});
