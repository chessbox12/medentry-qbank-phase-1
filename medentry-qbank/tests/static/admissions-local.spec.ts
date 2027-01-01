import { test, expect, type Page } from '@playwright/test';

const base = '/medentry-qbank-phase-1';
const admissions = base + '/university-admission/';

test.beforeEach(async ({ context }) => {
  await context.route(/^https?:\/\/(?!127\.0\.0\.1:|localhost:)/, route => route.abort());
});

test('interview setup, timing choices, response review and local session history', async ({ page }) => {
  await page.goto(base + '/interviews/interview-practice-bank');
  const panel = page.locator('.admission-study');
  const button = (name: string) => panel.getByRole('button', { name, exact: true });
  await button('You choose').click();
  await expect(panel.getByRole('checkbox')).toHaveCount(6);
  await expect(button('Next')).toBeDisabled();
  await panel.getByLabel('Motivation').check();
  await panel.getByLabel('Personal qualities').check();
  await panel.getByLabel('Motivation').uncheck();
  await expect(panel.getByLabel('Personal qualities')).toBeChecked();
  await button('Next').click();
  await expect(panel.getByRole('status')).toHaveText('3 stations · 30 minutes total');
  await panel.getByRole('radio', { name: '1', exact: true }).check();
  await button('Next').click();
  await panel.getByRole('radio', { name: 'None' }).check();
  await panel.getByRole('radio', { name: '5 minutes' }).check();
  await expect(panel.getByRole('status')).toHaveText('1 station · 5 minutes total');
  await button('Next').click();
  await expect(panel.getByLabel('Hide prompt while answering')).toBeDisabled();
  await panel.getByLabel('Strict timing').uncheck();
  await button('Next').click();
  await expect(panel.getByText(/Overtime allowed/)).toBeVisible();
  await button('Start practice').click();
  await expect(panel.getByRole('timer')).toBeVisible();
  await panel.getByLabel('Response notes').fill('A practice answer.');
  await button('Finish practice').click();
  await expect(panel.getByText('A practice answer.')).toBeVisible();
  await button('Analytics').click();
  await expect(panel.getByText(/Average answer time/)).toHaveCount(1);
  await page.reload();
  await button('My Sessions').click();
  await button('Review').click();
  await expect(panel.getByText('A practice answer.')).toBeVisible();
  await page.setViewportSize({ width: 320, height: 720 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

const practicePath = base + '/interviews/interview-practice-bank';
const historyKey = 'ucat.interview.sessions.v1';
const earlier = { id: 'earlier', date: 1000, answers: [{ theme: 0, prompt: 'Sample prompt', note: 'An earlier note', seconds: 44 }] };

async function answerStation(page: Page, note: string) {
  const panel = page.locator('.admission-study');
  const click = (name: string) => panel.getByRole('button', { name, exact: true }).click();
  await click('You choose');
  await panel.getByLabel('Motivation').check();
  await click('Next');
  await panel.getByRole('radio', { name: '1', exact: true }).check();
  await click('Next');
  await panel.getByRole('radio', { name: 'None' }).check();
  await click('Next');
  await click('Next');
  await click('Start practice');
  await panel.getByLabel('Response notes').fill(note);
}

test('interview retry preserves peer sessions and multiple results after read and write outages', async ({ page, context }) => {
  const peer = await context.newPage();
  await peer.goto(practicePath);
  await peer.evaluate(({ key, earlier }) => localStorage.setItem(key, JSON.stringify([earlier])), { key: historyKey, earlier });
  await page.goto(practicePath);
  const panel = page.locator('.admission-study');
  const click = (name: string) => panel.getByRole('button', { name, exact: true }).click();
  const stored = () => peer.evaluate(key => JSON.parse(localStorage.getItem(key)!), historyKey);
  await answerStation(page, 'First draft');
  await page.evaluate(key => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name) {
      if (name === key && this === localStorage) {
        Storage.prototype.getItem = read;
        throw new DOMException('Read denied', 'SecurityError');
      }
      return read.call(this, name);
    };
  }, historyKey);
  await click('Finish practice');
  await expect(panel.getByRole('alert')).toContainText('One session could not be saved');
  await expect(panel.getByText('First draft')).toBeVisible();
  expect(await stored()).toEqual([earlier]);
  await click('Practise again');
  await answerStation(page, 'Second draft');
  await page.evaluate(key => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (name === key && this === localStorage) {
        Storage.prototype.setItem = write;
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      }
      write.call(this, name, value);
    };
  }, historyKey);
  await click('Finish practice');
  await expect(panel.getByRole('alert')).toContainText('2 sessions could not be saved');
  expect(await stored()).toEqual([earlier]);
  await click('My Sessions');
  const reviews = panel.getByRole('button', { name: 'Review', exact: true });
  await expect(reviews).toHaveCount(3);
  await peer.evaluate(({ key, earlier }) => {
    localStorage.setItem(key, JSON.stringify([{ ...earlier, id: 'peer', date: 2000 }, earlier]));
  }, { key: historyKey, earlier });
  await expect(reviews).toHaveCount(4);
  await reviews.nth(1).click();
  await expect(panel.getByText('First draft')).toBeVisible();
  await click('Retry save');
  await expect(panel.getByRole('alert')).toHaveCount(0);
  await expect.poll(async () => (await stored()).length).toBe(4);
  const rows = await stored() as typeof earlier[];
  expect(new Set(rows.map(row => row.id)).size).toBe(4);
  expect(rows.map(row => row.answers[0].note)).toEqual(['Second draft', 'First draft', 'An earlier note', 'An earlier note']);
  await page.reload();
  await click('Analytics');
  await expect(panel.getByText('4 sessions · 4 stations completed')).toBeVisible();
});

