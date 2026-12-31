import { expect, test } from '@playwright/test';
import { verifyStaleMockExit } from '../mock-section-check.js';
import { checkPearsonPopup } from '../pearson-check.js';

test('each official VUE attempt opens its own timed Pearson test and keeps local results available', async ({ page }) => {
  await page.goto('/medentry-qbank-phase-1/ucat/qbank/full-exam-mocks#vue-A');
  for (const [i, paper] of ['A', 'B', 'C', 'D'].entries()) {
    await page.setViewportSize({ width: i < 2 ? 1280 : 390, height: 844 });
    await checkPearsonPopup(page, paper, i % 2 === 0);
    const row = page.getByRole('article', { name: 'Practice Test ' + paper });
    await row.getByRole('button', { name: 'Enter Results' }).click();
    const dialog = page.getByRole('dialog', { name: 'Enter Results for Practice Test ' + paper });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(row.getByRole('status')).toHaveCount(0);
  }
});

test('VUE result entry restores the exact keyboard trigger after async saves, cancellation and rotation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/medentry-qbank-phase-1/ucat/qbank/full-exam-mocks');
  const dialog = page.getByRole('dialog');
  const form = dialog.getByRole('spinbutton');
  for (const paper of ['B', 'A', 'D', 'B']) {
    const row = page.getByRole('article', { name: 'Practice Test ' + paper, exact: true });
    const trigger = row.getByRole('button', { name: 'Enter Results' });
    await trigger.press('Enter');
    await expect(dialog).toHaveAccessibleName('Enter Results for Practice Test ' + paper);
    for (const [i, value] of ['11', '19', '14', '21'].entries()) await form.nth(i).fill(value);
    await page.setViewportSize({ width: 568, height: 320 });
    await dialog.getByRole('button', { name: /save results/i }).click();
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(row.getByRole('status')).toContainText('Saved on this device');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Enter');
    await expect(form.first()).toHaveValue('11');
    await form.first().fill('13');
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
    await expect(row.getByRole('status')).toContainText('VR 11/44');
  }
});

