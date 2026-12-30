import { expect, test } from '@playwright/test';

const setup = '/medentry-qbank-phase-1/ucat/qbank/practice/subtest';

for (const mode of ['TIMED', 'UNTIMED']) {
  test(mode + ' saves TFCT choices and visit times through reload, Results and Review', async ({ page }) => {
    await page.clock.install();
    await page.goto(setup);
    await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
    await page.getByRole('button', { name: 'T/F/CT', exact: true }).click();
    await page.getByRole('tab', { name: mode, exact: true }).click();
    if (mode === 'TIMED') await page.getByRole('button', { name: /— 4 Questions$/ }).click();
    else await page.getByRole('spinbutton').fill('1');
    await page.getByRole('button', { name: 'START PRACTICE' }).click();
    const status = page.locator('.exam-status');
    const choices = page.locator('.option-row');
    const timing = page.getByRole('button', { name: 'Question timing' });
    const panel = page.getByRole('dialog', { name: 'Question timing' });
    const durations = panel.locator('li strong');
    const flag = page.getByRole('button', { name: 'Flag for review' });
    await expect(status).toContainText('1 of 4');
    await expect(choices).toHaveText(['A. True', 'B. False', "C. Can't Tell"]);
    for (const [i, key] of ['a', 'b', 'c'].entries()) {
      await page.keyboard.press(key);
      await expect(choices.nth(i).getByRole('radio')).toBeChecked();
    }
    await page.keyboard.press('Alt+f');
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await page.clock.runFor(1300);
    await page.keyboard.press('Alt+n');
    await expect(status).toContainText('2 of 4');
    await page.clock.runFor(2200);
    await timing.click();
    await expect(durations).toHaveText([/^0:0[1-9]\.\d$/, /^0:0[2-9]\.\d$/, '—', '—']);
    const second = await durations.nth(1).innerText();
    await page.clock.runFor(3000);
    await page.keyboard.press('Alt+n');
    await expect(status).toContainText('2 of 4');
    await expect(durations.nth(1)).toHaveText(second);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+p');
    await expect(status).toContainText('1 of 4');
    await page.clock.runFor(2200);
    await page.reload();
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await expect(choices.last().getByRole('radio')).toBeChecked();
    await timing.click();
    await expect(durations.first()).toHaveText(/^0:0[3-9]\.\d$/);
    await panel.getByRole('button', { name: 'Close' }).click();
    await page.keyboard.press('Alt+v');
    await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 4', exact: true }).click();
    await expect(status).toContainText('4 of 4');
    await page.keyboard.press('Alt+n');
    await page.getByRole('button', { name: 'End Review' }).click();
    await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
    const marks = page.locator('.timing-chart a');
    await expect(marks).toHaveCount(4);
    const time = await marks.first().getAttribute('data-duration');
    expect(time).toBeTruthy();
    await expect(marks.nth(2)).not.toHaveAttribute('data-duration');
    await marks.first().click();
    await expect(page.locator('.review-metadata strong').first()).toHaveText(time!);
    await expect(page.locator('.review-option-copy > span:first-child')).toHaveText(['A. True', 'B. False', "C. Can't Tell"]);
    await page.keyboard.press('Alt+n');
    await expect(page.locator('.review-questionbar strong')).toHaveText('Question 2');
    await page.keyboard.press('Alt+p');
    await expect(page.locator('.review-questionbar strong')).toHaveText('Question 1');
    await page.setViewportSize({ width: 1100, height: 520 });
    const answer = page.locator('.review-answer');
    await answer.locator('h2').click();
    await page.keyboard.press('PageDown');
    await expect.poll(() => answer.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await page.keyboard.press('PageUp');
    await expect.poll(() => answer.evaluate(el => el.scrollTop)).toBe(0);
  });
}

for (const section of ['Decision Making', 'Quantitative Reasoning']) {
  test(section + ' untimed Practice supports the timer and keyboard controls at phone width', async ({ page }) => {
    await page.goto(setup);
    await page.getByRole('button', { name: new RegExp(section) }).click();
    await page.getByRole('button', { name: 'All ' + section + ' Question Types' }).click();
    await page.getByRole('tab', { name: 'UNTIMED' }).click();
    await page.getByRole('spinbutton').fill('2');
    await page.getByRole('button', { name: 'START PRACTICE' }).click();
    await page.setViewportSize({ width: 390, height: 720 });
    if (section === 'Quantitative Reasoning') {
      const table = page.locator('.question-table-wrap');
      await expect(table.getByRole('columnheader')).toHaveCount(4);
      for (const width of [390, 320, 560, 390]) {
        await page.setViewportSize({ width, height: 720 });
        await expect.poll(() => table.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
        await expect(table.getByRole('columnheader').last()).toBeInViewport({ ratio: 1 });
      }
    }
    await page.getByRole('button', { name: 'Question timing' }).click();
    const panel = page.getByRole('dialog', { name: 'Question timing' });
    await expect(panel.locator('li').first()).toHaveAttribute('aria-current', 'step');
    await expect(panel.getByRole('button', { name: 'Close' })).toBeInViewport();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+f');
    await expect(page.getByRole('button', { name: 'Flag for review' })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Alt+n');
    await expect(page.locator('.exam-status')).toContainText('2 of');
    await page.keyboard.press('Alt+p');
    await expect(page.locator('.exam-status')).toContainText('1 of');
    await page.keyboard.press('Alt+c');
    await expect(page.getByRole('dialog', { name: 'Calculator' })).toBeVisible();
  });
}
