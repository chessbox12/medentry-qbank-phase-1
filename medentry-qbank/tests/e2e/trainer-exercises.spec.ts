import { expect, test, type Locator, type Page } from '@playwright/test';

// These flows solve the rendered tasks, without importing a generator, reading
// a solution from storage or posting an answer to a remote account.
async function contained(page: Page) {
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

function solve(expression: string) {
  const parts = expression.match(/^(\d+)\s*([+−×÷])\s*(\d+)\s*=$/);
  if (!parts) throw new Error('Expected a single arithmetic expression.');
  const [, left, operator, right] = parts;
  const a = Number(left);
  const b = Number(right);
  return String(operator === '+' ? a + b : operator === '−' ? a - b : operator === '×' ? a * b : a / b);
}

for (const { width, height, touch } of [
  { width: 1280, height: 720, touch: false },
  { width: 390, height: 844, touch: true },
]) {
  test.describe(`Skill Trainer exercises at ${width}px`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    const activate = (element: Locator) => touch ? element.tap() : element.click();

    async function start(page: Page, trainer: string) {
      await page.goto(`/ucat/skill-trainers/${trainer}-trainer`);
      const begin = page.getByRole('button', { name: /^start$/i });
      await expect(begin).toBeEnabled();
      await contained(page);
      await activate(begin);
      const board = page.locator('.tr-board:not(.tr-preview)');
      await expect(board).toBeVisible();
      await contained(page);
      return board;
    }

    async function results(page: Page, correct: number, total: number) {
      const summary = page.locator('.tr-results');
      await expect(summary).toBeVisible();
      const label = page.url().includes('keyword-scanning') ? 'after penalties' : page.url().includes('numeric-keypad') ? 'correct keys' : 'correct answers';
      await expect(summary).toContainText(`${correct} / ${total} ${label}`);
      await expect(summary.locator('.tr-evolution circle')).toHaveCount(1);
      const details = summary.locator('details');
      await activate(details.locator('summary'));
      await expect(details.locator('p').first()).toBeVisible();
      await activate(details.locator('summary'));
      await expect(details.locator('p').first()).toBeHidden();
      await expect(page.getByRole('button', { name: /^try again$/i })).toBeEnabled();
      await contained(page);
      const review = page.locator('.tr-review');
      await expect(review).toBeVisible();
      return review;
    }

    test('Inference switches passages, replaces single choices and limits paired evidence', async ({ page }) => {
      const board = await start(page, 'inference');
      const sentences = board.locator('.tr-inference .tr-verbal-piece');
      // The centre of a wrapped inline element's bounding box can land on a
      // different sentence. Tap a rendered line within the scrolling passage.
      async function selectText(index: number) {
        const sentence = sentences.nth(index);
        const selected = await sentence.getAttribute('aria-pressed');
        await sentence.scrollIntoViewIfNeeded();
        const point = await sentence.evaluate(element => {
          const pane = element.closest('.tr-left')!.getBoundingClientRect();
          const line = Array.from(element.getClientRects())
            .filter(rect => rect.top >= Math.max(0, pane.top) && rect.bottom <= Math.min(innerHeight, pane.bottom))
            .sort((a, b) => b.width - a.width)[0];
          if (!line) throw new Error('No visible line in the passage');
          return { x: line.left + line.width / 2, y: line.top + line.height / 2 };
        });
        if (touch) await page.touchscreen.tap(point.x, point.y);
        else await page.mouse.click(point.x, point.y);
        await expect(sentence).toHaveAttribute('aria-pressed', selected === 'true' ? 'false' : 'true');
      }
      const prompts = new Set<string>();
      const passages = new Set<string>();
      for (let index = 0; index < 3; index++) {
        await expect(board.locator('.tr-right .tr-verbal-muted')).toHaveText(`Question ${index + 1}/3`);
        prompts.add(await board.locator('.tr-verbal-prompt').innerText());
        const advance = board.getByRole('button', { name: index === 2 ? /^finish$/i : /^next$/i });
        passages.add(await sentences.first().innerText());
        await expect(advance).toBeEnabled();
        await expect(board.locator('.tr-verbal-piece[aria-pressed="true"]')).toHaveCount(0);
        // The opening sentence introduces the topic. It never proves an inference.
        if (touch) await selectText(0);
        else await sentences.first().press('Space');
        await expect(sentences.first()).toHaveAttribute('aria-pressed', 'true');
        await selectText(1);
        if (index === 0) {
          await expect(sentences.first()).toHaveAttribute('aria-pressed', 'false');
          await expect(board.locator('.tr-verbal-piece[aria-pressed="true"]')).toHaveCount(1);
          await selectText(0);
        } else {
          await expect(sentences.nth(2)).toHaveAttribute('aria-disabled', 'true');
          await selectText(1);
          await expect(sentences.nth(2)).toHaveAttribute('aria-disabled', 'false');
          await selectText(2);
          await expect(board.locator('.tr-verbal-piece[aria-pressed="true"]')).toHaveCount(2);
        }
        await activate(advance);
      }
      expect(prompts.size).toBe(3);
      expect(passages.size).toBe(3);
      const review = await results(page, 0, 3);
      await expect(review.locator('.tr-verbal-explanation')).toContainText('Incorrect');
      await activate(review.getByRole('button', { name: /^next$/i }));
      await expect(review.locator('.tr-right .tr-verbal-muted')).toHaveText('Question 2/3');
      await activate(review.getByRole('button', { name: /^previous$/i }));
      await expect(review.locator('.tr-right .tr-verbal-muted')).toHaveText('Question 1/3');
    });

    test('Keyword scanning selects a complete phrase from either end and reflects every match', async ({ page }) => {
      const board = await start(page, 'keyword-scanning');
      const words = board.locator('[data-word]');
      const tokens = (await words.allTextContents()).map(word => word.toLowerCase().replace(/[^a-z]/g, ''));
      expect(tokens.length).toBeGreaterThan(100);
      if (!touch) {
        await words.first().press('End');
        await expect(words.last()).toBeFocused();
        await page.keyboard.press('Home');
        await page.keyboard.press('ArrowRight');
        await expect(words.nth(1)).toBeFocused();
        await page.keyboard.press('Space');
        await expect(words.nth(1)).toHaveAttribute('aria-pressed', 'true');
        await page.keyboard.press('Enter');
        await expect(words.nth(1)).toHaveAttribute('aria-pressed', 'false');
      }
      const targets = board.locator('.tr-keyword-targets > div');
      const labels = await targets.locator('strong').allTextContents();
      expect(labels.some(label => label.includes(' '))).toBe(true);
      let total = 0;
      for (const [index, label] of labels.entries()) {
        const parts = label.split(' ');
        const plural = /[^aeiou]y$/.test(label) ? label.slice(0, -1) + 'ies'
          : /(s|x|ch|sh)$/.test(label) ? label + 'es' : label + 's';
        const starts = tokens.flatMap((_, pos) => {
          const phrase = tokens.slice(pos, pos + parts.length).join(' ');
          return phrase === label || phrase === plural ? [pos] : [];
        });
        expect(starts.length).toBeGreaterThan(0);
        for (const pos of starts) {
          await activate(words.nth(pos + parts.length - 1));
          await expect(words.nth(pos)).toHaveAttribute('aria-pressed', 'true');
        }
        await expect(targets.nth(index).locator('span')).toHaveText(`${starts.length} / ${starts.length}`);
        total += starts.length;
      }
      await activate(board.getByRole('button', { name: /^submit$/i }));
      const review = await results(page, total, total);
      await expect(review.locator('.tr-keyword-targets .is-complete')).toHaveCount(labels.length);
      await expect(review.locator('.is-incorrect, .is-missed')).toHaveCount(0);
    });

    test('Speed reading advances at the selected pace, then supports four answers and evidence review', async ({ page }) => {
      await page.clock.install();
      const board = await start(page, 'speed-reading');
      const passage = board.getByRole('region', { name: 'Paced passage' });
      const progress = board.getByRole('progressbar', { name: 'Reading progress' });
      await expect(passage.locator('.tr-reading-current')).toHaveCount(3);
      const words = await passage.locator('span').count();
      const initial = Number(await progress.getAttribute('aria-valuenow'));
      await page.clock.fastForward(3000);
      await expect.poll(async () => Number(await progress.getAttribute('aria-valuenow'))).toBeGreaterThan(initial);
      await expect(board.getByRole('radiogroup')).toHaveCount(0);
      // Level 1 reads 180 words per minute. Move past the end of the
      // passage in one jump, simulating throttled animation callbacks.
      await page.clock.fastForward(Math.ceil(words * 60_000 / 180));
      await expect(passage).toHaveCount(0);
      const prompts = new Set<string>();
      for (let i = 0; i < 4; i++) {
        await expect(board.locator('.tr-reading .tr-verbal-muted')).toHaveText(`Question ${i + 1}/4`);
        prompts.add(await board.locator('.tr-verbal-prompt').innerText());
        const radios = board.getByRole('radio');
        await expect(radios).toHaveCount(4);
        const advance = board.getByRole('button', { name: i === 3 ? /^finish$/i : /^next$/i });
        await expect(advance).toBeDisabled();
        if (i === 0) {
          await activate(board.getByRole('button', { name: /^skip$/i }));
        } else {
          await activate(radios.nth(i));
          await expect(radios.nth(i)).toBeChecked();
          await activate(advance);
        }
      }
      expect(prompts.size).toBe(4);
      const review = page.locator('.tr-review');
      await expect(review.locator('.tr-verbal-explanation')).toContainText('Skipped');
      let correct = 0;
      for (let i = 0; i < 4; i++) {
        await expect(review.locator('.tr-verbal-passage .is-evidence')).toHaveCount(1);
        await expect(review.locator('.tr-reading-choices .is-correct, .tr-reading-choices .is-missed')).toHaveCount(1);
        await expect(review.locator('.tr-reading-choices input:enabled')).toHaveCount(0);
        correct += await review.locator('.tr-reading-choices .is-correct').count();
        if (i < 3) await activate(review.getByRole('button', { name: /^next$/i }));
      }
      await results(page, correct, 4);
    });

    test('Arithmetic gives immediate input feedback and scores nine answers plus one skip', async ({ page }) => {
      const board = await start(page, 'arithmetic');
      const field = board.getByRole('textbox', { name: /Answer for/ });
      const equations = new Set<string>();
      for (let i = 0; i < 10; i++) {
        await expect(board.locator('.tr-arithmetic > strong')).toHaveText(`Question ${i + 1}/10`);
        const formula = await board.locator('.tr-equation > span').innerText();
        equations.add(formula);
        if (i === 0) {
          await field.fill('9999');
          await expect(field).toHaveAttribute('aria-invalid', 'true');
          await expect(board.locator('.tr-arithmetic [role="status"]').first()).toHaveText('Try again');
          await activate(board.getByRole('button', { name: /^skip$/i }));
        } else {
          await expect(field).toHaveValue('');
          await field.fill(solve(formula));
        }
      }
      expect(equations.size).toBe(10);
      const review = await results(page, 9, 10);
      await expect(review.locator('.tr-sums-review li')).toHaveCount(10);
      await expect(review.locator('.tr-sums-review li').first()).toContainText('Skipped');
      await expect(review.locator('.tr-sums-review .tr-qr-good')).toHaveCount(9);
      const saved = await review.locator('.tr-sums-review li').allTextContents();
      await page.reload();
      const stats = page.locator('.tr-stats');
      await expect(stats.locator('div').filter({ hasText: 'Total Questions' }).locator('b')).toHaveText('10');
      await activate(page.locator('.tr-tools').getByRole('button', { name: 'Progress' }));
      const history = page.getByRole('dialog').locator('.tr-history button');
      await expect(history).toHaveCount(1);
      await expect(history).toContainText('9/10');
      await activate(history);
      await expect(review.locator('.tr-sums-review li')).toHaveText(saved);
      await activate(page.getByRole('button', { name: /^try again$/i }));
      await expect(board.locator('.tr-arithmetic > strong')).toHaveText('Question 1/10');
      await expect(field).toHaveValue('');
      await expect(page.locator('.tr-results')).toHaveCount(0);
    });

    test('Graph and table exercises require evidence before calculation and lock checked choices', async ({ page }) => {
      await page.clock.install();
      const board = await start(page, 'graph-table');
      const cells = board.locator('.tr-graph-data button');
      const question = board.locator('form.tr-graph-question');
      const check = question.getByRole('button', { name: /^check$/i });
      const next = question.getByRole('button', { name: /^next$/i });
      for (let i = 0; i < 2; i++) {
        await expect(question).toContainText(`Question ${i + 1}/2`);
        const prompt = await question.locator('p').innerText();
        const tokens = prompt.split(/[^A-Za-z]+/);
        const labels = await cells.evaluateAll(elements => elements.map(el => el.getAttribute('aria-label')!));
        expect([10, 30]).toContain(labels.length);
        // Match only full words. The location Market is not the month Mar.
        const selected = labels.flatMap((label, index) => {
          const [row, month, value] = label.split(', ');
          return tokens.includes(row) && tokens.includes(month)
            ? [{ index, row, value: Number(value) }] : [];
        }).sort((a, b) => tokens.indexOf(a.row) - tokens.indexOf(b.row));
        expect(selected).toHaveLength(2);
        await activate(cells.nth(selected[0].index));
        await activate(check);
        await expect(question.getByRole('alert')).toContainText('Check the highlighted data');
        await activate(cells.nth(selected[1].index));
        await activate(check);
        await expect(question).toContainText('Step 2/2');
        await expect(board.locator('.tr-graph-data button:enabled')).toHaveCount(0);
        await activate(next);
        await expect(question.getByRole('alert')).toContainText('Choose an answer');
        const alternatives = question.getByRole('radio');
        await expect(alternatives).toHaveCount(5);
        const [a, b] = selected.map(item => item.value);
        const values = await alternatives.evaluateAll(inputs => inputs.map(el => (el as HTMLInputElement).value));
        const answer = values.findIndex(value => {
          if (prompt.includes('ratio')) {
            const [left, right] = value.split(':').map(Number);
            return left * b === right * a;
          }
          return Number(value) === (prompt.includes('difference') ? Math.abs(a - b) : a + b);
        });
        expect(answer).toBeGreaterThanOrEqual(0);
        await activate(alternatives.nth(i === 0 ? answer : (answer + 1) % values.length));
        await activate(next);
        await expect(question.getByRole('status')).toContainText('The correct answer is: ' + values[answer]);
        await expect(question.locator('input:enabled')).toHaveCount(0);
        await expect(question.getByRole('status')).toHaveClass(i === 0 ? /tr-qr-good/ : /tr-qr-bad/);
        const timer = board.getByRole('timer');
        const frozen = await timer.getAttribute('aria-label');
        await page.clock.fastForward(3500);
        await expect(timer).toHaveAttribute('aria-label', frozen!);
        await activate(next);
      }
      const review = await results(page, 1, 2);
      await expect(review.locator('.tr-graph-question')).toHaveCount(2);
      await expect(review.locator('.tr-graph-question .tr-qr-good')).toHaveCount(1);
    });

    test('Numeric keypad recovers from a wrong key and scores physical and on-screen input', async ({ page }) => {
      await page.clock.install();
      const board = await start(page, 'numeric-keypad');
      const task = board.getByRole('group', { name: 'Numeric keypad' });
      const keys = board.locator('.tr-ti108');
      const target = (await board.locator('.tr-keypad-target span').allTextContents()).join('');
      expect(target).toMatch(/^[1-9][0-9.+×÷-]+=$/);
      const codes: Record<string, string> = {
        '+': 'NumpadAdd', '-': 'NumpadSubtract', '×': 'NumpadMultiply', '÷': 'NumpadDivide', '=': 'NumpadEnter',
      };
      const type = async (key: string) => {
        if (touch) await activate(keys.getByRole('button', { name: key, exact: true }));
        else await page.keyboard.press(codes[key] ?? key);
      };
      await expect(board.getByRole('button', { name: /^submit$/i })).toBeDisabled();
      await type('0');
      await expect(task.getByRole('status')).toContainText('1 mistake');
      await expect(keys.locator('.calculator-display')).toHaveText('0');
      for (const key of target) await type(key);
      await expect(task.getByRole('status')).toHaveText('Sequence complete');
      const timer = board.getByRole('timer');
      const frozen = await timer.getAttribute('aria-label');
      await page.clock.fastForward(30_000);
      await expect(timer).toHaveAttribute('aria-label', frozen!);
      await page.reload();
      await activate(page.getByRole('button', { name: 'RESUME', exact: true }));
      await page.clock.fastForward(30_000);
      await expect(timer).toHaveAttribute('aria-label', frozen!);
      const accuracy = Math.round(100 * target.length / (target.length + 1));
      await expect(task).toContainText(`${accuracy}%`);
      await expect(keys.locator('button:enabled')).toHaveCount(0);
      await activate(board.getByRole('button', { name: /^submit$/i }));
      const review = await results(page, target.length, target.length + 1);
      await expect(review.locator('.tr-keypad-target .miss')).toHaveCount(1);
      await expect(review.locator('.tr-keypad-task')).toContainText(`${accuracy}%`);
    });
  });
}