test('A pending VUE save holds the displayed scores and cancelling cannot write into a later draft', async ({ page }) => {
  await page.goto('/medentry-qbank-phase-1/ucat/qbank/full-exam-mocks');
  const row = page.getByRole('article', { name: 'Practice Test A', exact: true });
  const trigger = row.getByRole('button', { name: 'Enter Results' });
  const dialog = page.getByRole('dialog');
  const fields = dialog.getByRole('spinbutton');
  await trigger.click();
  for (const [i, value] of ['11', '19', '14', '21'].entries()) await fields.nth(i).fill(value);

  // Delay the first lock grant without changing the real storage implementation.
  await page.evaluate(() => {
    const locks = navigator.locks;
    const request = locks.request.bind(locks);
    Object.defineProperty(locks, 'request', {
      configurable: true,
      value: async (name: string, options: LockOptions, action: LockGrantedCallback<void>) => {
        if (name !== 'qbank-vue-results-v1-A') return request(name, options, action);
        Reflect.deleteProperty(locks, 'request');
        await new Promise<void>(resolve => window.addEventListener('release-test-save', () => resolve(), { once: true }));
        await request(name, options, action);
        window.dispatchEvent(new Event('test-save-finished'));
      },
    });
  });
  await dialog.getByRole('button', { name: 'Save Results' }).click();
  await expect(dialog.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  for (const field of await fields.all()) await expect(field).not.toBeEditable();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await expect(fields.first()).toHaveValue('');
  await fields.first().fill('32');
  await page.evaluate(() => new Promise<void>(resolve => {
    window.addEventListener('test-save-finished', () => resolve(), { once: true });
    window.dispatchEvent(new Event('release-test-save'));
  }));
  await expect(fields.first()).toHaveValue('32');
  expect(await page.evaluate(() => localStorage.getItem('qbank-vue-results-v1-A'))).toBeNull();
  for (const [i, value] of ['24', '28', '47'].entries()) await fields.nth(i + 1).fill(value);
  await dialog.getByRole('button', { name: 'Save Results' }).click();
  await expect(row.getByRole('status')).toContainText('VR 32/44');
  await page.reload();
  await expect(row.getByRole('status')).toContainText('SJT 47/69');
});

test('An old VR tab cannot overwrite the saved DM position in the static mock', async ({ page }) => {
  await verifyStaleMockExit(page, '/medentry-qbank-phase-1');
});

test('Pages keeps the completed four-section paper after retrying missed DM items on a phone', async ({ page }) => {
  const catalogue = '/medentry-qbank-phase-1/ucat/qbank/full-exam-mocks';
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto(catalogue);
  await button('LAUNCH NEXT MOCK (P1FD)').click();
  for (let section = 0; section < 4; section++) {
    await button('Navigator').click();
    const navigator = page.getByRole('dialog', { name: 'Question Navigator' });
    await navigator.getByRole('button', { name: 'END REVIEW' }).click();
    if (section === 3) {
      await button('SUBMIT').click();
    } else {
      await button('END SECTION').click();
      await button('START NEXT SECTION').click();
    }
  }
  await expect(page).toHaveURL(/\/results\//);
  const resultUrl = page.url();
  const breakdown = page.getByRole('heading', { name: 'Section breakdown' });
  await expect(breakdown).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(catalogue);
  const open = page.locator('.mock-row.rehearsal').getByRole('button', { name: 'REVIEW' });
  await open.click();
  const choice = page.getByRole('dialog', { name: 'Review Attempt' });
  await choice.getByRole('button', { name: 'RETRY' }).click();
  const retry = page.getByRole('dialog', { name: 'Retry missed questions' });
  await retry.getByRole('button', { name: 'Decision Making (5)' }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  await expect(page.locator('.statement-row')).toHaveCount(5);
  await page.reload();
  await expect(page.locator('.statement-row')).toHaveCount(5);
  await page.goto(catalogue);
  await open.click();
  await choice.getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL(resultUrl);
  await expect(breakdown).toBeVisible();

  await page.goto('/medentry-qbank-phase-1/ucat/qbank/history/full-exam');
  const saved = page.locator('.history-row');
  await expect(saved).toHaveCount(1);
  await saved.getByRole('button', { name: 'RETRY', exact: true }).click();
  await retry.getByRole('button', { name: /Quantitative Reasoning/ }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  await page.goBack();
  await expect(saved).toHaveCount(1);
  await saved.getByRole('button', { name: 'REVIEW', exact: true }).click();
  await expect(page).toHaveURL(resultUrl);
  await expect(breakdown).toBeVisible();
});

test('Subtest history keeps the selected section through resize and links to the correct paper list', async ({ page }) => {
  const base = '/medentry-qbank-phase-1/ucat/qbank';
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(base + '/history/subtest');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const title = (name: string) => page.getByRole('heading', { name, exact: true });
  await expect(title('Verbal Reasoning')).toBeVisible();
  await button('Decision Making').click();
  await expect(title('Decision Making')).toBeVisible();
  await expect(page.getByRole('link', { name: 'here', exact: true })).toHaveAttribute('href', base + '/subtest-mocks/2');
  await page.setViewportSize({ width: 390, height: 844 });
  const trigger = button('Choose mock section');
  await trigger.click();
  const menu = page.getByRole('dialog', { name: 'Mock sections' });
  await expect(menu.getByRole('button', { name: 'Decision Making' })).toHaveAttribute('aria-pressed', 'true');
  await menu.getByRole('button', { name: 'Situational Judgement' }).click();
  await expect(menu).toBeHidden();
  await expect(title('Situational Judgement')).toBeVisible();
  await page.reload();
  await expect(title('Situational Judgement')).toBeVisible();
  const link = page.getByRole('link', { name: 'here', exact: true });
  await expect(link).toHaveAttribute('href', base + '/subtest-mocks/4');
  await link.click();
  await expect(page).toHaveURL(base + '/subtest-mocks/4');
  await expect(page.locator('.mock-main h2')).toHaveText('Situational Judgement');
});
