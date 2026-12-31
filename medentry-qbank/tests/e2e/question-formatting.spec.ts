import { expect, test, type Locator } from '@playwright/test';
import type { Attempt, PublicQuestion } from '../../src/types.js';

const api = 'http://127.0.0.1:4173/api';

// Change only display fields on the isolated fixture responses. Keep question,
// option and statement IDs intact so the real save and review paths are exercised.
function formatFixture(question: PublicQuestion) {
  question.stimulus = 'A **weekly** fee is $4,000 &amp; a daily fee is $25.\nDay 2 &lt; Day 3.';
  question.prompt = 'Which <u>amount</u> is **correct**?';
  if (question.options) question.options[0].text = 'A _smaller_ fee of $25.';
  if (question.statements) question.statements[0].text = 'The fee is _smaller_ today.';
  if (question.section === 'QR') question.table = {
    caption: 'Values in **metres**', columns: ['Distance', 'Area (m<sup>2</sup>)'],
    rows: [['$x$', String.raw`\(\frac{3}{4}\)`]],
  };
}

async function checkCopy(stimulus: Locator, prompt: Locator) {
  await expect(stimulus.locator(':scope > p')).toHaveText([
    'A weekly fee is $4,000 & a daily fee is $25.', 'Day 2 < Day 3.',
  ]);
  await expect(stimulus.locator('p strong')).toHaveCSS('font-weight', '700');
  await expect(prompt).toHaveText('Which amount is correct?');
  await expect(prompt.locator('u')).toHaveCSS('text-decoration-line', 'underline');
  await expect(prompt.locator('strong')).toHaveCSS('font-weight', '700');
}

for (const section of ['VR', 'DM', 'QR', 'SJT'] as const) {
  test(`formatted ${section} questions retain answer identities and typesetting through review`, async ({ page, request }) => {
    expect((await request.post(api + '/test/reset')).ok()).toBeTruthy();
    const data = section === 'QR' || section === 'SJT'
      ? { activityType: 'subtest', definitionId: 'phase1-' + section.toLowerCase() + '-mock' }
      : { activityType: 'practice', section, questionCount: section === 'DM' ? 5 : 4, mode: 'untimed' };
    const created = await request.post(api + '/attempts', { data });
    expect(created.ok()).toBeTruthy();
    const attempt = await created.json() as Attempt;
    const id = attempt.id;
    const first = attempt.questionIds[section][0];
    const original = attempt.questions.find(q => q.id === first)!;
    await page.route('**/api/attempts/' + id, async route => {
      const response = await route.fetch();
      if (!response.ok()) return route.fulfill({ response });
      const body = await response.json() as Attempt;
      const active = body.questions.find(q => q.id === first);
      if (active) formatFixture(active);
      const reviewed = body.review?.find(q => q.id === first);
      if (reviewed) {
        formatFixture(reviewed);
        reviewed.explanation = String.raw`<p>Check <b>both</b> fees.</p><p>\(\sqrt{9}=3\) &le; 4</p>`;
        if (reviewed.statements) reviewed.statementExplanations = {
          [reviewed.statements[0].id]: 'The <i>daily</i> rate is **lower**.',
        };
      }
      await route.fulfill({ response, json: body });
    });
    await page.goto('/attempt/' + id);
    await checkCopy(page.locator('.stimulus-pane, .question-stem'), page.locator('.answer-pane > h2'));
    if (section === 'QR') {
      await expect(page.locator('.question-table caption strong')).toHaveText('metres');
      await expect(page.locator('.question-table th sup')).toHaveText('2');
      await expect(page.locator('.question-table td mfrac')).toHaveCount(1);
    }
    const saved = page.waitForResponse(response => response.url().endsWith('/api/attempts/' + id)
      && response.request().method() === 'PATCH' && response.request().postDataJSON()?.response?.questionId === first);
    if (section === 'DM') {
      await expect(page.locator('.statement-copy em')).toHaveText('smaller');
      await page.locator('.yesno-target').first().press('y');
    } else {
      const option = page.locator('.option-row').first();
      await option.locator('em').click();
      await expect(option.getByRole('radio')).toBeChecked();
    }
    expect((await saved).ok()).toBeTruthy();
    const submission = await request.post(api + '/attempts/' + id + '/submit');
    expect(submission.ok()).toBeTruthy();
    const submitted = await submission.json() as Attempt;
    expect(submitted.responses[first]).toEqual(section === 'DM'
      ? { [original.statements![0].id]: 'Yes' } : original.options![0].id);
    await page.goto('/review/' + id + '/1');
    const answer = page.locator('.review-answer');
    const stimulus = page.locator('.review-stimulus');
    await checkCopy(stimulus, (section === 'DM' ? stimulus : answer).locator(':scope > h2'));
    await expect(answer).toHaveCSS('font-size', '16px');
    await expect(answer).toHaveCSS('line-height', '20px');
    if (section === 'DM') {
      await expect(page.locator('.review-statement > strong em')).toHaveText('smaller');
      await expect(page.locator('.review-statement > p em')).toHaveText('daily');
    } else {
      const choice = answer.locator('.review-option.chosen .review-option-copy > span');
      await expect(choice).toHaveCSS('font-size', '16px');
      await expect(choice).toHaveCSS('line-height', '20px');
      await expect(choice).toHaveCSS('color', 'rgb(75, 85, 99)');
      await expect(choice.locator('em')).toHaveCSS('font-style', 'italic');
      await expect(choice.locator('em')).toHaveCSS('display', 'inline');
    }
    const explanation = answer.locator('.explanation-block');
    const heading = explanation.getByRole('heading', { name: 'Explain Answer' });
    await expect(heading).toHaveCSS('font-size', '16px');
    await expect(heading).toHaveCSS('line-height', '24px');
    await expect(heading).toHaveCSS('font-weight', '600');
    await expect(explanation.locator('h3 + p strong')).toHaveText('both');
    await expect(explanation.locator('h3 + p + p msqrt')).toHaveCount(1);
    await expect(explanation).toContainText('≤ 4');
    await page.getByRole('button', { name: 'Hide Answers' }).click();
    await expect(explanation).toHaveCount(0);
    await page.getByRole('button', { name: 'Show Answers' }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(explanation.locator('msqrt')).toHaveCount(1);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
  });
}