test('unreadable interview history stays intact and invalid rows are excluded from review and analytics', async ({ page }) => {
  await page.goto(practicePath);
  const panel = page.locator('.admission-study');
  const click = (name: string) => panel.getByRole('button', { name, exact: true }).click();
  const replace = (raw: string) => page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), { key: historyKey, raw });
  const bytes = () => page.evaluate(key => localStorage.getItem(key), historyKey);
  const partiallyReadable = JSON.stringify([earlier, { ...earlier, id: 'invalid',
    answers: [{ ...earlier.answers[0], theme: 'constructor' }] }, { ...earlier, id: 'twice' }, { ...earlier, id: 'twice' }]);
  await replace(partiallyReadable);
  await page.reload();
  await click('My Sessions');
  await expect(panel.getByRole('alert')).toContainText('Only readable sessions');
  await expect(panel.getByRole('button', { name: 'Review', exact: true })).toHaveCount(1);
  await click('Analytics');
  await expect(panel.getByText('1 session · 1 station completed')).toBeVisible();
  await replace('{invalid');
  await click('Reload history');
  await expect(panel.getByText(/Session totals are unavailable/)).toBeVisible();
  await click('Practice');
  await answerStation(page, 'Keep these notes');
  await click('Finish practice');
  await expect(panel.getByRole('alert')).toContainText('One session could not be saved');
  expect(await bytes()).toBe('{invalid');
  await replace(partiallyReadable);
  await click('Retry save');
  await expect(panel.getByRole('alert')).toContainText('Only readable sessions');
  expect(await bytes()).toBe(partiallyReadable);
  await expect(panel.getByText('Keep these notes')).toBeVisible();
  await replace(JSON.stringify([earlier]));
  await click('Retry save');
  await expect.poll(async () => JSON.parse((await bytes())!).length).toBe(2);
  await page.reload();
  await click('My Sessions');
  await panel.getByRole('button', { name: 'Review', exact: true }).first().click();
  await expect(panel.getByText('Keep these notes')).toBeVisible();
});

test('interview modules and event destinations support completion and study planning', async ({ page }) => {
  await page.goto(base + '/interviews/interview-curriculum');
  const lessons = page.locator('.teach-modules a');
  await expect(lessons).toHaveCount(11);
  await lessons.nth(1).click();
  await page.getByRole('button', { name: 'Mark complete' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Mark incomplete' })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.admission-actions').getByRole('link', { name: 'Next' }).click();
  await expect(page).toHaveURL(base + '/ucat/interviews/module/82');
  await page.goto(base + '/interviews/live-events');
  await page.locator('.teach-events a').first().click();
  await page.getByRole('button', { name: 'Plan a session' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('.admission-plan time')).toHaveCount(0);
});

test('admissions filters, shortlist, reflections and experience journal stay local', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(admissions + 'new-guide');
  const panel = page.locator('.teach-page');
  await panel.getByRole('searchbox').fill('Melbourne');
  await panel.getByLabel('All Courses').selectOption('Dentistry');
  await panel.getByLabel('All States').selectOption('VIC');
  await panel.getByLabel('All Entries').selectOption('Graduate');
  const results = panel.locator('.admission-school');
  await expect(results).toHaveCount(1);
  await results.getByRole('checkbox').check();
  await page.reload();
  await panel.getByLabel('Show Selected').check();
  await expect(results).toHaveCount(1);
  await expect(results).toContainText('DDS');
  await panel.getByRole('button', { name: 'Reset filters' }).click();
  await expect(results).toHaveCount(7);
  await page.goto(admissions + 'work-experience');
  await panel.getByRole('button', { name: 'Virtual work experience' }).click();
  await panel.getByLabel('Your reflection').fill('Ask how the team communicates.');
  await panel.getByRole('button', { name: 'Save reflections' }).click();
  await page.reload();
  await panel.getByRole('button', { name: 'Virtual work experience' }).click();
  await expect(panel.getByLabel('Your reflection')).toHaveValue('Ask how the team communicates.');
  await page.goto(admissions + 'extra-experiences');
  const button = (name: string) => panel.getByRole('button', { name, exact: true });
  await button('Add experience').click();
  await button('ADD ONE MORE').click();
  await expect(panel.getByLabel('Description')).toHaveCount(2);
  await button('CANCEL').click();
  await button('Add experience').click();
  await panel.getByLabel('Description').fill('Volunteer training');
  await panel.locator('input[type=file]').setInputFiles({name:'invalid.txt', mimeType:'text/plain', buffer:Buffer.from('test')});
  await expect(panel.getByRole('alert')).toContainText('JPG or PNG');
  await button('CREATE').click();
  // The textarea also contains the draft while the transaction is pending.
  // Only the saved article confirms it is safe to reload.
  await expect(panel.getByRole('article').getByText('Volunteer training')).toBeVisible();
  await page.reload();
  await expect(panel.getByRole('article').getByText('Volunteer training')).toBeVisible();
  await button('Edit').click();
  await panel.getByLabel('Description').fill('Training was helpful');
  await button('SAVE').click();
  await expect(panel.getByText('Training was helpful')).toBeVisible();
  await button('Delete').click();
  await button('Confirm delete').click();
  await expect(panel.getByText('No experiences saved yet.')).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});
