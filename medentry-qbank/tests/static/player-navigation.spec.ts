import { test, expect } from '@playwright/test';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pearsonUrls } from '../pearson-check.js';

const base = '/medentry-qbank-phase-1';
const inventory = ['dist/question-counts/index.html', 'dist/question-counts/counts.json'];

test('the Pages build contains only the client, synthetic practice bank and public counts', () => {
  // This runs before Pages adds its 404 copy and revision file. Validate
  // every entry, even files that are never linked in the UI. Never print
  // the contents or paths of unexpected files to public CI logs.
  const root = readdirSync('dist', { withFileTypes: true });
  expect(root.length).toBe(3);
  expect(root.some(item => item.name === 'index.html' && item.isFile())).toBe(true);
  expect(root.some(item => item.name === 'assets' && item.isDirectory())).toBe(true);
  expect(root.some(item => item.name === 'question-counts' && item.isDirectory())).toBe(true);
  const reports = readdirSync('dist/question-counts', { withFileTypes: true });
  expect(reports.length).toBe(inventory.length);
  for (const path of inventory) {
    expect(reports.some(item => item.isFile() && 'dist/question-counts/' + item.name === path)).toBe(true);
  }
  const chunks = readdirSync('dist/assets', { withFileTypes: true });
  expect(chunks.every(item => item.isFile() && /^[\w-]+-[\w-]{8}\.(js|css)$/.test(item.name))).toBe(true);
  const client = ['dist/index.html', ...inventory, ...chunks.map(item => join('dist/assets', item.name))]
    .map(path => readFileSync(path, 'utf8')).join('\n');
  const forbidden = [
    /data\/imported|imported-question-assets|evaluation\/(?:local|reference|diffs)/i,
    /__saved-review|MEDENTRY_IMPORTED_BANK_FILES|\/api\/(?:bootstrap|attempts|submitted-reviews)/,
    /data:image\/[^;]+;base64,|\.(?:sqlite|ndjson|csv)\b/i,
  ];
  for (const pattern of forbidden) expect(pattern.test(client)).toBe(false);
  for (const section of ['vr', 'dm', 'qr', 'sjt']) expect(client.includes('fx-' + section + '-')).toBe(true);
});

test('published chunks allow only the four Pearson launch links and make no external requests on load', async ({ page }) => {
  const assets = readdirSync('dist/assets').filter(name => /\.(?:js|css)$/.test(name));
  expect(assets.length).toBeGreaterThan(1);
  for (const path of ['dist/index.html', ...inventory, ...assets.map(name => join('dist/assets', name))]) {
    let source = readFileSync(path, 'utf8');
    for (const url of pearsonUrls) {
      for (const quote of ['"', "'", '`']) source = source.replaceAll(quote + url + quote, '""');
    }
    expect(/\b(?:medentry|ucat)\.edu\.au\b/i.test(source), path).toBe(false);
  }
  const requests: string[] = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') return route.continue();
    requests.push(url.origin);
    return route.abort();
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const path of ['/', '/ucat/qbank/practice/subtest', '/ucat/learn', '/interviews', '/ucat/analytics/performance',
    '/ucat/qbank/full-exam-mocks', '/ucat/skill-trainers/inference-trainer', '/library/bookmarks']) {
    await page.goto(base + path);
    await expect(page.getByRole('button', { name: 'Help', exact: true })).toBeVisible();
    if (path === '/ucat/qbank/full-exam-mocks') await expect(page.locator('.vue-row a')).toHaveCount(4);
    for (const name of ['Help', 'Account menu']) {
      await page.getByRole('button', { name, exact: true }).click();
      const links = page.locator('a[href]:not([download])');
      expect(await links.count()).toBeGreaterThan(4);
      expect(await links.evaluateAll(items => items.map(a => a as HTMLAnchorElement)
        .filter(a => a.origin !== location.origin || !a.pathname.startsWith('/medentry-qbank-phase-1/') || a.target === '_blank')
        .map(a => a.href))).toEqual(path === '/ucat/qbank/full-exam-mocks' ? pearsonUrls : []);
      await page.keyboard.press('Escape');
    }
  }
  expect(requests).toEqual([]);
});

