import { expect, test } from '@playwright/test';
import { expectPearsonLink } from '../pearson-check.js';

test('VUE never overwrites an unreadable paper and can still save a different paper', async ({ page }) => {
  await page.goto('/ucat/qbank/full-exam-mocks');
  const brokenKey = 'qbank-vue-results-v1-C';
  await page.evaluate(key => localStorage.setItem(key, '{invalid'), brokenKey);
  await page.reload();
  const broken = page.getByRole('article', { name: 'Practice Test C' });
  await expect(broken.getByRole('status')).toContainText('Unable to read');
  const dialog = page.getByRole('dialog');
  const fill = async () => {
    for (const field of await dialog.getByRole('spinbutton').all()) await field.fill('0');
    await dialog.getByRole('button', { name: /save results/i }).click();
  };
  await broken.getByRole('button', { name: /enter results/i }).click();
  await expect(dialog.getByRole('alert')).toContainText('Unable to read');
  await fill();
  await expect(dialog.getByRole('button', { name: /save results/i })).toBeEnabled();
  await expect(dialog.getByRole('spinbutton').last()).toHaveValue('0');
  await dialog.getByRole('button', { name: /cancel/i }).click();
  const other = page.getByRole('article', { name: 'Practice Test D' });
  await other.getByRole('button', { name: /enter results/i }).click();
  await expect(dialog.getByRole('spinbutton')).toHaveCount(4);
  await fill();
  await expect(other.getByRole('status')).toContainText('VR 0/44');
  expect(await page.evaluate(key => localStorage.getItem(key), brokenKey)).toBe('{invalid');
});

test('VUE Decision Making guidance leaves the draft unchanged and remains inside the phone viewport', async ({ page }) => {
  await page.goto('/ucat/qbank/full-exam-mocks');
  await page.getByRole('button', { name: /enter results/i }).first().click();
  const dialog = page.getByRole('dialog');
  const help = dialog.getByRole('button', { name: 'Decision Making score guidance' });
  const field = dialog.getByRole('spinbutton', { name: /Decision Making/ });
  const hint = dialog.getByRole('tooltip');
  await field.fill('21');
  await help.hover();
  await expect(hint).toContainText('out of 35');
  await expect(hint).toHaveCSS('background-color', 'rgb(32, 32, 32)');
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(field).toHaveValue('21');
  await expect(hint).toHaveCount(0);
  await page.mouse.move(1, 1);
  await help.hover();
  await expect(hint).toBeVisible();
  await page.mouse.move(1, 1);
  await expect(hint).toHaveCount(0);
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await help.click();
    await expect(hint).toBeInViewport({ ratio: 1 });
    await expect(hint).toContainText('47');
    await page.keyboard.press('Escape');
    await expect(hint).toHaveCount(0);
    await expect(field).toHaveValue('21');
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.vue-row [role="status"]')).toHaveCount(0);
});

test('VUE practice results are bounded, persisted independently and editable', async ({ page }) => {
  await page.goto('/ucat/qbank/full-exam-mocks');
  const cards = page.locator('.vue-row');
  await expect(cards).toHaveCount(4);
  for (const paper of ['A', 'B', 'C', 'D']) await expectPearsonLink(page, paper);
  const enter = cards.first().getByRole('button', { name: /enter results/i });
  await enter.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Enter Results for Practice Test A');
  const inputs = dialog.getByRole('spinbutton');
  const submit = dialog.getByRole('button', { name: /save results/i });
  await expect(inputs.first()).toHaveCSS('line-height', '24px');
  await expect(inputs.first()).toHaveCSS('color', 'rgb(32, 32, 32)');
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveCSS('color', 'rgb(0, 0, 0)');
  for (const [i, value] of ['0', '35', '36', '70'].entries()) await inputs.nth(i).fill(value);
  await submit.click();
  await expect(dialog).toBeVisible();
  await inputs.last().fill('69');
  await submit.click();
  await expect(dialog).not.toBeVisible();
  await expect(enter).toBeFocused();
  await page.reload();
  await expect(cards.first().getByRole('status')).toContainText('VR 0/44');
  await expect(cards.nth(1).getByRole('status')).toHaveCount(0);
  await enter.click();
  await expect(inputs.last()).toHaveValue('69');
  await inputs.last().fill('23');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(cards.first().getByRole('status')).toContainText('SJT 69/69');
  await page.setViewportSize({ width: 320, height: 568 });
  await enter.click();
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
  await dialog.getByRole('button', { name: /cancel/i }).click();
  await expect(dialog).not.toBeVisible();
});

for (const existing of [false, true]) {
  test(`VUE recovers a failed first read without overwriting ${existing ? 'saved results' : 'the draft'}`, async ({ page }) => {
    await page.goto('/ucat/qbank/full-exam-mocks');
    const paper = page.getByRole('article', { name: 'Practice Test B' });
    const enter = paper.getByRole('button', { name: 'Enter Results' });
    const storageKey = 'qbank-vue-results-v1-B';
    const previous = { VR: 41, DM: 28, QR: 26, SJT: 63 };
    await expect(enter).toBeVisible();
    await page.evaluate(({ storageKey, existing, previous }) => {
      if (existing) localStorage.setItem(storageKey, JSON.stringify(previous));
      const read = Storage.prototype.getItem;
      Storage.prototype.getItem = function (name) {
        if (this === localStorage && name === storageKey) {
          Storage.prototype.getItem = read;
          throw new DOMException('Storage temporarily unavailable', 'SecurityError');
        }
        return read.call(this, name);
      };
    }, { storageKey, existing, previous });
    await enter.click();
    const dialog = page.getByRole('dialog');
    const fields = dialog.getByRole('spinbutton');
    await expect(dialog.getByRole('alert')).toContainText('Unable to read');
    const draft = ['21', '31', '30', '40'];
    for (const [i, value] of draft.entries()) await fields.nth(i).fill(value);
    await dialog.getByRole('button', { name: 'Save Results' }).click();
    if (existing) {
      await expect(dialog.getByRole('alert')).toContainText('Saved results found');
      for (const [i, value] of draft.entries()) await expect(fields.nth(i)).toHaveValue(value);
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(paper.getByRole('status')).toContainText('VR 41/44');
      expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), storageKey)).toEqual(previous);
    }
    await expect(dialog).toHaveCount(0);
    await expect(enter).toBeFocused();
    await page.reload();
    await enter.click();
    const expected = existing ? Object.values(previous).map(String) : draft;
    for (const [i, value] of expected.entries()) await expect(fields.nth(i)).toHaveValue(value);
  });
}

test('VUE guidance stays readable in short landscape after rotation and keyboard focus', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/ucat/qbank/full-exam-mocks');
  await page.getByRole('button', { name: 'Enter Results' }).first().click();
  const dialog = page.getByRole('dialog');
  const first = dialog.getByRole('spinbutton').first();
  const help = dialog.getByRole('button', { name: 'Decision Making score guidance' });
  const tip = dialog.getByRole('tooltip');
  await first.fill('18');
  await page.setViewportSize({ width: 568, height: 320 });
  await first.press('Tab');
  await expect(help).toBeFocused();
  await expect(tip).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await help.click();
  await expect(tip).toBeInViewport({ ratio: 1 });
  await page.mouse.move(1, 1);
  await expect(tip).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await expect(first).toHaveValue('18');
});
