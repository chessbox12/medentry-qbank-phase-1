import { expect, test } from '@playwright/test';

const setup = '/medentry-qbank-phase-1/ucat/qbank/practice/subtest';

test('the inline clock moves keyboard focus with the visible row and only jumps on Enter', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(setup);
  await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
  await page.getByRole('button', { name: 'T/F/CT', exact: true }).click();
  await page.getByRole('button', { name: /— 4 Questions$/ }).click();
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  const status = page.locator('.exam-status');
  await expect(status).toContainText('1 of 4');
  await page.getByRole('button', { name: 'Question timing', exact: true }).click();
  await page.getByRole('button', { name: 'TIMING TRAINER', exact: true }).click();
  await page.getByRole('button', { name: 'Time by question', exact: true }).click();
  const rows = page.getByRole('region', { name: 'Time by question' }).getByRole('button');
  await rows.first().focus();
  for (const [key, index] of [['End', 3], ['ArrowDown', 3], ['PageUp', 2], ['Home', 0],
    ['ArrowUp', 0], ['PageDown', 1], ['ArrowDown', 2]] as const) {
    await page.keyboard.press(key);
    await expect(rows.nth(index)).toBeFocused();
    await expect(rows.nth(index)).toBeInViewport({ ratio: 0.99 });
    await expect(status).toContainText('1 of 4');
  }
  await page.keyboard.press('Enter');
  await expect(status).toContainText('3 of 4');
  await expect(rows).toHaveCount(0);
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
});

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
    const panel = page.getByRole('group', { name: 'Timing Trainer' });
    const clock = panel.locator('.pace-track');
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
    const visits = page.getByRole('region', { name: 'Time by question' });
    const breakdown = page.getByRole('button', { name: 'Time by question', exact: true });
    await expect(visits).toHaveCount(0);
    await expect(breakdown).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Question tools' }).getByRole('button')).toHaveCount(4);
    const enable = page.getByRole('button', { name: 'TIMING TRAINER', exact: true });
    await expect(enable).toBeVisible();
    await enable.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(visits).toHaveCount(0);
    const strip = await panel.boundingBox();
    await expect(clock.locator('strong')).toHaveCSS('font-weight', '600');
    await expect(clock.locator('span')).toHaveCSS('font-weight', '400');
    await breakdown.click();
    expect(await panel.boundingBox()).toEqual(strip);
    await expect(panel.getByRole('region', { name: 'Time by question' })).toHaveCSS('height', '48px');
    await expect(visits.getByRole('button')).toHaveCount(4);
    await expect(visits.getByRole('button').nth(0)).toContainText(/0:0[1-9]/);
    await expect(visits.getByRole('button').nth(1)).toHaveAttribute('aria-current','step');
    await expect(visits.getByRole('button').nth(3)).toContainText('—');
    await breakdown.click();
    await expect(visits).toHaveCount(0);
    await expect(clock).toHaveText(/^Q2[2-9] sec$/);
    const seconds = () => clock.locator('span').innerText().then(value => parseInt(value));
    const before = await seconds();
    await page.clock.runFor(3000);
    expect(await seconds()).toBeGreaterThan(before);
    await page.keyboard.press('Alt+n');
    await expect(status).toContainText('3 of 4');
    await expect(clock).toHaveText('Q30 sec');
    await page.keyboard.press('Alt+p');
    await expect(clock).toHaveText(/^Q2[5-9] sec$/);
    await page.keyboard.press('Alt+p');
    await expect(status).toContainText('1 of 4');
    await page.clock.runFor(2200);
    await page.reload();
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await expect(choices.last().getByRole('radio')).toBeChecked();
    await timing.click();
    await enable.click();
    await expect(clock).toHaveText(/^Q1[3-9] sec$/);
    await page.clock.runFor(31000);
    await expect(clock.locator('span')).toHaveCSS('color', 'rgb(242, 71, 58)');
    await expect(clock.locator('i')).toHaveCSS('background-color', 'rgb(232, 243, 219)');
    await page.getByRole('button', { name: 'Close question tools' }).click();
    await timing.click();
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Close Timing Trainer' }).click();
    await expect(enable).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+v');
    await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 4', exact: true }).click();
    await expect(status).toContainText('4 of 4');
    await page.keyboard.press('Alt+n');
    await expect(breakdown).toHaveAttribute('aria-expanded', 'false');
    await expect(visits).toHaveCount(0);
    await breakdown.click();
    const times = visits.getByRole('button');
    await expect(times).toHaveCount(4);
    await expect(times.first()).toContainText(/0:3/);
    await expect(times.nth(1)).toContainText(/0:0[5-9]/);
    await expect(times.last()).toHaveAttribute('aria-current', 'step');
    await times.nth(1).click();
    await expect(status).toContainText('2 of 4');
    await expect(visits).toHaveCount(0);
    await page.keyboard.press('Alt+v');
    await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 4', exact: true }).click();
    await page.keyboard.press('Alt+n');
    await page.getByRole('button', { name: 'End Review' }).click();
    await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
    const marks = page.locator('.timing-chart a');
    await expect(marks).toHaveCount(4);
    const time = await marks.first().getAttribute('data-duration');
    expect(time).toBeTruthy();
    await expect(marks.first()).toHaveAttribute('data-duration', /^0:3/);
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
    await page.getByRole('button', { name: 'TIMING TRAINER' }).click();
    const panel = page.getByRole('group', { name: 'Timing Trainer' });
    await expect(panel.locator('strong')).toHaveText('Q1');
    await expect(panel).toHaveCSS('width', '342px');
    await expect(panel).toHaveCSS('height', '48px');
    await expect(panel.getByRole('button', { name: 'Close Timing Trainer' })).toBeInViewport();
    await page.getByRole('button', { name: 'REPORT ERROR' }).click();
    await expect(page.getByRole('dialog', { name: 'Report a question' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeVisible();
    await page.getByRole('button', { name: 'TOUR', exact: true }).click();
    await page.getByRole('button', { name: 'Next tip' }).click();
    await page.getByRole('button', { name: 'Close tour' }).click();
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