test('Yes and No stay usable on a phone with Timing Trainer open', async ({ page }) => {
  await page.goto(base + '/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: /^Decision Making/ }).click();
  await page.getByRole('checkbox', { name: /Syllogisms/ }).check();
  await page.getByRole('button', { name: 'CONTINUE', exact: true }).click();
  await page.getByRole('tab', { name: 'UNTIMED' }).click();
  await page.getByRole('spinbutton').fill('1');
  await page.getByRole('button', { name: 'START PRACTICE' }).click();
  const bank = page.getByRole('group', { name: 'Answer bank' });
  const targets = page.locator('.yesno-target');
  await expect(targets).toHaveCount(5);
  await expect(page.getByRole('radio')).toHaveCount(0);
  await bank.getByText('Yes', { exact: true }).dragTo(targets.first());
  await expect(targets.first()).toHaveText('Yes');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Question timing' }).click();
  await page.getByRole('button', { name: 'TIMING TRAINER' }).click();
  const clock = page.locator('.pace-track');
  await expect(clock).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // A target can be inside the viewport but underneath the fixed timer.
  // Tab from the first row without Playwright scrolling the others for us.
  for (const height of [844, 720]) {
    await page.setViewportSize({ width: 390, height });
    await targets.first().focus();
    for (let i = 0; i < 5; i++) {
      if (i) await page.keyboard.press('Tab');
      const target = targets.nth(i);
      await expect(target).toBeFocused();
      await expect.poll(() => target.evaluate(el => {
        const r = el.getBoundingClientRect();
        return [r.top + 2, r.top + r.height / 2, r.bottom - 2].every(y =>
          document.elementFromPoint(r.left + r.width / 2, y) === el);
      })).toBe(true);
    }
  }
  // Keep the two choices and the current answer usable after rotation.
  const tools = page.getByRole('group', { name: 'Question tools' });
  for (const [width, height, maxHeight] of [[320, 540, 88], [480, 320, 48], [568, 320, 48]]) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => tools.evaluate(el => el.getBoundingClientRect().height)).toBeLessThanOrEqual(maxHeight);
    await expect(tools).toBeInViewport({ ratio: 1 });
    await expect(targets.last()).toBeFocused();
    await expect.poll(() => targets.last().evaluate(el => {
      const r = el.getBoundingClientRect();
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el;
    })).toBe(true);
  }
  for (const value of ['Yes', 'No']) {
    await page.keyboard.press('Tab');
    const choice = bank.getByRole('button', { name: value });
    await expect(choice).toBeFocused();
    await expect.poll(() => choice.evaluate(el => {
      const r = el.getBoundingClientRect();
      return [r.top + 2, r.bottom - 2].every(y => document.elementFromPoint(r.left + r.width / 2, y) === el);
    })).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await bank.getByText('No', { exact: true }).click();
  await page.mouse.move(105, 340);
  await page.mouse.wheel(0, 760);
  await targets.last().click({ timeout: 3500 });
  await expect(targets.last()).toHaveText('No');
  await expect(clock).toBeVisible();
  await page.reload();
  await expect(targets).toHaveText(['Yes', '', '', '', 'No']);
});

test.describe('Touch controls during Decision Making', () => {
  test.use({ hasTouch: true });

  test('compact timing leaves zoom accessible and the pace hint dismisses independently', async ({ page }) => {
    await page.goto(base + '/profile/settings');
    await page.getByRole('tab', { name: 'UCAT Practice Mocks' }).click();
    await page.getByRole('switch', { name: 'Zoom In/Out Buttons' }).check();
    await page.goto(base + '/ucat/qbank/practice/subtest');
    await page.getByRole('button', { name: /^Decision Making/ }).click();
    await page.getByRole('checkbox', { name: /Syllogisms/ }).check();
    await page.getByRole('button', { name: 'CONTINUE', exact: true }).click();
    await page.getByRole('tab', { name: 'UNTIMED' }).click();
    await page.getByRole('spinbutton').fill('1');
    await page.getByRole('button', { name: 'START PRACTICE' }).click();
    await expect(page.locator('.yesno-target')).toHaveCount(5);
    const timing = page.getByRole('button', { name: 'Question timing', exact: true });
    const reset = page.getByRole('button', { name: 'Reset zoom' });
    for (const [width, height] of [[320, 360], [568, 320], [390, 844], [1280, 720], [390, 360]]) {
      await page.setViewportSize({ width, height });
      if (height <= 360) await expect(page.locator('.exam-body')).toHaveAttribute('data-compact-mai', '');
      await expect.poll(() => page.locator('.exam-toolbar button, .exam-mai').evaluateAll(list =>
        list.length === 6 && list.every(item => {
          const box = item.getBoundingClientRect();
          return [box.left + 2, box.left + box.width / 2, box.right - 2].every(x =>
            item.contains(document.elementFromPoint(x, box.top + box.height / 2)));
        }))).toBe(true);
      await page.getByRole('button', { name: 'Zoom in', exact: true }).tap();
      await expect(reset).toHaveText('110%');
      await reset.tap();
      await expect(reset).toHaveText('100%');
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await timing.tap();
    await page.getByRole('button', { name: 'TIMING TRAINER', exact: true }).tap();
    const breakdown = page.getByRole('button', { name: 'Time by question', exact: true });
    await expect(breakdown).toHaveAttribute('aria-expanded', 'false');
    const info = page.getByRole('button', { name: 'Suggested pace' });
    const hint = page.getByRole('tooltip');
    await info.tap();
    await expect(hint).toBeInViewport({ ratio: 1 });
    await info.tap();
    await expect(hint).toBeHidden();
    await info.press('Enter');
    await expect(hint).toBeVisible();
    await info.press('Escape');
    await expect(hint).toBeHidden();
    await expect(info).toBeFocused();
    await breakdown.tap();
    await expect(breakdown).toHaveAttribute('aria-expanded', 'true');
    await expect(info).toBeHidden();
    await breakdown.press('Escape');
    await expect(breakdown).toBeFocused();
    await expect(breakdown).toHaveAttribute('aria-expanded', 'false');
    await breakdown.press('Escape');
    await expect(timing).toBeFocused();
  });
});
