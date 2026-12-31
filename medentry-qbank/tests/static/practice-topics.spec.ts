import { test, expect, type Page } from '@playwright/test';

async function startSet(page: Page, section: string, topics: string[]) {
  await page.goto('/medentry-qbank-phase-1/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: new RegExp('^' + section) }).click();
  await expect(page.locator('.category-option')).toHaveCount(section === 'Decision Making' ? 6 : 17);
  const next = page.getByRole('button', { name: 'CONTINUE', exact: true });
  for (const topic of topics) {
    await expect(next).toBeDisabled();
    await page.getByRole('checkbox', { name: topic, exact: true }).check();
  }
  await next.click();
  await page.getByRole('tab', { name: 'UNTIMED' }).click();
  await page.getByRole('spinbutton').fill('1');
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  await expect(page.locator('.exam-status')).toContainText('1 of ' + topics.length);
}

async function submit(page: Page) {
  await page.keyboard.press('Alt+n');
  await page.getByRole('button', { name: 'End Review' }).click();
  await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
  await page.locator('.timing-chart a').first().click();
}

for (const [section, size] of [['Quantitative Reasoning', 4], ['Verbal Reasoning', 4], ['Situational Judgement', 5]] as const) {
  test('Keep Practicing restores All after one unit of ' + section + ' and a page reload', async ({ page }) => {
    await page.goto('/medentry-qbank-phase-1/ucat/qbank/practice/subtest');
    await page.getByRole('button', { name: new RegExp('^' + section) }).click();
    await page.getByRole('button', { name: 'All ' + section + ' Question Types' }).click();
    await page.getByRole('tab', { name: 'UNTIMED' }).click();
    await page.getByRole('spinbutton').fill('1');
    await page.getByRole('button', { name: 'START PRACTICE' }).click();
    await page.getByRole('button', { name: 'Navigator', exact: true }).click();
    await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question ' + size, exact: true }).click();
    await page.keyboard.press('Alt+n');
    await page.getByRole('button', { name: 'End Review' }).click();
    await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
    const keep = page.getByRole('button', { name: 'KEEP PRACTICING' });
    await expect(keep).toBeVisible();
    await page.reload();
    await keep.click();
    await page.getByRole('dialog', { name: 'Keep practicing' }).getByRole('button', { name: 'GO' }).click();
    await expect(page).toHaveURL(/practice\/time$/);
    await expect(page.locator('.setup-step').nth(1)).toContainText('All Question Types');
  });
}

test('Recognising Assumptions opens a full question and keeps its answer in Review', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startSet(page, 'Decision Making', ['Recognising Assumptions']);
  await expect(page.locator('.answer-pane h2')).toHaveText('Which assumption must the argument make?');
  const statement = await page.locator('.question-stem').innerText();
  await page.locator('.option-row').nth(1).click();
  await submit(page);
  await expect(page.locator('.review-stimulus')).toContainText(statement);
  await expect(page.locator('.review-option.chosen .correct-answer-badge')).toBeVisible();
  const ask = page.getByRole('button', { name: 'ASK MAI' });
  await ask.click();
  const dialog = page.getByRole('dialog', { name: 'Chat with Mai' });
  const log = dialog.getByRole('log');
  const messages: string[] = [];
  page.on('request', request => messages.push(request.resourceType()));
  await dialog.getByRole('button', { name: 'Explain my answer' }).click();
  await expect(log).toContainText('Your answer matches the solution.');
  await dialog.getByRole('button', { name: 'What should I practise?' }).click();
  await expect(log).toContainText('necessary assumption');
  await expect(log.getByRole('link', { name: 'Inference', exact: true })).toHaveAttribute('href',
    '/medentry-qbank-phase-1/ucat/skill-trainers/inference-trainer');
  const input = dialog.getByRole('textbox', { name: 'Message' });
  await input.fill('Calculate 18% of 250');
  await input.press('Enter');
  await expect(log).toContainText('= 45');
  await expect.poll(() => dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(ask).toBeFocused();
  await ask.click();
  await expect(log).not.toContainText('= 45');
  await dialog.getByRole('button', { name: 'CLOSE' }).click();
  expect(messages).toEqual([]);
  await expect(page.locator('.review-option.chosen .correct-answer-badge')).toBeVisible();
});

test('Mixed QR draws both charts with matching data through submission and reload', async ({ page }) => {
  await startSet(page, 'Quantitative Reasoning', ['Stimulus - Graph (Bar or Line)', 'Stimulus - Graph (Pie)', 'Fractions', 'Mental Maths']);
  const chart = page.locator('.practice-chart');
  const table = page.locator('.question-table');
  const data: string[] = [];
  for (const [i, name] of ['bar graph', 'pie chart'].entries()) {
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(chart).toHaveAccessibleName(new RegExp(name));
    await expect(table.locator('tbody tr')).toHaveCount(4);
    await expect(chart.locator(i === 0 ? 'rect' : 'path')).toHaveCount(4);
    data.push(await table.innerText());
    await expect.poll(() => chart.evaluate(el => el.getBoundingClientRect().right)).toBeLessThanOrEqual(390);
    await page.locator('.option-row').first().click();
    await page.keyboard.press('Alt+n');
  }
  await expect(page.locator('.answer-pane h2')).toContainText('packs');
  await page.keyboard.press('Alt+n');
  await expect(page.locator('.answer-pane h2')).toContainText('ticket');
  await page.setViewportSize({ width: 1280, height: 720 });
  await submit(page);
  await expect(chart).toHaveAccessibleName(/bar graph/);
  await expect(table).toHaveText(data[0], { useInnerText: true });
  await page.keyboard.press('Alt+n');
  await expect(chart).toHaveAccessibleName(/pie chart/);
  await page.reload();
  await expect(chart).toHaveAccessibleName(/pie chart/);
  await expect(table).toHaveText(data[1], { useInnerText: true });
});

test('QR chart navigation resets scrolling and keeps separate flags and answers across orientation changes', async ({ page }) => {
  await startSet(page, 'Quantitative Reasoning', ['Stimulus - Graph (Bar or Line)', 'Stimulus - Graph (Pie)', 'Fractions', 'Mental Maths']);
  const chart = page.locator('.practice-chart');
  const flag = page.getByRole('button', { name: 'Flag for review' });
  const options = page.locator('.option-row');
  const scrollOffset = () => chart.evaluate(el => {
    let top = 0;
    for (let node = el.parentElement; node; node = node.parentElement) top += node.scrollTop;
    return top;
  });
  await page.setViewportSize({ width: 568, height: 320 });
  await expect(chart).toHaveAccessibleName(/bar graph/);
  await page.keyboard.press('PageDown');
  await expect.poll(scrollOffset).toBeGreaterThan(0);
  await page.keyboard.press('d');
  await expect(options.last().getByRole('radio')).toBeChecked();
  await page.keyboard.press('Alt+f');
  await expect(flag).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Alt+n');
  await expect(chart).toHaveAccessibleName(/pie chart/);
  await expect.poll(scrollOffset).toBe(0);
  await expect(flag).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('b');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(options.nth(1).getByRole('radio')).toBeChecked();
  await page.keyboard.press('Alt+v');
  const nav = page.getByRole('dialog', { name: 'Navigator' });
  await nav.getByRole('button', { name: 'Question 1', exact: true }).click();
  await expect(chart).toHaveAccessibleName(/bar graph/);
  await expect(options.last().getByRole('radio')).toBeChecked();
  await expect(flag).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Alt+n');
  await expect(chart).toHaveAccessibleName(/pie chart/);
  await page.reload();
  await expect(options.nth(1).getByRole('radio')).toBeChecked();
  await expect(flag).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Alt+p');
  await expect(chart).toHaveAccessibleName(/bar graph/);
  await expect(flag).toHaveAttribute('aria-pressed', 'true');
});
