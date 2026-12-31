import { expect, test } from '@playwright/test';
import { activePracticeQuestion } from '../../src/practiceBank.js';

test('a damaged practice answer blocks grading until that question is repaired', async ({ page }) => {
  const key = 'medentry-qbank-phase1-attempts';
  await page.goto('/medentry-qbank-phase-1/ucat/qbank/practice/subtest');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
  await button('All Verbal Reasoning Question Types').click();
  await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
  await page.getByRole('spinbutton').fill('1');
  await button('START PRACTICE').click();
  await expect(page.locator('.exam-status')).toContainText('1 of 4');
  await page.evaluate(storage => {
    const attempts = JSON.parse(localStorage.getItem(storage)!);
    const active = attempts[0];
    active.responses[active.questionIds.VR[1]] = 'missing-option';
    localStorage.setItem(storage, JSON.stringify(attempts));
  }, key);
  await page.reload();
  const finish = async () => {
    await page.getByRole('button', { name: /Navigator/i }).click();
    await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 4', exact: true }).click();
    await page.getByRole('button', { name: /Next/i }).click();
    await button('End Review').click();
    await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
  };
  await finish();
  const warning = page.getByText(/Check the saved answer for question 2 before submitting/);
  await expect(warning).toBeVisible();
  await button('No').click();
  await button('Question 1').click();
  await page.locator('.option-row').first().click();
  await expect(warning).toBeVisible();
  await page.getByRole('button', { name: /Next/i }).click();
  await expect(page.locator('.answer-pane [role="alert"]')).toContainText('saved answer is invalid');
  await page.locator('.option-row').last().click();
  await expect(warning).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.option-row').last().getByRole('radio')).toBeChecked();
  await finish();
  await expect(page.locator('.timing-chart a')).toHaveCount(4);
  expect(await page.evaluate(storage => {
    const [attempt] = JSON.parse(localStorage.getItem(storage)!);
    return [attempt.status, attempt.score.unanswered, Object.keys(attempt.responses).length];
  }, key)).toEqual(['submitted', 2, 2]);
});

for (const [name, count] of [['Verbal Reasoning', 44], ['Decision Making', 35], ['Quantitative Reasoning', 36], ['Situational Judgement', 35]] as const) {
  test(name + ' limits untimed selection to one subtest even when the pool is larger', async ({ page }) => {
    await page.goto('/medentry-qbank-phase-1/ucat/qbank/practice/subtest');
    await page.getByRole('button', { name: new RegExp(name) }).click();
    await page.getByRole('button', { name: 'All ' + name + ' Question Types' }).click();
    await page.getByRole('tab', { name: 'UNTIMED', exact: true }).click();
    const field = page.getByRole('spinbutton');
    const start = page.getByRole('button', { name: 'START PRACTICE' });
    const size = name === 'Decision Making' ? 1 : name === 'Situational Judgement' ? 5 : 4;
    const maximum = count / size;
    await expect(field).toHaveAttribute('max', String(maximum));
    await field.fill(String(maximum + 1));
    await expect(field).toHaveValue(String(maximum + 1));
    await expect(page.getByRole('status')).toContainText('Max questions limit is ' + count);
    await expect(start).toBeDisabled();
    if (size > 1) await expect(page.getByText((count + size) + ' Questions', { exact: true })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await field.fill(String(maximum));
    await expect(start).toBeEnabled();
    await start.click();
    await expect(page.locator('.exam-status')).toContainText('1 of ' + count);
    await page.reload();
    await expect(page.locator('.exam-status')).toContainText('1 of ' + count);
  });

  test(name + ' supports the full timed set through its last question and Review', async ({ page }) => {
    const base = '/medentry-qbank-phase-1';
    await page.goto(base + '/ucat/qbank/practice/subtest');
    await page.getByRole('button', { name: new RegExp(name) }).click();
    await page.getByRole('button', { name: 'All ' + name + ' Question Types' }).click();
    await page.getByRole('button', { name: new RegExp('— ' + count + ' Questions$') }).click();
    await page.getByRole('button', { name: 'START PRACTICE' }).click();
    if (name === 'Quantitative Reasoning') {
      const choices = page.locator('.option-row');
      const id = await choices.first().getByRole('radio').getAttribute('name');
      const question = activePracticeQuestion(id!);
      const wrong = question!.options!.findIndex(option => option.id !== question!.correct);
      expect(wrong).toBeGreaterThanOrEqual(0);
      await choices.nth(wrong).click();
      await expect(choices.nth(wrong).getByRole('radio')).toBeChecked();
    }
    await page.getByRole('button', { name: /Navigator/i }).click();
    await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question ' + count, exact: true }).click();
    await page.getByRole('button', { name: /Next/i }).click();
    await page.getByRole('button', { name: 'End Review' }).click();
    await page.getByRole('dialog', { name: 'End Review' }).getByRole('button', { name: 'Yes', exact: true }).click();
    const marks = page.locator('.timing-chart a');
    await expect(marks).toHaveCount(count);
    await marks.last().click();
    await expect(page.locator('.review-questionbar strong')).toHaveText('Question ' + count);
    await page.reload();
    await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText(String(count));
    if (name === 'Quantitative Reasoning') {
      await expect(page.locator('table').first()).toBeVisible();
      const reason = page.getByLabel('Why do you think you made a mistake?');
      await expect(reason.getByRole('option', { name: 'Incorrect calculation performed' })).toHaveCount(1);
      await page.getByRole('button', { name: 'Filters (0)' }).click();
      const incorrect = page.getByRole('listbox', { name: 'Filters' }).getByRole('option', { name: /Incorrect/ });
      await expect(incorrect.locator('small')).toHaveText('1');
      await incorrect.click();
      await expect(page.locator('.review-questionbar strong')).toHaveText('Question 1');
      await expect(page.locator('.incorrect-feedback')).toBeVisible();
      await reason.selectOption('Incorrect calculation performed');
      await page.reload();
      await expect(reason).toHaveValue('Incorrect calculation performed');
    }
  });
}
