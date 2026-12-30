import { expect, test } from '@playwright/test';
import { emptyStore, storeKey } from '../../src/trainers/progress.js';
import { startRound } from '../../src/trainers/catalogue.js';
import { inferenceItems } from '../../src/trainers/verbal.js';

const route = '/ucat/skill-trainers/inference-trainer';

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 720 }]) {
  test.describe('Inference history at ' + viewport.width + 'px', () => {
    test.use({ viewport, hasTouch: viewport.width === 390, isMobile: viewport.width === 390 });

    test('renders the setup, keeps the clock across passages and reviews a partial and a skip', async ({ page }) => {
      await page.clock.install();
      await page.goto(route);
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      const cards = page.locator('.tr-page > .tr-stats > *');
      await expect(cards).toHaveCount(3);
      if (viewport.width === 390) {
        const boxes = await cards.evaluateAll(elements => elements.map(el => el.getBoundingClientRect().toJSON()));
        expect(boxes.map(b => b.x)).toEqual([boxes[0].x, boxes[0].x, boxes[0].x]);
        expect(boxes[1].top - boxes[0].bottom).toBeCloseTo(16);
        expect(boxes[2].top - boxes[1].bottom).toBeCloseTo(16);
      }
      await button('Tips and Tricks').click();
      const tips = page.getByRole('dialog', { name: 'Tips and Tricks' });
      await expect(tips).toBeVisible();
      await expect(tips).toHaveCSS('width', viewport.width === 390 ? '358px' : '762px');
      await button('Close').click();
      await button('START').click();
      const board = page.locator('.tr-board:not(.tr-preview)');
      const pieces = board.locator('.tr-verbal-piece');
      const timer = page.getByRole('timer');
      await expect(pieces).toHaveCount(17);
      const opening = await pieces.first().innerText();
      await pieces.first().press('Enter');
      await pieces.first().press('Enter');
      await expect(pieces.first()).toHaveCSS('background-color', 'rgb(255, 193, 7)');
      await page.clock.fastForward(8000);
      await button('NEXT').click();
      await expect(pieces).toHaveCount(16);
      await expect(timer).not.toHaveAttribute('aria-label', /04:30/);
      const second = await pieces.first().innerText();
      expect(second).not.toBe(opening);
      await pieces.nth(8).press('Space');
      await button('Pause').click();
      await page.clock.fastForward(30000);
      await page.reload();
      await expect(timer).toHaveCount(0);
      await button('RESUME').click();
      await expect(timer).toHaveAttribute('aria-label', /^Time 04:[12]\d$/);
      await expect(pieces.first()).toHaveText(second);
      await expect(pieces.nth(8)).toHaveAttribute('aria-pressed', 'true');
      await button('NEXT').click();
      await expect(pieces).toHaveCount(17);
      await expect(board.locator('.tr-verbal-guide')).toHaveText('0 of 2 sentences selected');
      await button('FINISH').click();
      await expect(page.locator('.tr-results')).toContainText('0 / 3 correct answers');
      await page.reload();
      await button('Progress').click();
      await page.getByRole('region', { name: 'Saved attempts' }).getByRole('button').click();
      const review = page.locator('.tr-review');
      await expect(review.locator('.tr-verbal-piece').first()).toHaveText(opening);
      await expect(review.locator('.is-missed')).toHaveCount(1);
      await button('NEXT').click();
      await expect(review.locator('.tr-verbal-piece').first()).toHaveText(second);
      await expect(review.locator('.tr-verbal-explanation strong')).toHaveText('Incomplete');
      await expect(review.locator('.tr-verbal-piece').nth(8)).toHaveAttribute('aria-pressed', 'true');
      await button('NEXT').click();
      await expect(review.locator('.tr-verbal-explanation strong')).toHaveText('Unanswered');
      await expect(review.locator('.is-missed')).toHaveCount(2);
      await expect(review.getByRole('button', { name: 'FINISH' })).toHaveCount(0);
      await expect(page.getByRole('timer')).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    });
  });
}

test('a saved Inference round credits all three answers and reviews their original evidence', async ({ page }) => {
  const state = emptyStore();
  const draft = startRound('inference', state, 49, 1000);
  const items = inferenceItems(draft.seed, draft.level, draft.inferenceVersion);
  await page.goto('/ucat/skill-trainers');
  await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), {
    key: storeKey('inference'), raw: JSON.stringify({ ...state, draft }),
  });
  await page.goto(route);
  await page.getByRole('button', { name: 'RESUME' }).click();
  for (const [i, item] of items.entries()) {
    const board = page.locator('.tr-board');
    await expect(board.locator('.tr-verbal-prompt')).toHaveText(item.prompt);
    for (const answer of [...item.answers].reverse()) await board.locator('.tr-verbal-piece').nth(answer).press('Enter');
    await board.getByRole('button', { name: i === 2 ? 'FINISH' : 'NEXT' }).click();
  }
  await expect(page.locator('.tr-results')).toContainText('3 / 3 correct answers');
  const review = page.locator('.tr-review');
  for (const [i, item] of items.entries()) {
    if (i) await review.getByRole('button', { name: 'NEXT' }).click();
    await expect(review.locator('.tr-verbal-explanation')).toContainText(item.reason);
    await expect(review.locator('.is-correct')).toHaveText(
      [...item.answers].sort((a, b) => a - b).map(a => item.sentences[a]));
  }
});
