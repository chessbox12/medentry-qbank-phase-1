import { expect, test } from '@playwright/test';
import { startRound } from '../../src/trainers/catalogue.js';
import { emptyStore, storeKey } from '../../src/trainers/progress.js';
import { readingDurationMs, readingRound } from '../../src/trainers/verbal.js';

test('Keyword Scanning keeps the selected story through reload and picks another on retry', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/medentry-qbank-phase-1/ucat/skill-trainers/keyword-scanning-trainer');
  await page.getByRole('button', { name: 'START', exact: true }).click();
  const words = page.locator('.tr-keyword [data-word]');
  await words.first().click();
  const original = await words.allTextContents();
  expect(original.length).toBeGreaterThan(100);
  await page.reload();
  await page.getByRole('button', { name: 'RESUME', exact: true }).click();
  await expect(words.first()).toHaveAttribute('aria-pressed', 'true');
  expect(await words.allTextContents()).toEqual(original);
  await page.getByRole('button', { name: 'SUBMIT', exact: true }).click();
  await expect(page.locator('.tr-review')).toBeVisible();
  expect(await words.allTextContents()).toEqual(original);
  await page.getByRole('button', { name: 'TRY AGAIN' }).click();
  await expect(page.getByRole('button', { name: 'SUBMIT', exact: true })).toBeVisible();
  expect((await words.allTextContents()).slice(0, 15)).not.toEqual(original.slice(0, 15));
});

test('Speed Reading keeps the whole group and next prompt visible on resume and rotation', async ({ page }) => {
  const root = '/medentry-qbank-phase-1/ucat/skill-trainers';
  const now = Date.UTC(2026, 11, 1, 12);
  const store = { ...emptyStore(), level: 10 };
  const draft = startRound('speed-reading', store, 0, now);
  // A saved, pre-rotation story must keep the same group boundaries and deadline.
  delete draft.reportId;
  draft.limitMs = readingDurationMs(draft.seed, draft.level) + 60_000;
  // At 450 wpm, words 45–49 and 85–89 straddle paragraph breaks.
  draft.elapsedMs = 6100;
  const { words, breaks } = readingRound(draft.seed);
  expect(breaks.slice(0, 2)).toEqual([47, 89]);
  await page.setViewportSize({ width: 568, height: 320 });
  await page.clock.install({ time: new Date(now) });
  await page.goto(root);
  await page.evaluate(([key, state]) => localStorage.setItem(key, state),
    [storeKey('speed-reading'), JSON.stringify({ ...store, draft })]);
  await page.goto(root + '/speed-reading-trainer');
  const resume = page.getByRole('button', { name: 'RESUME' });
  await expect(resume).toBeVisible();
  await page.clock.pauseAt(new Date(now + 60_000));
  await resume.click();

  const pane = page.getByRole('region', { name: 'Paced passage' });
  async function visibleGroup(first: number) {
    await expect(pane.locator('.tr-reading-current')).toHaveText(words.slice(first, first + 5));
    await expect.poll(() => pane.evaluate(el => {
      const bounds = el.getBoundingClientRect();
      const header = document.querySelector('.topbar')!.getBoundingClientRect();
      return Array.from(el.querySelectorAll('.tr-reading-current')).every(word => {
        const rect = word.getBoundingClientRect();
        return rect.top >= Math.max(bounds.top, header.bottom) - 1
          && rect.bottom <= Math.min(bounds.bottom, innerHeight) + 1;
      });
    })).toBe(true);
  }
  await visibleGroup(45);
  await page.setViewportSize({ width: 320, height: 568 });
  await visibleGroup(45);
  await page.clock.fastForward(5400);
  await visibleGroup(85);
  await page.setViewportSize({ width: 568, height: 320 });
  await visibleGroup(85);
  await page.clock.fastForward(8600);
  await visibleGroup(150);
  await page.clock.fastForward(500);
  const prompt = page.locator('#tr-reading-prompt');
  await expect(prompt).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.tr-reading .tr-right')).toBeFocused();
  await page.getByRole('button', { name: 'Skip', exact: true }).click();
  await expect(page.locator('.tr-reading .tr-verbal-muted')).toHaveText('Question 2/4');
  await expect(prompt).toBeInViewport({ ratio: 1 });
  await expect.poll(() => prompt.evaluate(el => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(56);
});
