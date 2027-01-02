import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import type { Attempt } from '../../src/types.js';

test.describe.configure({ mode: 'default' });

test.beforeEach(async ({ request }) => {
  const response = await request.post('http://127.0.0.1:4173/api/test/reset');
  expect(response.ok()).toBeTruthy();
});

test('DM unanswered renderers use the retained 1800 by 1100 canvas and statement geometry', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 1800, height: 1100 });
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'DM', categories: [], questionCount: 5, mode: 'timed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };

  try {
    await page.goto(`/attempt/${attempt.id}`);
    await expect(page.locator('.statement-row')).toHaveCount(5);
    await expectExamChrome(page);
    await expect(page.locator('.question-layout')).toHaveClass(/question-dm/);
    await expect(page.locator('.question-layout')).not.toHaveClass(/split/);
    await expect(page.locator('.question-divider')).toHaveCount(0);
    await expect(page.getByText('All red tokens are wooden.')).toBeVisible();
    const bank = page.getByRole('group', { name: 'Answer bank' });
    await expect(bank.getByRole('button')).toHaveText(['Yes', 'No']);
    await expect(page.locator('.yesno-target')).toHaveText(['', '', '', '', '']);
    await expect(page.locator('.yesno-target').first()).toHaveAccessibleName('No red token is transparent.');
    await expect(page.getByRole('radio')).toHaveCount(0);

    const geometry = await page.evaluate(() => {
      const box = (selector: string) => {
        const bounds = document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
        return { x: Math.round(bounds.x), y: Math.round(bounds.y), width: Math.round(bounds.width), height: Math.round(bounds.height) };
      };
      const rows = Array.from(document.querySelectorAll<HTMLElement>('.statement-row')).map((row) => {
        const bounds = row.getBoundingClientRect();
        return { x: Math.round(bounds.x), y: Math.round(bounds.y), width: Math.round(bounds.width), height: Math.round(bounds.height) };
      });
      const copyStyle = getComputedStyle(document.querySelector<HTMLElement>('.statement-copy')!);
      const targetStyle = getComputedStyle(document.querySelector<HTMLElement>('.yesno-target')!);
      return {
        answer: box('.answer-pane'),
        firstCopy: box('.statement-copy'),
        firstTarget: box('.yesno-target'),
        bank: box('.yesno-bank'),
        yes: box('.yesno-bank button:first-child'),
        no: box('.yesno-bank button:last-child'),
        bankFill: getComputedStyle(document.querySelector('.yesno-bank')!).backgroundColor,
        copyLineHeight: copyStyle.lineHeight,
        copyPaddingBlock: `${copyStyle.paddingTop} ${copyStyle.paddingBottom}`,
        targetFill: targetStyle.backgroundColor,
        rows,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });

    expect(geometry.answer).toEqual({ x: 0, y: 87, width: 1800, height: 978 });
    expect(geometry.firstCopy.x).toBe(20);
    expect(geometry.firstCopy.width).toBe(510);
    expect(geometry.firstCopy.height).toBe(45);
    expect(geometry.firstTarget.x).toBe(546);
    expect(geometry.firstTarget.width).toBe(82);
    expect(geometry.firstTarget.height).toBe(45);
    expect(geometry.copyLineHeight).toBe('22.5px');
    expect(geometry.copyPaddingBlock).toBe('10px 10px');
    expect(geometry.targetFill).toBe('rgb(186, 177, 177)');
    expect(geometry.bankFill).toBe('rgb(223, 223, 223)');
    expect(geometry.bank).toEqual({ x: 650, y: geometry.firstTarget.y + 46, width: 102, height: 136 });
    expect(geometry.yes).toEqual({ x: 661, y: geometry.bank.y + 11, width: 80, height: 50 });
    expect(geometry.no).toEqual({ x: 661, y: geometry.bank.y + 75, width: 80, height: 50 });
    expect(geometry.rows[1].y - geometry.rows[0].y).toBe(61);
    expect(geometry.overflow).toBeLessThanOrEqual(1);
    await captureVisualAudit(page, 'local-dm-five-statement-1800.png');
    const next = page.getByRole('button', { name: /Next/i });
    await expect(next).toBeVisible();

    await testInfo.attach('dm-five-statement-unanswered', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    await next.click();
    await expect(page.locator('.option-row')).toHaveCount(4);
    await expect(page.locator('.question-layout')).not.toHaveClass(/split/);
    const single = await page.locator('.answer-pane').boundingBox();
    expect(single && { x: Math.round(single.x), width: Math.round(single.width) }).toEqual({ x: 0, width: 1800 });
    await expect(page.locator('.option-row').first()).toHaveCSS('min-height', '43px');
    const optionGeometry = await page.locator('.option-row').first().evaluate((row) => {
      const bounds = (element: Element) => {
        const box = element.getBoundingClientRect();
        return { x: Math.round(box.x), width: Math.round(box.width) };
      };
      return {
        row: bounds(row),
        input: bounds(row.querySelector('input')!),
        letter: bounds(row.querySelector('.option-letter')!),
        copyX: bounds(row.querySelector('.option-letter + span')!).x,
      };
    });
    expect(optionGeometry).toEqual({
      row: { x: 20, width: 1760 },
      input: { x: 20, width: 17 },
      letter: { x: 43, width: 44 },
      copyX: 88,
    });
    await captureVisualAudit(page, 'local-dm-single-choice-1800.png');
    for (const [width, height] of [[1440, 900], [390, 844], [1800, 1100]]) {
      await page.setViewportSize({ width, height });
      const compact = width === 390;
      const prompt = page.locator('.answer-pane > h2');
      const letter = page.locator('.option-letter').first();
      const copy = page.locator('.option-letter + span').first();
      await expect(prompt).toHaveCSS('margin-bottom', '16px');
      await expect(prompt).toHaveCSS('white-space', 'normal');
      await expect(letter).toHaveCSS('line-height', compact ? '19.5px' : '27px');
      for (const text of [prompt, letter, copy]) {
        await expect(text).toHaveCSS('font-family', /^Arial/);
        await expect(text).toHaveCSS('font-size', compact ? '13px' : '18px');
        await expect(text).toHaveCSS('font-weight', '400');
        await expect(text).toHaveCSS('color', 'rgb(0, 0, 0)');
      }
      for (const text of [prompt, copy]) {
        await expect(text).toHaveCSS('line-height', compact ? '16.25px' : '22.5px');
      }
      expect(await prompt.boundingBox()).toMatchObject({ x: 20, y: compact ? 141 : 109 });
      expect(await letter.boundingBox()).toMatchObject({ x: 43, width: 44 });
      expect(await copy.boundingBox()).toMatchObject({ x: 88 });
    }
    await testInfo.attach('dm-single-choice-unanswered', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    const movedToFinal = await request.patch(`http://127.0.0.1:4173/api/attempts/${attempt.id}`, {
      data: { currentIndex: 4 },
    });
    expect(movedToFinal.ok()).toBeTruthy();
    await page.reload();
    await expect(page.getByText('5 of 5', { exact: true })).toBeVisible();
    const finalNext = page.locator('.terminal-next');
    await expect(finalNext).toBeVisible();
    await expect(finalNext).toHaveText(/Next/);
    await expect(finalNext.locator('[data-exam-icon="next"]')).toBeVisible();
    await finalNext.click();
    await expect(page.getByRole('heading', { name: 'Decision Making Review Prescore' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Instructions' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Decision Making \(5 Unseen\/Incomplete\)/ })).toHaveAttribute('aria-expanded', 'true');
    const prescoreFilters = page.getByRole('group', { name: 'Prescore question filter' });
    await expect(prescoreFilters).toBeVisible();
    await prescoreFilters.getByRole('button', { name: 'Review Flagged' }).click();
    await expect(page.getByRole('status')).toHaveText('No flagged questions.');
    await prescoreFilters.getByRole('button', { name: 'Review All' }).click();
    await expect(page.getByRole('button', { name: 'End Review' })).toBeVisible();
    for (const width of [1024, 768, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    }
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.getByRole('button', { name: 'Question 1', exact: true }).click();
    await expect(page.locator('.exam-status')).toContainText('1 of 5');
    await page.getByRole('button', { name: /Quit Question Bank/i }).click();
    const quitDialog = page.getByRole('dialog', { name: 'Quit QBank Attempt' });
    await expect(quitDialog).toContainText('If you quit this attempt without grading, it will be marked as "In Progress" on the QBank practice history page. These questions will not re-appear in future attempts.');
    await expect(quitDialog).toContainText('Are you sure you would like to quit?');
    await quitDialog.getByRole('button', { name: 'Continue attempt' }).click();
    await expect(quitDialog).toBeHidden();
  } finally {
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).ok()).toBeTruthy();
  }
});

test('DM formatting wraps as one statement and keeps its answer target aligned', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'DM', questionCount: 5, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as Attempt;
  const endpoint = root + '/' + attempt.id;
  try {
    const first = attempt.questions.find(q => q.id === attempt.questionIds.DM[0])!;
    first.statements![0].text = 'Every <strong>red</strong> square is <em>larger</em> than a <u>blue</u> one.';
    await page.route('**' + new URL(endpoint).pathname, route => route.request().method() === 'GET'
      ? route.fulfill({ json: attempt }) : route.continue());
    await page.goto('/attempt/' + attempt.id);
    const row = page.locator('.statement-row').first();
    const statement = row.locator('.statement-copy');
    const response = row.getByRole('button');
    await expect(response).toHaveAccessibleName('Every red square is larger than a blue one.');
    await expect(statement.locator('strong')).toHaveCSS('font-weight', '700');
    await expect(statement.locator('em')).toHaveCSS('font-style', 'italic');
    await expect(statement.locator('u')).toHaveCSS('text-decoration-line', 'underline');
    for (const width of [1800, 390, 320, 1800]) {
      await page.setViewportSize({ width, height: 844 });
      const layout = await row.evaluate(element => {
        const copy = element.querySelector<HTMLElement>('.statement-copy')!;
        const target = element.querySelector('button')!.getBoundingClientRect();
        const box = copy.getBoundingClientRect();
        return { height: box.height, aligned: box.top === target.top && box.bottom === target.bottom,
          fits: copy.scrollWidth <= copy.clientWidth && copy.scrollHeight <= copy.clientHeight };
      });
      expect(layout.aligned && layout.fits).toBe(true);
      if (width === 1800) expect(layout.height).toBe(45);
      else expect(layout.height).toBeGreaterThan(45);
    }
    await response.press('y');
    await expect(response).toHaveText('Yes');
  } finally {
    expect((await request.delete(endpoint)).ok()).toBeTruthy();
  }
});

test('DM response correction remains functional and narrow resizing contains content', async ({ page, request }) => {
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'DM', categories: [], questionCount: 5, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };

  try {
    await page.setViewportSize({ width: 1800, height: 1100 });
    await page.goto(`/attempt/${attempt.id}`);
    const bank = page.locator('.yesno-bank');
    const targets = page.locator('.yesno-target');
    const yes = bank.getByText('Yes', { exact: true });
    const no = bank.getByText('No', { exact: true });
    await yes.dragTo(targets.first());
    await expect(targets.first()).toHaveText('Yes');
    await no.dragTo(targets.first());
    await expect(targets.first()).toHaveText('No');
    await targets.nth(1).click();
    await yes.click();
    await expect(targets.nth(1)).toHaveText('Yes');
    await page.getByRole('button', { name: /Navigator/i }).click();
    const navigator = page.getByRole('dialog', { name: 'Navigator' });
    await expect(navigator.locator('tbody tr').first()).toContainText('Incomplete');
    await navigator.getByRole('button', { name: 'Close' }).click();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    await expect(page.locator('.statement-row').first()).toBeVisible();
    await page.reload();
    await expect(targets).toHaveText(['No', 'Yes', '', '', '']);
    await no.click();
    await expect(no).toHaveAttribute('aria-pressed', 'true');
    await targets.last().click();
    await expect(targets.last()).toHaveText('No');
    await expect(no).toHaveAttribute('aria-pressed', 'false');
  } finally {
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).ok()).toBeTruthy();
  }
});

test('DM Escape outside Conclusions cancels either pending selection without overwriting a saved row', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const started = await request.post(root, {
    data: { activityType: 'practice', section: 'DM', questionCount: 5, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const { id, questionIds, questions } = await started.json() as Attempt;
  const url = root + '/' + id;
  const first = questionIds.DM[0];
  const statements = questions.find(q => q.id === first)!.statements!;
  const saved = async () => {
    const attempt = await (await request.get(url)).json() as Attempt;
    const values = attempt.responses[first] as Record<string, string> | undefined;
    return statements.map(s => values?.[s.id] ?? '');
  };
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/attempt/' + id);
    const targets = page.locator('.yesno-target');
    const no = page.getByRole('group', { name: 'Answer bank' }).getByRole('button', { name: 'No', exact: true });
    const trigger = page.getByRole('button', { name: 'Navigator', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Navigator' });
    const status = dialog.locator('tbody tr').first().getByRole('cell').nth(1);
    const partial = ['No', 'Yes', 'No', 'Yes', ''];
    for (const [i, key] of ['n', 'y', 'ArrowDown', 'ArrowUp'].entries()) await targets.nth(i).press(key);
    await expect.poll(saved).toEqual(partial);

    await page.setViewportSize({ width: 568, height: 320 });
    await no.press('Space');
    await expect(no).toHaveAttribute('aria-pressed', 'true');
    await trigger.click();
    await expect(status).toHaveText('Incomplete');
    await dialog.getByRole('button', { name: 'Close' }).click();
    await expect(trigger).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(no).toHaveAttribute('aria-pressed', 'false');
    await targets.nth(1).click();
    await expect(targets.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(targets).toHaveText(partial);

    // The opposite order must also cancel when Escape closes Navigator.
    await trigger.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(targets.nth(1)).toHaveAttribute('aria-pressed', 'false');
    await no.press('Space');
    await expect(no).toHaveAttribute('aria-pressed', 'true');
    await expect(targets).toHaveText(partial);
    await targets.last().click();
    const complete = ['No', 'Yes', 'No', 'Yes', 'No'];
    await expect.poll(saved).toEqual(complete);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await expect(targets).toHaveText(complete);
    await trigger.click();
    await expect(status).toHaveText('Complete');
  } finally {
    await request.delete(url);
  }
});

test('DM cancels a touch correction without overwriting the answer on release', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const started = await request.post(root, {
    data: { activityType: 'practice', section: 'DM', questionCount: 5, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const { id } = await started.json() as Attempt;
  try {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/attempt/${id}`);
    const box = page.locator('.yesno-target').first();
    const yes = page.locator('.yesno-bank').getByText('Yes', { exact: true });
    await box.press('n');
    await expect(box).toHaveText('No');
    const r = (await box.boundingBox())!;
    const touch = { pointerId: 7, pointerType: 'touch', isPrimary: true, buttons: 1 };
    const over = { ...touch, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
    const timing = page.getByRole('button', { name: 'Question timing', exact: true });
    for (const cancel of ['Escape', 'Escape outside', 'pointercancel', 'lostpointercapture']) {
      await box.click();
      await expect(box).toHaveAttribute('aria-pressed', 'true');
      if (cancel === 'Escape outside') await timing.focus();
      await yes.dispatchEvent('pointerdown', touch);
      await yes.dispatchEvent('pointermove', over);
      await expect(box).toHaveAttribute('data-over', 'true');
      if (cancel.startsWith('Escape')) await page.keyboard.press('Escape');
      else await yes.evaluate((el, type) => el.dispatchEvent(new PointerEvent(type, {
        bubbles: true, pointerType: 'touch', pointerId: 7, isPrimary: true,
      })), cancel);
      if (cancel === 'Escape outside') await expect(timing).toBeFocused();
      await expect(box).toHaveAttribute('aria-pressed', 'false');
      await expect(box).not.toHaveAttribute('data-over', 'true');
      await yes.dispatchEvent('pointerup', { ...over, buttons: 0 });
      await yes.dispatchEvent('click', { detail: 1 });
      await expect(box).toHaveText('No');
      await expect(yes).toHaveAttribute('aria-pressed', 'false');
    }
    await yes.dispatchEvent('pointerdown', touch);
    await yes.dispatchEvent('pointerup', { ...over, buttons: 0 });
    await expect(box).toHaveText('Yes');
    await box.press('n');
    await expect(box).toHaveText('No');
  } finally {
    expect((await request.delete(`${root}/${id}`)).ok()).toBeTruthy();
  }
});

for (const section of ['VR', 'DM'] as const) {
  test(`active ${section} rejects damaged response maps and supports a clean answer correction`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api/attempts';
    const started = await request.post(root, {
      data: { activityType: 'practice', section, questionCount: section === 'VR' ? 4 : 5, mode: 'untimed' },
    });
    expect(started.ok()).toBeTruthy();
    const attempt = await started.json() as Attempt;
    const url = root + '/' + attempt.id;
    // The browser uses the Vite proxy. Direct fixture requests use the API port.
    const endpoint = new URL(url).pathname;
    const question = attempt.questions.find(item => item.id === attempt.questionIds[section][0])!;
    const ids = (question.statements ?? []).map(item => item.id);
    const retained = Object.fromEntries(ids.map(id => [id, 'Yes']));
    const invalid = section === 'VR' ? 'missing-option' : { ...retained, [ids[0]]: 'broken', obsolete: 'No' };
    let responses: unknown = null;
    try {
      await page.route('**' + endpoint, route => route.request().method() === 'GET'
        ? route.fulfill({ json: { ...attempt, responses } }) : route.continue());
      await page.goto('/attempt/' + attempt.id);
      await expect(page.getByRole('alert')).toContainText('saved answers could not be read');
      responses = { [question.id]: null };
      await page.getByRole('button', { name: 'TRY AGAIN' }).click();
      await expect(page.locator('.answer-pane [role="alert"]')).toContainText('saved answer is invalid');
      const selected = section === 'VR' ? page.getByRole('radio', { checked: true }) : page.locator('.yesno-target:not(:empty)');
      await expect(selected).toHaveCount(0);
      responses = { [question.id]: invalid };
      await page.reload();
      await expect(selected).toHaveCount(section === 'VR' ? 0 : ids.length - 1);
      await page.getByRole('button', { name: 'Navigator', exact: true }).click();
      const status = page.locator('.question-status-table tbody tr').first().locator('td').nth(1);
      await expect(status).toHaveText('Incomplete');
      await page.getByRole('button', { name: 'Question 1', exact: true }).click();
      await page.unroute('**' + endpoint);
      const saved = page.waitForResponse(r => new URL(r.url()).pathname === endpoint && r.request().method() === 'PATCH'
        && Boolean(r.request().postDataJSON().response));
      if (section === 'VR') await page.locator('.option-row').last().click();
      else await page.locator('.yesno-target').first().press('n');
      expect((await saved).ok()).toBeTruthy();
      const expected = section === 'VR' ? question.options!.at(-1)!.id : { ...retained, [ids[0]]: 'No' };
      expect((await (await request.get(url)).json()).responses[question.id]).toEqual(expected);
      await page.reload();
      await expect(selected).toHaveCount(section === 'VR' ? 1 : ids.length);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await page.getByRole('button', { name: 'Navigator', exact: true }).click();
      await expect(status).toHaveText('Complete');
    } finally {
      await page.unroute('**' + endpoint);
      await request.delete(url);
    }
  });
}

test('DM reconfirms a damaged complete answer and preserves consecutive edits on reload', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const started = await request.post(root, {
    data: { activityType: 'practice', section: 'DM', questionCount: 5, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as Attempt;
  const url = root + '/' + attempt.id;
  const endpoint = new URL(url).pathname;
  try {
    const question = attempt.questions.find(q => q.id === attempt.questionIds.DM[0])!;
    const statements = question.statements!;
    const initial = Object.fromEntries(statements.map(s => [s.id, 'Yes']));
    const responses = { [question.id]: { ...initial, obsolete: 'No' } };
    await page.route('**' + endpoint, route => route.request().method() === 'GET'
      ? route.fulfill({ json: { ...attempt, responses } }) : route.continue());
    await page.goto('/attempt/' + attempt.id);
    const alert = page.locator('.answer-pane [role="alert"]');
    await expect(alert).toBeVisible();
    await page.unroute('**' + endpoint);
    const groups = page.locator('.yesno-target');
    for (const [i, statement] of statements.entries()) await expect(groups.nth(i)).toHaveAccessibleName(statement.text);
    const persisted = async () => ((await (await request.get(url)).json()) as Attempt).responses[question.id];
    await groups.first().press('y');
    await expect(alert).toHaveCount(0);
    await expect.poll(persisted).toEqual(initial);
    // Do not wait for rendering or a previous PATCH between changes.
    await groups.evaluateAll(rows => {
      const pick = (row: number, key: string) => rows[row].dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      pick(0, 'n');
      pick(1, 'n');
      pick(0, 'y');
    });
    await expect.poll(persisted).toEqual({ ...initial, [statements[1].id]: 'No' });
    await page.reload();
    await expect(groups).toHaveText(['Yes', 'No', 'Yes', 'Yes', 'Yes']);
    await expect(alert).toHaveCount(0);
  } finally {
    await page.unroute('**' + endpoint);
    await request.delete(url);
  }
});

// Visibility alone does not catch the launcher sitting in front of the
// final answers. Check the real hit target before letting Playwright scroll.
async function expectAnswerReachable(control: Locator) {
  await expect(control).toBeFocused();
  await expect.poll(() => control.evaluate(input => {
    const label = input.closest('label') ?? input;
    const rect = label.getBoundingClientRect();
    const native = input.getBoundingClientRect();
    const container = document.querySelector('.exam-body')!;
    const body = container.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    return rect.left >= body.left && rect.right <= body.right
      && y > body.top && y < body.bottom
      && native.top >= rect.top && native.bottom <= rect.bottom
      && native.left >= rect.left && native.right <= rect.right
      && (innerWidth <= 768 || container.scrollTop === 0)
      && document.elementFromPoint(native.x + native.width / 2, native.y + native.height / 2) === input
      && [rect.left + 2, rect.left + rect.width / 2, rect.right - 2]
        .every(x => label.contains(document.elementFromPoint(x, y)));
  })).toBe(true);
}

test('compact DM corrections keep every keyboard choice and toolbar control reachable', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'DM', questionCount: 5, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json() as Attempt;
  try {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`/attempt/${id}`);
    const targets = page.locator('.yesno-target');
    const no = page.locator('.yesno-bank').getByText('No', { exact: true });
    await expect(targets).toHaveCount(5);
    for (const row of await targets.all()) {
      await no.click();
      await row.click();
    }
    await expect(targets).toHaveText(['No', 'No', 'No', 'No', 'No']);
    const timing = page.getByRole('button', { name: 'Question timing' });
    await expect(timing).toHaveCSS('width', '48px');
    await page.setViewportSize({ width: 568, height: 320 });
    await targets.first().click();
    for (let i = 0; i < 5; i++) {
      if (i) await page.keyboard.press('Tab');
      await expectAnswerReachable(targets.nth(i));
      await page.keyboard.press('ArrowUp');
      await expect(targets.nth(i)).toHaveText('Yes');
      await expectAnswerReachable(targets.nth(i));
      await page.keyboard.press('ArrowDown');
      await expect(targets.nth(i)).toHaveText('No');
      await expectAnswerReachable(targets.nth(i));
    }
    for (const [width, height] of [[390, 844], [320, 320], [568, 320], [768, 320], [769, 320], [1280, 720], [1024, 320], [568, 320]]) {
      await page.setViewportSize({ width, height });
      await expectAnswerReachable(targets.last());
      await expect(targets).toHaveText(['No', 'No', 'No', 'No', 'No']);
      await expect.poll(() => page.locator('.yesno-bank button').evaluateAll(controls =>
        controls.length === 2 && controls.every(control => {
          const rect = control.getBoundingClientRect();
          return rect.width >= 44 && rect.height >= 44 && rect.right <= innerWidth
            && document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === control;
        }))).toBe(true);
      if (width > 768 && height === 320) {
        await expect(page.locator('.exam-body')).toHaveCSS('overflow-y', 'clip');
        await targets.first().click();
        for (let i = 0; i < 5; i++) {
          if (i) await page.keyboard.press('Tab');
          await expectAnswerReachable(targets.nth(i));
          await expect(targets.nth(i)).toHaveText('No');
        }
        await expect.poll(() => page.locator('.answer-pane').evaluate(e => e.scrollTop)).toBeGreaterThan(0);
      }
      for (const name of ['Open calculator', 'Flag for review', 'Question timing']) {
        const button = page.getByRole('button', { name, exact: true });
        await expect(button).toBeEnabled();
        await expect.poll(() => button.evaluate(el => {
          const r = el.getBoundingClientRect();
          return [r.left + 2, r.left + r.width / 2, r.right - 2]
            .every(x => el.contains(document.elementFromPoint(x, r.top + r.height / 2)));
        })).toBe(true);
      }
    }
    await targets.last().press('y');
    await expect(targets.last()).toHaveText('Yes');
    await timing.click();
    await page.getByRole('button', { name: 'TIMING TRAINER' }).click();
    await expect(page.locator('.pace-track strong')).toHaveText('Q1');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'Close question tools' }).click();
    await expect(timing).toBeFocused();
    await page.getByRole('button', { name: 'Navigator', exact: true }).click();
    const navigator = page.getByRole('dialog', { name: 'Navigator' });
    await expect(navigator.locator('tbody tr').first()).toContainText('Complete');
    await navigator.getByRole('button', { name: 'Close' }).click();
    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.locator('.option-row')).toHaveCount(4);
    await expect.poll(() => page.locator('.exam-body').evaluate(e => e.scrollTop)).toBe(0);
    await page.getByRole('button', { name: 'Previous', exact: true }).click();
    await expect(targets.last()).toHaveText('Yes');
    await expect(targets.first()).toHaveText('No');
    await expect.poll(async () => {
      const saved = await (await request.get(`${root}/${id}`)).json() as Attempt;
      return { index: saved.currentIndex, values: saved.questions[0].statements!.map(s =>
        (saved.responses[saved.questionIds.DM[0]] as Record<string, string>)?.[s.id]) };
    }).toEqual({ index: 0, values: ['No', 'No', 'No', 'No', 'Yes'] });
    await page.reload();
    await expect(targets).toHaveText(['No', 'No', 'No', 'No', 'Yes']);
  } finally {
    expect((await request.delete(`${root}/${id}`)).ok()).toBeTruthy();
  }
});

for (const section of ['VR', 'DM', 'QR', 'SJT']) {
  test(`compact ${section} single-choice keyboard and pointer targets survive live reflow`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api/attempts';
    const created = await request.post(root, {
      data: { activityType: 'practice', section, questionCount: section === 'DM' || section === 'SJT' ? 5 : 4, mode: 'untimed' },
    });
    expect(created.ok()).toBeTruthy();
    const { id } = await created.json() as Attempt;
    try {
      await page.setViewportSize({ width: 568, height: 320 });
      await page.goto(`/attempt/${id}`);
      if (section === 'DM') await page.getByRole('button', { name: 'Next', exact: true }).click();
      const answers = page.locator('.option-row input');
      await answers.first().click();
      await page.keyboard.press('ArrowUp');
      await expect(answers.last()).toBeChecked();
      for (const [width, height] of [[568, 320], [769, 320], [320, 568], [768, 320], [1280, 720], [1024, 320]]) {
        await page.setViewportSize({ width, height });
        await expect(answers.last()).toBeChecked();
        await expectAnswerReachable(answers.last());
        await page.keyboard.press('ArrowDown');
        await expect(answers.first()).toBeChecked();
        await expectAnswerReachable(answers.first());
        await page.keyboard.press('ArrowUp');
        await expect(answers.last()).toBeChecked();
        await expectAnswerReachable(answers.last());
      }
    } finally {
      expect((await request.delete(`${root}/${id}`)).ok()).toBeTruthy();
    }
  });
}

test('SJT resets stale scroll across layout changes, Navigator and Prescore jumps', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'SJT', questionCount: 5, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json() as Attempt;
  const size = (width: number) => page.setViewportSize({ width, height: 320 });
  const next = page.getByRole('button', { name: 'Next', exact: true });
  const divider = page.getByRole('separator');
  const answers = page.locator('.answer-pane');
  const last = answers.getByRole('radio').last();
  const navigator = page.getByRole('button', { name: 'Navigator', exact: true });
  const expectTop = async (position: number) => {
    await expect(page.locator('.exam-status')).toContainText(`${position} of 5`);
    // Check the viewport before an action can scroll the prompt into view.
    await expect.poll(() => answers.evaluate(pane => {
      const layout = pane.parentElement!;
      const body = layout.parentElement!;
      const prompt = pane.querySelector('h2')!.getBoundingClientRect();
      const bounds = body.getBoundingClientRect();
      return !body.scrollTop && !layout.scrollTop && !pane.scrollTop
        && prompt.top >= bounds.top && prompt.top < bounds.bottom;
    })).toBe(true);
  };
  try {
    await size(769);
    await page.goto(`/attempt/${id}`);
    await next.click();
    await divider.press('End');
    await expect(divider).toHaveAttribute('aria-valuenow', '75');
    await page.keyboard.press('Tab');
    await expect(answers.getByRole('radio').first()).toBeFocused();
    await page.keyboard.press('Space');
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
    await expect(last).toBeChecked();
    await expectAnswerReachable(last);
    await expect.poll(() => answers.evaluate(pane => pane.scrollTop)).toBeGreaterThan(0);
    await size(568);
    await expectAnswerReachable(last);
    await next.click();
    await expectTop(3);
    await size(769);
    await expectTop(3);
    await expect(divider).toHaveAttribute('aria-valuenow', '75');

    // Neither resizing within the same layout nor cancelling an overlay
    // should discard a deliberate scroll on the current question.
    await answers.evaluate(pane => { pane.scrollTop = 80; });
    await size(772);
    await navigator.click();
    await expect(page.getByRole('dialog', { name: 'Navigator' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(navigator).toBeFocused();
    await expect.poll(() => answers.evaluate(pane => pane.scrollTop)).toBeGreaterThan(0);

    await size(568);
    const layout = page.locator('.question-layout');
    await layout.evaluate(pane => { pane.scrollTop = 80; });
    await expect.poll(() => layout.evaluate(pane => pane.scrollTop)).toBeGreaterThan(0);
    await size(769);
    await page.getByRole('button', { name: 'Previous', exact: true }).click();
    await expectTop(2);
    await size(568);
    await expectTop(2);
    await expect(last).toBeChecked();
    await size(769);
    await last.focus();
    await expectAnswerReachable(last);
    await size(568);
    await expectAnswerReachable(last);
    await navigator.click();
    await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 5' }).click();
    await size(769);
    await expectTop(5);
    await next.click();
    await expect(page.getByRole('heading', { name: /Review Prescore/ })).toBeVisible();
    await size(568);
    await page.getByRole('button', { name: 'Question 2', exact: true }).click();
    await expectTop(2);
    await size(769);
    await expectTop(2);
    await expect(last).toBeChecked();
  } finally {
    expect((await request.delete(`${root}/${id}`)).ok()).toBeTruthy();
  }
});

test('ordinary Practice quit confirmation preserves the in-progress attempt', async ({ page, request }) => {
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };
  let releaseResponseSave!: () => void;
  const responseSaveGate = new Promise<void>((resolve) => { releaseResponseSave = resolve; });
  let markResponseStarted!: () => void;
  const responseStarted = new Promise<void>((resolve) => { markResponseStarted = resolve; });
  let savedResponse: Record<string, unknown> | undefined;

  try {
    await page.goto(`/attempt/${attempt.id}`);
    await page.getByRole('button', { name: /Quit Question Bank/i }).click();
    const dialog = page.getByRole('dialog', { name: 'Quit QBank Attempt' });
    await dialog.getByRole('button', { name: 'Continue attempt' }).click();
    await expect(page).toHaveURL(new RegExp(`/attempt/${attempt.id}$`));
    await expect(page.locator('.exam-status')).toContainText('1 of 4');

    await page.route(`**/api/attempts/${attempt.id}`, async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      const body = route.request().postDataJSON() as Record<string, unknown>;
      if (!body.response) return route.continue();
      savedResponse = body.response as Record<string, unknown>;
      markResponseStarted();
      await responseSaveGate;
      await route.fulfill({ response: await route.fetch() });
    });
    await page.locator('.option-row').first().click();
    await responseStarted;
    await page.getByRole('button', { name: /Quit Question Bank/i }).click();
    const quit = dialog.getByRole('button', { name: 'Quit', exact: true });
    await quit.click();
    await expect(quit).toBeDisabled();
    await expect(page).toHaveURL(new RegExp(`/attempt/${attempt.id}$`));
    releaseResponseSave();
    await expect(page).toHaveURL(/\/ucat\/qbank\/history$/);
    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
    const persisted = await request.get(`http://127.0.0.1:4173/api/attempts/${attempt.id}`);
    expect(persisted.ok()).toBeTruthy();
    const persistedAttempt = await persisted.json() as { responses: Record<string, unknown>; status: string; submittedAt: string | null };
    expect(persistedAttempt).toMatchObject({ status: 'active', submittedAt: null });
    expect(Object.values(persistedAttempt.responses)).toContain(savedResponse?.value);
  } finally {
    releaseResponseSave();
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).ok()).toBeTruthy();
  }
});

test('Practice cancellation keeps the first keyboard choice across delayed frames and rotation', async ({ page, request }) => {
  const url = 'http://127.0.0.1:4173/api/attempts';
  const started = await request.post(url, {
    data: { activityType: 'practice', section: 'QR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const { id } = await started.json() as Attempt;
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const cancel = async (trigger: Locator, back: string, width: number, height: number) => {
    // Place focus on the last action immediately after mounting, before a
    // delayed first paint could incorrectly put it back on Quit or Yes.
    const state = await trigger.evaluate((control: HTMLButtonElement) => new Promise<boolean[]>(resolve => {
      const observer = new MutationObserver(() => {
        const dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
        if (!dialog) return;
        observer.disconnect();
        const choices = dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
        const last = choices[choices.length - 1];
        const firstFocused = document.activeElement === choices[0];
        last.focus();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve([firstFocused, document.activeElement === last])));
      });
      observer.observe(document.body, { childList: true, subtree: true });
      control.focus();
      control.click();
    }));
    expect(state).toEqual([true, true]);
    await page.setViewportSize({ width, height });
    await expect(button(back)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(trigger).toBeFocused();
  };
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/attempt/' + id);
    await button('Flag for review').click();
    await cancel(button('Navigator'), 'Close', 568, 320);
    await cancel(button('Quit Question Bank'), 'Continue attempt', 390, 844);
    await expect(button('Flag for review')).toHaveAttribute('aria-pressed', 'true');
    await button('Navigator').click();
    await button('Question 4').click();
    await button('Next').click();
    await button('Review Flagged').click();
    await cancel(button('End Review'), 'No', 1280, 720);
    await expect(button('Review Flagged')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.prescore-main tbody tr')).toHaveCount(1);
    await button('Question 1').click();
    await expect(button('Flag for review')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.exam-status')).toContainText('1 of 4');
  } finally {
    expect((await request.delete(url + '/' + id)).ok()).toBeTruthy();
  }
});

test('Practice remembers unanswered visits through reload, Navigator jumps, Prescore cancellation and History Continue', async ({ page, request }) => {
  const url = 'http://127.0.0.1:4173/api/attempts';
  const started = await request.post(url, {
    data: { activityType: 'practice', section: 'QR', categories: [], questionCount: 4, mode: 'timed' },
  });
  expect(started.ok()).toBeTruthy();
  const { id, label } = await started.json() as Attempt;
  const navigator = page.getByRole('dialog', { name: 'Navigator' });
  const openNavigator = page.getByRole('button', { name: /Navigator/i });
  const statuses = page.getByRole('table', { name: 'Question status' }).locator('tbody td:nth-child(2)');
  const firstTwo = ['Incomplete', 'Incomplete', 'Unseen', 'Unseen'];
  const skippedThird = ['Incomplete', 'Incomplete', 'Unseen', 'Incomplete'];
  const positionSaved = (index: number) => page.waitForResponse(response =>
    response.url().endsWith(`/api/attempts/${id}`) && response.request().method() === 'PATCH'
    && response.request().postDataJSON().currentIndex === index);

  try {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`/attempt/${id}`);
    const secondSave = positionSaved(1);
    await page.getByRole('button', { name: /Next/i }).click();
    expect((await secondSave).ok()).toBeTruthy();
    await openNavigator.click();
    await expect(statuses).toHaveText(firstTwo);
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(statuses).toHaveText(firstTwo);
    await page.reload();
    await openNavigator.click();
    await expect(navigator.getByRole('button', { name: 'Question 2' })).toHaveAttribute('aria-current', 'page');
    await expect(statuses).toHaveText(firstTwo);

    const fourthSave = positionSaved(3);
    await navigator.getByRole('button', { name: 'Question 4' }).click();
    expect((await fourthSave).ok()).toBeTruthy();
    await page.reload();
    await expect(page.locator('.exam-status')).toContainText('4 of 4');
    await page.getByRole('button', { name: /Next/i }).click();
    await expect(page.getByRole('heading', { name: 'Quantitative Reasoning Review Prescore' })).toBeVisible();
    await expect(statuses).toHaveText(skippedThird);
    await page.getByRole('button', { name: 'End Review' }).click();
    const end = page.getByRole('dialog', { name: 'End Review' });
    await expect(end).toContainText('4 incomplete questions');
    await end.getByRole('button', { name: 'No', exact: true }).click();
    await expect(end).toBeHidden();
    await expect(statuses).toHaveText(skippedThird);

    await page.getByRole('button', { name: 'Question 2' }).click();
    await expect(page.locator('.exam-status')).toContainText('2 of 4');
    const quit = page.getByRole('button', { name: /Quit Question Bank/i });
    const dialog = page.getByRole('dialog', { name: 'Quit QBank Attempt' });
    await quit.click();
    await dialog.getByRole('button', { name: 'Continue attempt' }).click();
    await expect(dialog).toBeHidden();
    await openNavigator.click();
    await expect(statuses).toHaveText(skippedThird);
    await navigator.getByRole('button', { name: 'Close' }).click();
    await quit.click();
    await dialog.getByRole('button', { name: 'Quit', exact: true }).click();
    await expect(page).toHaveURL(/\/ucat\/qbank\/history$/);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByRole('article').filter({ hasText: label }).getByRole('button', { name: 'CONTINUE' }).click();
    await expect(page).toHaveURL(new RegExp(`/attempt/${id}$`));
    await expect(page.locator('.exam-status')).toContainText('2 of 4');
    await openNavigator.click();
    await expect(statuses).toHaveText(skippedThird);
    await expect(navigator).toContainText('4 Unseen/Incomplete');
  } finally {
    expect((await request.delete(`${url}/${id}`)).ok()).toBeTruthy();
  }
});

test('Practice uses the current question and only valid saved visits when loading older or malformed attempts', async ({ page, request }) => {
  const url = 'http://127.0.0.1:4173/api/attempts';
  const started = await request.post(url, {
    data: { activityType: 'practice', section: 'QR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as Attempt;
  let visitedIndexes: unknown;
  try {
    await page.route(`**/api/attempts/${attempt.id}`, route => route.request().method() === 'GET'
      ? route.fulfill({ json: { ...attempt, currentIndex: 2, visitedIndexes } })
      : route.continue());
    const statuses = page.getByRole('table', { name: 'Question status' }).locator('tbody td:nth-child(2)');
    const openNavigator = page.getByRole('button', { name: /Navigator/i });
    await page.goto(`/attempt/${attempt.id}`);
    await openNavigator.click();
    await expect(statuses).toHaveText(['Unseen', 'Unseen', 'Incomplete', 'Unseen']);
    visitedIndexes = [0, 0, '1', 1.5, -1, 4, null];
    await page.reload();
    await openNavigator.click();
    await expect(statuses).toHaveText(['Incomplete', 'Unseen', 'Incomplete', 'Unseen']);
    visitedIndexes = { 0: 1 };
    await page.reload();
    await openNavigator.click();
    await expect(statuses).toHaveText(['Unseen', 'Unseen', 'Incomplete', 'Unseen']);
  } finally {
    expect((await request.delete(`${url}/${attempt.id}`)).ok()).toBeTruthy();
  }
});

test('DM Prescore counts a partial answer until corrected and submits the five rows once', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'DM', questionCount: 1, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const { id, questionIds } = await created.json() as Attempt;
  const url = root + '/' + id;
  const rows = page.locator('.yesno-target');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const end = page.getByRole('dialog', { name: 'End Review' });
  let submissions = 0;
  page.on('request', req => {
    if (req.method() === 'POST' && new URL(req.url()).pathname === '/api/attempts/' + id + '/submit') submissions++;
  });
  await page.goto('/attempt/' + id);
  for (const [i, key] of ['y', 'n', 'n', 'n'].entries()) await rows.nth(i).press(key);
  await button('Next').click();
  await expect(page.locator('.prescore-section-toggle')).toContainText('1 Unseen/Incomplete');
  await button('Review Incomplete').click();
  await button('End Review').click();
  await expect(end).toContainText('1 incomplete question.');
  await end.getByRole('button', { name: 'No', exact: true }).click();
  await expect(button('Review Incomplete')).toHaveAttribute('aria-pressed', 'true');
  expect(submissions).toBe(0);
  await button('Question 1').click();
  await expect(rows).toHaveText(['Yes', 'No', 'No', 'No', '']);
  await rows.nth(1).press('y');
  await rows.last().press('y');
  await button('Next').click();
  await expect(page.locator('.prescore-section-toggle')).toContainText('0 Unseen/Incomplete');
  await button('Review Incomplete').click();
  await expect(page.locator('.prescore-empty')).toHaveText('No incomplete questions.');
  await button('End Review').click();
  await expect(end).toContainText('0 incomplete questions.');
  await end.getByRole('button', { name: 'Yes', exact: true }).evaluate((yes: HTMLButtonElement) => {
    yes.click();
    yes.click();
  });
  await expect(page).toHaveURL('/results/' + id);
  await expect(page.getByRole('heading', { name: 'Attempt Details' })).toBeVisible();
  expect(submissions).toBe(1);
  expect(await (await request.get(url)).json()).toMatchObject({
    status: 'submitted', score: { correct: 1, unanswered: 0 },
    responses: { [questionIds.DM[0]]: { s1: 'Yes', s2: 'Yes', s3: 'No', s4: 'No', s5: 'Yes' } },
  });
});

test('DM Prescore retries a late correction independently of the previous five-row question', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const started = await request.post(root, {
    data: { activityType: 'practice', section: 'DM', questionCount: 5, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as Attempt;
  const url = root + '/' + attempt.id;
  const [first, , , , last] = attempt.questionIds.DM;
  // Both synthetic questions use the same five row keys.
  const keys = attempt.questions.find(q => q.id === last)!.statements!.map(s => s.id);
  const targets = page.locator('.yesno-target');
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let corrections = 0;
  try {
    await page.route('**/api/attempts/' + attempt.id, async route => {
      if (route.request().method() === 'PATCH') {
        const response = route.request().postDataJSON().response;
        if (response?.questionId === first) await gate;
        if (response?.questionId === last && response.value[keys[4]] === 'No' && ++corrections === 1) {
          return route.fulfill({ status: 503, json: { error: 'Temporary correction failure' } });
        }
      }
      return route.continue();
    });
    await page.goto('/attempt/' + attempt.id);
    await targets.first().press('n');
    await page.keyboard.press('Alt+v');
    const navigator = page.getByRole('dialog', { name: 'Navigator' });
    await expect(navigator.locator('tbody tr').first()).toContainText('Incomplete');
    await navigator.getByRole('button', { name: 'Question 5', exact: true }).click();
    await expect(page.locator('.exam-status')).toContainText('5 of 5');
    await expect(targets).toHaveText(['', '', '', '', '']);
    for (let i = 0; i < 5; i++) await targets.nth(i).press('y');
    await page.keyboard.press('ArrowDown');
    await expect(targets.last()).toHaveText('No');
    await page.keyboard.press('Alt+n');
    await expect(page.locator('.prescore-main tbody tr').last()).toContainText('Complete');
    await page.setViewportSize({ width: 390, height: 844 });
    release();
    await expect(page.getByRole('alert')).toHaveText('Temporary correction failure');
    const retry = page.getByRole('button', { name: 'RETRY SAVE' });
    await expect(retry).toBeInViewport();
    await retry.press('Enter');
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(corrections).toBe(2);
    const saved = await (await request.get(url)).json() as Attempt;
    expect(saved.status).toBe('active');
    expect(saved.currentIndex).toBe(4);
    expect(saved.responses).toEqual({
      [first]: { [keys[0]]: 'No' },
      [last]: Object.fromEntries(keys.map((key, i) => [key, i === 4 ? 'No' : 'Yes'])),
    });
    await page.reload();
    await expect(targets).toHaveText(['Yes', 'Yes', 'Yes', 'Yes', 'No']);
    await page.keyboard.press('Alt+v');
    await expect(navigator.locator('tbody tr').last()).toContainText('Complete');
    await navigator.getByRole('button', { name: 'Question 1', exact: true }).click();
    await expect(targets).toHaveText(['No', '', '', '', '']);
  } finally {
    release();
    await page.unroute('**/api/attempts/' + attempt.id);
    await request.delete(url);
  }
});

test('Practice Prescore keeps submission failures visible and permits a safe retry', async ({ page, request }) => {
  // Attribute an obscured control to the exact step before the test-level
  // timeout can close the fixture and mask the failure during cleanup.
  page.setDefaultTimeout(8_000);
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };
  const failSubmit = async (route: Route) => route.fulfill({
    status: 503,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'Temporary submission failure' }),
  });

  try {
    await page.route(`**/api/attempts/${attempt.id}/submit`, failSubmit);
    await page.setViewportSize({ width: 320, height: 360 });
    await page.goto(`/attempt/${attempt.id}`);
    await page.getByRole('button', { name: /Navigator/i }).click();
    const lastRow = page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 4', exact: true });
    await lastRow.click();
    await expect(page.locator('.exam-status')).toContainText('4 of 4');
    await page.getByRole('button', { name: /Next/i }).click();
    const endButton = page.getByRole('button', { name: 'End Review', exact: true });
    await expect(endButton).toBeVisible();
    await expect.poll(() => endButton.evaluate(button => {
      const box = button.getBoundingClientRect();
      return [box.top + 2, box.top + box.height / 2, box.bottom - 2].every(y =>
        button.contains(document.elementFromPoint(box.left + box.width / 2, y)));
    })).toBe(true);
    await endButton.click();
    const endReview = page.getByRole('dialog', { name: 'End Review' });
    const yes = endReview.getByRole('button', { name: 'Yes', exact: true });
    const no = endReview.getByRole('button', { name: 'No', exact: true });
    await expect(yes).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(endReview.getByRole('alert')).toHaveText('Temporary submission failure');
    await expect(no).toBeFocused();
    await expect(endReview.getByRole('alert')).toBeInViewport();
    for (const size of [{ width: 320, height: 360 }, { width: 568, height: 320 }]) {
      await page.setViewportSize(size);
      await expect(yes).toBeInViewport({ ratio: 1 });
      await expect(no).toBeInViewport({ ratio: 1 });
      await expect.poll(() => endReview.locator('.modal').evaluate(dialog => {
        const bounds = dialog.getBoundingClientRect();
        return bounds.top >= 0 && bounds.bottom <= innerHeight && bounds.left >= 0 && bounds.right <= innerWidth;
      })).toBe(true);
    }

    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'End Review' })).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Verbal Reasoning Review Prescore' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveText('Temporary submission failure');
    await expect(page.getByRole('button', { name: 'RETRY SAVE' })).toHaveCount(0);

    await page.unroute(`**/api/attempts/${attempt.id}/submit`, failSubmit);
    await page.getByRole('button', { name: 'End Review' }).click();
    await endReview.getByRole('button', { name: 'Yes', exact: true }).click();
    await page.waitForURL(new RegExp(`/results/${attempt.id}$`));
  } finally {
    await page.unroute(`**/api/attempts/${attempt.id}/submit`, failSubmit).catch(() => undefined);
    expect((await request.post('http://127.0.0.1:4173/api/test/reset')).ok()).toBeTruthy();
  }
});

test('response, navigation and submission lifecycle stays ordered and single-flight', async ({ page, request }) => {
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };
  const patchBodies: Array<Record<string, unknown>> = [];
  let completedPatches = 0;
  let releaseResponseSave!: () => void;
  const responseSaveGate = new Promise<void>((resolve) => { releaseResponseSave = resolve; });
  let markResponseStarted!: () => void;
  const responseStarted = new Promise<void>((resolve) => { markResponseStarted = resolve; });
  let releaseSubmit!: () => void;
  const submitGate = new Promise<void>((resolve) => { releaseSubmit = resolve; });
  let markSubmitStarted!: () => void;
  const submitStarted = new Promise<void>((resolve) => { markSubmitStarted = resolve; });
  let submitRequests = 0;

  await page.route(`**/api/attempts/${attempt.id}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const body = route.request().postDataJSON() as Record<string, unknown>;
    patchBodies.push(body);
    if (body.response) {
      markResponseStarted();
      await responseSaveGate;
    }
    const response = await route.fetch();
    await route.fulfill({ response });
    completedPatches += 1;
  });
  await page.route(`**/api/attempts/${attempt.id}/submit`, async (route) => {
    submitRequests += 1;
    markSubmitStarted();
    await submitGate;
    await route.fulfill({ response: await route.fetch() });
  });

  try {
    await page.goto(`/attempt/${attempt.id}`);
    await page.locator('.option-row').first().click();
    await responseStarted;
    await page.getByRole('button', { name: /Next/i }).click();
    await expect(page.locator('.exam-status')).toContainText('2 of 4');
    expect(patchBodies).toHaveLength(1);
    expect(patchBodies[0]).toHaveProperty('response');

    releaseResponseSave();
    await expect.poll(() => patchBodies.length).toBe(2);
    expect(patchBodies[1]).toMatchObject({ currentIndex: 1 });
    await expect.poll(() => completedPatches).toBe(2);

    await page.reload();
    await expect(page.locator('.exam-status')).toContainText('2 of 4');
    await page.getByRole('button', { name: /Previous/i }).click();
    await expect(page.locator('.option-row').first().locator('input')).toBeChecked();

    await page.getByRole('button', { name: /Navigator/i }).click();
    const navigator = page.getByRole('dialog', { name: 'Navigator' });
    await expect(navigator.getByText('- select a question to go to it')).toBeVisible();
    await expect(navigator.getByRole('columnheader', { name: 'Question #' })).toBeVisible();
    await expect(navigator.getByRole('columnheader', { name: 'Status' })).toBeVisible();
    await expect(navigator.getByRole('columnheader', { name: 'Flagged - Review' })).toBeVisible();
    await expect(navigator.getByRole('button', { name: 'END REVIEW' })).toHaveCount(0);
    await navigator.getByRole('button', { name: 'Question 4', exact: true }).click();
    await expect(page.locator('.exam-status')).toContainText('4 of 4');
    await page.getByRole('button', { name: /Next/i }).click();
    await expect(page.getByRole('heading', { name: 'Verbal Reasoning Review Prescore' })).toBeVisible();
    await page.getByRole('button', { name: 'End Review' }).click();
    const endReview = page.getByRole('dialog', { name: 'End Review' });
    await expect(endReview).toContainText('You have chosen to end the current review, but have 3 incomplete questions. If you click Yes, you will NOT be able to return to this review.');
    const title = endReview.getByRole('heading');
    await expect(title).toHaveCSS('font-family', 'Arial, Helvetica, sans-serif');
    await expect(title).toHaveCSS('font-weight', '400');
    await expect(endReview.locator('p').first()).toHaveCSS('line-height', '18px');
    const panel = endReview.locator('.finish-attempt-modal');
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(panel).toHaveCSS('background-color', 'rgb(0, 109, 170)');
    const bounds = await panel.boundingBox();
    expect(bounds?.x).toBe(420);
    expect(Math.round(bounds!.y)).toBe(300);
    expect(bounds?.width).toBe(580);
    expect(bounds?.height).toBe(205);
    await expect(endReview.locator('p').first()).toHaveCSS('width', '490px');
    await expect(endReview.getByRole('button', { name: 'Close dialogue' })).toBeVisible();
    await expect(endReview).toContainText('Are you sure you want to end this review?');
    await endReview.getByRole('button', { name: 'No', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Verbal Reasoning Review Prescore' })).toBeVisible();
    await page.getByRole('button', { name: 'End Review' }).click();
    await expect(endReview).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    const submit = endReview.getByRole('button', { name: 'Yes', exact: true });
    await submit.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await submitStarted;
    await expect(submit).toBeDisabled();
    expect(submitRequests).toBe(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /End review/i })).toBeVisible();

    releaseSubmit();
    await page.waitForURL(new RegExp(`/results/${attempt.id}$`));
    expect(submitRequests).toBe(1);
  } finally {
    releaseResponseSave();
    releaseSubmit();
    // The successful path deliberately submits this attempt, and completed
    // attempts are immutable. Use the isolated test reset rather than asking
    // the production DELETE contract to remove submitted history.
    expect((await request.post('http://127.0.0.1:4173/api/test/reset')).ok()).toBeTruthy();
  }
});

test('a late attempt load cannot replace a newer route', async ({ page, request }) => {
  const firstResponse = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  const secondResponse = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'QR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(firstResponse.ok()).toBeTruthy();
  expect(secondResponse.ok()).toBeTruthy();
  const first = await firstResponse.json() as { id: string };
  const second = await secondResponse.json() as { id: string };
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve; });

  await page.route(`**/api/attempts/${first.id}`, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    await firstGate;
    const response = await route.fetch();
    const body = await response.json() as Record<string, unknown>;
    await route.fulfill({ response, json: { ...body, label: 'Stale lifecycle attempt' } });
  });
  await page.route(`**/api/attempts/${second.id}`, async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const body = await response.json() as Record<string, unknown>;
    await route.fulfill({ response, json: { ...body, label: 'Current lifecycle attempt' } });
  });

  try {
    await page.goto(`/attempt/${first.id}`);
    await page.evaluate((nextId) => {
      window.history.pushState({}, '', `/attempt/${nextId}`);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, second.id);
    await expect(page.locator('.exam-title')).toContainText('Current lifecycle attempt');
    releaseFirst();
    await expect(page.locator('.exam-title')).toContainText('Current lifecycle attempt');
    await expect(page.locator('.exam-title')).not.toContainText('Stale lifecycle attempt');
  } finally {
    releaseFirst();
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${first.id}`)).ok()).toBeTruthy();
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${second.id}`)).ok()).toBeTruthy();
  }
});

test('VR split divider is centred on the retained 60 percent boundary and tracks dragging', async ({ page, request }) => {
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };

  try {
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.goto(`/attempt/${attempt.id}`);
    await expect(page.locator('.question-layout')).toHaveClass(/split/);
    await captureVisualAudit(page, 'local-vr-1600.png');
    const initial = await page.locator('.question-divider').boundingBox();
    expect(initial && {
      x: Math.round(initial.x),
      y: Math.round(initial.y),
      width: Math.round(initial.width),
      height: Math.round(initial.height),
      centre: Math.round(initial.x + initial.width / 2),
    }).toEqual({ x: 956, y: 89, width: 8, height: 875, centre: 960 });
    await expect(page.locator('.question-divider')).toHaveCSS('background-color', 'rgb(0, 109, 170)');
    const divider = page.getByRole('separator', { name: 'Resize question panels' });
    await expect(divider).toHaveAttribute('aria-orientation', 'vertical');
    await expect(divider).toHaveAttribute('aria-valuemin', '35');
    await expect(divider).toHaveAttribute('aria-valuemax', '75');
    await expect(divider).toHaveAttribute('aria-valuenow', '60');
    await divider.focus();
    await page.keyboard.press('ArrowLeft');
    await expect(divider).toHaveAttribute('aria-valuenow', '55');
    await expect.poll(async () => {
      const moved = await divider.boundingBox();
      return Math.round((moved?.x ?? 0) + (moved?.width ?? 0) / 2);
    }).toBe(880);
    await page.keyboard.press('ArrowRight');
    await expect(divider).toHaveAttribute('aria-valuenow', '60');

    await page.mouse.move(initial!.x + initial!.width / 2, initial!.y + 120);
    await page.mouse.down();
    await page.mouse.move(880, initial!.y + 120);
    await page.mouse.up();
    await expect.poll(async () => {
      const moved = await page.locator('.question-divider').boundingBox();
      return Math.round((moved?.x ?? 0) + (moved?.width ?? 0) / 2);
    }).toBe(880);

    const beforeCancel = await page.locator('.question-divider').boundingBox();
    const nearEdge = beforeCancel!.x + 1;
    await page.mouse.move(nearEdge, beforeCancel!.y + 120);
    await divider.evaluate(node => node.addEventListener('pointerdown', e => {
      node.setAttribute('data-pointer', String((e as PointerEvent).pointerId));
    }, { once: true }));
    await page.mouse.down();
    const owner = Number(await divider.getAttribute('data-pointer'));
    expect(await divider.evaluate((el, id) => el.hasPointerCapture(id), owner)).toBe(true);
    const centre = () => divider.evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.x + r.width / 2;
    });
    await page.mouse.move(nearEdge, beforeCancel!.y + 170);
    expect(await centre()).toBe(880);
    const other = { pointerId: owner + 1, pointerType: 'touch', clientX: 700, button: 0 };
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
      await divider.dispatchEvent(type, other);
    }
    expect(await centre()).toBe(880);
    expect(await divider.evaluate((el, id) => el.hasPointerCapture(id), owner)).toBe(true);
    await page.mouse.move(nearEdge + 64, beforeCancel!.y + 170);
    // The percentage-based divider can land one layout unit off (1/64 px).
    await expect.poll(centre).toBeCloseTo(944, 1);
    await page.mouse.move(nearEdge, beforeCancel!.y + 170);
    await expect.poll(centre).toBe(880);
    await page.evaluate(id => window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id })), owner);
    expect(await divider.evaluate((el, id) => el.hasPointerCapture(id), owner)).toBe(false);
    await page.mouse.move(720, beforeCancel!.y + 120);
    await expect.poll(async () => {
      const cancelled = await page.locator('.question-divider').boundingBox();
      return Math.round((cancelled?.x ?? 0) + (cancelled?.width ?? 0) / 2);
    }).toBe(880);
    await page.mouse.up();

    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.locator('.question-divider')).toBeVisible();
      await expect.poll(async () => {
        const resized = await page.locator('.question-divider').boundingBox();
        return Math.round((resized?.x ?? 0) + (resized?.width ?? 0) / 2);
      }).toBe(Math.round(width * .55));
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
    }

    for (const width of [768, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.locator('.question-divider')).toBeHidden();
      await expect(page.locator('.stimulus-pane')).toBeVisible();
      await expect(page.locator('.answer-pane')).toBeVisible();
      const mobile = await page.locator('.question-layout').evaluate((element) => ({
        columns: getComputedStyle(element).gridTemplateColumns.split(' ').length,
        width: element.getBoundingClientRect().width,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      }));
      expect(mobile.columns).toBe(1);
      expect(Math.round(mobile.width)).toBe(width);
      expect(mobile.overflow).toBeLessThanOrEqual(1);
    }

    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(page.locator('.question-divider')).toBeVisible();
    await expect.poll(async () => {
      const restored = await page.locator('.question-divider').boundingBox();
      return Math.round((restored?.x ?? 0) + (restored?.width ?? 0) / 2);
    }).toBe(Math.round(1024 * .55));
  } finally {
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).ok()).toBeTruthy();
  }
});

test('QR chart navigation resets both scroll axes and keeps keyboard answers and flags', async ({ page }) => {
  // Keep both tables equally wide so moving between them cannot accidentally
  // reset the offset by shrinking the data. Only exercise active exam state.
  const id = 'qr-chart-scroll';
  const columns = ['Route', 'Share', ...Array.from({ length: 12 }, (_, i) => 'Week' + (i + 1))];
  const questions: Attempt['questions'] = ['Pie', 'Bar or Line'].map((type, i) => ({
    id: 'topic-v1-scroll-' + i, section: 'QR', renderer: 'table',
    category: 'Stimulus - Graph (' + type + ')',
    table: {
      caption: 'Route shares ' + (i + 1), columns,
      rows: [10, 20, 30, 40].map((n, j) => ['ABCD'[j], String(n), ...columns.slice(2).map(() => String(100000 + n))]),
    },
    prompt: 'Which route has the highest share?',
    options: Array.from('ABCD', option => ({ id: option, text: 'Route ' + option })),
  }));
  const attempt: Attempt = {
    id, activityType: 'practice', label: 'QR', definitionId: null, section: 'QR', mode: 'untimed',
    status: 'active', bankVersion: 'scroll', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    submittedAt: null, deadline: null, activeStartedAt: null, timingVersion: null, elapsedSeconds: 0,
    currentIndex: 0, currentSection: 0, transitionPending: false, flags: [], responses: {}, lockedSections: [],
    questionIds: { QR: questions.map(q => q.id), DM: [], VR: [], SJT: [] }, questions,
  };
  await page.route('**/api/attempts/' + id, route => route.fulfill({ json: attempt }));
  const table = page.locator('.question-table-wrap');
  const flag = page.getByRole('button', { name: 'Flag for review' });
  const last = page.getByRole('radio').last();
  const expectStart = async (position: number) => {
    await expect(page.locator('.question-table caption')).toHaveText('Route shares ' + position);
    await expect(page.locator('.practice-chart')).toBeInViewport();
    await expect.poll(() => table.evaluate(wrapper => [
      wrapper.scrollLeft, wrapper.closest('.answer-pane')!.scrollTop, wrapper.closest('.exam-body')!.scrollTop,
    ])).toEqual([0, 0, 0]);
  };
  const scrollAway = async () => {
    await table.evaluate(wrapper => { wrapper.scrollLeft = wrapper.scrollWidth; });
    await page.keyboard.press('PageDown');
    await expect.poll(() => table.evaluate(wrapper => wrapper.scrollLeft)).toBeGreaterThan(0);
    await expect.poll(() => table.evaluate(wrapper =>
      wrapper.closest('.answer-pane')!.scrollTop + wrapper.closest('.exam-body')!.scrollTop)).toBeGreaterThan(0);
  };

  await page.setViewportSize({ width: 769, height: 320 });
  await page.goto('/attempt/' + id);
  await expectStart(1);
  // Deliver Page Down after the breakpoint changes but before the first
  // resize observation, then check the offset after that observation.
  await page.evaluate(() => {
    matchMedia('(max-width: 768px)').addEventListener('change', () => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true }));
    }, { once: true });
  });
  await page.setViewportSize({ width: 568, height: 320 });
  const bodyOffset = await page.locator('.exam-body').evaluate(body => new Promise<number>(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve(body.scrollTop)));
  }));
  expect(bodyOffset).toBeGreaterThan(0);
  await page.setViewportSize({ width: 769, height: 320 });
  await scrollAway();
  await page.keyboard.press('d');
  await expectAnswerReachable(last);
  await page.keyboard.press('Alt+f');
  await expect(flag).toHaveAttribute('aria-pressed', 'true');
  expect(await table.evaluate(wrapper => wrapper.scrollLeft)).toBeGreaterThan(0);
  await page.keyboard.press('Alt+n');
  await expectStart(2);
  await expect(flag).toHaveAttribute('aria-pressed', 'false');
  await expect(last).not.toBeChecked();
  await scrollAway();
  await page.keyboard.press('Alt+p');
  await expectStart(1);
  await expect(last).toBeChecked();
  await expect(flag).toHaveAttribute('aria-pressed', 'true');

  await page.setViewportSize({ width: 390, height: 568 });
  await page.keyboard.press('Alt+n');
  await expectStart(2);
  await scrollAway();
  await page.keyboard.press('Alt+v');
  await page.getByRole('dialog', { name: 'Navigator' }).getByRole('button', { name: 'Question 1', exact: true }).click();
  await expectStart(1);
  await expect(last).toBeChecked();
  await expect(flag).toHaveAttribute('aria-pressed', 'true');
});

test('QR retained canvas keeps the observed single-pane table and control geometry', async ({ page, request }) => {
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'QR', categories: [], questionCount: 4, mode: 'timed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };

  try {
    await page.setViewportSize({ width: 1800, height: 1100 });
    await page.goto(`/attempt/${attempt.id}`);
    await expectExamChrome(page);
    await expect(page.locator('.question-layout')).toHaveClass(/question-qr/);
    await expect(page.locator('.question-layout')).not.toHaveClass(/split/);
    await expect(page.locator('.question-divider')).toHaveCount(0);
    await expect(page.getByRole('table', { name: 'Journeys by transport mode (thousands)' })).toBeVisible();
    await expect(page.locator('.option-row')).toHaveCount(4);
    const geometry = await page.evaluate(() => {
      const answer = document.querySelector<HTMLElement>('.answer-pane')!.getBoundingClientRect();
      const table = document.querySelector<HTMLElement>('.question-table')!.getBoundingClientRect();
      const answerStyle = getComputedStyle(document.querySelector<HTMLElement>('.answer-pane')!);
      const promptStyle = getComputedStyle(document.querySelector<HTMLElement>('.answer-pane h2')!);
      const optionStyle = getComputedStyle(document.querySelector<HTMLElement>('.option-row')!);
      return {
        answer: { x: Math.round(answer.x), y: Math.round(answer.y), width: Math.round(answer.width), height: Math.round(answer.height) },
        table: { x: Math.round(table.x), width: Math.round(table.width) },
        answerFont: answerStyle.fontSize,
        promptFont: promptStyle.fontSize,
        optionMinHeight: optionStyle.minHeight,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(geometry.answer).toEqual({ x: 0, y: 87, width: 1800, height: 978 });
    expect(geometry.table.x).toBe(24);
    expect(geometry.table.width).toBeGreaterThanOrEqual(400);
    expect(geometry.table.width).toBeLessThanOrEqual(700);
    expect(geometry.answerFont).toBe('18px');
    expect(geometry.promptFont).toBe('18px');
    expect(geometry.optionMinHeight).toBe('43px');
    expect(geometry.overflow).toBeLessThanOrEqual(1);
    await captureVisualAudit(page, 'local-qr-table-1800.png');
  } finally {
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).ok()).toBeTruthy();
  }
});

test('Previous hands focus to the first position without taking focus from Navigator jumps', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json() as Attempt;
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const previous = button('Previous');
  const navigator = button('Navigator');
  const calculator = button('Open calculator');
  const position = (n: number) => page.locator(`.exam-status > [aria-label="Question ${n} of 4"]`);
  const choice = page.getByRole('radio').first();
  const flag = button('Flag for review');
  try {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/attempt/' + id);
    await choice.check();
    await flag.click();
    await navigator.press('Enter');
    await button('Question 3').press('Enter');
    await expect(navigator).toBeFocused();
    await previous.press('Enter');
    await expect(position(2)).toBeVisible();
    await expect(previous).toBeFocused();

    for (const action of ['enter', 'pointer', 'shortcut']) {
      if (action === 'enter') await previous.press('Enter');
      else if (action === 'pointer') await previous.click();
      else {
        await calculator.click();
        await expect(button('Close calculator')).toBeFocused();
        await page.keyboard.press('Alt+p');
        await expect(page.getByRole('dialog', { name: 'Calculator' })).toHaveCount(0);
      }
      await expect(page.locator('.exam-footer button[aria-label="Previous"]')).toBeDisabled();
      await expect(position(1)).toBeFocused();
      await expect(choice).toBeChecked();
      await expect(flag).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Tab');
      await expect(calculator).toBeFocused();
      await page.setViewportSize({ width: 390, height: 844 });
      await button('Next').press('Enter');
      await expect(position(2)).toBeVisible();
      await expect(button('Next')).toBeFocused();
    }
    await navigator.press('Enter');
    await button('Question 1').press('Enter');
    await expect(position(1)).toBeVisible();
    await expect(navigator).toBeFocused();
    await expect.poll(async () => (await (await request.get(root + '/' + id)).json()).currentIndex).toBe(0);
    await page.reload();
    await expect(position(1)).toBeVisible();
    await expect(choice).toBeChecked();
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
  } finally {
    await request.delete(root + '/' + id);
  }
});

test('Exam shortcuts select, correct, flag and navigate without leaking into dialogs or the calculator', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'VR', questionCount: 8, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const { id, questionIds } = await created.json() as Attempt;
  const position = page.locator('.exam-status');
  const flag = page.getByRole('button', { name: 'Flag for review' });
  const radios = page.getByRole('radio');
  const calculator = page.getByRole('dialog', { name: 'Calculator' });
  const navigator = page.getByRole('dialog', { name: 'Navigator' });
  try {
    await page.goto(`/attempt/${id}`);
    await expect(position).toContainText('1 of 8');
    await page.keyboard.press('Alt+p');
    await page.keyboard.press('d');
    await expect(radios.nth(3)).toBeChecked();
    await page.keyboard.press('Alt+f');
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Alt+c');
    await expect(calculator).toBeVisible();
    await page.keyboard.press('7');
    await page.keyboard.press('Alt+c');
    await expect(calculator.locator('.calculator-display')).toHaveText('7');
    await page.keyboard.press('a');
    await expect(radios.nth(3)).toBeChecked();
    await page.keyboard.press('Alt+n');
    await expect(calculator).toBeHidden();
    await expect(position).toContainText('2 of 8');
    await expect(flag).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Alt+p');
    await expect(position).toContainText('1 of 8');
    await expect(radios.nth(3)).toBeChecked();
    await page.keyboard.press('Alt+f');
    await expect(flag).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Alt+v');
    await expect(navigator).toBeVisible();
    for (const key of ['a', 'Alt+f', 'Alt+n', 'Alt+c']) await page.keyboard.press(key);
    await expect(calculator).toBeHidden();
    await expect(position).toContainText('1 of 8');
    await expect(flag).toHaveAttribute('aria-pressed', 'false');
    await expect(radios.nth(3)).toBeChecked();
    await navigator.getByRole('button', { name: 'Question 5', exact: true }).click();

    const rows = page.locator('.option-row');
    await expect(rows).toHaveText(['A. True', 'B. False', "C. Can't Tell"]);
    await page.setViewportSize({ width: 769, height: 320 });
    await page.getByRole('separator').press('End');
    for (const [index, key] of ['a', 'b', 'c'].entries()) {
      await page.keyboard.press(key);
      await expect(radios.nth(index)).toBeChecked();
      await expectAnswerReachable(radios.nth(index));
      await expect(page.locator('.option-row.selected')).toHaveCount(1);
    }
    await page.setViewportSize({ width: 320, height: 568 });
    await expectAnswerReachable(radios.last());
    await expect.poll(() => rows.evaluateAll(labels => labels.every(label => {
      const [letter, copy] = label.querySelectorAll('span');
      return letter.getBoundingClientRect().right <= copy.getBoundingClientRect().left
        && label.scrollWidth <= label.clientWidth + 1;
    }))).toBe(true);
    await page.keyboard.press('d');
    await page.keyboard.press('Alt+f');
    await expect.poll(async () => {
      const saved = await (await request.get(`${root}/${id}`)).json() as Attempt;
      return [saved.currentIndex, saved.flags, saved.responses[questionIds.VR[4]]];
    }).toEqual([4, [questionIds.VR[4]], "Can't Tell"]);
    await page.reload();
    await expect(radios.last()).toBeChecked();
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Alt+v');
    await navigator.getByRole('button', { name: 'Question 8', exact: true }).click();
    await page.keyboard.press('Alt+n');
    await expect(page.getByRole('heading', { name: /Review Prescore/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Review Prescore/ })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.locator('.prescore-section-toggle')).toBeFocused();
    await page.keyboard.press('Alt+p');
    // Prescore keeps the elapsed timer but has no active question or counter.
    await expect(position.getByRole('timer')).toBeVisible();
    await expect(position.locator('.exam-position-icon')).toHaveCount(0);
    await expect(page.locator('.exam-screen')).toHaveCount(0);
    const grid = page.locator('.prescore-main tbody');
    await page.keyboard.press('Alt+v');
    await expect(grid.locator('tr')).toHaveCount(1);
    await expect(grid.getByRole('button', { name: 'Question 5' })).toBeVisible();
    await page.keyboard.press('Alt+i');
    await expect(grid.locator('tr')).toHaveCount(6);
    await page.keyboard.press('Alt+a');
    await expect(grid.locator('tr')).toHaveCount(8);
    const timing = page.getByRole('button', { name: 'Time by question' });
    await timing.click();
    await expect(timing).toHaveAttribute('aria-expanded', 'true');
    await timing.press('Escape');
    await expect(timing).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Alt+e');
    const end = page.getByRole('dialog', { name: 'End Review' });
    await expect(end).toContainText('6 incomplete questions');
    await expect(end.getByRole('heading')).toHaveCSS('font-size', '14px');
    await expect(end.locator('p').first()).toHaveCSS('font-size', '12px');
    await page.keyboard.press('Alt+n');
    await expect(end).toHaveCount(0);
    await expect(grid.locator('tr')).toHaveCount(8);
    await expect(page.getByRole('button', { name: 'End Review' })).toBeFocused();

    // The filtered row has index zero, but still jumps to the fifth question.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Alt+v');
    await expect(grid.locator('tr')).toHaveCount(1);
    await grid.getByRole('button', { name: 'Question 5', exact: true }).press('Enter');
    await expect(position.locator('[aria-label="Question 5 of 8"]')).toBeFocused();
    await page.keyboard.press('Tab');
    const openCalculator = page.getByRole('button', { name: 'Open calculator' });
    await expect(openCalculator).toBeFocused();
    await expect.poll(async () => {
      const saved = await (await request.get(`${root}/${id}`)).json() as Attempt;
      return saved.questionIds.VR[saved.currentIndex];
    }).toBe(questionIds.VR[4]);
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(openCalculator).toBeFocused();
  } finally {
    expect((await request.delete(`${root}/${id}`)).ok()).toBeTruthy();
  }
});

test('calculator supports native keyboard activation and restores focus without inventing question shortcuts', async ({ page, request }) => {
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'QR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };

  try {
    await page.goto(`/attempt/${attempt.id}`);
    await expect(page.getByRole('timer')).toContainText('Time elapsed 00:00');
    await page.evaluate(() => {
      const actualNow = Date.now.bind(Date);
      Date.now = () => actualNow() + 5_000;
    });
    await expect(page.getByRole('timer')).toContainText('Time elapsed 00:05');
    const trigger = page.getByRole('button', { name: 'Open calculator' });
    await trigger.focus();
    await page.keyboard.press('Enter');
    const calculator = page.getByRole('dialog', { name: 'Calculator' });
    await expect(calculator).toBeVisible();
    await expect(page.getByRole('button', { name: 'Close calculator' })).toBeFocused();

    for (const value of ['4', '+', '4', '=']) {
      const button = calculator.getByRole('button', { name: value, exact: true });
      await button.focus();
      await page.keyboard.press('Enter');
    }
    await expect(page.locator('.calculator-display')).toHaveText('8');
    for (const value of ['+', '2', '×', '3', '=']) await calculator.getByRole('button', { name: value, exact: true }).click();
    await expect(page.locator('.calculator-display')).toHaveText('30');
    for (const value of ['CLEAR', '1', '.', '.', '5']) await calculator.getByRole('button', { name: value, exact: true }).click();
    await expect(page.locator('.calculator-display')).toHaveText('1.5');
    for (const value of ['÷', '0', '=']) await calculator.getByRole('button', { name: value, exact: true }).click();
    await expect(page.locator('.calculator-display')).toHaveText('Error');
    await calculator.getByRole('button', { name: '7', exact: true }).click();
    await expect(page.locator('.calculator-display')).toHaveText('Error');
    await expect(calculator.locator('.calculator-error')).toBeVisible();
    await expect(calculator.locator('.calculator-error')).toHaveText('E');
    for (const key of ['7', 'c']) {
      await page.keyboard.press(key);
      await expect(page.locator('.calculator-display')).toHaveText('Error');
      await expect(calculator.locator('.calculator-error')).toHaveText('E');
    }
    await calculator.getByRole('button', { name: 'CLEAR', exact: true }).click();
    await expect(page.locator('.calculator-display')).toHaveText('0');
    await expect(calculator.locator('.calculator-error')).toHaveCount(0);
    await calculator.getByRole('button', { name: '7', exact: true }).click();
    await expect(page.locator('.calculator-display')).toHaveText('7');
    const close = page.getByRole('button', { name: 'Close calculator' });
    await close.focus();
    await page.keyboard.press('Enter');
    await expect(calculator).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(calculator).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(calculator).toBeHidden();
    await expect(trigger).toBeFocused();

    await page.setViewportSize({ width: 320, height: 700 });
    await trigger.click();
    const calculatorBounds = await calculator.boundingBox();
    expect(calculatorBounds).not.toBeNull();
    expect(calculatorBounds!.x).toBeGreaterThanOrEqual(0);
    expect(calculatorBounds!.x + calculatorBounds!.width).toBeLessThanOrEqual(320);
    await page.keyboard.press('Escape');

    for (const key of ['f', '1', 'ArrowRight']) await page.keyboard.press(key);
    await expect(page.locator('.exam-status')).toContainText('1 of 4');
    const flag = page.getByRole('button', { name: 'Flag for review' });
    await expect(flag).not.toHaveClass(/active/);
    await expect(flag).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.option-row input:checked')).toHaveCount(0);
    await expect(calculator).toBeHidden();
    await flag.click();
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await flag.click();
    await expect(flag).toHaveAttribute('aria-pressed', 'false');

    const navigatorTrigger = page.getByRole('button', { name: /Navigator/i });
    await navigatorTrigger.focus();
    await page.keyboard.press('Enter');
    const navigator = page.getByRole('dialog', { name: 'Navigator' });
    await expect(navigator).toBeVisible();
    await expect(navigator.getByRole('button', { name: 'Question 1', exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(navigator.getByRole('columnheader', { name: 'Question #' })).toBeVisible();
    await expect(navigator.getByRole('columnheader', { name: 'Status' })).toBeVisible();
    await expect(navigator.getByRole('columnheader', { name: 'Flagged - Review' })).toBeVisible();
    await expect(navigator).toContainText('4 Unseen/Incomplete');
    await expect(navigator.getByRole('group', { name: 'Question navigator filter' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(navigator).toBeHidden();
    await expect(navigatorTrigger).toBeFocused();
  } finally {
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).ok()).toBeTruthy();
  }
});

test('QR calculator resets on reopen without losing the current answer, flag or position', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'QR', questionCount: 4, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const { id, questionIds } = await created.json() as Attempt;
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const launcher = button('Open calculator');
  const close = button('Close calculator');
  const panel = page.getByRole('dialog', { name: 'Calculator' });
  const display = panel.locator('.calculator-display');
  const answer = page.getByRole('radio').nth(1);
  const flag = button('Flag for review');
  const checkQuestion = async () => {
    await expect(page.locator('.exam-status')).toContainText('2 of 4');
    await expect(answer).toBeChecked();
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await expect(panel).toHaveCount(0);
  };
  const whole = async (value: string) => {
    await expect(display).toHaveText(value);
    expect(await display.evaluate(el => getComputedStyle(el, '::after').content)).toBe('"."');
  };
  try {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/attempt/' + id);
    await button('Next').click();
    await expect(page.locator('.exam-status')).toContainText('2 of 4');
    await answer.check();
    await flag.click();
    await checkQuestion();
    for (const [width, expression, result] of [[390, '44-31', '13'], [320, '3.5+0.5', '4']] as const) {
      await launcher.click();
      await expect(close).toBeFocused();
      await whole('0');
      for (const key of expression) await page.keyboard.press(key);
      await page.setViewportSize({ width, height: 844 });
      await expect(panel).toBeInViewport({ ratio: 1 });
      await page.keyboard.press('Enter');
      await whole(result);
      await close.click();
      await expect(launcher).toBeFocused();
      await checkQuestion();
    }
    const second = questionIds.QR[1];
    await expect.poll(async () => {
      const saved = await (await request.get(root + '/' + id)).json() as Attempt;
      return [saved.currentIndex, saved.flags, saved.responses];
    }).toEqual([1, [second], { [second]: 'B' }]);
    await page.reload();
    await checkQuestion();
  } finally {
    expect((await request.delete(root + '/' + id)).ok()).toBeTruthy();
  }
});

test('QR calculator supports six rows, memory, percentages and bounded dragging on Exam and Review', async ({ page, request }) => {
  const api = 'http://127.0.0.1:4173/api';
  const started = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'QR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const { id } = await started.json() as Attempt;
  const trigger = page.getByRole('button', { name: 'Open calculator' });
  const panel = page.getByRole('dialog', { name: 'Calculator' });
  const display = panel.locator('.calculator-display');
  const memory = panel.locator('.calculator-memory');
  const key = (name: string) => panel.getByRole('button', { name, exact: true });
  const enter = async (sequence: string[], expected: string) => {
    for (const name of sequence) await key(name).click();
    await expect(display).toHaveText(expected);
  };

  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const screen of ['Exam', 'Review']) {
      if (screen === 'Review') expect((await request.post(`${api}/attempts/${id}/submit`)).ok()).toBeTruthy();
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(screen === 'Exam' ? `/attempt/${id}` : `/review/${id}/1`);
      await trigger.click();
      await expect(key('Close calculator')).toBeFocused();
      await expect(display).toHaveText('0');
      expect(await display.evaluate((node) => getComputedStyle(node, '::after').content)).toBe('"."');
      expect(await panel.boundingBox()).toEqual({ x: 600, y: 212, width: 288, height: 500 });
      // The reference header, bezel, white inset and live digits are
      // measured within the 288 by 500 case, separately from screen clamping.
      expect(await panel.locator('header').boundingBox()).toEqual({ x: 602, y: 214, width: 284, height: 42 });
      expect(await panel.locator('header > svg').boundingBox()).toMatchObject({ width: 14, height: 18 });
      expect(await key('Close calculator').locator('svg').boundingBox()).toMatchObject({ width: 18, height: 18 });
      expect(await panel.locator('.calculator-screen').boundingBox()).toEqual({ x: 623, y: 279, width: 247, height: 53 });
      await expect(panel.locator('.calculator-screen')).toHaveCSS('border-top-color', 'rgb(73, 73, 73)');
      await expect(panel.locator('.calculator-screen')).toHaveCSS('background-color', 'rgb(195, 209, 186)');
      expect(await display.boundingBox()).toEqual({ x: 642, y: 282, width: 224, height: 46 });
      const digits = display.locator('svg[aria-hidden="true"]');
      await expect(digits.locator('path')).toHaveCount(1);
      expect(await digits.boundingBox()).toMatchObject({ width: 15, height: 26 });
      await expect(panel.locator('.calculator-grid button')).toHaveText([
        '+/-', '√', '%', '÷', 'MRC', 'M —', 'M+', 'x',
        '7', '8', '9', '-', '4', '5', '6', '+', '1', '2', '3', '=', 'ON/C', '0', '.',
      ]);
      const keys = panel.locator('.calculator-grid button');
      const bounds = await keys.evaluateAll(buttons => buttons.map(button => {
        const { x, y, width, height } = button.getBoundingClientRect();
        const hit = document.elementFromPoint(x + width / 2, y + height / 2);
        return { x, y, width, height, hit: button.contains(hit) };
      }));
      expect(bounds).toEqual([225, 265, 306, 347, 387, 431].flatMap((row, index) =>
        [35, 91, 147, 216].slice(0, index === 5 ? 3 : 4).map(column => ({
          x: column + 600, y: row + 212, width: 46,
          height: index === 4 && column === 216 ? 76 : 31, hit: true,
        }))));
      await expect(key('√')).toHaveCSS('font-size', '14.4px');
      await expect(key('+')).toHaveCSS('border-top-color', 'rgb(74, 74, 74)');
      await expect(key('7')).toHaveCSS('color', 'rgb(15, 15, 15)');
      await expect(key('7')).toHaveCSS('font-size', '17px');
      await expect(key('7')).toHaveCSS('text-align', 'left');
      await expect(panel).toHaveCSS('background-color', 'rgb(80, 122, 189)');
      await expect(panel.locator('header')).toHaveCSS('background-color', 'rgb(13, 109, 170)');
      await expect(key('+')).toHaveCSS('background-color', 'rgb(222, 31, 42)');
      await expect(key('7')).toHaveCSS('background-color', 'rgb(255, 255, 255)');

      await enter(['9', '√'], '3');
      await enter(['M+', '7', 'MRC'], '3');
      await expect(memory).toBeVisible();
      await enter(['MRC'], '3');
      await expect(memory).toHaveCount(0);
      await enter(['8', 'MRC'], '0');
      await enter(['9', 'M+', 'CLEAR'], '0');
      await enter(['MRC'], '9');
      await enter(['4', 'M —', 'MRC'], '5');
      await enter(['MRC', 'CLEAR', '8', '%'], '8');
      await enter(['9'], '9');
      await enter(['CLEAR', '5', '×', '4', '%'], '0.2');
      await enter(['CLEAR', '8', '+', '5', '%'], '8.4');
      await enter(['='], '8.4');
      await enter(['CLEAR', '8', '÷', '4', '%'], '200');
      await enter(['CLEAR', '5', '+/-'], '-5');
      await expect(display.locator('.calculator-sign')).toBeVisible();
      await expect(digits.locator('path')).toHaveCount(1);
      await enter(['6'], '6');
      await enter(['+/-', '×', '4', '='], '-24');
      await enter(['CLEAR', '5', '÷', '0', '='], 'Error');
      await expect(panel.locator('.calculator-error')).toHaveText('E');
      expect(await display.evaluate((node) => getComputedStyle(node, '::after').content)).toBe('"0."');
      await key('CLEAR').click();
      for (const input of ['7', '+', '2', 'Enter']) await page.keyboard.press(input);
      await expect(display).toHaveText('9');
      await enter(['CLEAR', '9', '-', '5', '%'], '8.55');
      await expect(digits.locator('path')).toHaveCount(3);
      await expect(digits.locator('rect')).toHaveCount(1);

      await page.mouse.move(660, 230);
      await page.mouse.down();
      await page.mouse.move(360, 90, { steps: 4 });
      await page.mouse.up();
      await page.mouse.move(960, 550);
      expect(await panel.boundingBox()).toMatchObject({ x: 300, y: 72 });
      await page.setViewportSize({ width: 320, height: 480 });
      await expect.poll(() => panel.boundingBox()).toEqual({ x: 24, y: 8, width: 288, height: 464 });
      await expect(display).toHaveText('8.55');
      await expect(key('CLEAR')).toBeInViewport();
      for (const height of [320, 375, 390, 410, 411]) {
        await page.setViewportSize({ width: 769, height });
        await expect.poll(() => panel.evaluate(element => {
          const panelRect = element.getBoundingClientRect();
          const controls = element.querySelectorAll('.calculator-grid button, output, header button');
          return [...controls].filter(control => {
            const rect = control.getBoundingClientRect();
            return rect.top >= panelRect.top && rect.bottom <= panelRect.bottom &&
              control.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
          }).length;
        })).toBe(25);
        await expect(display).toHaveText('8.55');
      }
      await page.setViewportSize({ width: 769, height: 320 });
      await enter(['CLEAR', '1', '.', '5', '+', '0', '='], '1.5');
      expect(await panel.evaluate(element => element.scrollTop)).toBe(0);
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(trigger).toBeFocused();
      await page.reload();
      await expect(trigger).toBeVisible();
      await expect(panel).toBeHidden();
      await trigger.click();
      await expect(display).toHaveText('0');
      await key('Close calculator').click();
      await expect(trigger).toBeFocused();
    }
  } finally {
    expect((await request.post(`${api}/test/reset`)).ok()).toBeTruthy();
  }
});

test('QR calculator keeps physical Enter across a drag and recovers input after leaving the panel', async ({ page, request }) => {
  const api = 'http://127.0.0.1:4173/api';
  const started = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'QR', questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const { id } = await started.json() as Attempt;
  const trigger = page.getByRole('button', { name: 'Open calculator' });
  const panel = page.getByRole('dialog', { name: 'Calculator' });
  const display = panel.locator('.calculator-display');
  const close = panel.getByRole('button', { name: 'Close calculator' });
  const drag = async () => {
    const before = (await panel.boundingBox())!;
    await page.mouse.move(before.x + 60, before.y + 18);
    await page.mouse.down();
    await page.mouse.move(before.x + 20, before.y - 12, { steps: 4 });
    await page.mouse.up();
    await expect.poll(() => panel.boundingBox()).toMatchObject({ x: before.x - 40, y: before.y - 30 });
    await expect(close).toBeFocused();
  };
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 920 });
    for (const screen of ['Exam', 'Review']) {
      if (screen === 'Review') expect((await request.post(`${api}/attempts/${id}/submit`)).ok()).toBeTruthy();
      await page.goto(screen === 'Exam' ? `/attempt/${id}` : `/review/${id}/1`);
      await trigger.click();
      await expect(close).toBeFocused();
      for (const key of ['7', '-', '2']) await page.keyboard.press(key);
      await drag();
      await page.keyboard.press('Enter');
      await expect(display).toHaveText('5');
      await page.keyboard.press('+');
      await trigger.focus();
      await page.keyboard.press('9');
      await expect(display).toHaveText('5');
      await drag();
      await page.keyboard.press('3');
      await page.keyboard.press('Enter');
      await expect(display).toHaveText('8');
      if (screen === 'Exam') {
        await page.keyboard.press('/');
        const position = await panel.boundingBox();
        await trigger.press('Enter');
        await expect(close).toBeFocused();
        expect(await panel.boundingBox()).toEqual(position);
        await page.keyboard.press('4');
        await page.keyboard.press('Enter');
        await expect(display).toHaveText('2');
        await expect(page.locator('.option-row input:checked')).toHaveCount(0);
      }
      await close.click();
      await expect(panel).toBeHidden();
      await expect(trigger).toBeFocused();
    }
  } finally {
    expect((await request.post(`${api}/test/reset`)).ok()).toBeTruthy();
  }
});

test('QR calculator keeps keyboard input inside its display and casing after resize', async ({ page, request }) => {
  const api = 'http://127.0.0.1:4173/api';
  const started = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'QR', questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const { id } = await started.json() as Attempt;
  const trigger = page.getByRole('button', { name: 'Open calculator' });
  const panel = page.getByRole('dialog', { name: 'Calculator' });
  const display = panel.locator('.calculator-display');
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const screen of ['Exam', 'Review']) {
      if (screen === 'Review') expect((await request.post(`${api}/attempts/${id}/submit`)).ok()).toBeTruthy();
      await page.setViewportSize({ width: 1280, height: 920 });
      await page.goto(screen === 'Exam' ? `/attempt/${id}` : `/review/${id}/1`);
      await trigger.click();
      for (const key of ['7', '-', '2']) await page.keyboard.press(key);
      await display.click();
      await expect(panel).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(display).toHaveText('5');
      await page.setViewportSize({ width: 568, height: 320 });
      await trigger.focus();
      await panel.locator('.calculator-model').click();
      await expect(panel).toBeFocused();
      await page.keyboard.press('c');
      await expect(display).toHaveText('0');
      if (screen === 'Exam') await expect(page.locator('.option-row input:checked')).toHaveCount(0);
      const five = panel.getByRole('button', { name: '5', exact: true });
      await five.press('Enter');
      await expect(display).toHaveText('5');
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
    }
  } finally {
    expect((await request.post(`${api}/test/reset`)).ok()).toBeTruthy();
  }
});

test('QR calculator ignores a second pointer and releases ownership on cancel, resize and blur', async ({ page, request }) => {
  const api = 'http://127.0.0.1:4173/api';
  const started = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'QR', questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const { id } = await started.json() as Attempt;
  const panel = page.getByRole('dialog', { name: 'Calculator' });
  const header = panel.locator('header');
  const capture = (pointer: number) => header.evaluate((el, id) => el.hasPointerCapture(id), pointer);
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const screen of ['Exam', 'Review']) {
      if (screen === 'Review') expect((await request.post(`${api}/attempts/${id}/submit`)).ok()).toBeTruthy();
      await page.setViewportSize({ width: 1280, height: 1250 });
      await page.goto(screen === 'Exam' ? `/attempt/${id}` : `/review/${id}/1`);
      await page.getByRole('button', { name: 'Open calculator' }).click();
      await expect(panel).toBeVisible();
      await page.keyboard.press('7');
      expect(await panel.boundingBox()).toEqual({ x: 600, y: 635, width: 288, height: 500 });
      for (const cancel of ['pointercancel', 'blur', 'resize']) {
        const initial = (await panel.boundingBox())!;
        await header.evaluate(el => el.addEventListener('pointerdown', event => {
          el.setAttribute('data-pointer', String((event as PointerEvent).pointerId));
        }, { once: true }));
        await page.mouse.move(initial.x + 60, initial.y + 14);
        await page.mouse.down();
        const owner = Number(await header.getAttribute('data-pointer'));
        expect(await capture(owner)).toBe(true);
        for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) {
          await header.dispatchEvent(type, { pointerId: owner + 1, pointerType: 'touch', isPrimary: true, clientX: 90, clientY: 150, button: 0 });
        }
        expect(await capture(owner)).toBe(true);
        expect(await panel.boundingBox()).toEqual(initial);
        await page.mouse.move(initial.x + 28, initial.y - 17);
        expect(await panel.boundingBox()).toMatchObject({ x: initial.x - 32, y: initial.y - 31 });
        if (cancel === 'resize') await page.setViewportSize({ width: 568, height: 320 });
        else if (cancel === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')));
        else await header.dispatchEvent('pointercancel', { pointerId: owner });
        await expect.poll(() => capture(owner)).toBe(false);
        const atRest = await panel.boundingBox();
        await page.mouse.move(105, 105);
        await page.mouse.up();
        expect(await panel.boundingBox()).toEqual(atRest);
        if (cancel === 'resize') {
          expect(atRest).toEqual({ x: 272, y: 8, width: 288, height: 304 });
          const clear = panel.getByRole('button', { name: 'CLEAR' });
          await clear.scrollIntoViewIfNeeded();
          await expect(clear).toBeInViewport();
          await expect(panel.getByRole('button', { name: 'Close calculator' })).toBeInViewport();
        }
        await expect(panel.locator('.calculator-display')).toHaveText('7');
      }
      await panel.getByRole('button', { name: 'Close calculator' }).click();
      await expect(panel).toBeHidden();
    }
  } finally {
    expect((await request.post(`${api}/test/reset`)).ok()).toBeTruthy();
  }
});

test('QR calculator keeps physical keys, entry clearing and repeat equals scoped to Exam and Review panels', async ({ page, request }) => {
  const api = 'http://127.0.0.1:4173/api';
  const started = await request.post(`${api}/attempts`, {
    data: { activityType: 'practice', section: 'QR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const { id } = await started.json() as Attempt;
  const trigger = page.getByRole('button', { name: 'Open calculator' });
  const panel = page.getByRole('dialog', { name: 'Calculator' });
  const display = panel.locator('.calculator-display');
  const press = async (sequence: string[], expected: string) => {
    for (const key of sequence) await page.keyboard.press(key);
    await expect(display, sequence.join(' ')).toHaveText(expected);
  };

  try {
    for (const screen of ['Exam', 'Review']) {
      if (screen === 'Review') expect((await request.post(`${api}/attempts/${id}/submit`)).ok()).toBeTruthy();
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(screen === 'Exam' ? `/attempt/${id}` : `/review/${id}/1`);
      await trigger.click();
      const close = panel.getByRole('button', { name: 'Close calculator' });
      await expect(close).toBeFocused();
      await press(['7', '-', '2', 'Enter'], '5');
      await press(['c', '4', '.', '3', '+', '2', 'Enter'], '6.3');
      await press(['c', '8', '/', '4', 'Enter'], '2');
      await press(['c', '3', 'Shift+Digit8', '4', 'Enter'], '12');
      await press(['Enter'], '36');
      await press(['c', '8', '+', '5', 'Shift+Digit5'], '8.4');
      await press(['Enter'], '8.4');
      await press(['c', '1', '2', 'Backspace'], '0');
      await press(['7', '+', '3', 'Backspace', '2', 'Enter'], '9');
      await press(['c', '7', '+', '3', 'c', '2', 'Enter'], '9');
      await press(['c', '7', '+', '3', 'c', 'c', '2', 'Enter'], '9');
      await press(['c', '2', '3', 'Delete'], '23');
      await press(['c'], '0');
      await press(['4', '+', '3', '='], '3');
      await press(['Enter'], '7');
      await press(['Enter'], '10');
      await press(['c', '8', '-', '2', 'Enter', 'Enter'], '4');
      await press(['c', '2', '*', '3', 'Enter', 'Enter'], '12');
      await press(['c', '4', '*', '3', 'Enter', 'Enter'], '48');
      await press(['c', '8', '/', '2', 'Enter', 'Enter'], '2');
      await press(['c', '5', '/', '2', 'Enter', 'Enter'], '1.25');
      await press(['c', '8', '+', '2', 'Enter', '4', 'Enter'], '4');
      await press(['c', '8', '-', '2', '-', '1', 'Enter'], '5');
      await press(['c', '2', '+', 'Enter'], '2');
      const clear = panel.getByRole('button', { name: 'CLEAR', exact: true });
      await clear.focus();
      await press(['Enter'], '0');
      await press(['5', '.', '.', '3', 'Enter'], '5.3');
      await press(['c', ...'12345678901'], '1234567890');
      await press(['c', ...'.12345678901'], '0.12345678');
      await press(['c', ...'12.12345678901'], '12.1234567');
      await press(['c', '1', '/'], '1');
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(clear).toBeFocused();
      await press(['3', 'Enter'], '0.33333333');

      // Moving focus out disables arithmetic. Returning to a button restores native Enter.
      await trigger.focus();
      await expect(trigger).toBeFocused();
      await press(['c', '9'], '0.33333333');
      await panel.getByRole('button', { name: '5', exact: true }).focus();
      await press(['Enter'], '5');
      await page.keyboard.press('Escape');
      await expect(panel).toBeHidden();
      await expect(trigger).toBeFocused();
      if (screen === 'Exam') {
        await expect(page.locator('.exam-status')).toContainText('1 of 4');
        await expect(page.locator('.option-row input:checked')).toHaveCount(0);
      } else {
        await expect(page.locator('.review-questionbar strong')).toHaveText('Question 1');
      }
    }
  } finally {
    expect((await request.post(`${api}/test/reset`)).ok()).toBeTruthy();
  }
});

test('active save and section-transition failures are announced as alerts', async ({ page, request }) => {
  const practiceResponse = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(practiceResponse.ok()).toBeTruthy();
  const practice = await practiceResponse.json() as { id: string };
  const failSave = async (route: Route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary answer save failure' }) });
  };

  try {
    await page.route(`**/api/attempts/${practice.id}`, failSave);
    await page.goto(`/attempt/${practice.id}`);
    await page.locator('.option-row').first().click();
    await expect(page.getByRole('alert')).toHaveText('Temporary answer save failure');
    await page.unroute(`**/api/attempts/${practice.id}`, failSave);
    await page.getByRole('button', { name: 'RETRY SAVE' }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.option-row input').first()).toBeChecked();
  } finally {
    await page.unroute(`**/api/attempts/${practice.id}`, failSave).catch(() => undefined);
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${practice.id}`)).ok()).toBeTruthy();
  }

  const fullResponse = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'full', definitionId: 'phase1-full-rehearsal' },
  });
  expect(fullResponse.ok()).toBeTruthy();
  const full = await fullResponse.json() as { id: string };
  expect((await request.post(`http://127.0.0.1:4173/api/attempts/${full.id}/section/submit`)).ok()).toBeTruthy();
  const failTransition = async (route: Route) => route.fulfill({
    status: 503,
    contentType: 'application/json',
    body: JSON.stringify({ error: 'Temporary section start failure' }),
  });

  try {
    await page.route(`**/api/attempts/${full.id}/section/begin`, failTransition);
    await page.goto(`/attempt/${full.id}`);
    await page.getByRole('button', { name: 'START NEXT SECTION' }).click();
    await expect(page.getByRole('alert')).toHaveText('Temporary section start failure');
  } finally {
    await page.unroute(`**/api/attempts/${full.id}/section/begin`, failTransition).catch(() => undefined);
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${full.id}`)).ok()).toBeTruthy();
  }
});

test('a same-turn flag after Next cannot unflag the previous answer while its save is queued', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const started = await request.post(root, {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' },
  });
  expect(started.ok()).toBeTruthy();
  const { id, questionIds, questions } = await started.json() as Attempt;
  const [first, second] = questionIds.VR;
  const choice = questions.find(q => q.id === first)!.options![0].id;
  const url = root + '/' + id;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const flag = page.getByRole('button', { name: 'Flag for review' });
  const next = page.getByRole('button', { name: 'Next', exact: true });
  const status = page.locator('.exam-status');
  const answer = page.getByRole('radio').first();
  const writes: { questionId: string; flagged: boolean }[] = [];
  try {
    await page.route('**/api/attempts/' + id, async route => {
      if (route.request().method() === 'PATCH') {
        const body = route.request().postDataJSON();
        if (body.response) await gate;
        if (body.flag) writes.push(body.flag);
      }
      return route.continue();
    });
    await page.goto('/attempt/' + id);
    await answer.check();
    await flag.click();
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    // Both activations occur before the browser can deliver another task.
    await next.evaluate((button: HTMLButtonElement) => {
      const toolbarFlag = document.querySelector<HTMLButtonElement>('[aria-keyshortcuts="Alt+F"]')!;
      button.click();
      toolbarFlag.click();
    });
    await expect(status).toContainText('2 of 4');
    // If the second question had already rendered it legitimately received
    // the flag. Otherwise activate its newly mounted handler now.
    if (await flag.getAttribute('aria-pressed') === 'false') await flag.click();
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await next.click();
    await expect(status).toContainText('3 of 4');
    release();
    await expect.poll(async () => (await (await request.get(url)).json()).currentIndex).toBe(2);
    expect(writes).toEqual([{ questionId: first, flagged: true }, { questionId: second, flagged: true }]);
    expect(await (await request.get(url)).json()).toMatchObject({
      flags: [first, second], responses: { [first]: choice }, currentIndex: 2,
    });
    await page.reload();
    await expect(status).toContainText('3 of 4');
    await expect(flag).toHaveAttribute('aria-pressed', 'false');
    for (const index of [2, 1]) {
      await page.getByRole('button', { name: 'Previous', exact: true }).click();
      await expect(status).toContainText(index + ' of 4');
      await expect(flag).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(answer).toBeChecked();
    await expect.poll(async () => (await (await request.get(url)).json()).currentIndex).toBe(0);
  } finally {
    release();
    await request.delete(url);
  }
});

test('an acknowledged correction supersedes a failed answer and a lost flag acknowledgement can be replayed safely', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, { data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' } });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as Attempt;
  const url = root + '/' + attempt.id;
  const question = attempt.questions[0];
  let answers = 0;
  let flags = 0;
  await page.route('**/api/attempts/' + attempt.id, async route => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const data = route.request().postDataJSON();
    if (data.response && ++answers === 1) return route.fulfill({ status: 503, json: { error: 'Answer failed' } });
    if (data.flag && ++flags === 1) {
      expect((await route.fetch()).ok()).toBeTruthy();
      return route.fulfill({ status: 502, json: { error: 'Flag response lost' } });
    }
    return route.continue();
  });
  try {
    await page.goto('/attempt/' + attempt.id);
    await page.locator('.option-row').first().click();
    await expect(page.getByRole('alert')).toHaveText('Answer failed');
    await page.locator('.option-row').nth(1).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByRole('button', { name: 'Flag for review' }).click();
    await expect(page.getByRole('alert')).toHaveText('Flag response lost');
    await page.getByRole('button', { name: 'Quit Question Bank' }).click();
    await page.getByRole('button', { name: 'Quit', exact: true }).click();
    await expect(page).toHaveURL(/\/qbank\/history$/);
    expect(answers).toBe(2);
    expect(flags).toBe(2);
    expect(await (await request.get(url)).json()).toMatchObject({
      flags: [question.id], responses: { [question.id]: question.options![1].id }, status: 'active',
    });
  } finally {
    await request.delete(url);
  }
});

test('Practice keeps flag removal reachable during a failed correction and retries each edit independently', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const started = await request.post(root, {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const { id, questionIds, questions } = await started.json() as Attempt;
  const [first, , third] = questionIds.VR;
  const [original, corrected] = questions.find(q => q.id === first)!.options!;
  const url = root + '/' + id;
  const read = async () => await (await request.get(url)).json() as Attempt;
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const flag = button('Flag for review');
  const retry = button('RETRY SAVE');
  const alert = page.getByRole('alert');
  const longError = 'Temporary answer save failure. '.repeat(30).trim();
  let corrections = 0;
  let removals = 0;
  try {
    await page.addInitScript(() => localStorage.setItem('ucat.profile.local.v1', JSON.stringify({ zoom: true })));
    await page.route('**/api/attempts/' + id, route => {
      if (route.request().method() !== 'PATCH') return route.continue();
      const { response, flag } = route.request().postDataJSON();
      if (response?.questionId === first && response.value === corrected.id && ++corrections === 1) {
        return route.fulfill({ status: 503, json: { error: longError } });
      }
      if (flag?.questionId === first && !flag.flagged && ++removals <= 2) {
        return route.fulfill({ status: 503, json: { error: 'Flag removal failed' } });
      }
      return route.continue();
    });
    await page.goto('/attempt/' + id);
    await page.getByRole('radio').first().check();
    await flag.click();
    await page.getByRole('radio').nth(1).check();
    await expect(alert).toHaveText(longError);
    for (const [width, height] of [[1280, 720], [390, 844], [568, 320], [320, 568]]) {
      await page.setViewportSize({ width, height });
      if (width === 390) {
        await button('Zoom in').click();
        await expect(button('Reset zoom')).toHaveText('110%');
      }
      await expect(flag).toBeInViewport({ ratio: 1 });
      await expect(retry).toBeInViewport({ ratio: 1 });
      await expect.poll(() => page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        const error = box('.save-error');
        return error.top >= box('.exam-toolbar').bottom && error.bottom <= box('.exam-body').top + 1;
      })).toBe(true);
    }
    await alert.press('PageDown');
    await expect.poll(() => alert.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
    await flag.click();
    await expect(flag).toHaveAttribute('aria-pressed', 'false');
    await button('Navigator').click();
    await button('Question 3').click();
    await expect(page.locator('.exam-status')).toContainText('3 of 4');
    await flag.click();
    await expect.poll(read).toMatchObject({ currentIndex: 2, flags: [first, third], responses: { [first]: original.id } });
    await retry.click();
    await expect(alert).toHaveText('Flag removal failed');
    expect(await read()).toMatchObject({ currentIndex: 2, flags: [first, third], responses: { [first]: corrected.id } });
    await retry.press('Enter');
    await expect(alert).toHaveCount(0);
    expect([corrections, removals]).toEqual([2, 3]);
    expect(await read()).toMatchObject({ currentIndex: 2, flags: [third], responses: { [first]: corrected.id } });
    await page.reload();
    await expect(page.locator('.exam-status')).toContainText('3 of 4');
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
    await button('Navigator').click();
    await button('Question 1').click();
    await expect(page.getByRole('radio').nth(1)).toBeChecked();
    await expect(flag).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(async () => (await read()).currentIndex).toBe(0);
  } finally {
    await request.delete(url);
  }
});

for (const failures of [1, 2]) {
  test(`Practice saves a missed visit before restoring the latest jump after ${failures} position failure(s)`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api/attempts';
    const started = await request.post(root, {
      data: { activityType: 'practice', section: 'QR', questionCount: 4, mode: 'timed' },
    });
    expect(started.ok()).toBeTruthy();
    const { id } = await started.json() as Attempt;
    const writes: { currentIndex: number; mutationInitiatedAt: number }[] = [];
    let secondVisits = 0;
    try {
      await page.route(`**/api/attempts/${id}`, async route => {
        if (route.request().method() !== 'PATCH') return route.continue();
        const body = route.request().postDataJSON();
        if (body.currentIndex === undefined) return route.continue();
        writes.push(body);
        if (body.currentIndex === 1 && ++secondVisits <= failures) {
          return route.fulfill({ status: 503, json: { error: `Visit failed ${secondVisits}` } });
        }
        return route.continue();
      });
      await page.goto(`/attempt/${id}`);
      await page.getByRole('button', { name: /Next/i }).click();
      const alert = page.getByRole('alert');
      await expect(alert).toHaveText('Visit failed 1');
      await page.getByRole('button', { name: /Navigator/i }).click();
      await page.getByRole('button', { name: 'Question 4' }).click();
      await expect(page.locator('.exam-status')).toContainText('4 of 4');
      if (failures === 2) {
        await expect(alert).toHaveText('Visit failed 2');
        expect(writes.map(write => write.currentIndex)).toEqual([1, 1, 3]);
        expect(await (await request.get(`${root}/${id}`)).json()).toMatchObject({ currentIndex: 3 });
        await page.getByRole('button', { name: 'RETRY SAVE' }).click();
      }
      await expect(alert).toHaveCount(0);
      expect(writes.map(write => write.currentIndex)).toEqual(failures === 1 ? [1, 1, 3] : [1, 1, 3, 1, 3]);
      expect(writes[0].mutationInitiatedAt).toEqual(expect.any(Number));
      expect(writes[1]).toEqual(writes[0]);
      if (failures === 2) expect(writes.slice(3)).toEqual([writes[0], writes[2]]);
      await page.reload();
      await expect(page.locator('.exam-status')).toContainText('4 of 4');
      await page.getByRole('button', { name: /Navigator/i }).click();
      await expect(page.getByRole('table', { name: 'Question status' }).locator('tbody td:nth-child(2)'))
        .toHaveText(['Incomplete', 'Incomplete', 'Unseen', 'Incomplete']);
    } finally {
      expect((await request.delete(`${root}/${id}`)).ok()).toBeTruthy();
    }
  });
}

test('a failed untimed heartbeat cannot permanently block submission', async ({ page, request }) => {
  await page.clock.install();
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, { data: { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' } });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as Attempt;
  let heartbeats = 0;
  await page.route('**/api/attempts/' + attempt.id, async route => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const body = route.request().postDataJSON();
    if (body.elapsedSeconds !== undefined && body.currentIndex === undefined && ++heartbeats === 1) {
      return route.fulfill({ status: 503, json: { error: 'Heartbeat failed' } });
    }
    return route.continue();
  });
  await page.goto('/attempt/' + attempt.id);
  await expect(page.getByRole('timer')).toBeVisible();
  await page.clock.runFor(10_500);
  await expect(page.getByRole('alert')).toHaveText('Heartbeat failed');
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'End Review' }).click();
  await page.getByRole('button', { name: 'Yes', exact: true }).click();
  await expect(page).toHaveURL(new RegExp('/results/' + attempt.id + '$'));
  const saved = await (await request.get(root + '/' + attempt.id)).json() as Attempt;
  expect(saved.elapsedSeconds).toBeGreaterThanOrEqual(10);
  expect(saved.status).toBe('submitted');
});

test('timed Practice advances through clock rollback and catches up on tab and page resume', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as Attempt;
  const deadline = attempt.deadline!;
  const url = root + '/' + attempt.id;
  try {
    await page.clock.install();
    await page.goto('/attempt/' + attempt.id);
    const timer = page.getByRole('timer');
    await expect(timer).toBeVisible();
    await page.clock.pauseAt(new Date(deadline - 4_500));
    await expect(timer).toHaveText('Time remaining 00:05');
    await page.clock.setSystemTime(new Date(deadline - 60_000));
    await page.clock.runFor(1_300);
    await expect(timer).toHaveText('Time remaining 00:04');
    const saved = page.waitForResponse(response => response.url().endsWith('/api/attempts/' + attempt.id)
      && response.request().method() === 'PATCH');
    await page.getByRole('button', { name: 'Next', exact: true }).dispatchEvent('click');
    const position = await saved;
    expect(position.ok()).toBeTruthy();
    const payload = position.request().postDataJSON();
    expect(payload.currentIndex).toBe(1);
    expect(payload.mutationInitiatedAt).toBeGreaterThan(deadline - 3_500);
    expect(payload.mutationInitiatedAt).toBeLessThan(deadline - 3_000);
    await expect(page.locator('.exam-status')).toContainText('2 of 4');

    // Timers remain paused. Resume events alone must reconcile a missed deadline.
    await page.clock.setSystemTime(new Date(deadline + 2_400));
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect(page.getByRole('dialog', { name: 'Time Expired' })).toBeVisible();
    await expect(timer).toHaveText('Overtime 00:02');
    await page.clock.setSystemTime(new Date(deadline - 60_000));
    await page.clock.runFor(2_250);
    await expect(timer).toHaveText('Overtime 00:04');
    await page.clock.setSystemTime(new Date(deadline + 7_400));
    await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
    await expect(timer).toHaveText('Overtime 00:07');
    await expect(page.locator('.exam-status')).toContainText('2 of 4');
  } finally {
    await request.delete(url);
  }
});

test('reloading with an expired Practice observation blocks edits even when the browser clock is behind', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as Attempt;
  const url = root + '/' + attempt.id;
  const deadline = attempt.deadline!;
  const writes: string[] = [];
  try {
    await page.goto('/attempt/' + attempt.id);
    await expect(page.getByRole('timer')).toContainText('Time remaining');
    // Model a warm adapter whose clock already saw expiry before the wall clock rolled back.
    await page.route('**/api/attempts/' + attempt.id, async route => {
      const method = route.request().method();
      if (method !== 'GET') {
        writes.push(method);
        return route.continue();
      }
      const response = await route.fetch();
      const json = await response.json();
      await route.fulfill({ response, json: { ...json, practiceObservedAt: deadline + 5_000 } });
    });
    await page.addInitScript(earlyTime => {
      Date.now = () => earlyTime;
      // Attempt edits on the first mounted question, before relying on modal focus or backdrop.
      const observer = new MutationObserver(() => {
        const answer = document.querySelector<HTMLInputElement>('.option-row input');
        if (!answer) return;
        observer.disconnect();
        answer.click();
        document.querySelector<HTMLButtonElement>('[aria-label="Flag for review"]')!.click();
        document.querySelector<HTMLButtonElement>('.next-button')!.click();
        document.documentElement.dataset.editsAttemptedAt = String(Date.now());
      });
      observer.observe(document, { childList: true, subtree: true });
    }, deadline - 20_000);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-edits-attempted-at', String(deadline - 20_000));
    await expect(page.getByRole('dialog', { name: 'Time Expired' })).toBeVisible();
    await expect(page.getByRole('timer')).toHaveText(/^Overtime 00:(0[5-9]|[1-5]\d)$/);
    await expect(page.locator('.option-row input').first()).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Flag for review' })).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.exam-status')).toContainText('1 of 4');
    expect(await (await request.get(url)).json()).toMatchObject({
      status: 'active', mode: 'timed', currentIndex: 0, flags: [], responses: {},
    });
    expect(writes).toEqual([]);
  } finally {
    await request.delete(url);
  }
});

for (const [rollback, uncertain] of [[10_000, false], [10_000, true], [2_001, false], [2_100, false], [2_200, false]] as const) {
  test(`delayed Practice read across expiry ${uncertain ? 'stops after one inconclusive confirmation' : 'confirms expiry before enabling edits'} after ${rollback}ms rollback`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api/attempts';
    const created = await request.post(root, {
      data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' },
    });
    expect(created.ok()).toBeTruthy();
    const attempt = await created.json() as Attempt;
    const path = '/api/attempts/' + attempt.id;
    const writes: string[] = [];
    page.on('request', req => {
      if (req.url().endsWith(path) && req.method() !== 'GET') writes.push(req.method());
    });
    try {
      await page.addInitScript(({ path, deadline, uncertain, rollback }) => {
        const send = window.fetch.bind(window);
        const elapsed = performance.now.bind(performance);
        let delay = 0;
        let confirmations = 0;
        Date.now = () => deadline - 200 - rollback + delay;
        performance.now = () => elapsed() + delay;
        window.fetch = async (input, init) => {
          if (input !== path || (init?.method ?? 'GET') !== 'GET') return send(input, init);
          // Strict Mode can dispatch two initial reads before either resolves.
          const initial = delay === 0;
          const response = await send(input, init);
          const data = await response.json();
          if (initial) {
            delay = Math.max(delay, 2_200);
            return Response.json({ ...data, practiceObservedAt: deadline - 200 });
          }
          document.documentElement.dataset.confirmations = String(++confirmations);
          if (uncertain && confirmations === 1) {
            delay += 200;
            return Response.json({ ...data, practiceObservedAt: deadline - 100 });
          }
          return Response.json({ ...data, practiceObservedAt: deadline + 2_000 });
        };
        const observer = new MutationObserver(() => {
          const next = document.querySelector<HTMLButtonElement>('.next-button');
          if (!next) return;
          observer.disconnect();
          next.click();
          document.documentElement.dataset.triedMove = 'true';
        });
        observer.observe(document, { childList: true, subtree: true });
      }, { path, deadline: attempt.deadline!, uncertain, rollback });
      await page.goto('/attempt/' + attempt.id);
      const expired = page.getByRole('dialog', { name: 'Time Expired' });
      if (uncertain) {
        await expect(page.getByRole('alert')).toContainText('Could not confirm the remaining Practice time');
        await expect(page.locator('html')).toHaveAttribute('data-confirmations', '1');
        await expect(page.locator('.exam-screen')).toHaveCount(0);
        await expect(expired).toHaveCount(0);
        await page.getByRole('button', { name: 'TRY AGAIN' }).click();
      }
      await expect(expired).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-confirmations', uncertain ? '2' : '1');
      await expect(page.locator('html')).toHaveAttribute('data-tried-move', 'true');
      await expect(page.locator('.exam-status')).toContainText('1 of 4');
      expect(writes).toEqual([]);
    } finally {
      await request.delete(root + '/' + attempt.id);
    }
  });
}

for (const confirmation of ['Quit', 'Yes']) {
  test(`a stale ${confirmation} confirmation cannot bypass the timed Practice decision before the next tick`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api/attempts';
    const created = await request.post(root, {
      data: { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'timed' },
    });
    expect(created.ok()).toBeTruthy();
    const attempt = await created.json() as Attempt;
    const url = root + '/' + attempt.id;
    const writes: string[] = [];
    page.on('request', req => {
      if (req.url().includes('/api/attempts/' + attempt.id) && req.method() !== 'GET') writes.push(req.method());
    });
    try {
      await page.goto('/attempt/' + attempt.id);
      if (confirmation === 'Quit') {
        await page.getByRole('button', { name: 'Quit Question Bank' }).click();
      } else {
        await page.getByRole('button', { name: 'Next', exact: true }).click();
        await page.getByRole('button', { name: 'End Review' }).click();
      }
      const confirm = page.getByRole('dialog').getByRole('button', { name: confirmation, exact: true });
      await confirm.evaluate((button, deadline) => {
        Date.now = () => deadline;
        (button as HTMLButtonElement).click();
      }, attempt.deadline!);
      await expect(page.getByRole('dialog', { name: 'Time Expired' })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(1);
      await expect(page.locator('.question-layout')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Switch to untimed mode' })).toBeEnabled();
      expect(await (await request.get(url)).json()).toMatchObject({ status: 'active', mode: 'timed' });
      expect(writes).toEqual([]);
    } finally {
      await request.delete(url);
    }
  });
}

for (const confirmation of ['Quit', 'Yes']) {
  test(`expiry waits for a pending ${confirmation} save and restores keyboard control on failure`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api';
    const created = await request.post(root + '/attempts', {
      data: { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'timed' },
    });
    expect(created.ok()).toBeTruthy();
    const { id, deadline } = await created.json() as Attempt;
    const path = '/api/attempts/' + id;
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const writes: string[] = [];
    try {
      await page.goto('/attempt/' + id);
      if (confirmation === 'Quit') {
        await page.getByRole('button', { name: 'Quit Question Bank' }).click();
      } else {
        await page.getByRole('button', { name: 'Next', exact: true }).click();
        await page.getByRole('button', { name: 'End Review' }).click();
      }
      await page.route('**' + path, async route => {
        if (route.request().method() !== 'PATCH') return route.continue();
        await pending;
        await route.fulfill({ status: 503, json: { error: 'Final save interrupted' } });
      });
      page.on('request', req => {
        if (req.url().includes(path) && req.method() !== 'GET') writes.push(req.method());
      });
      await page.getByRole('dialog').getByRole('button', { name: confirmation, exact: true }).click();
      await expect.poll(() => writes).toEqual(['PATCH']);
      expect((await request.post(root + '/test/expire/' + id)).ok()).toBeTruthy();
      await page.evaluate(end => { Date.now = () => end; }, deadline!);
      const dialog = page.getByRole('dialog', { name: 'Time Expired' });
      const untimed = dialog.getByRole('button', { name: 'Switch to untimed mode' });
      const submit = dialog.getByRole('button', { name: 'Submit for grading' });
      await expect(dialog).toHaveAttribute('aria-busy', 'true');
      await expect(untimed).toBeDisabled();
      await expect(submit).toBeDisabled();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Tab');
      await expect(dialog).toBeFocused();
      release();
      await expect(dialog.getByRole('alert')).toHaveText('Final save interrupted');
      await expect(dialog).toHaveAttribute('aria-busy', 'false');
      await expect(untimed).toBeFocused();
      await expect(submit).toBeEnabled();
      await page.keyboard.press('Enter');
      await expect(dialog).toBeHidden();
      expect(writes).toEqual(['PATCH', 'POST']);
      expect(await (await request.get(root + '/attempts/' + id)).json()).toMatchObject({ status: 'active', mode: 'untimed' });
    } finally {
      release();
      await request.delete(root + '/attempts/' + id);
    }
  });
}

test('clicks at the deadline before the timer tick cannot strand the timeout decision', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api';
  const created = await request.post(root + '/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' },
  });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as Attempt;
  const url = root + '/attempts/' + attempt.id;
  let writes = 0;
  page.on('request', req => {
    if (req.method() === 'PATCH' && req.url().endsWith('/api/attempts/' + attempt.id)) writes++;
  });
  try {
    await page.goto('/attempt/' + attempt.id);
    await expect(page.locator('.option-row input').first()).toBeVisible();
    expect((await request.post(root + '/test/expire/' + attempt.id)).ok()).toBeTruthy();
    // Dispatch all three interactions in a single turn before setInterval can run.
    await page.evaluate(deadline => {
      Date.now = () => deadline;
      document.querySelector<HTMLInputElement>('.option-row input')!.click();
      document.querySelector<HTMLButtonElement>('[aria-label="Flag for review"]')!.click();
      document.querySelector<HTMLButtonElement>('.next-button')!.click();
    }, attempt.deadline!);
    const dialog = page.getByRole('dialog', { name: 'Time Expired' });
    await dialog.getByRole('button', { name: 'Switch to untimed mode' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('timer')).toContainText('Time elapsed');
    await expect(page.locator('.option-row input').first()).not.toBeChecked();
    await expect(page.getByRole('button', { name: 'Flag for review' })).toHaveAttribute('aria-pressed', 'false');
    expect(writes).toBe(0);
    expect(await (await request.get(url)).json()).toMatchObject({
      mode: 'untimed', currentIndex: 0, flags: [], responses: {},
    });
  } finally {
    await request.delete(url);
  }
});

test('expiry retries the original pre-deadline answer before switching mode and blocks on repeated failure', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api';
  const created = await request.post(root + '/attempts', { data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' } });
  expect(created.ok()).toBeTruthy();
  const attempt = await created.json() as Attempt;
  const url = root + '/attempts/' + attempt.id;
  const timestamps: number[] = [];
  await page.route('**/api/attempts/' + attempt.id, async route => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const data = route.request().postDataJSON();
    if (data.response) {
      timestamps.push(data.mutationInitiatedAt);
      if (timestamps.length <= 2) return route.fulfill({ status: 503, json: { error: 'Answer unavailable' } });
    }
    return route.continue();
  });
  try {
    await page.goto('/attempt/' + attempt.id);
    await page.locator('.option-row').first().click();
    await expect(page.getByRole('alert')).toHaveText('Answer unavailable');
    expect((await request.post(root + '/test/expire/' + attempt.id)).ok()).toBeTruthy();
    await page.evaluate(() => {
      const now = Date.now.bind(Date);
      Date.now = () => now() + 3_600_000;
    });
    const dialog = page.getByRole('dialog', { name: 'Time Expired' });
    const switchMode = dialog.getByRole('button', { name: 'Switch to untimed mode' });
    await switchMode.click();
    await expect.poll(() => timestamps.length).toBe(2);
    await expect(switchMode).toBeEnabled();
    await expect(dialog.getByRole('alert')).toHaveText('Answer unavailable');
    expect((await (await request.get(url)).json()).mode).toBe('timed');
    await switchMode.click();
    await expect(dialog).toHaveCount(0);
    expect(timestamps).toEqual([expect.any(Number), timestamps[0], timestamps[0]]);
    expect(await (await request.get(url)).json()).toMatchObject({
      mode: 'untimed', responses: { [attempt.questions[0].id]: attempt.questions[0].options![0].id },
    });
  } finally {
    await request.delete(url);
  }
});

for (const [activityType, action] of [
  ['practice', 'queued answer'], ['subtest', 'retry'], ['practice', 'Quit'], ['subtest', 'Quit'],
] as const) {
  test(`submission in another tab stops a pending ${activityType} ${action} and opens the saved result`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api/attempts';
    const data = activityType === 'practice' ? { activityType, section: 'VR', questionCount: 4, mode: 'timed' }
      : { activityType, definitionId: 'phase1-vr-mock' };
    const created = await request.post(root, { data });
    expect(created.ok()).toBeTruthy();
    const { id } = await created.json() as Attempt;
    const url = root + '/' + id;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let writes = 0;
    await page.route('**/api/attempts/' + id, async route => {
      if (route.request().method() !== 'PATCH') return route.continue();
      writes++;
      if (action === 'retry' && writes === 1) return route.fulfill({ status: 503, json: { error: 'Save interrupted' } });
      await gate;
      return route.continue();
    });
    try {
      await page.goto('/attempt/' + id);
      if (action === 'Quit') {
        await page.getByRole('button', { name: 'Quit Question Bank' }).click();
        await page.getByRole('button', { name: 'Quit', exact: true }).click();
      } else {
        await page.locator('.option-row').first().click();
        if (action === 'retry') {
          await expect(page.getByRole('alert')).toHaveText('Save interrupted');
          await page.getByRole('button', { name: 'RETRY SAVE' }).click();
        }
        await page.getByRole('button', { name: 'Flag for review' }).click();
        await page.getByRole('button', { name: 'Next', exact: true }).click();
        await expect(page.locator('.exam-status')).toContainText('2 of');
      }
      const expectedWrites = action === 'retry' ? 2 : 1;
      await expect.poll(() => writes).toBe(expectedWrites);
      const submitted = await request.post(url + '/submit');
      expect(submitted.ok()).toBeTruthy();
      const { score, submittedAt } = await submitted.json() as Attempt;
      release();
      await expect(page).toHaveURL('/results/' + id);
      await expect(page.locator('.exam-screen')).toHaveCount(0);
      expect(writes).toBe(expectedWrites);
      const saved = await (await request.get(url)).json() as Attempt;
      expect(saved).toMatchObject({ status: 'submitted', score, submittedAt, currentIndex: 0, flags: [] });
      expect(saved.responses).toEqual({});
    } finally {
      release();
    }
  });
}

test('initial load retry and a delayed save error stay scoped to the original visit', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const create = async (section: string) => {
    const response = await request.post(root, { data: { activityType: 'practice', section, questionCount: 4, mode: 'untimed' } });
    expect(response.ok()).toBeTruthy();
    return response.json() as Promise<Attempt>;
  };
  const first = await create('VR');
  const second = await create('QR');
  let online = false;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const path = '/api/attempts/' + first.id;
  await page.route('**' + path, async route => {
    if (route.request().method() === 'GET') {
      if (online) return route.continue();
      return route.fulfill({ status: 503, json: { error: 'Attempt temporarily unavailable' } });
    }
    if (route.request().method() !== 'PATCH' || !route.request().postDataJSON().response) return route.continue();
    await gate;
    return route.fulfill({ status: 503, json: { error: 'Old save failed' } });
  });
  const visit = async (attempt: Attempt) => {
    await page.evaluate(id => {
      window.history.pushState({}, '', '/attempt/' + id);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, attempt.id);
    await expect(page.locator('.exam-title')).toContainText(attempt.label);
  };
  try {
    await page.goto('/attempt/' + first.id);
    await expect(page.getByRole('alert')).toContainText('Attempt temporarily unavailable');
    online = true;
    await page.getByRole('button', { name: 'TRY AGAIN' }).click();
    const started = page.waitForRequest(r => r.url().endsWith(path) && r.method() === 'PATCH');
    await page.locator('.option-row').first().click();
    await started;
    await visit(second);
    await visit(first);
    const failed = page.waitForResponse(r => r.url().endsWith(path) && r.status() === 503);
    release();
    await failed;
    await page.getByRole('button', { name: 'Quit Question Bank' }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await page.getByRole('button', { name: 'Quit', exact: true }).click();
    await expect(page).toHaveURL(/\/qbank\/history$/);
  } finally {
    release();
    await request.delete(root + '/' + first.id);
    await request.delete(root + '/' + second.id);
  }
});

test('local mock final Next opens review without ending the section or grading', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  for (const [activityType, definitionId] of [['subtest', 'phase1-vr-mock'], ['full', 'phase1-full-rehearsal']]) {
    const created = await request.post(root, { data: { activityType, definitionId } });
    expect(created.ok()).toBeTruthy();
    const attempt = await created.json() as Attempt;
    const url = root + '/' + attempt.id;
    try {
      expect((await request.patch(url, { data: { currentIndex: attempt.questionIds.VR.length - 1 } })).ok()).toBeTruthy();
      await page.setViewportSize({ width: 568, height: 320 });
      await page.goto('/attempt/' + attempt.id);
      await page.getByRole('button', { name: 'Flag for review' }).click();
      await page.getByRole('radio').first().check();
      const next = page.getByRole('button', { name: 'Next', exact: true });
      await next.press('Enter');
      const dialog = page.getByRole('dialog', { name: 'Question Navigator' });
      const end = dialog.getByRole('button', { name: 'END REVIEW' });
      const flagged = dialog.getByRole('button', { name: 'Review Flagged' });
      await flagged.click();
      const total = attempt.questionIds.VR.length;
      for (const cancel of ['Escape', 'CANCEL']) {
        await expect(dialog.locator('.navigator-grid button')).toHaveCount(1);
        await expect(dialog.locator('.navigator-grid button')).toHaveAccessibleName(`Question ${total}, answered, flagged`);
        await end.press('Enter');
        await expect(dialog).toHaveCount(0);
        const confirmation = page.getByRole('dialog', { name: activityType === 'full' ? 'End this section?' : 'End review?' });
        await expect(confirmation).toContainText(`${total - 1} incomplete question`);
        if (cancel === 'Escape') await expectDecisionTypography(confirmation);
        const back = confirmation.getByRole('button', { name: 'CANCEL' });
        await expect(back).toBeFocused();
        if (cancel === 'Escape') await page.keyboard.press('Escape');
        else await back.click();
        await expect(end).toBeFocused();
        await expect(flagged).toHaveAttribute('aria-pressed', 'true');
      }
      await page.keyboard.press('Escape');
      await expect(next).toBeFocused();
      await next.press('Enter');
      await expect(dialog.getByRole('button', { name: 'Review All' })).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Escape');
      expect(await (await request.get(url)).json()).toMatchObject({ status: 'active', currentSection: 0, submittedAt: null });
    } finally {
      await request.delete(url);
    }
  }
});

test('isolated Full Mock handoffs survive reload and catalogue round trips without duplicate transitions', async ({ page, request }) => {
  test.setTimeout(60_000);
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'full', definitionId: 'phase1-full-rehearsal' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as Attempt;
  const sections = ['VR', 'DM', 'QR', 'SJT'] as const;
  const globalIds = sections.flatMap(section => attempt.questionIds[section]);
  const sectionStarts = new Map<number, string>();
  const recordSectionStart = async (section: typeof sections[number]) => {
    const ids = attempt.questionIds[section];
    await expect(page.locator('.exam-status')).toContainText(`1 of ${ids.length}`);
    const number = globalIds.indexOf(ids[0]) + 1;
    expect(number).toBeGreaterThan(0);
    sectionStarts.set(number, await page.locator('.answer-pane h2').innerText());
  };
  let sectionSubmits = 0;
  let sectionBegins = 0;
  const countSectionSubmit = async (route: Route) => {
    sectionSubmits += 1;
    await route.continue();
  };
  const countSectionBegin = async (route: Route) => {
    sectionBegins += 1;
    await route.continue();
  };
  await page.route(`**/api/attempts/${attempt.id}/section/submit`, countSectionSubmit);
  await page.route(`**/api/attempts/${attempt.id}/section/begin`, countSectionBegin);

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/attempt/${attempt.id}`);
    await expect(page.locator('.exam-screen')).toBeVisible();
    await recordSectionStart('VR');
    await page.getByRole('button', { name: 'Navigator' }).click();
    const navigator = page.getByRole('dialog', { name: 'Question Navigator' });
    const endReview = navigator.getByRole('button', { name: 'END REVIEW' });
    await endReview.click();
    const endDialog = page.getByRole('dialog', { name: 'End this section?' });
    await expect(endDialog).toContainText('This section will be locked and cannot be reopened.');
    await endDialog.getByRole('button', { name: 'CANCEL' }).click();
    await expect(navigator).toBeVisible();
    await expect(endReview).toBeFocused();

    await endReview.click();
    const endSection = endDialog.getByRole('button', { name: 'END SECTION' });
    await endSection.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await expect(page.locator('.transition-screen')).toHaveAttribute('data-evidence-state', 'isolated-rehearsal');
    expect(sectionSubmits).toBe(1);
    await expect(page.getByRole('heading', { name: 'Verbal Reasoning' })).toBeVisible();
    const startNext = page.getByRole('button', { name: 'START NEXT SECTION' });
    await expect(startNext).toBeFocused();

    for (const viewport of [
      { width: 1024, height: 768 },
      { width: 600, height: 800 },
      { width: 390, height: 844 },
      { width: 320, height: 700 },
    ]) {
      await page.setViewportSize(viewport);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expect.poll(() => page.locator('.transition-card').evaluate((element) => {
        const box = element.getBoundingClientRect();
        return box.left >= 0 && box.right <= window.innerWidth;
      })).toBe(true);
    }

    await page.reload();
    await expect(page.locator('.transition-screen')).toBeVisible();
    await expect(startNext).toBeFocused();
    await page.goto('/ucat/qbank/full-exam-mocks');
    const rehearsal = page.locator('.mock-row.rehearsal');
    await expect(rehearsal.getByRole('button', { name: 'CONTINUE' })).toBeVisible();
    await rehearsal.getByRole('button', { name: 'CONTINUE' }).click();
    await expect(page.locator('.transition-screen')).toBeVisible();
    await expect(startNext).toBeFocused();

    await startNext.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await expect(page.locator('.exam-screen')).toBeVisible();
    await expect(page.locator('.question-layout.question-dm')).toBeVisible();
    await recordSectionStart('DM');
    expect(sectionBegins).toBe(1);
    const active = await (await request.get(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).json() as {
      status: string;
      currentSection: number;
      lockedSections: string[];
    };
    expect(active).toMatchObject({ status: 'active', currentSection: 1 });
    expect(active.lockedSections).toContain('VR');

    for (let section = 1; section < 3; section += 1) {
      const ended = await request.post(`http://127.0.0.1:4173/api/attempts/${attempt.id}/section/submit`);
      expect(ended.ok()).toBeTruthy();
      expect((await ended.json() as { status: string }).status).toBe('transition');
      const begun = await request.post(`http://127.0.0.1:4173/api/attempts/${attempt.id}/section/begin`);
      expect(begun.ok()).toBeTruthy();
      expect(await begun.json()).toMatchObject({ status: 'active', currentSection: section + 1 });
      if (section === 1) {
        await page.reload();
        await expect(page.locator('.question-layout.question-qr')).toBeVisible();
        await recordSectionStart('QR');
      }
    }

    await page.reload();
    await expect(page.locator('.question-layout.question-sjt')).toBeVisible();
    await recordSectionStart('SJT');
    await page.getByRole('button', { name: 'Navigator' }).click();
    await page.getByRole('dialog', { name: 'Question Navigator' }).getByRole('button', { name: 'END REVIEW' }).click();
    const submitDialog = page.getByRole('dialog', { name: 'Submit full mock?' });
    await expect(submitDialog).toContainText('All sections will remain locked and the final result will be created once.');
    const submit = submitDialog.getByRole('button', { name: 'SUBMIT' });
    await submit.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await expect(page).toHaveURL(new RegExp(`/results/${attempt.id}$`));
    expect(sectionSubmits).toBe(2);
    const submitted = await (await request.get(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).json() as Attempt;
    expect(submitted.status).toBe('submitted');
    expect(submitted.submittedAt).toBeTruthy();
    // Each active section restarts at one. Review uses one sequence across
    // the entire submission, even after another question was last reviewed.
    expect(submitted.review?.map(question => question.id)).toEqual(globalIds);
    expect(sectionStarts.size).toBe(sections.length);
    const marks = page.getByRole('group', { name: 'Per-question outcomes' });
    await expect(marks.getByRole('link')).toHaveCount(globalIds.length);
    for (const [number, prompt] of [...sectionStarts].reverse()) {
      await marks.getByText(String(number), { exact: true }).click();
      await expect(page).toHaveURL(`/review/${attempt.id}/${number}`);
      await expect(page.locator('.review-answer h2')).toHaveText(prompt);
      await expect(page.locator('.review-pagination [aria-current="page"]')).toHaveText(String(number));
      await page.getByRole('link', { name: 'Back to results' }).click();
      await expect(page).toHaveURL(`/results/${attempt.id}`);
    }

    await page.goto('/ucat/qbank/history/full-exam');
    const completed = page.locator('.history-row', { hasText: 'Full Diagnostic Mock — Phase 1 Rehearsal' });
    await expect(completed.getByRole('button', { name: 'REVIEW' })).toBeVisible();
    const historyRetry = completed.getByRole('button', { name: 'RETRY' });
    const writes: string[] = [];
    page.on('request', request => { if (request.method() === 'POST') writes.push(request.url()); });
    await historyRetry.click();
    const savedSections = page.getByRole('dialog', { name: 'Retry missed questions' });
    await expect(savedSections).toBeVisible();
    await savedSections.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(savedSections).toBeHidden();
    await expect(historyRetry).toBeFocused();
    expect(writes).toEqual([]);
    expect((await (await request.get(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).json()).score).toEqual(submitted.score);
  } finally {
    await page.unroute(`**/api/attempts/${attempt.id}/section/submit`, countSectionSubmit).catch(() => undefined);
    await page.unroute(`**/api/attempts/${attempt.id}/section/begin`, countSectionBegin).catch(() => undefined);
    await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`);
  }
});

test('timing list keeps its own scroll and yields to the expiry decision', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api';
  const start = await request.post(root + '/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'timed' },
  });
  expect(start.ok()).toBeTruthy();
  const { id, deadline } = await start.json() as Attempt;
  const url = root + '/attempts/' + id;
  try {
    await page.setViewportSize({ width: 390, height: 480 });
    await page.route('**/api/attempts/' + id, async route => {
      if (route.request().method() !== 'GET') return route.continue();
      const response = await route.fetch();
      const body = await response.json() as Attempt;
      const stimulus = Array.from({ length: 20 }, (_, i) => 'Sample paragraph ' + (i + 1) + ' for the keyboard scrolling test.').join('\n\n');
      await route.fulfill({ response, json: { ...body, questions: body.questions.map(item => ({ ...item, stimulus })) } });
    });
    await page.goto('/attempt/' + id);
    await page.getByRole('button', { name: 'Question timing' }).click();
    await page.getByRole('button', { name: 'TIMING TRAINER', exact: true }).click();
    const clock = page.getByRole('button', { name: 'Time by question', exact: true });
    await clock.click();
    const list = page.locator('.visit-live .visit-list');
    const rows = list.getByRole('button');
    await expect(rows).toHaveCount(4);
    const first = rows.first();
    await first.focus();
    const question = page.locator('.question-layout');
    await expect.poll(() => question.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    const before = await question.evaluate(el => el.scrollTop);
    const offset = () => list.evaluate(el => el.scrollTop);
    for (const [down, up] of [['PageDown', 'PageUp'], ['ArrowDown', 'ArrowUp']]) {
      await page.keyboard.press(down);
      await expect(rows.nth(1)).toBeFocused();
      await expect.poll(offset).toBe(48);
      expect(await question.evaluate(el => el.scrollTop)).toBe(before);
      await page.keyboard.press(up);
      await expect(first).toBeFocused();
      await expect.poll(offset).toBe(0);
      expect(await question.evaluate(el => el.scrollTop)).toBe(before);
    }
    await page.keyboard.press('End');
    await expect(rows.last()).toBeFocused();
    await expect.poll(offset).toBe(144);
    await page.keyboard.press('Home');
    await expect(first).toBeFocused();
    await expect.poll(offset).toBe(0);
    expect(await question.evaluate(el => el.scrollTop)).toBe(before);
    for (const key of ['a', 'b', 'c']) await page.keyboard.press(key);
    await expect(first).toBeFocused();
    await expect(page.locator('.option-row.selected')).toHaveCount(0);
    await page.keyboard.press('Alt+c');
    await expect(page.getByRole('button', { name: 'Close calculator' })).toBeFocused();
    expect((await request.post(root + '/test/expire/' + id)).ok()).toBeTruthy();
    await page.evaluate(end => {
      const previous = Date.now;
      try {
        Date.now = () => end;
        window.dispatchEvent(new Event('pageshow'));
      } finally { Date.now = previous; }
    }, deadline!);
    const decision = page.getByRole('dialog', { name: 'Time Expired' });
    const resume = decision.getByRole('button', { name: 'Switch to untimed mode' });
    await expect(page.locator('.calculator')).toHaveCount(0);
    await expect(resume).toBeFocused();
    for (const key of ['Escape', 'a', 'Alt+c', 'Alt+n', 'Alt+f']) await page.keyboard.press(key);
    await expect(resume).toBeFocused();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await expect(clock).toHaveAttribute('aria-expanded', 'true');
    expect(await (await request.get(url)).json()).toMatchObject({ currentIndex: 0, responses: {}, flags: [] });
    await page.keyboard.press('Enter');
    await expect(decision).toBeHidden();
    await first.focus();
    await page.keyboard.press('ArrowDown');
    await expect(rows.nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('.exam-status')).toContainText('2 of 4');
    await expect(clock).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Alt+n');
    await expect(page.locator('.exam-status')).toContainText('3 of 4');
    await page.keyboard.press('a');
    await expect(page.getByRole('radio').first()).toBeChecked();
    await expect.poll(async () => (await (await request.get(url)).json()).currentIndex).toBe(2);
  } finally {
    await request.delete(url);
  }
});

test('VR scrolling and responsive reflow remain contained through no-refresh resizing', async ({ page, request }) => {
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };
  let navigations = 0;
  page.on('request', (candidate) => { if (candidate.isNavigationRequest()) navigations += 1; });
  await page.route(`**/api/attempts/${attempt.id}`, async (route) => {
    const response = await route.fetch();
    if (route.request().method() !== 'GET') return route.fulfill({ response });
    const body = await response.json() as {
      currentIndex: number;
      questionIds: Record<'VR', string[]>;
      questions: Array<{ id: string; stimulus?: string }>;
    };
    const currentId = body.questionIds.VR[body.currentIndex];
    const current = body.questions.find((question) => question.id === currentId)!;
    current.stimulus = Array.from({ length: 18 }, (_, index) => `Synthetic passage paragraph ${index + 1}. This generated text verifies local scrolling without using a source bank.`).join('\n\n');
    await route.fulfill({ response, json: body });
  });

  try {
    await page.setViewportSize({ width: 1440, height: 700 });
    await page.goto(`/attempt/${attempt.id}`);
    const stimulus = page.locator('.stimulus-pane');
    await expect.poll(() => stimulus.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
    await page.keyboard.press('PageDown');
    await expect.poll(() => stimulus.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await page.keyboard.press('PageUp');
    await expect.poll(() => stimulus.evaluate((element) => element.scrollTop)).toBe(0);
    await page.keyboard.press('ArrowDown');
    await expect.poll(() => stimulus.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
    await expect(page.locator('.option-row.selected')).toHaveCount(0);

    await page.setViewportSize({ width: 1024, height: 700 });
    await expect(page.locator('.question-divider')).toBeVisible();
    await expect.poll(() => stimulus.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);

    for (const width of [768, 390]) {
      await page.setViewportSize({ width, height: 700 });
      await expect(page.locator('.question-divider')).toBeHidden();
      const mobileScroll = page.locator('.question-layout');
      const bodyMetrics = await mobileScroll.evaluate((element) => ({
        scrollable: element.scrollHeight > element.clientHeight,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      }));
      expect(bodyMetrics.scrollable).toBe(true);
      expect(bodyMetrics.overflow).toBeLessThanOrEqual(1);
      const offset = () => mobileScroll.evaluate(element => element.scrollTop);
      await expect.poll(offset).toBe(0);
      // Exercise the first user scroll at the breakpoint, including the
      // pending resize observation that can run after the key event.
      await page.keyboard.press('PageDown');
      await expect.poll(offset).toBeGreaterThan(0);
      const settledOffset = await mobileScroll.evaluate(element => new Promise<number>(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(element.scrollTop)));
      }));
      expect(settledOffset).toBeGreaterThan(0);
      await page.keyboard.press('PageUp');
      await expect.poll(offset).toBe(0);
    }

    await page.setViewportSize({ width: 1440, height: 700 });
    await expect(page.locator('.question-divider')).toBeVisible();
    await expect(page.locator('.option-row').first()).toBeVisible();
    expect(navigations).toBe(1);
  } finally {
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).ok()).toBeTruthy();
  }
});

// A missing action used to pass the containment checks because they only
// examined buttons that were already visible. Verify every enabled target.
async function expectExamFooter(page: Page, firstQuestion: boolean) {
  const footer = page.locator('.exam-footer');
  const labels = ['Quit Question Bank', ...(firstQuestion ? [] : ['Previous']), 'Navigator', 'Next'];
  await expect(footer.getByRole('button')).toHaveCount(labels.length);
  for (const name of labels) await expect(footer.getByRole('button', { name, exact: true })).toBeEnabled();
  const targets = await footer.evaluate(element => {
    const box = element.getBoundingClientRect();
    let edge = 0;
    return Array.from(element.querySelectorAll<HTMLButtonElement>('button:enabled')).map(button => {
      const b = button.getBoundingClientRect();
      const inside = b.left >= edge && b.right <= innerWidth && b.top >= box.top && b.bottom <= innerHeight
        && b.height >= 35 && b.width >= 32 && button.scrollWidth <= button.clientWidth + 1;
      const hit = [b.left + 2, b.left + b.width / 2, b.right - 2]
        .every(x => button.contains(document.elementFromPoint(x, b.top + b.height / 2)));
      edge = b.right;
      return { name: button.innerText.trim(), inside, hit };
    });
  });
  expect(targets).toEqual(labels.map(name => ({ name, inside: true, hit: true })));
}

test('compact Practice keeps Quit, keyboard return and History resume through live resizing', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' },
  });
  expect(created.ok()).toBeTruthy();
  const { id, label, questionIds } = await created.json() as Attempt;
  try {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(`/attempt/${id}`);
    await expectExamFooter(page, true);
    const next = page.getByRole('button', { name: 'Next', exact: true });
    await next.click();
    await expect(page.locator('.exam-status')).toContainText('2 of 4');
    const choice = page.getByRole('radio').first();
    await choice.check();
    const flag = page.getByRole('button', { name: 'Flag for review' });
    await flag.click();
    const quit = page.getByRole('button', { name: 'Quit Question Bank', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Quit QBank Attempt' });
    const confirm = dialog.getByRole('button', { name: 'Quit', exact: true });
    const resume = dialog.getByRole('button', { name: 'Continue attempt' });
    for (const width of [320, 321, 390, 449, 450, 480, 510, 530, 539, 540, 541, 560, 561, 568, 768]) {
      await page.setViewportSize({ width, height: width === 568 ? 320 : 700 });
      await expectExamFooter(page, false);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await quit.press('Enter');
    await expect(confirm).toBeFocused();
    await page.setViewportSize({ width: 568, height: 320 });
    await page.keyboard.press('Shift+Tab');
    await expect(resume).toBeFocused();
    await expect(resume).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(quit).toBeFocused();
    await page.setViewportSize({ width: 320, height: 568 });
    await quit.click();
    await resume.click();
    await expect(quit).toBeFocused();
    await expect(choice).toBeChecked();
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await next.click();
    await next.click();
    await expect(page.locator('.exam-status')).toContainText('4 of 4');
    await expectExamFooter(page, false);
    const previous = page.getByRole('button', { name: 'Previous', exact: true });
    await previous.click();
    await previous.click();
    await expect(page.locator('.exam-status')).toContainText('2 of 4');
    await quit.click();
    await confirm.click();
    await expect(page).toHaveURL('/ucat/qbank/history');
    const saved = await (await request.get(`${root}/${id}`)).json() as Attempt;
    expect(saved).toMatchObject({ status: 'active', currentIndex: 1, submittedAt: null, flags: [questionIds.VR[1]] });
    expect(Object.keys(saved.responses)).toEqual([questionIds.VR[1]]);
    await page.getByRole('article').filter({ has: page.getByText(label, { exact: true }) })
      .getByRole('button', { name: 'CONTINUE' }).click();
    await expect(page).toHaveURL(`/attempt/${id}`);
    await page.reload();
    await expect(page.locator('.exam-status')).toContainText('2 of 4');
    await expect(choice).toBeChecked();
    await expect(flag).toHaveAttribute('aria-pressed', 'true');
    await expectExamFooter(page, false);
  } finally {
    expect((await request.delete(`${root}/${id}`)).ok()).toBeTruthy();
  }
});

for (const [activityType, definitionId] of [['subtest', 'phase1-vr-mock'], ['full', 'phase1-full-rehearsal']]) {
  test(`compact ${activityType} rehearsal retains all footer targets and closes its navigator safely`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api/attempts';
    const created = await request.post(root, { data: { activityType, definitionId } });
    expect(created.ok()).toBeTruthy();
    const { id, questionIds, deadline, label } = await created.json() as Attempt;
    const history = '/ucat/qbank/history/' + (activityType === 'full' ? 'full-exam' : 'subtest');
    const submissions: string[] = [];
    page.on('request', req => {
      if (req.method() === 'POST' && req.url().includes('/api/attempts')) submissions.push(req.url());
    });
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    try {
      await page.goto(`/attempt/${id}`);
      await page.getByRole('button', { name: 'Next', exact: true }).click();
      const quit = page.getByRole('button', { name: 'Quit Question Bank' });
      const openNavigator = page.getByRole('button', { name: 'Navigator', exact: true });
      const navigator = page.getByRole('dialog', { name: 'Question Navigator' });
      const panel = navigator.locator('.navigator-panel');
      for (const [width, height] of [[320, 568], [390, 844], [560, 700], [568, 320], [768, 700]]) {
        await page.setViewportSize({ width, height });
        await expectExamFooter(page, false);
        await openNavigator.click();
        await expect(navigator).toBeVisible();
        await expect(panel.locator('.navigator-legend span')).toHaveText(['Answered', 'Incomplete', 'Flagged']);
        await expect(panel.locator('.navigator-tabs button')).toHaveCount(3);
        await expect(panel.locator('.navigator-grid button')).toHaveCount(questionIds.VR.length);
        await expect(panel.locator('footer button')).toHaveCount(2);
        await expect.poll(() => panel.evaluate(element => {
          const bounds = element.getBoundingClientRect();
          const grid = element.querySelector('.navigator-grid')!.getBoundingClientRect();
          return Array.from(element.querySelectorAll('.navigator-legend span, button')).filter(control => {
            const rect = control.getBoundingClientRect();
            const region = control.closest('.navigator-grid') ? grid : bounds;
            return !rect.width || !rect.height || rect.left < region.left - 0.5 || rect.right > region.right + 0.5
              || rect.top < region.top - 0.5 || rect.bottom > region.bottom + 0.5
              || !control.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
          }).map(control => control.getAttribute('aria-label') ?? control.textContent);
        })).toEqual([]);
        await navigator.getByRole('button', { name: 'CANCEL' }).click();
        await expect(openNavigator).toBeFocused();
        await expect(page.locator('.exam-status')).toContainText('2 of');
      }
      expect(await (await request.get(`${root}/${id}`)).json()).toMatchObject({ status: 'active', submittedAt: null });
      await page.setViewportSize({ width: 320, height: 568 });
      const dialog = page.getByRole('dialog', { name: 'Quit rehearsal?' });
      const confirm = dialog.getByRole('button', { name: 'Quit', exact: true });
      const resume = dialog.getByRole('button', { name: 'Continue attempt' });
      await quit.press('Enter');
      await expect(navigator).toHaveCount(0);
      await expect(dialog).toContainText('The timer continues');
      await expectDecisionTypography(dialog);
      await expect(confirm).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(quit).toBeFocused();
      await quit.click();
      await resume.click();
      await expect(quit).toBeFocused();
      const choice = page.getByRole('radio').first();
      const flag = page.getByRole('button', { name: 'Flag for review' });
      let writes = 0;
      await page.route(`**/api/attempts/${id}`, async route => {
        const req = route.request();
        if (req.method() === 'PATCH') {
          writes++;
          if (req.postDataJSON().response) await pending;
        }
        await route.continue();
      });
      await choice.check();
      await flag.click();
      await quit.click();
      await confirm.click();
      await expect(confirm).toBeDisabled();
      await expect(resume).toBeDisabled();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeVisible();
      await expect.poll(() => writes).toBe(1);
      await expect(page).toHaveURL(`/attempt/${id}`);
      release();
      await expect(page).toHaveURL(history);
      expect(writes).toBe(3);
      const saved = await (await request.get(`${root}/${id}`)).json() as Attempt;
      expect(saved).toMatchObject({
        status: 'active', submittedAt: null, currentSection: 0, currentIndex: 1,
        deadline, lockedSections: [], flags: [questionIds.VR[1]],
      });
      expect(Object.keys(saved.responses)).toEqual([questionIds.VR[1]]);
      expect(saved.score).toBeUndefined();
      const row = page.getByRole('article').filter({ has: page.getByText(label, { exact: true }) });
      await row.getByRole('button', { name: 'CONTINUE' }).click();
      await expect(page).toHaveURL(`/attempt/${id}`);
      await page.reload();
      await expect(page.locator('.exam-status')).toContainText('2 of');
      await expect(choice).toBeChecked();
      await expect(flag).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('timer')).toContainText('Time remaining');
      expect(await (await request.get(`${root}/${id}`)).json()).toMatchObject({ status: 'active', deadline });
      expect(submissions).toEqual([]);
    } finally {
      release();
      expect((await request.delete(`${root}/${id}`)).ok()).toBeTruthy();
    }
  });
}

test('a delayed rehearsal exit cannot navigate away from a newer route', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api/attempts';
  const created = await request.post(root, { data: { activityType: 'subtest', definitionId: 'phase1-vr-mock' } });
  expect(created.ok()).toBeTruthy();
  const { id, deadline } = await created.json() as Attempt;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  try {
    await page.goto(`/attempt/${id}`);
    await page.getByRole('button', { name: 'Quit Question Bank' }).click();
    const dialog = page.getByRole('dialog', { name: 'Quit rehearsal?' });
    await expect(dialog).toBeVisible();
    await page.route(`**/api/attempts/${id}`, async route => {
      if (route.request().method() === 'PATCH') await pending;
      await route.continue();
    });
    const write = page.waitForRequest(req => req.method() === 'PATCH' && req.url().endsWith('/api/attempts/' + id));
    await dialog.getByRole('button', { name: 'Quit', exact: true }).click();
    await write;
    await page.evaluate(() => {
      history.pushState({}, '', '/ucat/qbank/practice/subtest');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await expect(page.getByRole('heading', { name: 'Subtest', exact: true })).toBeVisible();
    const finished = page.waitForResponse(res => res.url().endsWith('/api/attempts/' + id) && res.request().method() === 'PATCH');
    release();
    expect((await finished).ok()).toBeTruthy();
    expect(await (await request.get(`${root}/${id}`)).json()).toMatchObject({ status: 'active', deadline });
    await expect(page).toHaveURL('/ucat/qbank/practice/subtest');
  } finally {
    release();
    expect((await request.delete(`${root}/${id}`)).ok()).toBeTruthy();
  }
});

for (const [activityType, definitionId] of [['subtest', 'phase1-vr-mock'], ['full', 'phase1-full-rehearsal']]) {
  test(`timed ${activityType} rehearsal blocks edits across clock rollback before the expiry tick`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api';
    const created = await request.post(root + '/attempts', { data: { activityType, definitionId } });
    expect(created.ok()).toBeTruthy();
    const { id, deadline } = await created.json() as Attempt;
    const path = '/api/attempts/' + id;
    const edits: string[] = [];
    try {
      await page.clock.install({ time: new Date(deadline! - 60_000) });
      await page.clock.pauseAt(new Date(deadline! - 10_000));
      // Make the observation newer than the browser clock on both the initial
      // read and the next section's POST. Expiry is between 250 ms ticks.
      await page.route('**' + path + '**', async route => {
        const req = route.request();
        if (req.method() === 'PATCH') edits.push(req.method());
        if (req.method() !== 'GET' && !req.url().endsWith('/section/begin')) return route.continue();
        const response = await route.fetch();
        const value = await response.json() as Attempt;
        if (value.status !== 'active') return route.fulfill({ response });
        return route.fulfill({ response, json: { ...value, practiceObservedAt: value.deadline! - 4_550 } });
      });
      await page.goto('/attempt/' + id);
      const timer = page.getByRole('timer');
      await expect(timer).toHaveText('Time remaining 00:05');
      await page.clock.setSystemTime(new Date(deadline! - 3_600_000));
      await page.clock.runFor(1_300);
      await expect(timer).toHaveText('Time remaining 00:04');
      expect((await request.post(root + '/test/expire/' + id)).ok()).toBeTruthy();
      await page.clock.runFor(3_300);
      await expect(timer).toHaveText('Time remaining 00:01');
      await page.evaluate(() => {
        document.querySelector<HTMLInputElement>('.option-row input')!.click();
        document.querySelector<HTMLButtonElement>('[aria-label="Flag for review"]')!.click();
        document.querySelector<HTMLButtonElement>('.next-button')!.click();
      });
      await expect(page.locator('.option-row input').first()).not.toBeChecked();
      await expect(page.getByRole('button', { name: 'Flag for review' })).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('.exam-status')).toContainText('1 of');
      await page.clock.runFor(250);
      if (activityType === 'full') {
        const start = page.getByRole('button', { name: 'START NEXT SECTION' });
        await expect(start).toBeVisible();
        await start.dispatchEvent('click');
        await expect(page.locator('.question-layout.question-dm')).toBeVisible();
        await expect(timer).toHaveText('Time remaining 00:05');
        await page.clock.runFor(1_300);
        await expect(timer).toHaveText('Time remaining 00:04');
      } else await expect(page).toHaveURL('/results/' + id);
      await expect(page.getByRole('button', { name: 'Switch to untimed mode' })).toHaveCount(0);
      expect(edits).toEqual([]);
    } finally {
      await page.unroute('**' + path + '**');
      await request.delete(root + '/attempts/' + id);
    }
  });
}

test('an expired full rehearsal cannot carry an open Quit confirmation into the next section', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api';
  const created = await request.post(root + '/attempts', { data: { activityType: 'full', definitionId: 'phase1-full-rehearsal' } });
  expect(created.ok()).toBeTruthy();
  const { id, deadline } = await created.json() as Attempt;
  try {
    await page.goto(`/attempt/${id}`);
    await page.getByRole('button', { name: 'Quit Question Bank' }).click();
    const dialog = page.getByRole('dialog', { name: 'Quit rehearsal?' });
    await expect(dialog).toBeVisible();
    expect((await request.post(`${root}/test/expire/${id}`)).ok()).toBeTruthy();
    await dialog.getByRole('button', { name: 'Quit', exact: true }).evaluate((button: HTMLButtonElement, end) => {
      const previous = Date.now;
      try {
        Date.now = () => end;
        button.click();
        window.dispatchEvent(new Event('pageshow'));
      } finally { Date.now = previous; }
    }, deadline!);
    await expect(page.getByRole('button', { name: 'START NEXT SECTION' })).toBeFocused();
    await page.getByRole('button', { name: 'START NEXT SECTION' }).click();
    await expect(page.locator('.question-layout.question-dm')).toBeVisible();
    await expect(dialog).toHaveCount(0);
    expect(await (await request.get(`${root}/attempts/${id}`)).json()).toMatchObject({
      status: 'active', currentSection: 1, lockedSections: ['VR'], submittedAt: null,
    });
  } finally {
    expect((await request.delete(`${root}/attempts/${id}`)).ok()).toBeTruthy();
  }
});

for (const mode of ['subtest', 'full', 'advanced'] as const) {
  test(`expired rehearsal recovers a lost acknowledgement without replaying writes — ${mode}`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api';
    const data = mode === 'subtest' ? { activityType: 'subtest', definitionId: 'phase1-vr-mock' }
      : { activityType: 'full', definitionId: 'phase1-full-rehearsal' };
    const created = await request.post(root + '/attempts', { data });
    expect(created.ok()).toBeTruthy();
    const { id, deadline } = await created.json() as Attempt;
    const url = root + '/attempts/' + id;
    const endpoint = new URL(url).pathname;
    let reads = 0;
    let writes = 0;
    try {
      await page.goto('/attempt/' + id);
      await page.getByRole('button', { name: 'Navigator', exact: true }).click();
      await expect(page.getByRole('dialog', { name: 'Question Navigator' })).toBeVisible();
      expect((await request.post(root + '/test/expire/' + id)).ok()).toBeTruthy();
      await page.route('**' + endpoint + '**', async route => {
        const req = route.request();
        if (req.method() !== 'GET') writes++;
        else if (new URL(req.url()).pathname === endpoint && ++reads === 1) {
          expect((await route.fetch()).ok()).toBeTruthy();
          return route.fulfill({ status: 503, json: { error: 'Confirmation was interrupted' } });
        }
        return route.continue();
      });
      await page.evaluate(end => {
        const previous = Date.now;
        try {
          Date.now = () => end;
          window.dispatchEvent(new Event('pageshow'));
        } finally { Date.now = previous; }
      }, deadline!);
      await expect(page.getByRole('dialog')).toHaveCount(1);
      const expired = page.getByRole('dialog', { name: 'Time Expired' });
      await expect(expired.getByRole('alert')).toHaveText('Confirmation was interrupted');
      const retry = expired.getByRole('button', { name: 'Try again' });
      await expect(retry).toBeFocused();
      await page.setViewportSize({ width: 390, height: 844 });
      for (const key of ['Escape', 'Tab', 'Shift+Tab']) {
        await page.keyboard.press(key);
        await expect(retry).toBeFocused();
      }
      expect(reads).toBe(1);
      if (mode === 'advanced') {
        expect((await request.post(url + '/section/begin')).ok()).toBeTruthy();
        expect((await request.patch(url, { data: { currentIndex: 1 } })).ok()).toBeTruthy();
      }
      await page.keyboard.press('Enter');
      if (mode === 'subtest') await expect(page).toHaveURL('/results/' + id);
      else if (mode === 'full') await expect(page.getByRole('button', { name: 'START NEXT SECTION' })).toBeFocused();
      else {
        await expect(page.locator('.question-layout.question-dm')).toBeVisible();
        await expect(page.locator('.exam-status')).toContainText('2 of');
        expect(await (await request.get(url)).json()).toMatchObject({ currentSection: 1, currentIndex: 1, status: 'active' });
      }
      await expect(expired).toHaveCount(0);
      expect(writes).toBe(0);
    } finally {
      await page.unroute('**' + endpoint + '**');
      await request.delete(url);
    }
  });
}

test('active question chrome and overlays stay usable through canonical no-refresh resizing', async ({ page, request }) => {
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };
  let navigations = 0;
  page.on('request', (candidate) => { if (candidate.isNavigationRequest()) navigations += 1; });

  try {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`/attempt/${attempt.id}`);
    await expect(page.locator('.question-layout')).toHaveClass(/split/);

    const motion = await page.locator('.exam-toolbar button').first().evaluate((element) => getComputedStyle(element).transitionDuration);
    expect(motion).toContain('0.16s');

    for (const viewport of [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 720 },
      { width: 600, height: 760 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      const geometry = await page.evaluate(() => {
        const bounds = (selector: string) => {
          const rect = document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
          return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
        };
        const visibleFooterControls = Array.from(document.querySelectorAll<HTMLElement>('.exam-footer button'))
          .filter((control) => {
            const styles = getComputedStyle(control);
            return styles.display !== 'none' && styles.visibility !== 'hidden';
          })
          .map((control) => {
            const rect = control.getBoundingClientRect();
            return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
          });
        return {
          screen: bounds('.exam-screen'),
          header: bounds('.exam-header'),
          toolbar: bounds('.exam-toolbar'),
          body: bounds('.exam-body'),
          footer: bounds('.exam-footer'),
          visibleFooterControls,
          documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      expect(geometry.documentOverflow).toBeLessThanOrEqual(1);
      expect(geometry.screen.left).toBeGreaterThanOrEqual(-0.5);
      expect(geometry.screen.right).toBeLessThanOrEqual(viewport.width + 0.5);
      expect(Math.round(geometry.header.top)).toBe(0);
      const compact = viewport.width <= 768;
      const headerHeight = compact ? 84 : 52;
      expect(Math.round(geometry.header.bottom)).toBe(headerHeight);
      expect(Math.round(geometry.toolbar.top)).toBe(headerHeight);
      expect(Math.round(geometry.toolbar.bottom)).toBe(headerHeight + 35);
      expect(Math.round(geometry.body.top)).toBe(headerHeight + 35);
      expect(Math.round(geometry.body.bottom)).toBe(viewport.height - 35);
      expect(Math.round(geometry.footer.top)).toBe(viewport.height - 35);
      expect(Math.round(geometry.footer.bottom)).toBe(viewport.height);
      expect(geometry.visibleFooterControls.length).toBe(3);
      await expectExamFooter(page, true);
      for (const control of geometry.visibleFooterControls) {
        expect(control.left).toBeGreaterThanOrEqual(-0.5);
        expect(control.right).toBeLessThanOrEqual(viewport.width + 0.5);
        expect(control.top).toBeGreaterThanOrEqual(viewport.height - 35 - 0.5);
        expect(control.bottom).toBeLessThanOrEqual(viewport.height + 0.5);
      }

      const title = page.locator('.exam-title');
      await expect(title).toBeVisible();
      await expect(title).toHaveCSS('font-size', compact ? '14px' : '24px');
      await expect(title).toHaveCSS('font-weight', '400');
      await expect(title).toHaveCSS('line-height', compact ? '20px' : '32px');
      expect(await title.boundingBox()).toMatchObject({ x: 8, y: compact ? 8 : 10 });
      await expect(page.locator('.question-divider')).toBeVisible({ visible: !compact });
      const timer = page.getByRole('timer');
      await expect(timer).toBeVisible();
      await expect(timer).toHaveCSS('font-size', compact ? '14px' : '16px');
      await expect(timer).toHaveCSS('line-height', compact ? '20px' : '24px');
      if (compact) expect(await timer.boundingBox()).toMatchObject({ x: 8, y: 56 });
      for (const control of [page.locator('.exam-toolbar > button').first(), page.locator('.next-button')]) {
        await expect(control).toHaveCSS('font-size', compact ? '12px' : '20px');
        await expect(control).toHaveCSS('line-height', compact ? '16px' : '28px');
        await expect(control).toHaveCSS('text-decoration-line', 'none');
        await expect(control.locator('.exam-hotkey')).toHaveCSS('text-decoration-line', 'underline');
      }
      await expect(page.getByRole('button', { name: 'Flag for review' })).toBeVisible();

      await page.getByRole('button', { name: 'Open calculator' }).click();
      const calculator = page.getByRole('dialog', { name: 'Calculator' });
      await expect(calculator).toBeVisible();
      const calculatorBox = await calculator.boundingBox();
      expect(calculatorBox?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((calculatorBox?.x ?? viewport.width) + (calculatorBox?.width ?? 0)).toBeLessThanOrEqual(viewport.width + 0.5);
      expect(calculatorBox?.y ?? -1).toBeGreaterThanOrEqual(0);
      expect((calculatorBox?.y ?? viewport.height) + (calculatorBox?.height ?? 0)).toBeLessThanOrEqual(viewport.height + 0.5);
      await calculator.getByRole('button', { name: 'Close calculator' }).click();

      await page.getByRole('button', { name: /Navigator/i }).click();
      const navigator = page.getByRole('dialog', { name: 'Navigator' });
      await expect(navigator).toBeVisible();
      const navigatorPanel = navigator.locator('.navigator-panel');
      const navigatorBox = await navigatorPanel.boundingBox();
      expect(navigatorBox?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((navigatorBox?.x ?? viewport.width) + (navigatorBox?.width ?? 0)).toBeLessThanOrEqual(viewport.width + 0.5);
      expect(navigatorBox?.y ?? -1).toBeGreaterThanOrEqual(0);
      expect((navigatorBox?.y ?? viewport.height) + (navigatorBox?.height ?? 0)).toBeLessThanOrEqual(viewport.height + 0.5);
      await navigator.getByRole('button', { name: 'Close' }).click();
    }

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => page.locator('.exam-toolbar button').first().evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0s');
    await page.getByRole('button', { name: 'Open calculator' }).click();
    await expect(page.getByRole('dialog', { name: 'Calculator' })).toHaveCSS('animation-duration', '0s');
    await page.getByRole('dialog', { name: 'Calculator' }).getByRole('button', { name: 'Close calculator' }).click();

    expect(navigations).toBe(1);
  } finally {
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).ok()).toBeTruthy();
  }
});

test('active questions render only safe question-role media with accessible contained fallbacks', async ({ page, request }) => {
  const started = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'DM', categories: [], questionCount: 5, mode: 'untimed' },
  });
  expect(started.ok()).toBeTruthy();
  const attempt = await started.json() as { id: string };
  const otherAttempt = '22222222-2222-4222-8222-222222222222';
  const assetRoot = `/api/attempts/${attempt.id}/imported-assets/question/dm`;
  const requestedUrls: string[] = [];
  page.on('request', (candidate) => {
    const url = new URL(candidate.url());
    requestedUrls.push(`${url.pathname}${url.search}`);
  });

  await page.route(`**${assetRoot}/synthetic-question.png`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z8wAAAABJRU5ErkJggg==', 'base64'),
    });
  });
  await page.route(`**/api/attempts/${attempt.id}`, async (route) => {
    const response = await route.fetch();
    if (route.request().method() !== 'GET') return route.fulfill({ response });
    const body = await response.json() as {
      currentIndex: number;
      questionIds: Record<'DM', string[]>;
      questions: Array<{ id: string; assets?: Array<{ path: string; role: string; view?: string }> }>;
    };
    const currentId = body.questionIds.DM[body.currentIndex];
    const current = body.questions.find((question) => question.id === currentId)!;
    current.assets = [
      { path: `${assetRoot}/synthetic-question.png`, role: 'question', view: 'Synthetic chart' },
      { path: `${assetRoot}/synthetic-missing.png`, role: 'question' },
      { path: '/api/imported-assets/dm/unscoped.png', role: 'question', view: 'Unscoped image' },
      { path: `/api/attempts/${otherAttempt}/imported-assets/question/dm/wrong-attempt.png`, role: 'question', view: 'Other attempt image' },
      { path: `${assetRoot}/extra/segment.png`, role: 'question', view: 'Extra segment image' },
      { path: `${assetRoot}/query.png?download=1`, role: 'question', view: 'Query image' },
      { path: `${assetRoot}/fragment.png#unsafe`, role: 'question', view: 'Fragment image' },
      { path: `/api/attempts/${attempt.id}/imported-assets/explanation/dm/explanation.png`, role: 'question', view: 'Wrong route role' },
      { path: `/api/attempts/${attempt.id}/imported-assets/QUESTION/dm/upper-role.png`, role: 'question', view: 'Upper route role' },
      { path: `/api/attempts/${attempt.id}/imported-assets/question/DM/upper-section.png`, role: 'question', view: 'Upper route section' },
      { path: `${assetRoot}/synthetic-source.png`, role: 'source-capture', view: 'Source capture' },
      { path: `${assetRoot}/synthetic-explanation.png`, role: 'explanation', view: 'Explanation image' },
      { path: 'https://example.invalid/unsafe.png', role: 'question', view: 'External image' },
      { path: 'data:image/png;base64,iVBORw0KGgo=', role: 'question', view: 'Data image' },
    ];
    await route.fulfill({ response, json: body });
  });

  try {
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.goto(`/attempt/${attempt.id}`);
    const media = page.getByRole('group', { name: 'Question images' });
    await expect(media).toBeVisible();
    await expect(media.getByRole('img', { name: 'Question image: Synthetic chart' })).toBeVisible();
    await expect(media.getByRole('img', { name: 'Question image 2 unavailable' })).toBeVisible();
    await expect(media.getByText('Question image unavailable')).toBeVisible();
    await expect(page.getByRole('img', { name: /Unscoped image|Other attempt image|Extra segment image|Query image|Fragment image|Wrong route role|Upper route role|Upper route section|Source capture|Explanation image|External image|Data image/ })).toHaveCount(0);

    for (const width of [1280, 768, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const containment = await media.evaluate((element) => {
        const group = element.getBoundingClientRect();
        const answer = element.closest<HTMLElement>('.answer-pane')!.getBoundingClientRect();
        const rendered = Array.from(element.querySelectorAll<HTMLElement>('img, [role="img"]')).map((item) => item.getBoundingClientRect());
        return {
          groupLeft: group.left,
          groupRight: group.right,
          answerLeft: answer.left,
          answerRight: answer.right,
          childOverflow: rendered.some((item) => item.left < group.left - 0.5 || item.right > group.right + 0.5),
          documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      expect(containment.groupLeft).toBeGreaterThanOrEqual(containment.answerLeft);
      expect(containment.groupRight).toBeLessThanOrEqual(containment.answerRight + 0.5);
      expect(containment.childOverflow).toBe(false);
      expect(containment.documentOverflow).toBeLessThanOrEqual(1);
    }

    expect(requestedUrls).toContain(`${assetRoot}/synthetic-question.png`);
    expect(requestedUrls).toContain(`${assetRoot}/synthetic-missing.png`);
    for (const rejected of [
      '/api/imported-assets/dm/unscoped.png',
      `/api/attempts/${otherAttempt}/imported-assets/question/dm/wrong-attempt.png`,
      `${assetRoot}/extra/segment.png`,
      `${assetRoot}/query.png?download=1`,
      `${assetRoot}/fragment.png`,
      `/api/attempts/${attempt.id}/imported-assets/explanation/dm/explanation.png`,
      `/api/attempts/${attempt.id}/imported-assets/QUESTION/dm/upper-role.png`,
      `/api/attempts/${attempt.id}/imported-assets/question/DM/upper-section.png`,
      `${assetRoot}/synthetic-source.png`,
      `${assetRoot}/synthetic-explanation.png`,
      '/unsafe.png',
    ]) expect(requestedUrls).not.toContain(rejected);
  } finally {
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${attempt.id}`)).ok()).toBeTruthy();
  }
});

test('timed Practice expiry keeps the question visible until an explicit durable decision', async ({ page, request }) => {
  test.setTimeout(60_000);
  const switchedStart = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'timed' },
  });
  expect(switchedStart.ok()).toBeTruthy();
  const switchedAttempt = await switchedStart.json() as { id: string; questionIds: { VR: string[] } };
  let releaseResponseSave!: () => void;
  const responseSaveGate = new Promise<void>((resolve) => { releaseResponseSave = resolve; });
  let markResponseStarted!: () => void;
  const responseStarted = new Promise<void>((resolve) => { markResponseStarted = resolve; });
  let switchRequests = 0;
  let markSwitchCompleted!: () => void;
  const switchCompleted = new Promise<void>((resolve) => { markSwitchCompleted = resolve; });
  const initiated: number[] = [];

  await page.route(`**/api/attempts/${switchedAttempt.id}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    const body = route.request().postDataJSON();
    if (body.response || body.flag) initiated.push(body.mutationInitiatedAt);
    if (!body.response) return route.continue();
    markResponseStarted();
    await responseSaveGate;
    await route.fulfill({ response: await route.fetch() });
  });
  await page.route(`**/api/attempts/${switchedAttempt.id}/switch-to-untimed`, async (route) => {
    switchRequests += 1;
    await route.fulfill({ response: await route.fetch() });
    markSwitchCompleted();
  });

  try {
    await page.goto(`/attempt/${switchedAttempt.id}`);
    await page.locator('.option-row').first().click();
    await responseStarted;
    const queuedFlag = page.getByRole('button', { name: 'Flag for review' });
    await queuedFlag.click();
    await expect(queuedFlag).toHaveAttribute('aria-pressed', 'true');
    expect(initiated).toHaveLength(1);
    const expiry = await request.post(`http://127.0.0.1:4173/api/test/expire/${switchedAttempt.id}`);
    expect(expiry.ok()).toBeTruthy();
    const { mutationCutoff } = await expiry.json();
    await page.evaluate(() => {
      const actualNow = Date.now.bind(Date);
      Date.now = () => actualNow() + 60 * 60 * 1000;
    });

    const dialog = page.getByRole('dialog', { name: 'Time Expired' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Your time has been reached.');
    await expect(dialog).toContainText('You have chosen to complete this QBank attempt under timed conditions, which allows you to receive accurate feedback and percentile rankings. Please choose how you would like to proceed.');
    await expect(page.locator('.question-layout')).toBeVisible();
    await expect(page.getByRole('timer')).toContainText(/^Overtime \d{2}:\d{2}$/);
    const switchButton = dialog.getByRole('button', { name: 'Switch to untimed mode' });
    const submitButton = dialog.getByRole('button', { name: 'Submit for grading' });
    await expect(switchButton).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();

    for (const viewport of [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 800 },
      { width: 600, height: 800 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(dialog).toBeVisible();
      await expect(switchButton).toBeVisible();
      await expect(submitButton).toBeVisible();
      const geometry = await page.evaluate(() => {
        const bounds = (selector: string) => {
          const box = document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
          return { left: box.left, top: box.top, right: box.right, bottom: box.bottom, width: box.width, height: box.height };
        };
        const modal = bounds('.time-expired-modal');
        const question = bounds('.question-layout');
        const actions = Array.from(document.querySelectorAll<HTMLElement>('.time-expired-actions button')).map((button) => {
          const box = button.getBoundingClientRect();
          return { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
        });
        return {
          modal,
          question,
          actions,
          actionDirection: getComputedStyle(document.querySelector<HTMLElement>('.time-expired-actions')!).flexDirection,
          documentOverflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });
      expect(Math.round(geometry.modal.width)).toBe(viewport.width >= 612 ? 580 : viewport.width - 32);
      expect(geometry.modal.left).toBeGreaterThanOrEqual(15);
      expect(geometry.modal.top).toBeGreaterThanOrEqual(15);
      expect(geometry.modal.right).toBeLessThanOrEqual(viewport.width - 15);
      expect(geometry.modal.bottom).toBeLessThanOrEqual(viewport.height - 15);
      expect(geometry.modal.height).toBeLessThanOrEqual(viewport.height - 32);
      expect(geometry.actions).toHaveLength(2);
      for (const action of geometry.actions) {
        expect(action.left).toBeGreaterThanOrEqual(geometry.modal.left);
        expect(action.top).toBeGreaterThanOrEqual(geometry.modal.top);
        expect(action.right).toBeLessThanOrEqual(geometry.modal.right);
        expect(action.bottom).toBeLessThanOrEqual(geometry.modal.bottom);
      }
      expect(geometry.actionDirection).toBe(viewport.width <= 600 ? 'column' : 'row');
      expect(geometry.question.left).toBeGreaterThanOrEqual(0);
      expect(geometry.question.right).toBeLessThanOrEqual(viewport.width + .5);
      expect(geometry.documentOverflow).toBeLessThanOrEqual(1);
    }

    await switchButton.click();
    await expect(switchButton).toBeDisabled();
    await expect(submitButton).toBeDisabled();
    expect(switchRequests).toBe(0);
    releaseResponseSave();
    await expect.poll(() => switchRequests).toBe(1);
    await switchCompleted;
    expect(initiated).toHaveLength(2);
    expect(initiated.every(Number.isSafeInteger)).toBe(true);
    expect(initiated[1]).toBeGreaterThanOrEqual(initiated[0]);
    expect(initiated[1]).toBeLessThan(mutationCutoff);
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('timer')).toContainText(/^Time elapsed \d{2}:\d{2}$/);
    await expect(page.locator('.option-row').first().locator('input')).toBeChecked();
    await page.reload();
    await expect(page.locator('.option-row').first().locator('input')).toBeChecked();
    await expect(page.getByRole('button', { name: 'Flag for review' })).toHaveAttribute('aria-pressed', 'true');
    const persisted = await request.get(`http://127.0.0.1:4173/api/attempts/${switchedAttempt.id}`);
    expect(persisted.ok()).toBeTruthy();
    expect(await persisted.json()).toMatchObject({
      status: 'active',
      mode: 'untimed',
      deadline: null,
      flags: [switchedAttempt.questionIds.VR[0]],
    });
  } finally {
    releaseResponseSave();
    await page.unroute(`**/api/attempts/${switchedAttempt.id}`).catch(() => undefined);
    await page.unroute(`**/api/attempts/${switchedAttempt.id}/switch-to-untimed`).catch(() => undefined);
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${switchedAttempt.id}`)).ok()).toBeTruthy();
  }

  const submittedStart = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'timed' },
  });
  expect(submittedStart.ok()).toBeTruthy();
  const submittedAttempt = await submittedStart.json() as { id: string };
  expect((await request.post(`http://127.0.0.1:4173/api/test/expire/${submittedAttempt.id}`)).ok()).toBeTruthy();
  let releaseSubmit!: () => void;
  const submitGate = new Promise<void>((resolve) => { releaseSubmit = resolve; });
  let markSubmitStarted!: () => void;
  const submitStarted = new Promise<void>((resolve) => { markSubmitStarted = resolve; });
  let submitRequests = 0;

  await page.route(`**/api/attempts/${submittedAttempt.id}/submit`, async (route) => {
    submitRequests += 1;
    markSubmitStarted();
    await submitGate;
    await route.fulfill({ response: await route.fetch() });
  });

  try {
    await page.goto(`/attempt/${submittedAttempt.id}`);
    const dialog = page.getByRole('dialog', { name: 'Time Expired' });
    await expect(dialog).toBeVisible();
    const submitButton = dialog.getByRole('button', { name: 'Submit for grading' });
    await submitButton.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await submitStarted;
    expect(submitRequests).toBe(1);
    await expect(submitButton).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Switch to untimed mode' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    releaseSubmit();
    await page.waitForURL(new RegExp(`/results/${submittedAttempt.id}$`));
    expect(submitRequests).toBe(1);
  } finally {
    releaseSubmit();
    await page.unroute(`**/api/attempts/${submittedAttempt.id}/submit`).catch(() => undefined);
    expect((await request.post('http://127.0.0.1:4173/api/test/reset')).ok()).toBeTruthy();
  }
});

for (const action of ['Switch to untimed mode', 'Submit for grading']) {
  test(`Time Expired releases keyboard control after ${action} even if History stalls`, async ({ page, request }) => {
    const root = 'http://127.0.0.1:4173/api';
    const created = await request.post(root + '/attempts', {
      data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' },
    });
    expect(created.ok()).toBeTruthy();
    const { id } = await created.json() as Attempt;
    const url = root + '/attempts/' + id;
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    try {
      expect((await request.post(root + '/test/expire/' + id)).ok()).toBeTruthy();
      await page.goto('/attempt/' + id);
      const expiry = page.getByRole('dialog', { name: 'Time Expired' });
      await expect(expiry.getByRole('button', { name: 'Switch to untimed mode' })).toBeFocused();
      await page.route('**/api/bootstrap', async route => {
        await pending;
        await route.fulfill({ status: 503, json: { error: 'History unavailable' } });
      });
      const refresh = page.waitForRequest('**/api/bootstrap');
      const resume = action === 'Switch to untimed mode';
      if (!resume) await page.keyboard.press('Tab');
      await expect(expiry.getByRole('button', { name: action })).toBeFocused();
      await page.keyboard.press('Enter');
      await refresh;
      await expect(expiry).toBeHidden();
      if (resume) {
        await expect(page.getByRole('timer')).toContainText('Time elapsed');
        await page.keyboard.press('Alt+n');
        await expect(page.locator('.exam-status')).toContainText('2 of 4');
        await page.keyboard.press('a');
        await expect(page.getByRole('radio').first()).toBeChecked();
        await expect.poll(async () => (await (await request.get(url)).json()).currentIndex).toBe(1);
      } else {
        await expect(page).toHaveURL('/results/' + id);
        await expect(page.locator('.attempt-summary')).toBeVisible();
      }
      const failed = page.waitForResponse('**/api/bootstrap');
      release();
      expect((await failed).status()).toBe(503);
      if (resume) await expect(page.getByRole('radio').first()).toBeChecked();
      else await expect(page.locator('.attempt-summary')).toBeVisible();
      await expect(expiry).toHaveCount(0);
    } finally {
      release();
      await page.unroute('**/api/bootstrap');
      await request.delete(url);
    }
  });
}

test('Time Expired keeps both choices and keyboard focus during a delayed save, long error and rotation', async ({ page, request }) => {
  const root = 'http://127.0.0.1:4173/api';
  const created = await request.post(root + '/attempts', {
    data: { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' },
  });
  expect(created.ok()).toBeTruthy();
  const { id } = await created.json() as Attempt;
  const url = root + '/attempts/' + id;
  const changeMode = '**/api/attempts/' + id + '/switch-to-untimed';
  const error = 'Temporary interruption. ' + 'SyntheticDetail'.repeat(24);
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  let switches = 0;
  try {
    expect((await request.post(root + '/test/expire/' + id)).ok()).toBeTruthy();
    await page.route(changeMode, async route => {
      if (++switches > 1) return route.continue();
      await pending;
      await route.fulfill({ status: 503, json: { error } });
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/attempt/' + id);
    const dialog = page.getByRole('dialog', { name: 'Time Expired' });
    const untimed = dialog.getByRole('button', { name: 'Switch to untimed mode' });
    const submit = dialog.getByRole('button', { name: 'Submit for grading' });
    await expect(untimed).toBeFocused();
    await page.keyboard.press('Enter');
    await expect.poll(() => switches).toBe(1);
    await expect(dialog).toBeFocused();
    await expect(untimed).toBeDisabled();
    await expect(submit).toBeDisabled();
    await page.setViewportSize({ width: 568, height: 320 });
    await page.keyboard.press('Shift+Tab');
    await expect(dialog).toBeFocused();
    release();
    await expect(dialog.getByRole('alert')).toHaveText(error);
    await expect(untimed).toBeFocused();
    for (const width of [568, 320, 768]) {
      await page.setViewportSize({ width, height: 320 });
      await expect(dialog.getByRole('heading')).toBeInViewport({ ratio: 1 });
      await expect(untimed).toBeInViewport({ ratio: 1 });
      await expect(submit).toBeInViewport({ ratio: 1 });
      const message = dialog.locator('.expiry-message');
      await expect(message.evaluate(element => element.scrollWidth <= element.clientWidth)).resolves.toBe(true);
      await page.keyboard.press('Home');
      await expect.poll(() => message.evaluate(element => element.scrollTop)).toBe(0);
      await page.keyboard.press('PageDown');
      await expect.poll(() => message.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
      await expect(untimed).toBeFocused();
      await page.keyboard.press('Shift+Tab');
      await expect(submit).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(untimed).toBeFocused();
    }
    expect(await (await request.get(url)).json()).toMatchObject({ mode: 'timed', status: 'active' });
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    expect(switches).toBe(2);
    expect(await (await request.get(url)).json()).toMatchObject({ mode: 'untimed', status: 'active' });
  } finally {
    release();
    await page.unroute(changeMode);
    await request.delete(url);
  }
});

test('timed Practice expiry decisions retain focus and retry once after transient failures', async ({ page, request }) => {
  const switchStart = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'timed' },
  });
  expect(switchStart.ok()).toBeTruthy();
  const switchAttempt = await switchStart.json() as { id: string };
  expect((await request.post(`http://127.0.0.1:4173/api/test/expire/${switchAttempt.id}`)).ok()).toBeTruthy();
  let switchRequests = 0;

  await page.route(`**/api/attempts/${switchAttempt.id}/switch-to-untimed`, async (route) => {
    switchRequests += 1;
    if (switchRequests === 1) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary timing-mode failure' }) });
      return;
    }
    await route.fulfill({ response: await route.fetch() });
  });

  try {
    await page.goto(`/attempt/${switchAttempt.id}`);
    const dialog = page.getByRole('dialog', { name: 'Time Expired' });
    const switchButton = dialog.getByRole('button', { name: 'Switch to untimed mode' });
    await expect(dialog).toBeVisible();
    await switchButton.click();
    await expect(dialog.getByRole('alert')).toHaveText('Temporary timing-mode failure');
    await expect(dialog).toBeVisible();
    await expect(switchButton).toBeEnabled();
    await expect(switchButton).toBeFocused();
    expect(switchRequests).toBe(1);

    await switchButton.click();
    await expect(dialog).toBeHidden();
    expect(switchRequests).toBe(2);
    const switched = await request.get(`http://127.0.0.1:4173/api/attempts/${switchAttempt.id}`);
    expect(switched.ok()).toBeTruthy();
    expect(await switched.json()).toMatchObject({ status: 'active', mode: 'untimed', deadline: null });
  } finally {
    await page.unroute(`**/api/attempts/${switchAttempt.id}/switch-to-untimed`).catch(() => undefined);
    expect((await request.delete(`http://127.0.0.1:4173/api/attempts/${switchAttempt.id}`)).ok()).toBeTruthy();
  }

  const submitStart = await request.post('http://127.0.0.1:4173/api/attempts', {
    data: { activityType: 'practice', section: 'VR', categories: [], questionCount: 4, mode: 'timed' },
  });
  expect(submitStart.ok()).toBeTruthy();
  const submitAttempt = await submitStart.json() as { id: string };
  expect((await request.post(`http://127.0.0.1:4173/api/test/expire/${submitAttempt.id}`)).ok()).toBeTruthy();
  let submitRequests = 0;

  await page.route(`**/api/attempts/${submitAttempt.id}/submit`, async (route) => {
    submitRequests += 1;
    if (submitRequests === 1) {
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary grading failure' }) });
      return;
    }
    await route.fulfill({ response: await route.fetch() });
  });

  try {
    await page.goto(`/attempt/${submitAttempt.id}`);
    const dialog = page.getByRole('dialog', { name: 'Time Expired' });
    const submitButton = dialog.getByRole('button', { name: 'Submit for grading' });
    await expect(dialog).toBeVisible();
    await submitButton.click();
    await expect(dialog.getByRole('alert')).toHaveText('Temporary grading failure');
    await expect(dialog).toBeVisible();
    await expect(submitButton).toBeEnabled();
    await expect(submitButton).toBeFocused();
    expect(submitRequests).toBe(1);

    await submitButton.click();
    await page.waitForURL(new RegExp(`/results/${submitAttempt.id}$`));
    expect(submitRequests).toBe(2);
  } finally {
    await page.unroute(`**/api/attempts/${submitAttempt.id}/submit`).catch(() => undefined);
    expect((await request.post('http://127.0.0.1:4173/api/test/reset')).ok()).toBeTruthy();
  }
});

test('browser demo adapter persists both timed Practice expiry decisions across reload', async ({ page }) => {
  await page.goto('/ucat/qbank/practice/subtest');
  const switchSeed = await page.evaluate(async () => {
    localStorage.clear();
    const modulePath = '/src/demoApi.ts';
    const { demoApi } = await import(/* @vite-ignore */ modulePath);
    const attempt = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' });
    const key = 'medentry-qbank-phase1-attempts';
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]') as Array<{ id: string; deadline: number | null; activeStartedAt: number | null }>;
    const expired = stored.find((candidate) => candidate.id === attempt.id)!;
    expired.activeStartedAt = Date.now() - 122_000;
    expired.deadline = Date.now() - 2_000;
    localStorage.setItem(key, JSON.stringify(stored));
    return demoApi.attempt(attempt.id);
  });
  expect(switchSeed).toMatchObject({ status: 'active', mode: 'timed' });
  expect(switchSeed.deadline).not.toBeNull();

  const switched = await page.evaluate(async (attemptId) => {
    const modulePath = '/src/demoApi.ts';
    const { demoApi } = await import(/* @vite-ignore */ modulePath);
    return demoApi.switchToUntimed(attemptId);
  }, switchSeed.id);
  expect(switched).toMatchObject({ status: 'active', mode: 'untimed', deadline: null });
  expect(switched.elapsedSeconds).toBeGreaterThanOrEqual(122);

  await page.reload();
  const restoredSwitch = await page.evaluate(async (attemptId) => {
    const modulePath = '/src/demoApi.ts';
    const { demoApi } = await import(/* @vite-ignore */ modulePath);
    return demoApi.attempt(attemptId);
  }, switchSeed.id);
  expect(restoredSwitch).toMatchObject({ status: 'active', mode: 'untimed', deadline: null });
  expect(restoredSwitch.elapsedSeconds).toBe(switched.elapsedSeconds);

  const submitSeed = await page.evaluate(async () => {
    const modulePath = '/src/demoApi.ts';
    const { demoApi } = await import(/* @vite-ignore */ modulePath);
    const attempt = await demoApi.start({ activityType: 'practice', section: 'DM', questionCount: 5, mode: 'timed' });
    const key = 'medentry-qbank-phase1-attempts';
    const stored = JSON.parse(localStorage.getItem(key) ?? '[]') as Array<{ id: string; deadline: number | null; activeStartedAt: number | null }>;
    const expired = stored.find((candidate) => candidate.id === attempt.id)!;
    expired.activeStartedAt = Date.now() - 122_000;
    expired.deadline = Date.now() - 2_000;
    localStorage.setItem(key, JSON.stringify(stored));
    return demoApi.attempt(attempt.id);
  });
  expect(submitSeed).toMatchObject({ status: 'active', mode: 'timed' });

  const submitted = await page.evaluate(async (attemptId) => {
    const modulePath = '/src/demoApi.ts';
    const { demoApi } = await import(/* @vite-ignore */ modulePath);
    const first = await demoApi.submit(attemptId);
    const repeated = await demoApi.submit(attemptId);
    const stored = JSON.parse(localStorage.getItem('medentry-qbank-phase1-attempts') ?? '[]') as Array<{ id: string }>;
    return { first, repeated, recordCount: stored.filter((attempt) => attempt.id === attemptId).length };
  }, submitSeed.id);
  expect(submitted.first).toMatchObject({ status: 'submitted', mode: 'timed', deadline: null });
  expect(submitted.repeated).toEqual(submitted.first);
  expect(submitted.recordCount).toBe(1);

  await page.reload();
  const restoredSubmit = await page.evaluate(async (attemptId) => {
    const modulePath = '/src/demoApi.ts';
    const { demoApi } = await import(/* @vite-ignore */ modulePath);
    return demoApi.attempt(attemptId);
  }, submitSeed.id);
  expect(restoredSubmit).toEqual(submitted.first);
});

async function expectDecisionTypography(dialog: Locator) {
  const family = await dialog.evaluate(() => getComputedStyle(document.body).fontFamily);
  const heading = dialog.getByRole('heading');
  const copy = dialog.locator('p').first();
  const button = dialog.getByRole('button').first();
  for (const text of [heading, copy, button]) {
    await expect(text).toHaveCSS('font-family', family);
    await expect(text).toHaveCSS('font-synthesis', 'none');
  }
  await expect(heading).toHaveCSS('font-size', '22px');
  await expect(heading).toHaveCSS('font-weight', '600');
  await expect(copy).toHaveCSS('font-size', '14px');
  await expect(copy).toHaveCSS('line-height', '20px');
  await expect(button).toHaveCSS('letter-spacing', '1.4px');
}

async function expectExamChrome(page: Page) {
  for (const [selector, expected] of [['.exam-header', 52], ['.exam-toolbar', 35], ['.exam-footer', 35]] as const) {
    await expect.poll(async () => Math.round((await page.locator(selector).boundingBox())?.height ?? 0)).toBe(expected);
  }
  const toolbar = await page.locator('.exam-toolbar').evaluate((element) => {
    const styles = getComputedStyle(element);
    return {
      backgroundColor: styles.backgroundColor,
      borderTopWidth: styles.borderTopWidth,
      paddingLeft: styles.paddingLeft,
      paddingRight: styles.paddingRight,
    };
  });
  expect(toolbar).toEqual({
    backgroundColor: 'rgb(128, 174, 225)',
    borderTopWidth: '1px',
    paddingLeft: '12px',
    paddingRight: '12px',
  });
  const body = await page.locator('.exam-body').boundingBox();
  expect(Math.round(body?.y ?? 0)).toBe(87);
  expect(Math.round(body?.height ?? 0)).toBe(978);

  const expectedIcons = [
    ['position', 30, 19],
    ['calculator', 19, 20],
    ['flag', 19, 20],
    ['quit', 18, 18],
    ['navigator', 20, 20],
    ['next', 18, 18],
    ['mai', 26, 24],
  ] as const;
  for (const [name, width, height] of expectedIcons) {
    const icon = page.locator(`[data-exam-icon="${name}"]`).first();
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
    const geometry = await icon.evaluate((element) => {
      const iconBox = element.getBoundingClientRect();
      const control = element.closest<HTMLElement>('button, span')!.getBoundingClientRect();
      return {
        width: Math.round(iconBox.width),
        height: Math.round(iconBox.height),
        centreOffset: Math.round((iconBox.top + iconBox.height / 2) - (control.top + control.height / 2)),
      };
    });
    expect(geometry).toEqual({ width, height, centreOffset: 0 });
  }

  await expect(page.locator('[data-exam-icon="navigator"] rect')).toHaveCount(12);
  await expect(page.locator('[data-exam-icon="mai"] circle')).toHaveAttribute('fill', '#ff443d');

  const headerAndFooter = await page.evaluate(() => {
    const clock = document.querySelector<HTMLElement>('.exam-clock-icon')!.getBoundingClientRect();
    const timer = document.querySelector<HTMLElement>('.exam-timer')!.getBoundingClientRect();
    const footerButton = document.querySelector<HTMLElement>('.exam-footer button')!;
    const exit = document.querySelector<HTMLElement>('.exam-footer .exit-button')!;
    return {
      clock: { width: Math.round(clock.width), height: Math.round(clock.height) },
      timerTop: Math.round(timer.top),
      footerFontSize: getComputedStyle(footerButton).fontSize,
      footerLineHeight: getComputedStyle(footerButton).lineHeight,
      exitGap: getComputedStyle(exit).gap,
    };
  });
  expect(headerAndFooter).toEqual({
    clock: { width: 20, height: 20 },
    timerTop: 1,
    footerFontSize: '20px',
    footerLineHeight: '28px',
    exitGap: '8px',
  });
}

async function captureVisualAudit(page: Page, filename: string) {
  const directory = process.env.QUESTION_VISUAL_AUDIT_DIR;
  if (!directory) return;
  const target = resolve(directory);
  mkdirSync(target, { recursive: true });
  await page.screenshot({ path: resolve(target, filename), animations: 'disabled' });
}
