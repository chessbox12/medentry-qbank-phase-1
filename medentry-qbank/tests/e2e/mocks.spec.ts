import { expect, test, type APIRequestContext, type Locator, type Page, type Request, type Route } from '@playwright/test';
import type { Bootstrap } from '../../src/types.js';
import { checkPearsonPopup, expectPearsonLink } from '../pearson-check.js';

const apiRoot = 'http://127.0.0.1:4173/api';

// Each case resets the database. Keep investigating after an isolated failure.
test.describe.configure({ mode: 'default' });

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${apiRoot}/test/reset`);
  expect(response.ok()).toBeTruthy();
});

for (const catalogue of [
  { path: 'subtest-mocks/4', label: 'subtest', count: 6, top: 708, height: 244, hintWidth: 457 },
  { path: 'full-exam-mocks', label: 'exam', count: 26, top: 723, height: 220, hintWidth: 608 },
]) {
  test(`Mock filters support keyboard selection and measured empty states for ${catalogue.label} mocks`, async ({ page }) => {
    let creates = 0;
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/attempts') creates++;
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`/ucat/qbank/${catalogue.path}`);
    const tabs = page.getByRole('tablist', { name: 'Mock filter' });
    const tab = (name: string) => tabs.getByRole('tab', { name, exact: true });
    const current = async (name: string) => {
      await expect(tab(name)).toBeFocused();
      await expect(tab(name)).toHaveAttribute('aria-selected', 'true');
      await expect(tab(name)).toHaveAttribute('tabindex', '0');
      await expect(tabs.locator('[aria-selected="false"][tabindex="-1"]')).toHaveCount(3);
      await expect(page.getByRole('tabpanel', { name, exact: true })).toHaveAttribute('id', (await tab(name).getAttribute('aria-controls'))!);
    };
    await expect(tabs.getByRole('tab')).toHaveText(['All', 'Continue', 'Attempted', 'Unattempted']);
    await expect(tab('All')).toHaveCSS('transition-duration', '0s');
    await tab('All').focus();
    await current('All');
    await page.keyboard.press('ArrowLeft');
    await current('Unattempted');
    await expect(page.locator('.mock-row.official')).toHaveCount(catalogue.count);
    await page.keyboard.press('ArrowRight');
    await current('All');
    await page.keyboard.press('ArrowRight');
    await current('Continue');
    await expect(tab('Continue')).toHaveCSS('border-bottom-color', 'rgb(242, 71, 58)');
    await expect(tab('All')).toHaveCSS('color', 'rgb(73, 73, 73)');
    const empty = page.getByRole('tabpanel').getByRole('status');
    await expect(empty).toContainText(`No ${catalogue.label} mocks found`);
    await expect(empty.locator('.mock-search-icon')).toHaveCSS('background-color', 'rgb(229, 231, 235)');
    await expect(empty.locator('strong')).toHaveCSS('font-size', '20px');
    await expect(empty.locator('strong')).toHaveCSS('font-weight', '700');
    await expect.poll(() => empty.evaluate(el => [el, ...el.children].map(node => {
      const rect = node.getBoundingClientRect();
      return [Math.round(rect.y + window.scrollY), Math.round(rect.height)];
    }))).toEqual([[catalogue.top, catalogue.height], [catalogue.top + 40, 56],
      [catalogue.top + 112, 28], [catalogue.top + 156, catalogue.height - 196]]);
    await expect.poll(() => empty.locator('.mock-filter-hint').evaluate(el =>
      Math.round(el.getBoundingClientRect().width))).toBe(catalogue.hintWidth);
    await tab('Attempted').click();
    await current('Attempted');
    await expect(empty).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('tabpanel')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await current('Attempted');
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expectNoHorizontalOverflow(page);
      await expectInsideViewport(page, empty.locator('.mock-filter-hint'));
      await page.keyboard.press('End');
      await current('Unattempted');
      await expect(page.locator('.mock-row.official .catalog-details')).toHaveCount(catalogue.count);
      await expectCatalogDetails(page.locator('.mock-row.official .catalog-details'));
      await page.keyboard.press('Home');
      await current('All');
      await page.keyboard.press('ArrowRight');
      await current('Continue');
    }
    await page.reload();
    await expect(tab('All')).toHaveAttribute('aria-selected', 'true');
    expect(creates).toBe(0);
  });
}

test('SJT first mock chart aligns with Continue and stays reachable on narrow screens', async ({ page }) => {
  let creates = 0;
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/attempts') creates++;
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/subtest-mocks/4');
  const panel = page.locator('.first-mock-panel');
  const launch = panel.getByRole('button', { name: /Launch Your First Mock \(P1SJT\)/i });
  const label = panel.getByText('ISOLATED PHASE 1 REHEARSAL');
  const filters = page.getByRole('tablist', { name: 'Mock filter' });
  const tab = (name: string) => filters.getByRole('tab', { name, exact: true });
  await expect(launch).toBeEnabled();
  await expectBox(panel, { x: 538, y: 278, width: 686, height: 360 });
  await expectBox(panel.locator('.first-mock-icon'), { x: 849, y: 343, width: 64, height: 64 });
  await expectBox(panel.locator('svg'), { x: 857, y: 351, width: 48, height: 48 });
  await expectBox(panel.getByRole('heading', { name: 'No Mocks Completed Yet' }), { y: 423, height: 28 });
  await expectBox(panel.locator('p'), { x: 689, y: 459, width: 384, height: 40 });
  await expectBox(launch, { x: 743, y: 523, width: 276, height: 50 });
  await expectBox(tab('Continue'), { y: 654, height: 37 });
  await expect(launch).toHaveCSS('text-transform', 'uppercase');
  await expect(launch).toHaveCSS('letter-spacing', '1.2px');
  await launch.hover();
  await expect(launch).toHaveCSS('border-color', 'rgb(218, 64, 52)');
  await expect(launch).toHaveCSS('transform', 'none');
  await page.mouse.move(0, 0);
  await expect(launch).toHaveCSS('border-color', 'rgb(242, 71, 58)');
  await tab('All').press('Shift+ArrowRight');
  await expect(tab('Continue')).toBeFocused();
  const empty = page.getByRole('tabpanel', { name: 'Continue' }).getByRole('status');
  await expect(empty).toContainText('No subtest mocks found');
  await expect.poll(() => empty.locator('strong').evaluate(el => Math.round(el.getBoundingClientRect().y + window.scrollY))).toBe(820);

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(tab('Continue')).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(launch).toBeFocused();
    await expect(label).toBeVisible();
    for (const control of [panel, launch, label]) await expectInsideViewport(page, control);
    await expect.poll(() => panel.evaluate(el => {
      const button = el.querySelector('button')!.getBoundingClientRect();
      const kicker = el.querySelector('.rehearsal-kicker')!.getBoundingClientRect();
      return button.bottom < kicker.top && kicker.bottom <= el.getBoundingClientRect().bottom;
    })).toBe(true);
    await page.keyboard.press('Tab');
    await expect(tab('Continue')).toBeFocused();
    await page.keyboard.press('End');
    await expect(tab('Unattempted')).toBeFocused();
    await expectInsideViewport(page, tab('Unattempted'));
    await page.keyboard.press('Home');
    await expect(tab('All')).toBeFocused();
    await page.keyboard.press('Shift+ArrowRight');
    await expect(empty).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
  await page.getByRole('button', { name: /^Decision Making/ }).click();
  await expect(page).toHaveURL('/ucat/qbank/subtest-mocks/2');
  await expect(tab('Continue')).toHaveAttribute('aria-selected', 'true');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Decision Making' })).toBeVisible();
  await expect(tab('All')).toHaveAttribute('aria-selected', 'true');
  expect(creates).toBe(0);
});

test('SJT catalogue direct loads and reloads retain unavailable official actions on desktop and mobile', async ({ page }) => {
  const mutations: string[] = [];
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/attempts') mutations.push(request.method());
  });
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: width === 1280 ? 720 : 844 });
    await page.goto('/ucat/qbank/subtest-mocks/4');
    for (const reload of [false, true]) {
      if (reload) await page.reload();
      const heading = page.getByRole('heading', { name: 'Situational Judgement', exact: true });
      await expect(heading).toBeVisible();
      await expect(page).toHaveURL('/ucat/qbank/subtest-mocks/4');
      await expect(page.locator('.mock-section-rail button').last()).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => page.locator('.mock-section-rail').evaluate(rail => {
        const row = rail.querySelector('[aria-pressed="true"]')!.getBoundingClientRect();
        const bounds = rail.getBoundingClientRect();
        return row.left >= bounds.left - 1 && row.right <= bounds.right + 1;
      })).toBe(true);
      if (width === 1280) {
        await expect.poll(async () => Math.round((await heading.boundingBox())?.x ?? -1)).toBe(538);
        await expectBox(heading, { x: 538, y: 168, height: 24 });
        await expect(heading).toHaveCSS('font-size', '20px');
        await expect(heading).toHaveCSS('font-weight', '600');
        await expect(heading).toHaveCSS('line-height', '24px');
      }
      const official = page.locator('.mock-row.official .catalog-details');
      await expect(official).toHaveCount(6);
      await expectCatalogDetails(official);
      await expect(official).toHaveText(Array(6).fill('DETAILS'));
      await expectNoHorizontalOverflow(page);
    }
  }
  expect(mutations).toEqual([]);
});

test('Mocks and History keep initial Bootstrap loading and failures explicit and retryable', async ({ page }) => {
  let allowSuccess = false;
  let initialReleased = false;
  let releaseInitial!: () => void;
  const initialGate = new Promise<void>((resolve) => {
    releaseInitial = () => {
      initialReleased = true;
      resolve();
    };
  });
  const bootstrapBoundary = async (route: Route) => {
    if (!initialReleased) await initialGate;
    if (allowSuccess) return route.continue();
    await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary Bootstrap failure' }) });
  };
  await page.route('**/api/bootstrap', bootstrapBoundary);

  try {
    await page.goto('/ucat/qbank/subtest-mocks');
    await expect(page.getByRole('status')).toHaveText('Loading QBank data…');
    releaseInitial();
    await expect(page.getByRole('alert')).toContainText('Temporary Bootstrap failure');
    await expect(page.locator('.mock-row')).toHaveCount(0);

    const mockRetry = page.getByRole('button', { name: 'TRY AGAIN' });
    await mockRetry.focus();
    await mockRetry.click();
    await expect(page.getByRole('alert')).toContainText('Temporary Bootstrap failure');
    await expect(mockRetry).toBeFocused();

    allowSuccess = true;
    await mockRetry.click();
    await expect(page.locator('.mock-row.official')).toHaveCount(10);

    allowSuccess = false;
    await page.goto('/ucat/qbank/history');
    await expect(page.getByRole('alert')).toContainText('Temporary Bootstrap failure');
    await expect(page.getByRole('heading', { name: 'No matching attempts' })).toHaveCount(0);

    allowSuccess = true;
    await page.getByRole('button', { name: 'TRY AGAIN' }).click();
    await expect(page.getByRole('tab', { name: 'Practice' })).toBeVisible();
  } finally {
    releaseInitial();
    await page.unroute('**/api/bootstrap', bootstrapBoundary).catch(() => undefined);
  }
});

test('Full Mocks help opens the Learn guide in the same tab and returns without starting a mock', async ({ page }) => {
  const catalogue = '/ucat/qbank/full-exam-mocks';
  const destination = '/ucat/learn/using-the-practice-section/1';
  const guide = page.getByRole('link', { name: 'How to use mocks', exact: true });
  const rehearsalGuide = page.getByRole('button', { name: 'Rehearsal guide', exact: true });
  let creates = 0;
  page.on('request', request => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/attempts') creates++;
  });
  await page.goto('/ucat/qbank/subtest-mocks/4');
  await expect(page.locator('.mock-row.official')).toHaveCount(6);
  await expect(guide).toHaveCount(0);
  await expect(rehearsalGuide).toHaveCount(0);
  for (const { width, height, x, y } of [
    { width: 1280, height: 720, x: 312, y: 144 },
    { width: 390, height: 844, x: 40, y: 128 },
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(catalogue);
    await expect(guide).toHaveAttribute('href', destination);
    await expect(guide).toHaveCSS('color', 'rgb(33, 150, 243)');
    await expect(guide).toHaveCSS('font-size', '14px');
    await expect(guide).toHaveCSS('line-height', '20px');
    await expect(guide).toHaveCSS('font-weight', '400');
    await expect(guide).toHaveCSS('transition-duration', '0s');
    await expect.poll(() => guide.boundingBox()).toMatchObject({ x, y, height: 20 });
    await expectBox(guide.locator('svg'), { width: 14, height: 14 });
    await expect(page.locator('.mock-row.rehearsal').getByRole('button', { name: 'Rehearsal guide' })).toHaveCount(1);
    await expect(page.locator('.mock-row.official button:enabled:not(.catalog-details)')).toHaveCount(0);
    if (width === 390) await guide.press('Enter');
    else await guide.click();
    await expect(page).toHaveURL(destination);
    await expect(page.getByRole('dialog', { name: 'How to use mocks' })).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(catalogue);
    await expect(guide).toBeVisible();
    await expect(page.locator('.mock-row.official .catalog-details:enabled')).toHaveCount(26);
  }
  await page.setViewportSize({ width: 667, height: 320 });
  await rehearsalGuide.click();
  const dialog = page.getByRole('dialog', { name: 'How to use mocks' });
  const dismiss = dialog.getByRole('button', { name: 'GOT IT' });
  await expect(dismiss).toBeFocused();
  await expect(dismiss).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.mock-instructions')).toHaveCSS('overflow-y', 'auto');
  await page.keyboard.press('Shift+Tab');
  await expect(dismiss).toBeFocused();
  await dismiss.click();
  await expect(dialog).toBeHidden();
  await expect(rehearsalGuide).toBeFocused();
  await expect(page).toHaveURL(catalogue);
  expect(creates).toBe(0);
});

test('Full Mocks rehearsal guide blocks the phone menu, restores focus and releases scroll on close and navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/subtest-mocks/4');
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await page.getByRole('navigation', { name: 'Mobile QBank navigation' }).getByRole('link', { name: 'Full Mocks', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Rehearsal guide', exact: true });
  const dismiss = page.getByRole('button', { name: 'GOT IT' });
  const dialog = page.getByRole('dialog', { name: 'How to use mocks' });
  const menu = page.locator('.mobile-menu-button');
  const scrollStyles = () => page.evaluate(() => [document.documentElement.style.overflow, document.body.style.overflow]);
  await expect(trigger).toBeVisible();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(scrollStyles).toEqual(['', '']);
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(dismiss).toBeFocused();
  await expect.poll(scrollStyles).toEqual(['hidden', 'hidden']);
  const lockedY = await page.evaluate(() => window.scrollY);
  expect(lockedY).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => document.elementFromPoint(25, 27)?.matches('dialog.mock-instructions:modal'))).toBe(true);
  await page.mouse.click(25, 27);
  await expect(dialog).toBeVisible();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#mobile-qbank-navigation')).toHaveCount(0);
  await expect(dismiss).toBeFocused();
  await menu.evaluate(element => (element as HTMLElement).focus());
  await expect(dismiss).toBeFocused();
  await page.mouse.wheel(0, -200);
  await page.keyboard.press('Tab');
  await expect(dismiss).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(lockedY);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect.poll(scrollStyles).toEqual(['', '']);
  await trigger.click();
  await expect(dismiss).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL('/ucat/qbank/subtest-mocks/4');
  await expect(dialog).toHaveCount(0);
  await expect.poll(scrollStyles).toEqual(['', '']);
  await menu.click();
  await expect(page.getByRole('navigation', { name: 'Mobile QBank navigation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect.poll(scrollStyles).toEqual(['', '']);
});

test('Full Mocks help remains reachable with no available rehearsal or launch action', async ({ page }) => {
  const starts: string[] = [];
  page.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (request.method() === 'POST' && path.endsWith('/api/attempts')) starts.push(path);
  });
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const body = await response.json() as { definitions: Array<Record<string, unknown>> };
    for (const definition of body.definitions) {
      if (definition.type === 'full') definition.available = false;
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto('/ucat/qbank/full-exam-mocks');
  await expect(page.locator('.mock-row.official .catalog-details:enabled')).toHaveCount(26);
  await expect(page.locator('.mock-row.rehearsal')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Rehearsal guide', exact: true })).toHaveCount(0);
  await expect(page.locator('.launch-panel')).toContainText('No rehearsal is available');
  await checkPearsonPopup(page, 'A', true);
  await expect(page.locator('.launch-panel button:enabled, .mock-row button:enabled:not(.catalog-details)')).toHaveCount(0);
  const details = page.locator('.mock-row.official .catalog-details');
  await expectCatalogDetails(details);
  for (const button of await details.all()) {
    const label = (await button.getAttribute('aria-label'))!.replace(/^About /, '');
    await button.press('Enter');
    const info = page.getByRole('dialog', { name: label, exact: true });
    await expect(info).toContainText('does not use an attempt');
    await page.keyboard.press('Escape');
    await expect(info).toBeHidden();
    await expect(button).toBeFocused();
  }
  expect(starts).toEqual([]);
  await expect(page).toHaveURL('/ucat/qbank/full-exam-mocks');
  await page.getByRole('link', { name: 'How to use mocks', exact: true }).click();
  await expect(page).toHaveURL('/ucat/learn/using-the-practice-section/1');
});

test('Pearson launches preserve the filter, Calendar deep link and any unfinished local rehearsal', async ({ page, request }) => {
  const path = '/ucat/qbank/full-exam-mocks';
  const mockId = 'phase1-full-rehearsal';
  const target = path + '#mock-' + mockId;
  const row = page.locator('.mock-row.rehearsal');
  const writes: string[] = [];
  page.on('request', req => {
    if (req.method() !== 'GET' && new URL(req.url()).pathname.startsWith('/api/attempts')) writes.push(req.method());
  });
  const launch = async (paper: string, filter: string, action: string) => {
    await page.getByRole('tab', { name: filter, exact: true }).click();
    await expect(row).toHaveCount(0);
    await checkPearsonPopup(page, paper, true);
    await expect(page).toHaveURL(path + '#vue-A');
    await expect(page.getByRole('tab', { name: filter, exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(row).toHaveCount(0);
    await page.getByRole('tab', { name: 'All', exact: true }).click();
    await expect(row.getByRole('button', { name: action, exact: true })).toBeEnabled();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(writes).toEqual([]);
  };
  await page.goto(path + '#vue-A');
  await expect(page.locator('#vue-A')).toBeFocused();
  await launch('A', 'Continue', 'ATTEMPT');
  await page.setViewportSize({ width: 390, height: 844 });
  await launch('B', 'Attempted', 'ATTEMPT');
  const active = await startAttempt(request, { activityType: 'full', definitionId: mockId });
  await page.reload();
  await expect(page.locator('#vue-A')).toBeFocused();
  await launch('C', 'Attempted', 'CONTINUE');
  expect((await request.post(apiRoot + '/test/stale/' + active.id)).ok()).toBeTruthy();
  await page.reload();
  await expect(page.locator('#vue-A')).toBeFocused();
  await launch('D', 'Continue', 'RESTART');
  await page.goto(target);
  await page.reload();
  await expect(page).toHaveURL(target);
  await expect(row).toBeFocused();
  await expect(row).toBeInViewport();
  await expectStaleMockRetained(request, active.id);
  expect(writes).toEqual([]);
});

test('Subtest score controls retain the chosen metric and fit all three labels on phones', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/subtest-mocks');
  const rail = page.getByRole('group', { name: 'Performance metric' });
  const buttons = rail.getByRole('button');
  await expect(buttons).toHaveText(['Scaled Score', 'Percentile', 'Raw Score']);
  await expect(page.getByRole('link', { name: 'How to use mocks' })).toHaveCount(0);
  for (const [index, x] of [[862, 994, 1107], [869, 993, 1107], [869, 1001, 1106]].entries()) {
    await buttons.nth(index).click();
    await expect(buttons.nth(index)).toHaveAttribute('aria-pressed', 'true');
    for (const [i, left] of x.entries()) await expectBox(buttons.nth(i), { x: left, y: 216, height: 38 });
  }
  await page.getByRole('button', { name: /^Decision Making/ }).click();
  await expect(page.getByRole('heading', { name: 'Decision Making' })).toBeVisible();
  await expect(buttons.last()).toHaveAttribute('aria-pressed', 'true');

  for (const width of [390, 320, 441]) {
    await page.setViewportSize({ width, height: 844 });
    for (const index of [2, 0, 1]) {
      const selected = buttons.nth(index);
      await selected.click();
      await expect(selected).toBeFocused();
      await expect(selected).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => rail.evaluate(group => {
        const bounds = group.getBoundingClientRect();
        let edge = bounds.left;
        return group.scrollWidth === group.clientWidth && [...group.querySelectorAll('button')].every(button => {
          const rect = button.getBoundingClientRect();
          const fits = rect.left >= edge && rect.right <= bounds.right && rect.height === 46
            && button.scrollWidth <= button.clientWidth && button.scrollHeight <= button.clientHeight;
          edge = rect.right;
          return fits;
        });
      })).toBe(true);
    }
    await expectInsideViewport(page, rail);
    await expectNoHorizontalOverflow(page);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expectBox(rail, { x: 1029, width: 355, height: 38 });
  await expect(buttons.nth(1)).toBeFocused();
});

test('Full Mocks keeps each selected control visible across resize without disturbing a VUE draft', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/full-exam-mocks');
  await page.getByRole('button', { name: 'Raw Score', exact: true }).click();
  await page.getByRole('button', { name: 'Situational Judgement', exact: true }).click();
  await page.getByRole('tab', { name: 'Unattempted', exact: true }).click();
  const open = page.getByRole('article', { name: 'Practice Test A' }).getByRole('button', { name: 'Enter Results' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Enter Results for Practice Test A' });
  const input = dialog.getByRole('spinbutton').first();
  await input.fill('28');
  for (const width of [390, 320, 1280, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.locator('.mocks-page :is(.segmented, .performance-subtabs, .filter-tabs) > button.selected').evaluateAll(selected => selected.map(el => {
      const item = el.getBoundingClientRect();
      const rail = el.parentElement!.getBoundingClientRect();
      return item.left >= rail.left - 1 && item.right <= rail.right + 1;
    }))).toEqual([true, true, true]);
    await expect(input).toHaveValue('28');
    await expect(input).toBeFocused();
    await expectNoHorizontalOverflow(page);
  }
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(open).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Unattempted', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('img', { name: 'Situational Judgement Raw Score performance chart' })).toBeVisible();
  await open.click();
  await expect(input).toHaveValue('');
});

test('mock catalogues match retained desktop geometry and isolate rehearsal actions', async ({ page, request }) => {
  const activeSubtest = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/qbank/subtest-mocks');
  await expect(page.getByRole('heading', { name: 'Subtest Mocks' })).toBeVisible();
  await expectBox(page.locator('.mocks-page'), { x: 288, width: 1120 });
  await expectBox(page.locator('.mock-section-rail'), { x: 288, width: 226 });
  await expectBox(page.locator('.mock-main h2'), { x: 538 });
  await expectBox(page.locator('.mock-list.offset'), { x: 538, width: 846 });
  await expect(page.getByRole('img', { name: 'Verbal Reasoning Scaled Score performance chart' })).toBeVisible();
  await expect(page.locator('.chart-empty')).toHaveCount(0);

  await expect(page.locator('.mock-section-rail button')).toHaveCount(4);
  await expect(page.locator('.mock-section-rail button').first()).toHaveAttribute('aria-pressed', 'true');
  const subtestLabels = await page.locator('.mock-row > div:first-child > strong').allTextContents();
  expect(subtestLabels.slice(0, 3)).toEqual(['VR Subtest Mock 1', 'VR Subtest Mock 2', 'VR Subtest Mock 3']);
  expect(subtestLabels[9]).toBe('VR Subtest Mock 10');
  expect(subtestLabels.at(-1)).toContain('Phase 1 Rehearsal');
  await expect(page.locator('.mock-row.official')).toHaveCount(10);
  await expect(page.locator('.mock-row.rehearsal')).toHaveCount(1);
  await expect(page.locator('.catalog-details')).toHaveCount(10);
  await expectCatalogDetails(page.locator('.catalog-details'));
  await expect(page.locator('.catalog-details').first()).toHaveText('DETAILS');
  await expect(page.locator('.rehearsal-badge')).toContainText('ISOLATED REHEARSAL');

  for (const viewport of [
    { width: 1024, height: 768 },
    { width: 768, height: 800 },
    { width: 600, height: 800 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await expectNoHorizontalOverflow(page);
    await expectInsideViewport(page, page.locator('.mocks-page'));
    await expectInsideViewport(page, page.locator('.mock-section-rail'));
    await expectInsideViewport(page, page.locator('.mock-row.rehearsal'));
    await expectInsideViewport(page, page.locator('.mock-row.rehearsal .mock-actions'));
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('tab', { name: 'Continue', exact: true }).click();
  await expect(page.locator('.mock-row')).toHaveCount(1);
  await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'All', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.mock-row.official')).toHaveCount(26);
  await page.getByRole('link', { name: 'Subtest Mocks', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'All', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.mock-section-rail button').first()).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('tab', { name: 'Continue', exact: true }).click();
  await expect(page.locator('.mock-row')).toHaveCount(1);
  await expect(page.locator('.mock-row.rehearsal')).toContainText('Phase 1 Rehearsal');
  await page.getByRole('button', { name: 'CONTINUE', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/attempt/${activeSubtest.id}$`));

  await page.goto('/ucat/qbank/subtest-mocks');
  await page.getByRole('button', { name: /Decision Making/ }).click();
  await expect(page.getByRole('heading', { name: 'Decision Making' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No Mocks Completed Yet' })).toBeVisible();
  await expect(page.getByText('DM Subtest Mock 2', { exact: true })).toBeVisible();

  await page.goto('/ucat/qbank/full-exam-mocks');
  await expectBox(page.locator('.mocks-page'), { x: 288, width: 1120 });
  await expectBox(page.locator('.performance-panel.full .chart-unavailable'), { x: 312, width: 320, height: 353 });
  await expect(page.getByRole('img', { name: 'Overall Scaled Score performance chart' })).toBeVisible();
  await expect(page.locator('.performance-panel.full .chart-unavailable')).toContainText('Overall Scaled Score data is unavailable');
  await expect.poll(() => page.locator('.performance-panel.full .chart-unavailable').evaluate((element) => getComputedStyle(element, '::after').content)).toBe('none');
  await expect(page.locator('.chart-empty')).toHaveCount(0);
  await expect(page.locator('.mock-row.official')).toHaveCount(26);
  await expect(page.locator('.mock-row.rehearsal')).toHaveCount(1);
  await expect(page.locator('.rehearsal-kicker')).toHaveText('ISOLATED PHASE 1 REHEARSAL');
  await expect(page.locator('.vue-row')).toHaveCount(4);
  await expect(page.locator('.vue-row a')).toHaveCount(4);
  await expect(page.locator('.vue-row .vue-actions button:enabled')).toHaveCount(4);
  await expect(page.locator('.vue-row').getByRole('link', { name: 'Attempt', exact: true })).toHaveCount(4);

  const instructionsTrigger = page.getByRole('button', { name: 'Rehearsal guide', exact: true });
  await instructionsTrigger.click();
  const guide = page.getByRole('dialog', { name: 'How to use mocks' });
  const instructionsClose = guide.getByRole('button', { name: 'GOT IT' });
  await expect(guide).toContainText('Official catalogue entries remain unavailable without verified question sets');
  await expect(instructionsClose).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(instructionsClose).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(guide).toBeHidden();
  await expect(instructionsTrigger).toBeFocused();

  await page.getByRole('button', { name: 'Percentile' }).click();
  await page.getByRole('button', { name: 'Verbal Reasoning' }).click();
  await expect(page.getByRole('img', { name: 'Verbal Reasoning Percentile performance chart' })).toBeVisible();
  await expect(page.locator('.performance-panel.full .chart-unavailable')).toContainText('Verbal Reasoning Percentile data is unavailable');
  await expect(page.locator('.performance-panel.full .chart-unavailable')).not.toContainText('Overall Scaled Score data is unavailable');
  await expectBox(page.locator('.performance-panel.full .chart-unavailable'), { x: 312, width: 320, height: 353 });
  await expect(page.locator('.chart-empty')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Continue', exact: true }).click();
  await expect(page.locator('.mock-filter-empty')).toContainText('No exam mocks found');
  await expect(page.locator('.vue-row')).toHaveCount(4);
  await page.getByRole('tab', { name: 'All', exact: true }).click();

  for (const viewport of [
    { width: 1024, height: 768, stacked: false },
    { width: 768, height: 800, stacked: false },
    { width: 600, height: 800, stacked: true },
    { width: 390, height: 844, stacked: true },
  ]) {
    await page.setViewportSize(viewport);
    await expectNoHorizontalOverflow(page);
    await expectInsideViewport(page, page.locator('.mocks-page'));
    await expectInsideViewport(page, page.locator('.performance-panel.full .chart-unavailable'));
    await expectInsideViewport(page, page.getByRole('button', { name: 'LAUNCH NEXT MOCK (P1FD)' }));
    await expectInsideViewport(page, page.locator('.mock-row').first());
    await expectInsideViewport(page, page.locator('.vue-row').first());
    await expect.poll(() => page.locator('.mock-row').first().evaluate((element) => getComputedStyle(element).flexDirection)).toBe(viewport.stacked ? 'column' : 'row');
  }
});

test('VUE results keep measured card geometry and reachable actions through rotation', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/full-exam-mocks');
  const first = page.getByRole('article', { name: 'Practice Test A' });
  const enter = first.getByRole('button', { name: /enter results/i });
  const paperTitle = first.getByRole('heading', { name: 'Practice Test A', level: 3 });
  await expect(enter).toBeVisible();
  await expectBox(first, { x: 312, width: 912, height: 100 });
  await expect(first).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(first).toHaveCSS('border-color', 'rgb(229, 231, 235)');
  await expect(paperTitle).toHaveCSS('color', 'rgb(32, 32, 32)');
  await expect(paperTitle).toHaveCSS('font-size', '16px');
  await expect(paperTitle).toHaveCSS('line-height', '24px');
  await expect(paperTitle).toHaveCSS('font-weight', '500');
  await expectBox(first.getByRole('link', { name: 'Attempt', exact: true }), { x: 947, width: 96, height: 50 });
  await expectBox(enter, { x: 1059, width: 140, height: 50 });
  await expect(enter).toHaveCSS('letter-spacing', '1.2px');
  await expect(enter).toHaveCSS('color', 'rgb(0, 0, 0)');
  await expect(enter).toHaveCSS('transition-duration', '0s');
  await enter.click();

  const dialog = page.getByRole('dialog', { name: /Enter Results for Practice Test A/i });
  const card = dialog.locator('form');
  const title = dialog.getByRole('heading');
  const inputs = dialog.getByRole('spinbutton');
  const cancel = dialog.getByRole('button', { name: /cancel/i });
  const save = dialog.getByRole('button', { name: /save results/i });
  await expect(card).toHaveCSS('border-radius', '6px');
  await expect(title).toHaveCSS('font-size', '24px');
  await expect(title).toHaveCSS('font-weight', '600');
  await expect(title).toHaveCSS('line-height', '24px');
  await expect(inputs).toHaveCount(4);
  await expect(inputs.first()).toHaveCSS('border-color', 'rgb(160, 160, 160)');
  await expect(inputs.first()).toHaveCSS('border-radius', '6px');
  for (const button of [cancel, save]) {
    await expect(button).toHaveCSS('letter-spacing', '1.2px');
    await expect(button).toHaveCSS('text-transform', 'uppercase');
    await expect(button).toHaveCSS('font-weight', '600');
    await expect(button).toHaveCSS('font-size', '12px');
    await expect(button).toHaveCSS('line-height', '16px');
    await expect(button).toHaveCSS('padding', '16px');
  }

  for (const layout of [
    { width: 1280, height: 720, x: 259, y: 48, cardWidth: 762, cardHeight: 610, paddingX: 60, paddingY: 60, headingHeight: 24 },
    { width: 769, height: 900, x: 16, y: 48, cardWidth: 737, cardHeight: 610, paddingX: 60, paddingY: 60, headingHeight: 24 },
    { width: 768, height: 900, x: 16, y: 64, cardWidth: 736, cardHeight: 610, paddingX: 60, paddingY: 60, headingHeight: 24 },
    { width: 640, height: 900, x: 16, y: 64, cardWidth: 608, cardHeight: 610, paddingX: 60, paddingY: 60, headingHeight: 24 },
    { width: 639, height: 900, x: 16, y: 64, cardWidth: 607, cardHeight: 618, paddingX: 24, paddingY: 64, headingHeight: 24 },
    { width: 390, height: 844, x: 16, y: 64, cardWidth: 358, cardHeight: 642, paddingX: 24, paddingY: 64, headingHeight: 48 },
    { width: 667, height: 320, x: 16, y: 64, cardWidth: 635, cardHeight: 610, paddingX: 60, paddingY: 60, headingHeight: 24 },
  ]) {
    const { width, height, x, y, cardWidth, cardHeight, paddingX, paddingY, headingHeight } = layout;
    await page.setViewportSize({ width, height });
    await expect(dialog).toHaveCSS('padding-top', `${y}px`);
    await expectBox(card, { x, y, width: cardWidth, height: cardHeight });
    const column = { x: x + paddingX, width: cardWidth - 2 * paddingX };
    const headingY = y + paddingY;
    await expectBox(title, { ...column, y: headingY, height: headingHeight });
    const firstY = headingY + headingHeight + 48;
    for (let i = 0; i < 4; i++) {
      await expectBox(inputs.nth(i), { ...column, y: firstY + i * 98, height: 50 });
    }
    const actionsY = firstY + 3 * 98 + 74;
    const right = column.x + column.width;
    await expectBox(cancel, { x: right - 230, y: actionsY, width: 89, height: 50 });
    await expectBox(save, { x: right - 130, y: actionsY, width: 130, height: 50 });
    await expectNoHorizontalOverflow(page);
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }

  await expect(save).not.toBeInViewport();
  await dialog.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(save).toBeInViewport({ ratio: 1 });
  await expect(cancel).toBeInViewport({ ratio: 1 });
  await cancel.click();
  await expect(dialog).toHaveCount(0);
  await expect(enter).toBeFocused();
  await expect(first.getByRole('status')).toHaveCount(0);
});

test('VUE blank rows fit both actions on wide phones and stack safely on narrower phones', async ({ page }) => {
  await page.goto('/ucat/qbank/full-exam-mocks');
  const row = page.getByRole('article', { name: 'Practice Test A' });
  const title = row.getByRole('heading', { name: 'Practice Test A' });
  const link = row.getByRole('link', { name: 'Attempt', exact: true });
  const enter = row.getByRole('button', { name: /enter results/i });
  await expect(enter).toBeVisible();
  await expect(row.getByRole('status')).toHaveCount(0);
  for (const width of [480, 430, 390, 320, 520]) {
    await page.setViewportSize({ width, height: 810 });
    await expectNoHorizontalOverflow(page);
    for (const control of [row, link, enter]) await expectInsideViewport(page, control);
    const [card, heading, attempt, trigger] = await Promise.all([row, title, link, enter].map(item => item.boundingBox()));
    if (!card || !heading || !attempt || !trigger) throw new Error('Missing VUE row controls');
    if (width >= 480) {
      const [linkX, buttonX, buttonWidth] = width === 480 ? [200, 312, 103] : [215, 328, 127];
      await expectBox(row, { x: 40, width: width - 80, height: 116 });
      await expectBox(row.locator('.vue-mark'), { x: 65, y: Math.round(card.y + 38), width: 40, height: 40 });
      await expectBox(title, { x: 117, y: Math.round(card.y + 34), height: 48 });
      for (const [box, x, w] of [[attempt, linkX, 96], [trigger, buttonX, buttonWidth]] as const) {
        expect(Math.abs(box.x - x)).toBeLessThanOrEqual(1);
        expect(Math.abs(box.width - w)).toBeLessThanOrEqual(1);
        expect(Math.round(box.y - card.y)).toBe(25);
        expect(box.height).toBe(66);
      }
      expect(heading.x + heading.width).toBeLessThanOrEqual(attempt.x);
    } else {
      expect(attempt.y).toBeGreaterThanOrEqual(heading.y + heading.height);
    }
    expect(trigger.x >= attempt.x + attempt.width || trigger.y >= attempt.y + attempt.height).toBe(true);
    await link.focus();
    await page.keyboard.press('Tab');
    await expect(enter).toBeFocused();
  }
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Enter Results for Practice Test A' });
  await dialog.getByRole('button', { name: 'Cancel' }).press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(enter).toBeFocused();
  await expect(row.getByRole('status')).toHaveCount(0);
});

test('VUE phone edits only persist for the selected paper and restore focus', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 900 });
  await page.goto('/ucat/qbank/full-exam-mocks');
  const rows = page.locator('.vue-row');
  const dialog = page.getByRole('dialog');
  const inputs = dialog.getByRole('spinbutton');
  const values = ['12', '21', '34', '49'];
  const enter = rows.nth(1).getByRole('button', { name: /enter results/i });
  await expect(enter).toBeVisible();
  await expectBox(rows.nth(1), { x: 40, width: 560, height: 100 });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expectNoHorizontalOverflow(page);
    const row = rows.nth(1);
    const attempt = row.getByRole('link', { name: 'Attempt', exact: true });
    await expectBox(row, { x: 40, width: width - 80 });
    await expectBox(attempt, { width: 96, height: 50 });
    await expectBox(enter, { width: 140, height: 50 });
    const title = await row.locator('.vue-info').boundingBox();
    const link = await attempt.boundingBox();
    const trigger = await enter.boundingBox();
    expect(link!.y).toBeGreaterThanOrEqual(title!.y + title!.height);
    if (width === 320) expect(trigger!.y).toBeGreaterThanOrEqual(link!.y + link!.height);
    else expect(trigger!.x - link!.x - link!.width).toBe(16);
  }
  await enter.click();
  await expect(dialog).toHaveAccessibleName('Enter Results for Practice Test B');
  for (const [i, score] of values.entries()) await inputs.nth(i).fill(score);
  await dialog.getByRole('button', { name: /save results/i }).click();
  await expect(enter).toBeFocused();
  await page.reload();
  await expect(rows.getByRole('status')).toHaveCount(1);
  await expect(rows.nth(1).getByRole('status')).toContainText('Saved on this device');
  await enter.click();
  for (const [i, score] of values.entries()) await expect(inputs.nth(i)).toHaveValue(score);
  await inputs.first().fill('44');
  await page.keyboard.press('Escape');
  await expect(enter).toBeFocused();
  await enter.click();
  await expect(inputs.first()).toHaveValue('12');
  await dialog.getByRole('button', { name: /cancel/i }).click();
  await expect(enter).toBeFocused();
  await rows.first().getByRole('button', { name: /enter results/i }).click();
  for (let i = 0; i < 4; i++) await expect(inputs.nth(i)).toHaveValue('');
});

test('VUE keeps the saved result and the new draft when a storage write fails, then retries', async ({ page }) => {
  const key = 'qbank-vue-results-v1-C';
  const original = { VR: 10, DM: 14, QR: 24, SJT: 48 };
  await page.goto('/ucat/qbank/full-exam-mocks');
  await page.evaluate(({ key, original }) => localStorage.setItem(key, JSON.stringify(original)), { key, original });
  await page.reload();
  const row = page.getByRole('article', { name: 'Practice Test C' });
  await expect(row.getByRole('status')).toContainText('VR 10/44');
  await row.getByRole('button', { name: /enter results/i }).click();
  const dialog = page.getByRole('dialog');
  const score = dialog.getByRole('spinbutton').first();
  await score.fill('44');
  await page.evaluate(key => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === key) {
        Storage.prototype.setItem = write;
        throw new DOMException('Storage is full', 'QuotaExceededError');
      }
      return write.call(this, name, value);
    };
  }, key);
  const save = dialog.getByRole('button', { name: /save results/i });
  await save.click();
  await expect(dialog.getByRole('alert')).toContainText('Unable to save these results');
  await expect(score).toHaveValue('44');
  const stored = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key);
  expect(await stored()).toEqual(original);
  await save.click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(row.getByRole('status')).toContainText('VR 44/44');
  expect(await stored()).toEqual({ ...original, VR: 44 });
});

test('VUE results refresh in a second tab and a stale draft cannot overwrite a newer save', async ({ page, context }) => {
  const peer = await context.newPage();
  const path = '/ucat/qbank/full-exam-mocks';
  await Promise.all([page.goto(path), peer.goto(path)]);
  const row = (tab: Page, paper: string) => tab.getByRole('article', { name: 'Practice Test ' + paper });
  const enter = (tab: Page, paper: string) => row(tab, paper).getByRole('button', { name: /enter results/i });
  const fill = async (tab: Page, scores: string[]) => {
    const fields = tab.getByRole('dialog').getByRole('spinbutton');
    for (const [index, score] of scores.entries()) await fields.nth(index).fill(score);
  };
  const save = async (paper: string, scores: string[]) => {
    await enter(page, paper).click();
    await fill(page, scores);
    await page.getByRole('button', { name: /save results/i }).click();
    await expect(enter(page, paper)).toBeFocused();
  };

  const trigger = enter(peer, 'A');
  const dialog = peer.getByRole('dialog');
  const fields = dialog.getByRole('spinbutton');
  const draft = ['18', '22', '19', '31'];
  const latest = ['37', '26', '34', '58'];
  await expect(trigger).toBeVisible();
  await save('A', ['11', '12', '13', '14']);
  await expect(row(peer, 'A').getByRole('status')).toContainText('VR 11/44');
  await trigger.click();
  await fill(peer, draft);

  // The native dialog makes the list inert, but updates to other papers must still arrive.
  await save('B', ['21', '24', '28', '40']);
  await expect(peer.locator('.vue-row').nth(1).locator('[role="status"]')).toContainText('VR 21/44');
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await save('A', latest);
  await expect(dialog.getByRole('alert')).toContainText('These results changed in another tab.');
  const submit = dialog.getByRole('button', { name: /save results/i });
  await submit.click();
  await expect(submit).toBeEnabled();
  await expect(dialog.getByRole('alert')).toContainText('These results changed in another tab.');
  for (const [index, score] of draft.entries()) await expect(fields.nth(index)).toHaveValue(score);

  await dialog.getByRole('button', { name: /cancel/i }).click();
  await expect(trigger).toBeFocused();
  await expect(row(peer, 'A').getByRole('status')).toContainText('VR 37/44');
  await expect(row(peer, 'B').getByRole('status')).toContainText('VR 21/44');
  await expect(peer.locator('.vue-row').getByRole('status')).toHaveCount(2);
  await trigger.click();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  for (const [index, score] of latest.entries()) await expect(fields.nth(index)).toHaveValue(score);
  await page.reload();
  await expect(row(page, 'A').getByRole('status')).toContainText('VR 37/44');
  await expect(row(page, 'B').getByRole('status')).toContainText('VR 21/44');
});

test('both mock catalogues follow the measured 1280px layout and launch only a local rehearsal', async ({ page, request }) => {
  const active = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/subtest-mocks');
  await expect(page.locator('.mock-row.official')).toHaveCount(10);
  await expectBox(page.locator('.mocks-page h1'), { x: 312, y: 112, height: 32 });
  await expectBox(page.locator('.mock-section-rail svg').first(), { x: 308, y: 185, width: 14 });
  await expectBox(page.locator('.mock-main h2'), { x: 538, y: 168, width: 686, height: 24 });
  await expectBox(page.locator('.performance-heading strong'), { x: 538, y: 223, height: 24 });
  await expectBox(page.locator('.performance-heading .segmented'), { x: 862, y: 216, width: 362, height: 38 });
  await expectBox(page.locator('.chart-unavailable'), { x: 538, y: 278, width: 250, height: 353 });
  await expectBox(page.locator('.launch-panel'), { x: 804, y: 278, width: 420, height: 353 });
  await expectBox(page.locator('.launch-panel button'), { y: 476, width: 231, height: 50 });
  await expectBox(page.locator('.filter-tabs'), { x: 538, y: 647, width: 686, height: 38 });
  await expectBox(page.locator('.mock-row').first(), { x: 538, y: 701, width: 686, height: 106 });
  await page.getByRole('button', { name: 'LAUNCH NEXT MOCK (P1VR)' }).click();
  await expect(page).toHaveURL(new RegExp(`/attempt/${active.id}$`));
  await page.goto('/ucat/qbank/full-exam-mocks');
  await expect(page.locator('.mock-row.official')).toHaveCount(26);
  await expectBox(page.locator('.performance-heading strong'), { x: 312, y: 195, height: 24 });
  await expectBox(page.locator('.performance-heading .segmented'), { x: 862, y: 188, width: 362, height: 38 });
  await expectBox(page.locator('.performance-subtabs button').first(), { x: 312, y: 242, height: 33 });
  await expectBox(page.locator('.chart-unavailable'), { x: 312, y: 300, width: 320, height: 353 });
  await expectBox(page.locator('.launch-panel'), { x: 648, y: 300, width: 576, height: 353 });
  await expectBox(page.locator('.filter-tabs'), { x: 312, y: 669, width: 912, height: 38 });
  await expectBox(page.locator('.mock-row').first(), { x: 312, y: 723, width: 912 });
});

test('empty mock charts name the visible reason across metrics, sections and first mock prompts', async ({ page, request }) => {
  const metric = (name: string) => page.getByRole('group', { name: 'Performance metric' }).getByRole('button', { name, exact: true });
  const empty = async (label: string, reason: string) => {
    const image = page.locator('.chart-unavailable');
    await expect(image).toHaveRole('img');
    await expect(image).toHaveAccessibleName(`${label} performance chart. ${reason}`);
    await expect(image).toHaveText(reason);
    await expect(image.locator('span')).toBeVisible();
    await expect(page.locator('.mock-score-chart, .first-mock-panel')).toHaveCount(0);
  };
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/full-exam-mocks');
  await metric('Percentile').press('Enter');
  await empty('Overall Percentile', 'Overall Percentile data is unavailable in this isolated Phase 1 build.');
  await page.getByRole('group', { name: 'Performance section' }).getByRole('button', { name: 'Decision Making' }).click();
  await empty('Decision Making Percentile', 'Decision Making Percentile data is unavailable in this isolated Phase 1 build.');
  await metric('Raw Score').click();
  await empty('Decision Making Raw Score', 'No completed Decision Making rehearsal scores available.');
  await expectNoHorizontalOverflow(page);

  await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/subtest-mocks');
  await empty('Verbal Reasoning Scaled Score', 'Verbal Reasoning Scaled Score data is unavailable in this isolated Phase 1 build.');
  await page.getByRole('button', { name: /^Decision Making/ }).click();
  await metric('Raw Score').click();
  await expect(page.getByRole('heading', { name: 'No Mocks Completed Yet' })).toBeVisible();
  await expect(page.locator('.chart-unavailable, .mock-score-chart')).toHaveCount(0);
  await page.getByRole('button', { name: /^Verbal Reasoning/ }).click();
  await empty('Verbal Reasoning Raw Score', 'No completed Verbal Reasoning rehearsal scores available.');
});

test('raw performance charts show submitted rehearsal scores for the chosen section only', async ({ page, request }) => {
  const vr = await submitAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  const full = await submitAttempt(request, { activityType: 'full', definitionId: 'phase1-full-rehearsal' });
  await page.goto('/ucat/qbank/subtest-mocks');
  await page.getByRole('button', { name: 'Raw Score', exact: true }).click();
  await expect(page.locator('.mock-score-chart')).toHaveAccessibleName('Verbal Reasoning Raw Score performance chart');
  await expect(page.locator('.chart-unavailable')).toHaveCount(0);
  await expect(page.locator('.mock-bar')).toHaveCount(1);
  await expect(page.locator('.mock-bar')).toContainText(`0/${vr.score.possible}`);
  await page.getByRole('button', { name: /Decision Making/ }).click();
  await expect(page.locator('.mock-bar')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No Mocks Completed Yet' })).toBeVisible();
  await page.goto('/ucat/qbank/full-exam-mocks');
  await page.getByRole('button', { name: 'Raw Score', exact: true }).click();
  await expect(page.locator('.mock-bar')).toHaveCount(1);
  await expect(page.locator('.mock-bar')).toContainText(`0/${full.score.possible}`);
  await page.getByRole('button', { name: 'Decision Making', exact: true }).click();
  await expect(page.locator('.mock-score-chart')).toHaveAccessibleName('Decision Making Raw Score performance chart');
  await expect(page.locator('.mock-bar')).toContainText(`0/${full.score.bySection.DM.possible}`);
  await page.getByRole('button', { name: 'Scaled Score' }).click();
  await expect(page.locator('.chart-unavailable')).toContainText('Decision Making Scaled Score data is unavailable');
  await expect(page.locator('.mock-bar')).toHaveCount(0);
});

test('official mock shells stay unavailable under pointer, keyboard and stale client state', async ({ page, request }) => {
  const completed = await submitAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  const activeRehearsal = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  const rewriteBootstrap = async (route: Route) => {
    const response = await route.fetch();
    const body = await response.json() as { definitions: Array<Record<string, unknown>>; attempts: Array<Record<string, unknown>> };
    const rehearsalDefinition = body.definitions.find((definition) => definition.type === 'subtest');
    expect(rehearsalDefinition).toBeTruthy();
    body.definitions.push({
      ...rehearsalDefinition,
      id: 'stale-enabled-official',
      label: 'Stale Enabled Official Mock',
      reference: '#STALE',
      available: true,
      rehearsal: false,
    });
    body.attempts.push({ ...activeRehearsal, id: 'stale-official-attempt', definitionId: 'catalog-VR-1', label: 'VR Subtest Mock 1' });
    body.attempts.push({ ...activeRehearsal, id: 'retired', definitionId: 'stale-enabled-official', bankVersion: 'old', label: 'Retired mock' });
    body.attempts.push({ ...activeRehearsal, id: 'wrong-section', definitionId: 'phase1-dm-mock', label: 'Wrong section' });
    body.attempts.push({ ...completed, id: 'retired-result', definitionId: 'stale-enabled-official', label: 'Retired result' });
    await route.fulfill({ response, json: body });
  };
  let createRequests = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/attempts') createRequests += 1;
  });
  await page.route('**/api/bootstrap', rewriteBootstrap);

  try {
    await page.goto('/ucat/qbank/subtest-mocks');
    await expect(page.getByText('Stale Enabled Official Mock', { exact: true })).toHaveCount(0);
    await expect(page.locator('.mock-row.official')).toHaveCount(10);
    await expect(page.locator('.mock-row.official .catalog-details')).toHaveCount(10);
    await expectCatalogDetails(page.locator('.mock-row.official .catalog-details'));
    await expect(page.locator('.mock-row.official').getByRole('button', { name: /ATTEMPT|CONTINUE|RESTART|RETRY|REVIEW/ })).toHaveCount(0);
    await expect(page.locator('.mock-row.rehearsal')).toContainText('ISOLATED REHEARSAL');
    await expect(page.locator('.mock-row.rehearsal').getByRole('button', { name: 'CONTINUE' })).toBeEnabled();

    for (const button of await page.locator('.mock-row.official .catalog-details').all()) {
      await button.click();
      await expect(page.getByRole('dialog')).toContainText('no verified question set');
      await page.getByRole('button', {name:'GOT IT'}).click();
    }
    await page.getByRole('tab', { name: 'All', exact: true }).focus();
    for (let index = 0; index < 32; index += 1) {
      await page.keyboard.press('Tab');
      await expect(page.locator('.mock-row.official button:focus:not(.catalog-details)')).toHaveCount(0);
    }
    expect(createRequests).toBe(0);

    await page.getByRole('button', { name: /Decision Making/ }).click();
    await expect(page.locator('.mock-row.official')).toHaveCount(6);
    await expect(page.locator('.mock-row.official .catalog-details')).toHaveCount(6);
    await expectCatalogDetails(page.locator('.mock-row.official .catalog-details'));
    await expect(page.locator('.mock-row.rehearsal')).toContainText('ISOLATED REHEARSAL');
    await expect(page.locator('.mock-row.rehearsal').getByRole('button', { name: 'ATTEMPT' })).toBeVisible();

    await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
    await expect(page.locator('.mock-row.official')).toHaveCount(26);
    await expect(page.locator('.mock-row.official .catalog-details')).toHaveCount(26);
    await expectCatalogDetails(page.locator('.mock-row.official .catalog-details'));
    await expect(page.locator('.rehearsal-kicker')).toHaveText('ISOLATED PHASE 1 REHEARSAL');
    await expect(page.getByRole('button', { name: 'LAUNCH NEXT MOCK (P1FD)' })).toBeEnabled();
    await expect(page.locator('.vue-row a')).toHaveCount(4);
    await expect(page.locator('.vue-row .vue-actions button:enabled')).toHaveCount(4);
    for (const paper of ['A', 'B', 'C', 'D']) await expectPearsonLink(page, paper);
    for (const button of await page.locator('.mock-row.official .catalog-details').all()) {
      await button.click();
      await expect(page.getByRole('dialog')).toContainText('no verified question set');
      await page.getByRole('button', {name:'GOT IT'}).click();
    }
    await page.goto('/ucat/qbank/history/subtest');
    for (const label of ['VR Subtest Mock 1', 'Retired mock', 'Wrong section']) {
      const row = page.locator('.history-row').filter({ has: page.getByText(label, { exact: true }) });
      await expect(row.getByRole('status')).toHaveText('This mock is unavailable.');
      await expect(row.getByRole('button')).toHaveCount(0);
    }
    const retired = page.locator('.history-row', { hasText: 'Retired result' });
    await expect(retired.getByRole('button', { name: 'REVIEW' })).toBeEnabled();
    await expect(retired.getByRole('button', { name: 'RETRY' })).toHaveCount(0);
    await expect(page.locator('.history-row').getByRole('button', { name: 'CONTINUE' })).toHaveCount(1);
    expect(createRequests).toBe(0);
  } finally {
    await page.unroute('**/api/bootstrap', rewriteBootstrap).catch(() => undefined);
    await request.delete(`${apiRoot}/attempts/${activeRehearsal.id}`);
  }
});

test('History keeps the result if a rehearsal expires while confirming deletion', async ({ page, request }) => {
  const active = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  await page.goto('/ucat/qbank/history/subtest');
  const row = page.locator('.history-row');
  await row.getByRole('button', { name: `Delete ${active.label}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Clear this unfinished attempt?' });
  await expect(dialog).toBeVisible();
  const { deadline } = await (await request.post(`${apiRoot}/test/expire/${active.id}`)).json();
  await dialog.getByRole('button', { name: 'CLEAR', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('alert').filter({ hasText: 'Your result has been kept' })).toBeVisible();
  const saved = await (await request.get(`${apiRoot}/attempts/${active.id}`)).json();
  expect(saved).toMatchObject({ status: 'submitted', submittedAt: new Date(deadline).toISOString() });
  await row.getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL(new RegExp(`/results/${active.id}$`));
});

test('History withdraws an unfinished row after peer submission and restores Review on refresh retry', async ({ page, request }) => {
  const active = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  await page.goto('/ucat/qbank/history/subtest');
  const row = page.locator('.history-row');
  await row.getByRole('button', { name: `Delete ${active.label}` }).click();
  const dialog = page.getByRole('dialog', { name: 'Clear this unfinished attempt?' });
  await expect(dialog).toBeVisible();
  expect((await request.post(`${apiRoot}/attempts/${active.id}/submit`)).ok()).toBeTruthy();
  await page.route('**/api/bootstrap', route =>
    route.fulfill({ status: 503, json: { error: 'Temporary History outage' } }), { times: 1 });
  await dialog.getByRole('button', { name: 'CLEAR', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('alert').filter({ hasText: 'Your result has been kept' })).toBeVisible();
  const outage = page.getByRole('alert').filter({ hasText: 'Mock history could not be refreshed' });
  await expect(outage).toBeVisible();
  await expect(row).toHaveCount(0);
  await outage.getByRole('button', { name: 'TRY AGAIN' }).click();
  await expect(outage).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'CONTINUE' })).toHaveCount(0);
  await row.getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL('/results/' + active.id);
});

test('History refreshes a quit rehearsal behind the Complete filter and recovers from a failed refresh', async ({ page, request }) => {
  const active = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  await page.clock.install();
  await page.goto('/ucat/qbank/history/subtest/?attemptState=complete');
  await expect(page.getByRole('tab', { name: 'Subtest Mocks' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'No matching attempts' })).toBeVisible();
  expect((await request.post(`${apiRoot}/test/expire/${active.id}`)).ok()).toBeTruthy();
  await page.route('**/api/bootstrap', route => route.fulfill({ status: 503, json: { error: 'offline' } }), { times: 1 });
  await page.clock.fastForward('01:00:00');
  const warning = page.getByRole('alert').filter({ hasText: 'Mock history could not be refreshed' });
  await warning.getByRole('button', { name: 'TRY AGAIN' }).click();
  await expect(warning).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Complete', exact: true })).toBeChecked();
  await page.locator('.history-row').getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL(new RegExp(`/results/${active.id}$`));
});

test('Full Mocks preserves a stale VUE draft on browsers without Web Locks', async ({ page, context }) => {
  await context.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
  // Simulate a suspended tab missing the storage notification. The save
  // must still compare against the persisted record before writing.
  await page.addInitScript(() => window.addEventListener('storage', event => event.stopImmediatePropagation()));
  const other = await context.newPage();
  const paper = (tab: Page) => tab.getByRole('article', { name: 'Practice Test A' });
  try {
    for (const tab of [page, other]) {
      await tab.goto('/ucat/qbank/full-exam-mocks');
      await paper(tab).getByRole('button', { name: /Enter Results/i }).click();
      const fields = tab.getByRole('dialog').getByRole('spinbutton');
      await expect(fields).toHaveCount(4);
      for (const field of await fields.all()) await field.fill(tab === page ? '11' : '22');
    }
    await other.getByRole('button', { name: /Save Results/i }).click();
    await expect(paper(other).getByRole('status')).toContainText('VR 22/44');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await page.setViewportSize({ width: 320, height: 568 });
    await dialog.getByRole('button', { name: /Save Results/i }).click();
    await expect(dialog.getByRole('alert')).toContainText('changed in another tab');
    for (const field of await dialog.getByRole('spinbutton').all()) await expect(field).toHaveValue('11');
    await dialog.getByRole('button', { name: /Cancel/i }).click();
    await page.reload();
    await expect(paper(page).getByRole('status')).toContainText('VR 22/44 · DM 22/35 · QR 22/36 · SJT 22/69');
    await expectNoHorizontalOverflow(page);
  } finally {
    await other.close();
  }
});

async function expectStaleMockRetained(request: APIRequestContext, id: string) {
  // A stale attempt is retained in the catalogue but cannot be resumed.
  const bootstrap = await (await request.get(`${apiRoot}/bootstrap`)).json() as Bootstrap;
  const entry = bootstrap.attempts.find(attempt => attempt.id === id);
  expect(entry?.status).toBe('active');
  expect(entry?.bankVersion).not.toBe(bootstrap.bankVersion);
  const resume = await request.get(`${apiRoot}/attempts/${id}`);
  expect(resume.status()).toBe(400);
  expect((await resume.json()).error).toContain('different question-bank version');
}

async function delayMockCreation(page: Page, request: APIRequestContext) {
  let createdId = '';
  let starts = 0;
  let releaseCreate!: () => void;
  const createGate = new Promise<void>((resolve) => { releaseCreate = resolve; });
  const delayCreate = async (route: Route) => {
    if (route.request().method() !== 'POST') return route.continue();
    starts++;
    await createGate;
    const response = await route.fetch();
    const attempt = await response.json() as { id: string };
    createdId = attempt.id;
    await route.fulfill({ response });
  };
  await page.route('**/api/attempts', delayCreate);
  return {
    waitForStart: () => expect.poll(() => starts, { message: 'Expected one mock creation request' }).toBe(1),
    async finish() {
      // Reconciliation follows the delayed create even when the user has
      // already left the original section. Verify the actual refreshed row.
      const refreshed = page.waitForResponse('**/api/bootstrap', { timeout: 10_000 });
      releaseCreate();
      const bootstrap = await (await refreshed).json() as Bootstrap;
      expect(starts).toBe(1);
      expect(createdId).toBeTruthy();
      expect(bootstrap.attempts.map(attempt => attempt.id)).toContain(createdId);
      return createdId;
    },
    async dispose() {
      releaseCreate();
      await page.unroute('**/api/attempts', delayCreate);
      if (createdId) await request.delete(`${apiRoot}/attempts/${createdId}`);
    },
  };
}

test('a delayed mock start cannot replace Full Mocks after a client-side kind change', async ({ page, request }) => {
  const creation = await delayMockCreation(page, request);
  try {
    await page.goto('/ucat/qbank/subtest-mocks');
    await page.locator('.mock-row.rehearsal').getByRole('button', { name: 'ATTEMPT' }).click();
    await creation.waitForStart();
    await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
    await expect(page).toHaveURL(/\/ucat\/qbank\/full-exam-mocks$/);
    await creation.finish();
    await expect(page).toHaveURL(/\/ucat\/qbank\/full-exam-mocks$/);
    await page.getByRole('link', { name: 'Subtest Mocks', exact: true }).click();
    await expect(page.locator('.mock-row.rehearsal').getByRole('button', { name: 'CONTINUE' })).toBeVisible();
  } finally {
    await creation.dispose();
  }
});

test('subtest mock routes preserve all four sections on reload, Back and Forward', async ({ page }) => {
  const base = '/ucat/qbank/subtest-mocks';
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('link', { name: 'Subtest Mocks', exact: true }).click();
  const headings = ['Verbal Reasoning', 'Decision Making', 'Quantitative Reasoning', 'Situational Judgement'];
  for (const [index, name] of headings.entries()) {
    const section = page.locator('.mock-section-rail button').filter({ hasText: name });
    await section.click();
    await expect(page).toHaveURL(base + '/' + (index + 1));
    await page.reload();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(section).toHaveAttribute('aria-pressed', 'true');
  }
  await page.goBack();
  await expect(page).toHaveURL('/ucat/qbank/practice/subtest');
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Situational Judgement' })).toBeVisible();
  await page.goto(base + '/5');
  await expect(page).toHaveURL(base);
  await expect(page.getByRole('heading', { name: 'Verbal Reasoning' })).toBeVisible();
});

test('a delayed mock start cannot replace a newer subtest section selection', async ({ page, request }) => {
  const creation = await delayMockCreation(page, request);
  try {
    await page.goto('/ucat/qbank/subtest-mocks');
    await page.locator('.mock-row.rehearsal').getByRole('button', { name: 'ATTEMPT' }).click();
    await creation.waitForStart();
    const decisionMaking = page.getByRole('button', { name: /Decision Making/ });
    await decisionMaking.click();
    await expect(decisionMaking).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: 'Decision Making' })).toBeVisible();

    await creation.finish();
    await expect(page).toHaveURL(/\/ucat\/qbank\/subtest-mocks\/2$/);
    await expect(decisionMaking).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: 'Decision Making' })).toBeVisible();
  } finally {
    await creation.dispose();
  }
});

test('a delayed stale-mock replacement cannot hijack a newer mock kind', async ({ page, request }) => {
  const stale = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  expect((await request.post(`${apiRoot}/test/stale/${stale.id}`)).ok()).toBeTruthy();
  const creation = await delayMockCreation(page, request);
  try {
    await page.goto('/ucat/qbank/subtest-mocks');
    await page.locator('.mock-row.rehearsal').getByRole('button', { name: 'RESTART' }).click();
    const confirmation = page.getByRole('dialog', { name: 'Restart with the updated question bank?' });
    await expect(confirmation).toContainText(stale.label);
    await expectStaleMockRetained(request, stale.id);
    await confirmation.getByRole('button', { name: 'CLEAR & RESTART', exact: true }).click();
    await creation.waitForStart();
    await expect(confirmation).toHaveCount(0);
    await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
    await expect(page).toHaveURL(/\/ucat\/qbank\/full-exam-mocks$/);
    const replacementId = await creation.finish();
    expect(replacementId).not.toBe(stale.id);
    expect((await request.get(`${apiRoot}/attempts/${stale.id}`)).status()).toBe(404);
    await expect(page).toHaveURL(/\/ucat\/qbank\/full-exam-mocks$/);
    await page.getByRole('link', { name: 'Subtest Mocks', exact: true }).click();
    await expect(page.locator('.mock-row.rehearsal').getByRole('button', { name: 'CONTINUE' })).toBeVisible();
  } finally {
    await creation.dispose();
    await request.delete(`${apiRoot}/attempts/${stale.id}`);
  }
});

test('a delayed History retry cannot replace a newer activity tab selection', async ({ page, request }) => {
  const submittedPractice = await submitAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' });
  let retryId = '';
  let releaseRetry!: () => void;
  let markStarted!: () => void;
  let markCompleted!: () => void;
  const retryGate = new Promise<void>((resolve) => { releaseRetry = resolve; });
  const retryStarted = new Promise<void>((resolve) => { markStarted = resolve; });
  const retryCompleted = new Promise<void>((resolve) => { markCompleted = resolve; });
  const delayRetry = async (route: Route) => {
    markStarted();
    await retryGate;
    const response = await route.fetch();
    retryId = ((await response.json()) as { id: string }).id;
    await route.fulfill({ response });
    markCompleted();
  };
  await page.route(`**/api/attempts/${submittedPractice.id}/retry`, delayRetry);

  try {
    await page.goto('/ucat/qbank/history');
    await page.locator('.history-row', { hasText: submittedPractice.label }).getByRole('button', { name: 'RETRY' }).click();
    await retryStarted;
    const fullMocks = page.getByRole('tab', { name: 'Full Mocks', exact: true });
    await fullMocks.click();
    await expect(fullMocks).toHaveAttribute('aria-selected', 'true');

    releaseRetry();
    await retryCompleted;
    await page.waitForTimeout(150);
    await expect(page).toHaveURL(/\/ucat\/qbank\/history\/full-exam$/);
    await expect(fullMocks).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', { name: 'Full Mocks', exact: true })).toBeVisible();
    await expect(page.locator('.history-mock-empty')).toContainText('You have not attempted any full mocks as yet.');
    await expect(page.locator('.history-row')).toHaveCount(0);
  } finally {
    releaseRetry();
    await page.unroute(`**/api/attempts/${submittedPractice.id}/retry`, delayRetry).catch(() => undefined);
    if (retryId) await request.delete(`${apiRoot}/attempts/${retryId}`);
    await request.delete(`${apiRoot}/attempts/${submittedPractice.id}`);
  }
});

for (const destination of ['same tab', 'question tools']) {
  test(`a late DM retry cannot displace a newer selection in History — ${destination}`, async ({ page, request }) => {
    const dm = await submitAttempt(request, { activityType: 'subtest', definitionId: 'phase1-dm-mock' });
    const path = '/ucat/qbank/history/subtest';
    await page.goto(path + '?subtest=2');
    const retryUrl = `**/api/attempts/${dm.id}/retry`;
    let release!: () => void;
    const hold = new Promise<void>(resolve => { release = resolve; });
    await page.route(retryUrl, async route => {
      await hold;
      await route.continue();
    });
    try {
      const pending = page.waitForRequest(retryUrl);
      await page.locator('.history-row').getByRole('button', { name: 'RETRY' }).click();
      await pending;
      if (destination === 'same tab') {
        await page.getByRole('tab', { name: 'Subtest Mocks' }).click();
        await expect(page.locator('.history-mock-list h3')).toHaveText('Verbal Reasoning');
      } else {
        await page.getByRole('button', { name: 'Filters and questions' }).click();
        await expect(page.getByRole('group', { name: 'History view' })).toBeVisible();
      }
      const created = page.waitForResponse(retryUrl);
      const refreshed = page.waitForResponse('**/api/bootstrap');
      release();
      expect((await created).ok()).toBe(true);
      await refreshed;
      await expect(page).toHaveURL(destination === 'same tab' ? path : path + '?subtest=2');
      if (destination === 'same tab') await expect(page.locator('.history-mock-list h3')).toHaveText('Verbal Reasoning');
      else await expect(page.getByRole('group', { name: 'History view' })).toBeVisible();
    } finally {
      release();
      await page.unroute(retryUrl);
    }
  });
}

function historyRestartDialog(page: Page) {
  return page.getByRole('dialog', { name: 'Restart with the updated question bank?' });
}

async function confirmHistoryRestart(page: Page) {
  await historyRestartDialog(page).getByRole('button', { name: 'CLEAR & RESTART', exact: true }).click();
}

test('Mock restart switches to Review when another tab has submitted the rehearsal', async ({ page, request }) => {
  const active = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  const snapshot = await (await request.get(apiRoot + '/bootstrap')).json() as Bootstrap;
  // Only the first tab has an outdated view of this rehearsal.
  snapshot.attempts[0].bankVersion = 'old-bank';
  await page.route('**/api/bootstrap', route => route.fulfill({ json: snapshot }));
  await page.goto('/ucat/qbank/subtest-mocks');
  const row = page.locator('.mock-row.rehearsal');
  await row.getByRole('button', { name: 'RESTART' }).click();
  await expect(historyRestartDialog(page)).toBeVisible();
  await page.unroute('**/api/bootstrap');
  expect((await request.post(`${apiRoot}/attempts/${active.id}/submit`)).ok()).toBeTruthy();
  await confirmHistoryRestart(page);
  await expect(page.getByRole('alert')).toContainText('Your result has been kept');
  await expect(row.getByRole('button', { name: 'RESTART' })).toHaveCount(0);
  await row.getByRole('button', { name: 'REVIEW' }).click();
  await page.getByRole('dialog', { name: 'Review Attempt' }).getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL('/results/' + active.id);
});

for (const action of ['History clear', 'History restart', 'catalogue restart', 'History restart with failed refresh'] as const) {
  test(`Full Mock ${action} refreshes after another tab clears the unfinished rehearsal`, async ({ page, request }) => {
    const paper = { activityType: 'full', definitionId: 'phase1-full-rehearsal' };
    const saved = await submitAttempt(request, paper);
    const active = await startAttempt(request, paper);
    const url = `${apiRoot}/attempts/${active.id}`;
    const catalogue = action === 'catalogue restart';
    const clear = action === 'History clear';
    if (!clear) expect((await request.post(`${apiRoot}/test/stale/${active.id}`)).ok()).toBeTruthy();
    const path = catalogue ? '/ucat/qbank/full-exam-mocks' : '/ucat/qbank/history/full-exam';
    await page.goto(path);
    const row = page.locator('.mock-row.rehearsal');
    const rows = page.locator('.history-row');
    if (catalogue) await row.getByRole('button', { name: 'RESTART' }).click();
    else await rows.getByRole('button', { name: clear ? `Delete ${active.label}` : 'CLEAR & RESTART' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    expect((await request.delete(url)).status()).toBe(204);
    const failRefresh = action === 'History restart with failed refresh';
    if (failRefresh) await page.route('**/api/bootstrap', route =>
      route.fulfill({ status: 503, json: { error: 'Temporary History outage' } }), { times: 1 });
    const writes: string[] = [];
    page.on('request', req => {
      if (['DELETE', 'POST'].includes(req.method())) writes.push(req.method());
    });
    const missing = page.waitForResponse(response =>
      new URL(response.url()).pathname === `/api/attempts/${active.id}` && response.request().method() === 'DELETE');
    const refreshed = page.waitForResponse('**/api/bootstrap');
    await dialog.getByRole('button', { name: clear ? 'CLEAR' : 'CLEAR & RESTART', exact: true }).click();
    expect((await missing).status()).toBe(404);
    expect((await refreshed).status()).toBe(failRefresh ? 503 : 200);
    await expect(dialog).toHaveCount(0);
    const notice = 'Attempt not found. It may have been cleared in another tab.';
    if (failRefresh) {
      await expect(page.getByRole('alert').filter({ hasText: notice })).toHaveText(notice);
      await expect(page.getByRole('alert').filter({ hasText: 'Mock history could not be refreshed' })).toBeVisible();
    } else await expect(page.getByRole('alert')).toHaveText(notice);
    await expect(page).toHaveURL(path);
    if (catalogue) {
      await expect(row.getByRole('button', { name: 'RESTART' })).toHaveCount(0);
      await expect(row.getByRole('button', { name: 'RETAKE' })).toBeEnabled();
    } else {
      await expect(rows).toHaveCount(1);
      await expect(rows.getByRole('button', { name: 'REVIEW' })).toHaveAttribute('data-history-entry', saved.id);
      if (failRefresh) {
        const retry = page.getByRole('button', { name: 'TRY AGAIN', exact: true });
        await retry.click();
        await expect(retry).toHaveCount(0);
        await expect(rows).toHaveCount(1);
        await expect(rows.getByRole('button', { name: 'REVIEW' })).toHaveAttribute('data-history-entry', saved.id);
      }
    }
    expect(writes).toEqual(['DELETE']);
    const latest = await (await request.get(apiRoot + '/bootstrap')).json() as Bootstrap;
    expect(latest.attempts.map(attempt => attempt.id)).toEqual([saved.id]);
  });
}

for (const from of ['History', 'catalogue'] as const) {
  test(`Full Mock clears stay reconciled after leaving ${from} while the replacement fails`, async ({ page, request }) => {
    const paper = { activityType: 'full', definitionId: 'phase1-full-rehearsal' };
    const saved = await submitAttempt(request, paper);
    const stale = await startAttempt(request, paper);
    expect((await request.post(`${apiRoot}/test/stale/${stale.id}`)).ok()).toBeTruthy();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let starts = 0;
    await page.route('**/api/attempts', async route => {
      if (route.request().method() !== 'POST') return route.continue();
      starts++;
      await gate;
      await route.fulfill({ status: 503, json: { error: 'Replacement unavailable' } });
    });
    const history = '/ucat/qbank/history/full-exam';
    const catalogue = '/ucat/qbank/full-exam-mocks';
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(from === 'History' ? history : catalogue);
    const row = page.locator('.mock-row.rehearsal');
    const rows = page.locator('.history-row');
    try {
      if (from === 'History') await rows.getByRole('button', { name: 'CLEAR & RESTART' }).click();
      else await row.getByRole('button', { name: 'RESTART' }).click();
      await confirmHistoryRestart(page);
      await expect.poll(() => starts).toBe(1);
      if (from === 'History') {
        await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
        await expect(row).toBeVisible();
      } else {
        await page.getByRole('link', { name: 'History', exact: true }).click();
        await page.getByRole('tab', { name: 'Full Mocks' }).click();
        await expect(page.locator('.history-mock-list h3')).toHaveText('Full Mocks');
      }
      release();
      if (from === 'History') {
        await expect(row.getByRole('button', { name: 'RETAKE' })).toBeEnabled();
        await expect(row.getByRole('button', { name: 'RESTART' })).toHaveCount(0);
      } else {
        await expect(rows).toHaveCount(1);
        await expect(rows.getByRole('button', { name: 'REVIEW' })).toHaveAttribute('data-history-entry', saved.id);
      }
      await expect(page).toHaveURL(from === 'History' ? catalogue : history);
      await expect(page.getByText('Replacement unavailable')).toHaveCount(0);
      expect(starts).toBe(1);
      expect((await request.get(`${apiRoot}/attempts/${stale.id}`)).status()).toBe(404);
      expect((await (await request.get(`${apiRoot}/attempts/${saved.id}`)).json()).status).toBe('submitted');
    } finally {
      release();
    }
  });
}

test('Full Mock History keeps a stale attempt until confirmed and lets a failed clear be retried on mobile', async ({ page, request }) => {
  const stale = await startAttempt(request, { activityType: 'full', definitionId: 'phase1-full-rehearsal' });
  expect((await request.post(`${apiRoot}/test/stale/${stale.id}`)).ok()).toBeTruthy();
  const mutations: string[] = [];
  page.on('request', req => {
    if (['DELETE', 'POST'].includes(req.method()) && new URL(req.url()).pathname.startsWith('/api/attempts')) {
      mutations.push(req.method());
    }
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/history/full-exam/');
  await page.reload();
  const restart = page.locator('.history-row', { hasText: stale.label }).getByRole('button', { name: 'CLEAR & RESTART' });
  const prompt = historyRestartDialog(page);
  await restart.click();
  await expect(prompt).toContainText(stale.label);
  await expect(prompt.getByRole('button', { name: 'CANCEL' })).toBeFocused();
  await expectNoHorizontalOverflow(page);
  await page.keyboard.press('Escape');
  await expect(restart).toBeFocused();
  expect(mutations).toEqual([]);
  await expectStaleMockRetained(request, stale.id);

  await page.route(`**/api/attempts/${stale.id}`, route =>
    route.fulfill({ status: 503, json: { error: 'Clear failed' } }), { times: 1 });
  await restart.click();
  await confirmHistoryRestart(page);
  await expect(prompt.getByRole('alert')).toHaveText('Clear failed');
  await expect(prompt.getByRole('button', { name: 'CANCEL' })).toBeFocused();
  await expectStaleMockRetained(request, stale.id);
  await confirmHistoryRestart(page);
  await expect(page).toHaveURL(/\/attempt\//);
  expect(mutations).toEqual(['DELETE', 'DELETE', 'POST']);
  const replacement = page.url().split('/').at(-1);
  expect(replacement).not.toBe(stale.id);
  await request.delete(`${apiRoot}/attempts/${replacement}`);
});

test('a History restart cannot hijack or flash loading over a newer Practice route', async ({ page, request }) => {
  const stalePractice = await startAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
  expect((await request.post(`${apiRoot}/test/stale/${stalePractice.id}`)).ok()).toBeTruthy();
  let releaseRefresh!: () => void;
  let markStarted!: () => void;
  let markCompleted!: () => void;
  const refreshGate = new Promise<void>((resolve) => { releaseRefresh = resolve; });
  const refreshStarted = new Promise<void>((resolve) => { markStarted = resolve; });
  const refreshCompleted = new Promise<void>((resolve) => { markCompleted = resolve; });
  const delayRefresh = async (route: Route) => {
    const response = await route.fetch();
    markStarted();
    await refreshGate;
    await route.fulfill({ response });
    markCompleted();
  };

  try {
    await page.goto('/ucat/qbank/history');
    await page.route('**/api/bootstrap', delayRefresh);
    await page.locator('.history-row', { hasText: stalePractice.label }).getByRole('button', { name: 'CLEAR & RESTART' }).click();
    await confirmHistoryRestart(page);
    await refreshStarted;
    await page.getByRole('link', { name: 'Practice', exact: true }).click();
    await expect(page).toHaveURL(/\/ucat\/qbank\/practice\/subtest$/);
    await expect(page.getByRole('heading', { name: 'Practice', exact: true })).toBeVisible();
    await expect(page.getByText('Loading QBank…', { exact: true })).toHaveCount(0);

    releaseRefresh();
    await refreshCompleted;
    await page.waitForTimeout(150);
    await expect(page).toHaveURL(/\/ucat\/qbank\/practice\/subtest$/);
    await expect(page.getByRole('heading', { name: 'Practice', exact: true })).toBeVisible();
    await expect(page.getByText('Loading QBank…', { exact: true })).toHaveCount(0);
  } finally {
    releaseRefresh();
    await page.unroute('**/api/bootstrap', delayRefresh).catch(() => undefined);
    await request.delete(`${apiRoot}/attempts/${stalePractice.id}`);
  }
});

test('cancelled History delete, retry and restart reconcile without replacing the newer route', async ({ page, request }) => {
  const activePractice = await startAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
  let releaseDelete!: () => void;
  let markDeleteStarted!: () => void;
  const deleteGate = new Promise<void>((resolve) => { releaseDelete = resolve; });
  const deleteStarted = new Promise<void>((resolve) => { markDeleteStarted = resolve; });
  const delayDelete = async (route: Route) => {
    if (route.request().method() !== 'DELETE') return route.continue();
    markDeleteStarted();
    await deleteGate;
    await route.fulfill({ response: await route.fetch() });
  };
  await page.route(`**/api/attempts/${activePractice.id}`, delayDelete);
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('link', { name: 'History', exact: true }).click();
  const activeRow = page.locator('.history-row', { hasText: activePractice.label });
  await activeRow.getByRole('button', { name: `Delete ${activePractice.label}` }).click();
  await page.getByRole('dialog', { name: 'Clear this unfinished attempt?' }).getByRole('button', { name: 'CLEAR' }).click();
  await deleteStarted;
  // The modal makes the sidebar inert. Browser Back must still abandon the
  // current view without allowing a delayed delete to take over navigation.
  await page.goBack();
  await expect(page).toHaveURL(/\/ucat\/qbank\/practice\/subtest$/);
  releaseDelete();
  await expect(page.locator('.incomplete-banner')).toHaveCount(0);
  await page.unroute(`**/api/attempts/${activePractice.id}`, delayDelete);

  const submittedPractice = await submitAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' });
  let releaseRetry!: () => void;
  let markRetryStarted!: () => void;
  let retryId = '';
  const retryGate = new Promise<void>((resolve) => { releaseRetry = resolve; });
  const retryStarted = new Promise<void>((resolve) => { markRetryStarted = resolve; });
  const delayRetry = async (route: Route) => {
    markRetryStarted();
    await retryGate;
    const response = await route.fetch();
    retryId = ((await response.json()) as { id: string }).id;
    await route.fulfill({ response });
  };
  await page.route(`**/api/attempts/${submittedPractice.id}/retry`, delayRetry);
  await page.goto('/ucat/qbank/history');
  await page.locator('.history-row', { hasText: submittedPractice.label }).getByRole('button', { name: 'RETRY' }).click();
  await retryStarted;
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await expect(page).toHaveURL(/\/ucat\/qbank\/practice\/subtest$/);
  releaseRetry();
  await expect(page.locator('.incomplete-banner')).toContainText('1 incomplete QBank practice attempt');
  await page.unroute(`**/api/attempts/${submittedPractice.id}/retry`, delayRetry);

  const staleSubtest = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  expect((await request.post(`${apiRoot}/test/stale/${staleSubtest.id}`)).ok()).toBeTruthy();
  let releaseReplacement!: () => void;
  let markReplacementStarted!: () => void;
  let replacementId = '';
  const replacementGate = new Promise<void>((resolve) => { releaseReplacement = resolve; });
  const replacementStarted = new Promise<void>((resolve) => { markReplacementStarted = resolve; });
  const delayReplacement = async (route: Route) => {
    if (route.request().method() !== 'POST') return route.continue();
    markReplacementStarted();
    await replacementGate;
    const response = await route.fetch();
    replacementId = ((await response.json()) as { id: string }).id;
    await route.fulfill({ response });
  };
  await page.route('**/api/attempts', delayReplacement);
  try {
    await page.goto('/ucat/qbank/history');
    await page.getByRole('tab', { name: 'Subtest Mocks' }).click();
    await page.locator('.history-row', { hasText: staleSubtest.label }).getByRole('button', { name: 'CLEAR & RESTART' }).click();
    await confirmHistoryRestart(page);
    await replacementStarted;
    await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
    await expect(page).toHaveURL(/\/ucat\/qbank\/full-exam-mocks$/);
    releaseReplacement();
    await page.getByRole('link', { name: 'Subtest Mocks', exact: true }).click();
    await expect(page.locator('.mock-row.rehearsal').getByRole('button', { name: 'CONTINUE' })).toBeVisible();
  } finally {
    releaseDelete();
    releaseRetry();
    releaseReplacement();
    await page.unroute('**/api/attempts', delayReplacement).catch(() => undefined);
    if (retryId) await request.delete(`${apiRoot}/attempts/${retryId}`);
    if (replacementId) await request.delete(`${apiRoot}/attempts/${replacementId}`);
    await request.delete(`${apiRoot}/attempts/${activePractice.id}`);
    await request.delete(`${apiRoot}/attempts/${staleSubtest.id}`);
  }
});

test('an older delayed bootstrap cannot replace newer History restart state', async ({ page, request }) => {
  const refreshSeed = await startAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
  const staleSubtest = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  expect((await request.post(`${apiRoot}/test/stale/${staleSubtest.id}`)).ok()).toBeTruthy();

  let releaseOlder!: () => void;
  let markOlderCaptured!: () => void;
  let markOlderCompleted!: () => void;
  let markNewerCompleted!: () => void;
  const olderGate = new Promise<void>((resolve) => { releaseOlder = resolve; });
  const olderCaptured = new Promise<void>((resolve) => { markOlderCaptured = resolve; });
  const olderCompleted = new Promise<void>((resolve) => { markOlderCompleted = resolve; });
  const newerCompleted = new Promise<void>((resolve) => { markNewerCompleted = resolve; });
  let bootstrapCall = 0;
  let olderAttemptIds: string[] = [];
  const orderBootstrap = async (route: Route) => {
    bootstrapCall += 1;
    const call = bootstrapCall;
    const response = await route.fetch();
    if (call === 1) {
      const olderSnapshot = await response.json() as { attempts: Array<{ id: string }> };
      olderAttemptIds = olderSnapshot.attempts.map((attempt) => attempt.id);
      markOlderCaptured();
      await olderGate;
      await route.fulfill({ response, json: olderSnapshot });
      markOlderCompleted();
      return;
    }
    await route.fulfill({ response });
    if (call === 2) markNewerCompleted();
  };

  let releaseReplacement!: () => void;
  let markReplacementStarted!: () => void;
  const replacementGate = new Promise<void>((resolve) => { releaseReplacement = resolve; });
  const replacementStarted = new Promise<void>((resolve) => { markReplacementStarted = resolve; });
  let replacementId = '';
  const delayReplacement = async (route: Route) => {
    if (route.request().method() !== 'POST') return route.continue();
    markReplacementStarted();
    await replacementGate;
    const response = await route.fetch();
    replacementId = ((await response.json()) as { id: string }).id;
    await route.fulfill({ response });
  };

  try {
    await page.goto('/ucat/qbank/history');
    const seedRow = page.locator('.history-row', { hasText: refreshSeed.label });
    await expect(seedRow).toBeVisible();
    await page.route('**/api/bootstrap', orderBootstrap);

    await seedRow.getByRole('button', { name: `Delete ${refreshSeed.label}` }).click();
    await page.getByRole('dialog', { name: 'Clear this unfinished attempt?' }).getByRole('button', { name: 'CLEAR' }).click();
    await olderCaptured;

    await page.getByRole('link', { name: 'Subtest Mocks', exact: true }).click();
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await page.getByRole('tab', { name: 'Subtest Mocks' }).click();
    const staleRow = page.locator('.history-row', { hasText: staleSubtest.label });
    await expect(staleRow.getByRole('button', { name: 'CLEAR & RESTART' })).toBeVisible();

    await page.route('**/api/attempts', delayReplacement);
    await staleRow.getByRole('button', { name: 'CLEAR & RESTART' }).click();
    await confirmHistoryRestart(page);
    await replacementStarted;
    await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
    releaseReplacement();
    await newerCompleted;

    await page.getByRole('link', { name: 'Subtest Mocks', exact: true }).click();
    const rehearsal = page.locator('.mock-row.rehearsal');
    await expect(rehearsal.getByRole('button', { name: 'CONTINUE' })).toBeVisible();
    await expect(rehearsal.getByRole('button', { name: 'RESTART' })).toHaveCount(0);

    releaseOlder();
    await olderCompleted;
    expect(bootstrapCall).toBe(2);
    expect(olderAttemptIds).toContain(staleSubtest.id);
    expect(olderAttemptIds).not.toContain(replacementId);
    await expect(rehearsal.getByRole('button', { name: 'CONTINUE' })).toBeVisible();
    await expect(rehearsal.getByRole('button', { name: 'RESTART' })).toHaveCount(0);
    await rehearsal.getByRole('button', { name: 'CONTINUE' }).click();
    await expect(page).toHaveURL(new RegExp(`/attempt/${replacementId}$`));
    expect((await request.get(`${apiRoot}/attempts/${staleSubtest.id}`)).status()).toBe(404);
  } finally {
    releaseOlder();
    releaseReplacement();
    await page.unroute('**/api/bootstrap', orderBootstrap).catch(() => undefined);
    await page.unroute('**/api/attempts', delayReplacement).catch(() => undefined);
    if (replacementId) await request.delete(`${apiRoot}/attempts/${replacementId}`);
    await request.delete(`${apiRoot}/attempts/${refreshSeed.id}`);
    await request.delete(`${apiRoot}/attempts/${staleSubtest.id}`);
  }
});

test('completed rehearsals stay immutable and reopen through filtered History', async ({ page, request }) => {
  const submittedSubtest = await submitAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  const submittedFull = await submitAttempt(request, { activityType: 'full', definitionId: 'phase1-full-rehearsal' });

  const omitSubmittedScore = async (route: Route) => {
    const response = await route.fetch();
    const body = await response.json() as { attempts: Array<{ id: string; score?: unknown }> };
    body.attempts = body.attempts.map((attempt) => attempt.id === submittedSubtest.id
      ? Object.fromEntries(Object.entries(attempt).filter(([key]) => key !== 'score')) as typeof attempt
      : attempt);
    await route.fulfill({ response, json: body });
  };
  await page.route('**/api/bootstrap', omitSubmittedScore);
  await page.goto('/ucat/qbank/subtest-mocks');
  await expect(page.locator('.mock-row.rehearsal .score-label')).toHaveText('Raw score unavailable');
  await expect(page.locator('.mock-row.rehearsal .score-label')).not.toContainText('0/0');
  await page.unroute('**/api/bootstrap', omitSubmittedScore);

  await page.goto('/ucat/qbank/subtest-mocks');
  const completedCatalogueRow = page.locator('.mock-row.rehearsal');
  await expect(completedCatalogueRow).toContainText('Raw score:');
  await expect(completedCatalogueRow.getByRole('button', { name: 'REVIEW' })).toBeVisible();
  await expect(completedCatalogueRow.getByRole('button', { name: 'RETRY' })).toBeVisible();
  await expect(completedCatalogueRow.getByRole('button', { name: 'ATTEMPT' })).toHaveCount(0);

  const rejectedDelete = await request.delete(`${apiRoot}/attempts/${submittedSubtest.id}`);
  expect(rejectedDelete.status()).toBe(409);
  const immutableBeforeRetry = await (await request.get(`${apiRoot}/attempts/${submittedSubtest.id}`)).json();

  await completedCatalogueRow.getByRole('button', { name: 'RETRY' }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  const immutableAfterRetry = await (await request.get(`${apiRoot}/attempts/${submittedSubtest.id}`)).json();
  expect(immutableAfterRetry.status).toBe('submitted');
  expect(immutableAfterRetry.submittedAt).toBe(immutableBeforeRetry.submittedAt);
  expect(immutableAfterRetry.score).toEqual(immutableBeforeRetry.score);

  await page.goto('/ucat/qbank/history');
  await page.getByRole('tab', { name: 'Subtest Mocks' }).click();
  await expect(page.locator('.history-row')).toHaveCount(2);
  const completedHistoryRow = page.locator('.history-row', { has: page.locator('.history-score') });
  await expect(completedHistoryRow).toContainText('Phase 1 Rehearsal');
  await expect(completedHistoryRow.getByRole('button', { name: /Delete/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Delete/ })).toHaveCount(1);

  await completedHistoryRow.getByRole('button', { name: 'RETRY' }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  const historyRetryId = page.url().split('/').at(-1) ?? '';
  const historyRetry = await (await request.get(`${apiRoot}/attempts/${historyRetryId}`)).json();
  expect(historyRetry).toMatchObject({ activityType: 'practice', mode: 'untimed', section: 'VR' });
  expect(historyRetry.questionIds.VR).toEqual(submittedSubtest.questionIds.VR);
  expect(historyRetry.id).not.toBe(submittedSubtest.id);
  expect(await (await request.get(`${apiRoot}/attempts/${submittedSubtest.id}`)).json()).toEqual(immutableBeforeRetry);

  await page.goto('/ucat/qbank/history');
  await page.getByRole('tab', { name: 'Subtest Mocks' }).click();
  await expect(page).toHaveURL('/ucat/qbank/history/subtest');

  await page.getByRole('button', { name: 'Filters and questions' }).click();
  await selectAttemptState(page, 'Complete');
  await expect(page).toHaveURL('/ucat/qbank/history/subtest?attemptState=complete');
  await page.reload();
  await expect(page.getByLabel('Complete')).toBeChecked();
  await expect(page.locator('.history-row')).toHaveCount(1);
  await expect(page.locator('.history-row')).toContainText('Phase 1 Rehearsal');
  await selectAttemptState(page, 'In Progress');
  await expect(page).toHaveURL('/ucat/qbank/history/subtest?attemptState=inprogress');
  await expect(page.locator('.history-row')).toHaveCount(1);
  await expect(page.locator('.history-row').getByRole('button', { name: 'CONTINUE' })).toBeVisible();
  await page.getByRole('button', { name: 'CLEAR' }).click();
  await expect(page.locator('.history-row')).toHaveCount(2);

  await selectAttemptState(page, 'Complete');
  await page.getByRole('button', { name: 'QUESTIONS' }).click();
  await expect(page.locator('.question-history-row')).toHaveCount(8);
  await expect(page.locator('.question-history-row').first()).toHaveAttribute('href', /\/review\//);
  await expect(page.locator('.question-history-icon')).toHaveCount(8);
  await expect(page.locator('.attempt-pill')).toHaveCount(8);
  await expect(page.getByRole('group', { name: 'Review Status' })).toBeVisible();
  await page.getByLabel('Reviewed', { exact: true }).check();
  await expect(page.getByRole('heading', { name: 'No question history' })).toBeVisible();
  await page.getByLabel('Not Reviewed', { exact: true }).check();
  await expect(page.locator('.question-history-row')).toHaveCount(8);
  await page.locator('.question-history-row').first().click();
  await expect(page).toHaveURL(new RegExp(`/review/${submittedSubtest.id}/1$`));

  await page.goto('/ucat/qbank/history');
  await page.getByRole('tab', { name: 'Full Mocks' }).click();
  await expect(page.getByText(submittedFull.label, { exact: true })).toBeVisible();
  const fullHistoryRow = page.locator('.history-row', { hasText: submittedFull.label });
  await fullHistoryRow.getByRole('button', { name: 'RETRY' }).click();
  const picker = page.getByRole('dialog', { name: 'Retry missed questions' });
  await expect(picker.getByRole('button', { name: /Verbal Reasoning/ })).toBeVisible();
  await picker.getByRole('button', { name: 'Back' }).click();
  await expect(picker).toHaveCount(0);
  await page.getByRole('button', { name: 'Filters and questions' }).click();
  await page.getByLabel('Subtest').selectOption('QR');
  await expect(fullHistoryRow).toBeVisible();
  await page.getByRole('button', { name: 'QUESTIONS' }).click();
  await expect(page.locator('.question-history-row')).toHaveCount(4);
  await expect(page.locator('.question-history-row').first()).toContainText('Quantitative Reasoning');
  await page.getByRole('button', { name: 'CLEAR' }).click();
  await expect(page.locator('.question-history-row')).toHaveCount(submittedFull.review.length);
  await page.getByRole('button', { name: 'ATTEMPTS' }).click();
  await fullHistoryRow.getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL(new RegExp(`/results/${submittedFull.id}$`));

  await page.goto('/ucat/qbank/history');
  await page.getByRole('tab', { name: 'Full Mocks' }).click();
  await page.getByRole('button', { name: 'Filters and questions' }).click();
  await page.getByLabel('From date').fill('2099-01-01');
  await expect(page.getByRole('heading', { name: 'No matching attempts' })).toBeVisible();
  await page.getByRole('button', { name: 'CLEAR' }).click();
  await expect(page.getByText(submittedFull.label, { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
});

test.describe('History across midnight', () => {
  test.use({ timezoneId: 'Australia/Melbourne' });

  test('History ranges exclude damaged timestamps and recheck the date shown on question links', async ({ page }) => {
    const day = '2026-12-26';
    const local = '2026-12-25T13:20:00Z';
    const entries = [
      ['valid', local, '2026-12-26T00:20:00+11:00'],
      ['broken', day + ' (broken)', day + ' (broken)'],
      ['detail', local, day + ' 01:20:00 (invalid)'],
      ['shifted', local, '2026-12-26T13:20:00Z'],
      ['older', '0999-12-26', '0999-12-26'],
    ];
    const attempts = entries.map(([id, submittedAt]) => ({
      id, label: 'Practice ' + id, section: 'VR', activityType: 'practice', status: 'submitted',
      createdAt: local, updatedAt: local, submittedAt, questionIds: { VR: [id] },
    }));
    await page.route('**/api/bootstrap', async route => {
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...await response.json(), attempts } });
    });
    for (const [index, [id, , submittedAt]] of entries.entries()) {
      await page.route('**/api/attempts/' + id, route => route.fulfill({ json: {
        ...attempts[index], submittedAt, review: [{ id, section: 'VR', category: 'Comprehension' }],
      } }));
    }

    await page.goto('/ucat/qbank/history');
    const rows = page.locator('.history-row');
    const links = page.locator('.question-history-row');
    const missing = 'Submission date unavailable';
    const broken = rows.filter({ hasText: 'Practice broken' });
    await expect(broken).toContainText(missing);
    await page.getByLabel('From date').fill(day);
    await expect(rows).toHaveCount(3);
    await expect(broken).toHaveCount(0);
    await page.getByLabel('To date').fill(day);
    await expect(rows.filter({ hasText: 'Practice valid' })).toContainText('26 Dec, 2026, 00:20');
    await page.getByRole('button', { name: 'QUESTIONS', exact: true }).click();
    await expect(links).toHaveCount(1);
    await expect(links).toHaveAttribute('href', '/review/valid/1');
    await expect(links).toContainText('26 Dec, 2026');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'FILTER', exact: true }).click();
    const sheet = page.getByRole('dialog', { name: 'Filter' });
    await sheet.getByRole('button', { name: 'CLEAR', exact: true }).click();
    await expect(sheet.getByLabel('To date')).toBeDisabled();
    await sheet.getByRole('button', { name: 'Close filters' }).click();
    await expect(links).toHaveCount(entries.length);
    await expect(links.filter({ hasText: missing })).toHaveCount(2);
    await expect(page.locator('[href="/review/shifted/1"]')).toContainText('27 Dec, 2026');
    await expect(page.locator('[href="/review/detail/1"]')).toContainText(missing);
    await page.getByRole('button', { name: 'ATTEMPTS', exact: true }).click();
    await expect(rows).toHaveCount(entries.length);
    await expect(broken).toContainText(missing);
  });

  test('invalid leap days stay reviewable after Clear but never match a rolled-over date', async ({ page, request }) => {
    const practice = await submitAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
    let submittedAt = '2025-02-29T00:00:00Z';
    for (const url of ['**/api/bootstrap', `**/api/attempts/${practice.id}`]) {
      await page.route(url, async route => {
        const response = await route.fetch();
        const body = await response.json();
        (body.attempts?.[0] ?? body).submittedAt = submittedAt;
        await route.fulfill({ response, json: body });
      });
    }
    await page.goto('/ucat/qbank/history');
    await expect(page.locator('.history-row')).toContainText('Submission date unavailable');
    await page.getByLabel('From date').fill('2025-03-01');
    await page.getByLabel('To date').fill('2025-03-01');
    await expect(page.getByRole('heading', { name: 'No matching attempts' })).toBeVisible();
    await page.getByRole('button', { name: 'QUESTIONS', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'No question history' })).toBeVisible();
    await page.getByRole('button', { name: 'CLEAR', exact: true }).click();
    const question = page.locator('.question-history-row').nth(2);
    await expect(question).toContainText('Submission date unavailable');
    await question.click();
    await expect(page).toHaveURL(new RegExp(`/review/${practice.id}/3$`));

    // A real leap day can still be 1 March on the user's clock.
    submittedAt = '2024-02-29T13:05:00Z';
    await page.goto('/ucat/qbank/history');
    await page.getByLabel('From date').fill('2024-03-01');
    await page.getByLabel('To date').fill('2024-03-01');
    await expect(page.locator('.history-row')).toContainText('1 Mar, 2024, 00:05');
  });

  test('Attempts and Questions apply the inclusive range to the local day displayed on each row', async ({ page, request }) => {
    const practice = await submitAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
    // Midnight in Melbourne is already the next day in the summer.
    const submittedAt = '2026-12-28T13:05:00.000Z';
    for (const url of ['**/api/bootstrap', `**/api/attempts/${practice.id}`]) {
      await page.route(url, async route => {
        const response = await route.fetch();
        const body = await response.json();
        if (body.attempts) body.attempts[0].submittedAt = submittedAt;
        else body.submittedAt = submittedAt;
        await route.fulfill({ response, json: body });
      });
    }
    await page.goto('/ucat/qbank/history');
    const from = page.getByLabel('From date');
    const to = page.getByLabel('To date');
    await expect(page.locator('.history-row')).toContainText('29 Dec, 2026, 00:05');
    await from.fill('2026-12-29');
    await to.fill('2026-12-29');
    await expect(page.locator('.history-row')).toHaveCount(1);
    await page.getByRole('button', { name: 'QUESTIONS', exact: true }).click();
    await expect(page.locator('.question-history-row')).toHaveCount(4);
    await expect(page.locator('.question-history-row').first()).toContainText('29 Dec, 2026');
    await from.fill('2026-12-28');
    await to.fill('2026-12-28');
    await expect(page.getByRole('heading', { name: 'No question history' })).toBeVisible();
    await page.getByRole('button', { name: 'ATTEMPTS', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'No matching attempts' })).toBeVisible();
  });
});

async function checkReviewChoice(page: Page, open: Locator, kind: 'full' | 'subtest', writes: string[]) {
  const dialog = page.getByRole('dialog', { name: 'Review Attempt' });
  const retry = dialog.getByRole('button', { name: 'RETRY' });
  const review = dialog.getByRole('button', { name: 'REVIEW' });
  await open.click();
  await expect(review).toBeFocused();
  expect(await dialog.boundingBox()).toEqual({ x: 290, y: 48, width: 700, height: 402 });
  await expectBox(retry, { x: 350, y: 340, width: 93, height: 50 });
  await expectBox(review, { x: 455, y: 340, width: 102, height: 50 });
  for (const action of [retry, review]) {
    await expect(action).toHaveCSS('border-radius', '6px');
    await expect(action).toHaveCSS('line-height', '16px');
    await expect(action).toHaveCSS('text-transform', 'uppercase');
    await expect(action).toHaveCSS('transition-duration', '0s');
  }
  const checkHover = async () => {
    const requests: string[] = [];
    const track = (request: Request) => {
      if (new URL(request.url()).pathname.startsWith('/api/attempts')) requests.push(request.method());
    };
    page.on('request', track);
    await retry.hover();
    await expect(retry).toHaveCSS('background-color', 'rgb(218, 64, 52)');
    await expect(retry).toHaveCSS('border-top', '1px solid rgb(218, 64, 52)');
    await expect(retry).toHaveCSS('transform', 'none');
    await expect(review).toBeFocused();
    await expect(review).toHaveCSS('background-color', 'rgb(138, 195, 74)');
    await review.hover();
    await expect(review).toHaveCSS('background-color', 'rgb(83, 119, 46)');
    await expect(review).toHaveCSS('border-top', '1px solid rgb(138, 195, 74)');
    await expect(review).toHaveCSS('transform', 'none');
    await expect(retry).toHaveCSS('background-color', 'rgb(242, 71, 58)');
    await expect(retry).toHaveCSS('border-top', '1px solid rgb(242, 71, 58)');
    await expect(review).toBeFocused();
    page.off('request', track);
    expect(requests).toEqual([]);
    expect(writes).toEqual([]);
  };
  await checkHover();
  const guide = dialog.getByRole('link', { name: 'guide' });
  await expect(guide).toHaveAttribute('href', '/ucat/learn/how-to-gain-the-most-from-your-practice-attempts/1');
  await expect(guide).not.toHaveAttribute('target', '_blank');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
  await open.press('Enter');
  await expect(retry).toBeEnabled();
  await page.setViewportSize({ width: 390, height: 844 });
  const extraLine = kind === 'full' ? 26 : 0;
  expect(await dialog.boundingBox()).toEqual({ x: 16, y: 64, width: 358, height: 576 + extraLine });
  expect(await retry.boundingBox()).toEqual({ x: 40, y: 464 + extraLine, width: 294, height: 50 });
  expect(await review.boundingBox()).toEqual({ x: 136, y: 526 + extraLine, width: 102, height: 50 });
  await checkHover();
  return { dialog, retry, review };
}

test('Completed subtest review offers a responsive choice without creating an attempt until Retry', async ({ page, request }) => {
  const prior = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  const [first, ...missed] = prior.questionIds.VR;
  expect((await request.patch(`${apiRoot}/attempts/${prior.id}`, { data: { response: { questionId: first, value: 'C' } } })).ok()).toBeTruthy();
  expect((await request.post(`${apiRoot}/attempts/${prior.id}/submit`)).ok()).toBeTruthy();
  const writes: string[] = [];
  page.on('request', req => { if (req.method() === 'POST') writes.push(new URL(req.url()).pathname); });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/subtest-mocks');
  const open = page.locator('.mock-row.rehearsal').getByRole('button', { name: 'REVIEW' });
  const { dialog, retry, review } = await checkReviewChoice(page, open, 'subtest', writes);
  await page.setViewportSize({ width: 320, height: 480 });
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
  expect(writes).toEqual([]);

  const path = '/api/attempts/' + prior.id + '/retry';
  await page.route('**' + path, route => route.fulfill({ status: 503, json: { error: 'Retry interrupted' } }), { times: 1 });
  await retry.click();
  await expect(dialog.getByRole('alert')).toHaveText('Retry interrupted');
  await expect(review).toBeEnabled();
  await retry.evaluate(el => { (el as HTMLButtonElement).click(); (el as HTMLButtonElement).click(); });
  await expect(page).toHaveURL(/\/attempt\//);
  expect(writes).toEqual([path, path]);
  const id = page.url().split('/').at(-1);
  const practice = await (await request.get(`${apiRoot}/attempts/${id}`)).json();
  expect(practice).toMatchObject({ activityType: 'practice', mode: 'untimed', questionIds: { VR: missed } });
  expect((await (await request.get(`${apiRoot}/attempts/${prior.id}`)).json()).status).toBe('submitted');
});

test('Full rehearsal Review preserves the original and retries just the chosen section', async ({ page, request }) => {
  const saved = await submitAttempt(request, { activityType: 'full', definitionId: 'phase1-full-rehearsal' });
  const url = apiRoot + '/attempts/' + saved.id;
  const original = await (await request.get(url)).json();
  const writes: string[] = [];
  page.on('request', req => { if (req.method() === 'POST') writes.push(new URL(req.url()).pathname); });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/full-exam-mocks');
  const row = page.locator('.mock-row.rehearsal');
  await expect(row.getByRole('button', { name: 'RETAKE' })).toBeVisible();
  const open = row.getByRole('button', { name: 'REVIEW' });
  const { retry, review } = await checkReviewChoice(page, open, 'full', writes);
  await retry.click();
  const picker = page.getByRole('dialog', { name: 'Retry missed questions' });
  await expect(picker.getByRole('button', { name: /Verbal Reasoning/ })).toBeFocused();
  await picker.getByRole('button', { name: 'Back' }).click();
  await expect(review).toBeFocused();
  await review.click();
  await expect(page).toHaveURL('/results/' + saved.id);
  await page.goto('/ucat/qbank/full-exam-mocks');
  await open.click();
  await retry.click();
  await page.setViewportSize({ width: 320, height: 480 });
  const choose = picker.getByRole('button', { name: 'Decision Making (' + saved.questionIds.DM.length + ')' });
  await expectInsideViewport(page, choose);
  expect(writes).toEqual([]);
  await choose.evaluate(el => { (el as HTMLButtonElement).click(); (el as HTMLButtonElement).click(); });
  await expect(page).toHaveURL(/\/attempt\//);
  expect(writes).toEqual(['/api/attempts/' + saved.id + '/retry']);
  const practice = await (await request.get(apiRoot + '/attempts/' + page.url().split('/').at(-1))).json();
  expect(practice).toMatchObject({ section: 'DM', activityType: 'practice', mode: 'untimed',
    questionIds: { VR: [], DM: saved.questionIds.DM, QR: [], SJT: [] } });
  expect(await (await request.get(url)).json()).toEqual(original);
});

test('Full rehearsal Review remains available without eligible saved sections', async ({ page, request }) => {
  const saved = await submitAttempt(request, { activityType: 'full', definitionId: 'phase1-full-rehearsal' });
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const body = await response.json() as Bootstrap;
    body.attempts[0].retrySections = { VR: -1, DM: 0, QR: 1.1, SJT: 1_000_000 };
    await route.fulfill({ response, json: body });
  });
  await page.goto('/ucat/qbank/full-exam-mocks');
  await page.locator('.mock-row.rehearsal').getByRole('button', { name: 'REVIEW' }).click();
  const dialog = page.getByRole('dialog', { name: 'Review Attempt' });
  await expect(dialog.getByRole('button', { name: 'RETRY' })).toBeDisabled();
  await dialog.getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL('/results/' + saved.id);
});

test('Mock review opens the latest actual submission across offsets and malformed timestamps', async ({ page, request }) => {
  const completed = await submitAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const body = await response.json() as Bootstrap;
    const attempt = body.attempts[0];
    body.attempts = [
      { ...attempt, id: 'missing-time', submittedAt: 'unknown' },
      { ...attempt, id: 'damaged-time', submittedAt: '2026-12-30 01:20:00 (invalid)' },
      // Date.parse alone turns this into a newer submission on 1 March.
      { ...attempt, id: 'invalid-leap-day', submittedAt: '2027-02-29T00:00:00-05:00' },
      { ...attempt, id: 'earlier', submittedAt: '2026-12-29T00:05:00+11:00' },
      { ...attempt, submittedAt: '2026-12-28T14:00:00Z' },
    ];
    await route.fulfill({ response, json: body });
  });
  await page.goto('/ucat/qbank/subtest-mocks');
  await page.getByRole('button', { name: 'Raw Score', exact: true }).click();
  await expect(page.locator('.mock-bar')).toHaveCount(2);
  const row = page.locator('.mock-row.rehearsal');
  const past = row.getByRole('button', { name: 'Past attempts (4)' });
  await past.click();
  const previous = row.getByRole('group', { name: 'Previous submissions' });
  await expect(previous.getByRole('button')).toHaveCount(4);
  await expect(previous.getByRole('button', { name: /Submission date unavailable/ })).toHaveCount(3);
  await past.press('Escape');
  await expect(previous).toBeHidden();
  await row.getByRole('button', { name: 'REVIEW' }).click();
  await page.getByRole('dialog', { name: 'Review Attempt' }).getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL(new RegExp(`/results/${completed.id}$`));
});

test('Mocks and History reject invalid scores and malformed or mutable legacy completion dates', async ({ page, request }) => {
  const submittedSubtest = await submitAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  const submittedPractice = await submitAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
  const activePartial = await startAttempt(request, { activityType: 'practice', section: 'DM', questionCount: 5, mode: 'untimed' }) as { id: string; questionIds: { DM: string[] } };
  expect((await request.patch(`${apiRoot}/attempts/${activePartial.id}`, {
    data: { response: { questionId: activePartial.questionIds.DM[0], value: { s1: 'Yes' } } },
  })).ok()).toBeTruthy();
  const submittedPartialResponse = await request.post(`${apiRoot}/attempts/${activePartial.id}/submit`);
  expect(submittedPartialResponse.ok()).toBeTruthy();
  const submittedPartial = await submittedPartialResponse.json() as { id: string; label: string };
  const rewriteBootstrap = async (route: Route) => {
    const response = await route.fetch();
    const body = await response.json() as { attempts: Array<Record<string, unknown> & { id: string; score?: Record<string, unknown> }> };
    body.attempts = body.attempts.map((attempt) => {
      if (attempt.id === submittedSubtest.id) return { ...attempt, score: {
        earned: 1, possible: 1, correct: 1, partial: 0, incorrect: 0, unanswered: 0,
        bySection: { VR: { earned: 1, possible: 1 } },
      } };
      if (attempt.id === submittedPractice.id) return { ...attempt, submittedAt: 'not-an-instant', updatedAt: '2099-04-03T12:00:00.000Z', score: { ...attempt.score, earned: -1, possible: 4 } };
      return attempt;
    });
    await route.fulfill({ response, json: body });
  };
  const rewriteAttempt = async (route: Route) => {
    const response = await route.fetch();
    const body = await response.json() as Record<string, unknown>;
    await route.fulfill({ response, json: { ...body, submittedAt: 'not-an-instant', updatedAt: '2099-04-03T12:00:00.000Z' } });
  };
  await page.route('**/api/bootstrap', rewriteBootstrap);
  await page.route(`**/api/attempts/${submittedPractice.id}`, rewriteAttempt);

  try {
    await page.goto('/ucat/qbank/subtest-mocks');
    await expect(page.locator('.mock-row.rehearsal .score-label')).toHaveText('Raw score unavailable');
    await expect(page.locator('.mock-row.rehearsal .score-label')).not.toContainText('0/0');

    await page.goto('/ucat/qbank/history/subtest');
    const subtestRow = page.locator('.history-row', { has: page.getByText(submittedSubtest.label, { exact: true }) });
    await expect(subtestRow.locator('.history-score')).toHaveText('Score unavailable');

    await page.goto('/ucat/qbank/history');
    const practiceRow = page.locator('.history-row', { has: page.getByText(submittedPractice.label, { exact: true }) });
    await expect(practiceRow.locator('.history-score')).toHaveText('Score unavailable');
    await expect(practiceRow).toContainText('Submission date unavailable');
    await expect(practiceRow.getByRole('button', { name: 'RETRY' })).toHaveCount(0);
    const partialRow = page.locator('.history-row', { has: page.getByText(submittedPartial.label, { exact: true }) });
    await expect(partialRow.locator('.history-score')).toHaveText('0.2/5');
    await expect(partialRow.getByRole('button', { name: 'RETRY' })).toBeVisible();

    await page.getByLabel('From date').fill('2099-01-01');
    await expect(page.getByRole('heading', { name: 'No matching attempts' })).toBeVisible();
    await page.getByRole('button', { name: 'CLEAR', exact: true }).click();
    await page.getByRole('button', { name: 'QUESTIONS', exact: true }).click();
    await expect(page.locator('.question-history-meta', { hasText: 'Submission date unavailable' }).first()).toBeVisible();
  } finally {
    await page.unroute('**/api/bootstrap', rewriteBootstrap).catch(() => undefined);
    await page.unroute(`**/api/attempts/${submittedPractice.id}`, rewriteAttempt).catch(() => undefined);
  }
});

test('Mock History separates section cards and mobile selection from Practice filters', async ({ page, request }) => {
  const saved = await submitAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/history/subtest');
  const rail = page.getByRole('navigation', { name: 'Mock sections' });
  const vr = rail.getByRole('button', { name: 'Verbal Reasoning', exact: true });
  await expect(vr).toHaveAttribute('aria-pressed', 'true');
  await expect(vr).toContainText('1/1');
  await expectBox(vr, { x: 288, y: 225, width: 245, height: 72 });
  const heading = page.locator('.history-mock-list h3');
  const row = page.locator('.history-row');
  await expectBox(heading, { x: 558, y: 225, width: 666, height: 28 });
  await expectBox(row, { x: 558, y: 277, width: 666 });
  await expect(row).toContainText('1st attempt');
  await expect(row.locator('h4')).toHaveText(saved.label);
  await expect(page.getByRole('button', { name: 'QUESTIONS', exact: true })).toHaveCount(0);
  await rail.getByRole('button', { name: 'Decision Making' }).click();
  await expect(heading).toHaveText('Decision Making');
  await expect(row).toHaveCount(0);
  const here = page.getByRole('link', { name: 'here', exact: true });
  await expect(here).toHaveAttribute('href', '/ucat/qbank/subtest-mocks/2');
  await page.setViewportSize({ width: 390, height: 844 });
  const trigger = page.getByRole('button', { name: 'Choose mock section' });
  const drawer = page.getByRole('dialog', { name: 'Mock sections' });
  await expect(trigger).toBeVisible();
  await expectBox(trigger, { x: 0, y: 780, width: 48, height: 48 });
  await trigger.click();
  await expect(drawer.getByRole('button', { name: 'Decision Making' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await drawer.getByRole('button', { name: 'Situational Judgement' }).click();
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL('/ucat/qbank/history/subtest?subtest=5');
  await expect(heading).toHaveText('Situational Judgement');
  await expect(here).toHaveAttribute('href', '/ucat/qbank/subtest-mocks/4');
  await page.reload();
  await expect(heading).toHaveText('Situational Judgement');
  await trigger.click();
  await page.mouse.click(350, 240);
  await expect(drawer).not.toBeVisible();
  await trigger.click();
  await drawer.getByRole('button', { name: 'Verbal Reasoning' }).click();
  await expect(heading).toHaveText('Verbal Reasoning');
  await expectBox(heading, { x: 40, y: 209, width: 310, height: 28 });
  await expectBox(row, { x: 40, y: 261, width: 310 });
  await expectNoHorizontalOverflow(page);
  await trigger.click();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(drawer).not.toBeVisible();
  await expect(vr).toBeFocused();
  await row.getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL('/results/' + saved.id);
});

test('Full Mock History presents full-width cards, correct saved rows and local question tools', async ({ page, request }) => {
  const paper = { activityType: 'full', definitionId: 'phase1-full-rehearsal' };
  const first = await submitAttempt(request, paper);
  const second = await submitAttempt(request, paper);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/history/full-exam');
  const rows = page.locator('.history-row');
  await expect(rows).toHaveCount(2);
  await expectBox(page.locator('.history-mock-list h3'), { x: 312, y: 225, width: 912, height: 28 });
  await expectBox(rows.first(), { x: 312, y: 277, width: 912 });
  await expect(page.getByRole('button', { name: 'Choose mock section' })).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectBox(rows.first(), { x: 40, y: 261, width: 310 });
  await expectNoHorizontalOverflow(page);
  await page.getByRole('button', { name: 'Filters and questions' }).click();
  await page.getByRole('button', { name: 'QUESTIONS', exact: true }).click();
  await expect(page.locator('.question-history-row')).toHaveCount(first.review.length + second.review.length);
  await page.getByRole('button', { name: 'Back to mock list' }).click();
  await rows.filter({ hasText: '1st attempt' }).getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL('/results/' + first.id);
});

test('History keyboard selection keeps focus, filters and rows aligned across resizing and reload', async ({ page, request }) => {
  const saved = await submitAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
  const base = '/ucat/qbank/history';
  const filtered = base + '?subtest=1';
  const tabs = page.getByRole('tablist', { name: 'History activity type' });
  const activity = (name: string) => tabs.getByRole('tab', { name, exact: true });
  const views = page.getByRole('group', { name: 'History view' });
  const attempts = views.getByRole('button', { name: 'ATTEMPTS' });
  const questions = views.getByRole('button', { name: 'QUESTIONS' });
  const selected = async (name: string, path: string) => {
    await expect(page).toHaveURL(path);
    await expect(activity(name)).toBeFocused();
    await expect(activity(name)).toHaveAttribute('aria-selected', 'true');
    await expect(activity(name)).toHaveAttribute('tabindex', '0');
    await expect(tabs.locator('[aria-selected="false"][tabindex="-1"]')).toHaveCount(2);
  };

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(filtered);
  await activity('Practice').focus();
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+ArrowRight');
  await selected('Practice', filtered);
  await page.keyboard.press('Tab');
  await expect(attempts).toBeFocused();
  await expect(questions).toHaveAttribute('tabindex', '-1');
  await page.keyboard.press('ArrowLeft');
  await expect(questions).toBeFocused();
  await expect(questions).toHaveAttribute('aria-pressed', 'true');
  await expect(questions).toHaveAttribute('tabindex', '0');
  await expect(attempts).toHaveAttribute('tabindex', '-1');
  await expect(page.locator('.question-history-row')).toHaveCount(4);
  await expect(page.locator('.question-history-row').first()).toHaveAttribute('href', '/review/' + saved.id + '/1');
  await expect(page).toHaveURL(filtered);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
  await page.keyboard.press('Control+Home');
  await expect(questions).toBeFocused();
  await page.keyboard.press('Home');
  await expect(attempts).toBeFocused();
  await expect(page.locator('.history-row')).toHaveCount(1);
  await page.keyboard.press('End');
  await expect(questions).toBeFocused();
  await page.reload();
  await expect(page).toHaveURL(filtered);
  await expect(attempts).toHaveAttribute('aria-pressed', 'true');
  await attempts.press('Shift+Tab');
  await selected('Practice', filtered);
  await page.keyboard.press('ArrowRight');
  await selected('Subtest Mocks', base + '/subtest');
  await expect(page.locator('.history-mock-list h3')).toHaveText('Verbal Reasoning');
  await page.keyboard.press('End');
  await selected('Full Mocks', base + '/full-exam');
  await expect(page.locator('.history-mock-list h3')).toHaveText('Full Mocks');
  await page.keyboard.press('ArrowRight');
  await selected('Practice', base);
  await expect(attempts).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(activity('Full Mocks')).toHaveAttribute('aria-selected', 'true');
  await activity('Full Mocks').press('Home');
  await selected('Practice', base);
});

test('History activity tabs use the official routes and survive Back, reload and direct loads', async ({ page }) => {
  await page.goto('/ucat/qbank/history');
  await expect(page.getByRole('tab', { name: 'Practice' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Subtest Mocks' })).toHaveAttribute('href', '/ucat/qbank/history/subtest');
  await expect(page.getByRole('tab', { name: 'Full Mocks' })).toHaveAttribute('href', '/ucat/qbank/history/full-exam');

  await page.getByRole('tab', { name: 'Subtest Mocks' }).click();
  await expect(page).toHaveURL(/\/ucat\/qbank\/history\/subtest$/);
  await page.getByRole('tab', { name: 'Full Mocks' }).click();
  await expect(page).toHaveURL(/\/ucat\/qbank\/history\/full-exam$/);
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Subtest Mocks' })).toHaveAttribute('aria-selected', 'true');
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Subtest Mocks' })).toHaveAttribute('aria-selected', 'true');

  await page.goto('/ucat/qbank/history/full-exam');
  await expect(page.getByRole('tab', { name: 'Full Mocks' })).toHaveAttribute('aria-selected', 'true');
});

test('Continue lets a student choose among unfinished attempts and History restores the category URL', async ({ page, request }) => {
  const vr = { activityType: 'practice', section: 'VR', questionCount: 8, mode: 'untimed' };
  await startAttempt(request, vr);
  await startAttempt(request, { ...vr, section: 'DM', questionCount: 4 });
  await submitAttempt(request, vr);
  await page.goto('/ucat/qbank/practice/subtest');
  await page.locator('.incomplete-banner').getByRole('button', { name: 'CONTINUE' }).click();
  await expect(page).toHaveURL(/history\?attemptState=inprogress$/);
  await expect(page.getByLabel('In Progress')).toBeChecked();
  await expect(page.locator('.history-row')).toHaveCount(2);
  await page.getByLabel('Subtest').selectOption('VR');
  await page.getByLabel('Category').selectOption('T/F/CT');
  await expect(page.locator('.history-row')).toHaveCount(1);
  await selectAttemptState(page, 'Complete');
  await expect(page).toHaveURL(/history\?subtest=1&category=1&attemptState=complete$/);
  await page.reload();
  await expect(page.getByLabel('Category')).toHaveValue('T/F/CT');
  await expect(page.getByLabel('Complete')).toBeChecked();
  await page.getByRole('button', { name: 'QUESTIONS' }).click();
  await expect(page.locator('.question-history-row')).toHaveCount(4);
  await expect(page.locator('.question-history-row').first()).toContainText('T/F/CT');
  await page.getByRole('button', { name: 'CLEAR', exact: true }).click();
  await expect(page).toHaveURL(/\/history$/);
  await expect(page.locator('.question-history-row')).toHaveCount(8);
  await expect(page.getByLabel('Category')).toHaveCount(0);
});

test('Questions History retains loaded rows and retries a failed attempt without reporting an empty bank', async ({ page, request }) => {
  const first = await submitAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' });
  const second = await submitAttempt(request, { activityType: 'practice', section: 'DM', questionCount: 1, mode: 'untimed' });
  const failedRequest = `**/api/attempts/${second.id}`;
  await page.route(failedRequest, (route) => route.fulfill({ status: 503, json: { error: 'Temporary failure' } }));
  await page.goto('/ucat/qbank/history');
  await page.getByRole('button', { name: 'QUESTIONS', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Could not load questions from 1 attempt');
  await expect(page.locator('.question-history-row')).toHaveCount(1);
  await expect(page.locator('.question-history-row')).toHaveAttribute('href', `/review/${first.id}/1`);
  await expect(page.getByText('No question history')).toHaveCount(0);
  await page.unroute(failedRequest);
  await page.getByRole('button', { name: 'TRY AGAIN' }).click();
  await expect(page.locator('.question-history-row')).toHaveCount(2);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('Questions History retries incomplete or reordered reviews and numbers attempts chronologically across time zones', async ({ page }) => {
  const earlier = {
    id: 'history-early', label: 'Earlier VR', section: 'VR', activityType: 'practice', status: 'submitted',
    createdAt: '2026-12-29T01:00:00+11:00', submittedAt: '2026-12-29T01:01:00+11:00',
    questionIds: { VR: ['first', 'second'] },
  };
  const later = {
    ...earlier, id: 'history-late', label: 'Later VR', questionIds: { VR: ['third'] },
    createdAt: '2026-12-28T22:00:00Z', submittedAt: '2026-12-28T22:01:00Z',
  };
  const question = (id: string) => ({ id, section: 'VR', category: 'Comprehension' });
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), attempts: [later, earlier] } });
  });
  await page.route('**/api/attempts/history-late', route =>
    route.fulfill({ json: { ...later, review: [question('third')] } }));
  let review: ReturnType<typeof question>[] | undefined;
  await page.route('**/api/attempts/history-early', route => route.fulfill({ json: { ...earlier, review } }));
  await page.goto('/ucat/qbank/history');
  await page.getByRole('button', { name: 'QUESTIONS', exact: true }).click();
  const rows = page.locator('.question-history-row');
  const retry = page.getByRole('button', { name: 'TRY AGAIN' });
  const expectPartial = async () => {
    await expect(page.getByRole('alert')).toContainText('Could not load questions from 1 attempt');
    await expect(rows).toHaveCount(1);
    await expect(rows).toHaveAttribute('href', '/review/history-late/1');
    await expect(rows.locator('.attempt-pill')).toHaveText('Attempt: 2');
  };
  await expectPartial();
  for (const ids of [['first'], ['second', 'first']]) {
    review = ids.map(question);
    const reload = page.waitForResponse('**/api/attempts/history-early');
    await retry.click();
    await reload;
    await expectPartial();
  }
  review = ['first', 'second'].map(question);
  await retry.click();
  await expect(rows).toHaveCount(3);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(rows.nth(1)).toHaveAttribute('href', '/review/history-early/1');
  await expect(rows.nth(2)).toHaveAttribute('href', '/review/history-early/2');
  await expect(rows.locator('.attempt-pill')).toHaveText(['Attempt: 2', 'Attempt: 1', 'Attempt: 1']);
});

test('History opens filters above phone results and preserves selections across dismissal and rotation', async ({ page, request }) => {
  await submitAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/history');
  const trigger = page.getByRole('button', { name: 'FILTER', exact: true });
  const sheet = page.getByRole('dialog', { name: 'Filter', exact: true });
  const rows = page.locator('.question-history-row');
  await expect(trigger).toBeVisible();
  await expectBox(trigger, { x: 40, y: 339, width: 310, height: 50 });
  await trigger.click();
  await expect(sheet.getByLabel('Subtest')).toBeFocused();
  await expectBox(sheet, { x: 16, y: 64, width: 358 });
  await expectBox(sheet.getByRole('heading', { name: 'Filter' }), { x: 40, y: 112 });
  await sheet.getByLabel('Complete').check();
  await sheet.getByRole('button', { name: 'Close filters' }).click();
  await expect(trigger).toBeFocused();
  await expect(page.locator('.history-row')).toHaveCount(1);
  const questions = page.getByRole('button', { name: 'QUESTIONS', exact: true });
  await expectBox(questions, { x: 160, y: 265, width: 130, height: 50 });
  await questions.click();
  await expect(rows).toHaveCount(4);
  await expectBox(rows.first(), { x: 40, y: 413, width: 310 });
  await trigger.click();
  await sheet.getByLabel('Reviewed', { exact: true }).check();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(page.getByRole('heading', { name: 'No question history' })).toBeVisible();
  await trigger.click();
  await expect(sheet.getByLabel('Reviewed', { exact: true })).toBeChecked();
  await sheet.getByRole('button', { name: 'CLEAR' }).click();
  await expect(sheet.getByLabel('All', { exact: true })).toBeChecked();
  await page.mouse.click(5, 75);
  await expect(trigger).toBeFocused();
  await expect(rows).toHaveCount(4);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await trigger.click();
  await sheet.getByLabel('Subtest').selectOption('VR');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(sheet).toHaveCount(0);
  await expect(page.getByLabel('Subtest')).toBeFocused();
  await expect(page.getByLabel('Subtest')).toHaveValue('VR');
  await expect(rows).toHaveCount(4);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect.poll(async () => Math.round((await rows.first().boundingBox())?.x ?? -1)).toBe(312);
  await expectBox(rows.first(), { x: 312, y: 299, width: 665, height: 79 });
  await expectBox(rows.first().locator('.question-history-icon'), { x: 312, y: 315, width: 16, height: 16 });
  await expectBox(rows.first().locator('.question-history-meta'), { x: 344, y: 345, height: 20 });
  await expect(rows.first().locator('.question-history-meta')).toHaveCSS('font-size', '14px');
  await expect(questions).toHaveCSS('letter-spacing', '1.2px');
});

test('Practice History filters, clears and routes attempts and questions across live resizes', async ({ page, request }) => {
  test.setTimeout(60_000);
  const submittedVr = await submitAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' });
  const activeVr = await startAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
  const submittedDm = await submitAttempt(request, { activityType: 'practice', section: 'DM', questionCount: 5, mode: 'timed' });
  const activeDm = await startAttempt(request, { activityType: 'practice', section: 'DM', questionCount: 5, mode: 'untimed' });
  expect((await request.patch(`${apiRoot}/attempts/${submittedVr.id}`, {
    data: { reviewMeta: { questionId: submittedVr.questionIds.VR[0], reviewed: true } },
  })).ok()).toBeTruthy();

  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/history');
  await expect(page.getByRole('tab', { name: 'Practice', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: 'ATTEMPTS', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.history-row')).toHaveCount(4);
  await expectBox(page.locator('.history-page > h1'), { x: 312, y: 112, height: 32 });
  await expect.poll(() => page.locator('.history-page > h1').evaluate((element) => {
    const style = getComputedStyle(element);
    return { fontSize: style.fontSize, fontWeight: style.fontWeight, lineHeight: style.lineHeight };
  })).toEqual({ fontSize: '24px', fontWeight: '600', lineHeight: '32px' });
  await expectBox(page.getByRole('tab', { name: 'Practice', exact: true }), { x: 312, width: 54 });
  await expectBox(page.getByRole('tab', { name: 'Subtest Mocks', exact: true }), { x: 382, width: 93 });
  await expectBox(page.getByRole('tab', { name: 'Full Mocks', exact: true }), { x: 490, width: 68 });
  await expectBox(page.locator('.history-title h2'), { x: 312, y: 234 });
  await expectBox(page.getByRole('button', { name: 'ATTEMPTS', exact: true }), { x: 727, width: 120, height: 50 });
  await expectBox(page.getByRole('button', { name: 'QUESTIONS', exact: true }), { x: 847, width: 130, height: 50 });
  await expectBox(page.locator('.history-filter'), { x: 1001 });
  await expectBox(page.locator('.history-filter h3'), { x: 1026, y: 225 });
  const filter = page.locator('.history-filter');
  for (const selector of ['h3', 'legend', '.radio-row', '.history-date-range > span']) {
    await expect(filter.locator(selector).first()).toHaveCSS('color', 'rgb(32, 32, 32)');
  }
  await expect(filter.locator(':scope > label')).toHaveCSS('color', 'rgb(73, 73, 73)');
  await expect(filter.locator('.history-date-range > label').first()).toHaveCSS('color', 'rgb(73, 73, 73)');
  await expect(filter.locator('.history-date-range > label').last()).toHaveCSS('color', 'rgb(73, 73, 73)');
  const select = filter.getByLabel('Subtest');
  const from = filter.getByLabel('From date');
  const to = filter.getByLabel('To date');
  for (const control of [select, from, to]) {
    await expect(control).toHaveCSS('font-size', '16px');
    await expect(control).toHaveCSS('font-weight', '400');
    await expect(control).toHaveCSS('border-top', '1px solid rgb(160, 160, 160)');
    await expect(control).toHaveCSS('border-radius', '6px');
    await expect(control).toHaveCSS('height', control === select ? '46px' : '48px');
    await expect(control).toHaveCSS('padding', control === select ? '10px 16px' : '8px 12px');
  }
  await expect(select).toHaveCSS('color', 'rgb(32, 32, 32)');
  await expect(from).toHaveCSS('color', 'rgb(0, 0, 0)');
  await expect(to).toHaveCSS('background-color', 'rgb(242, 242, 242)');
  const clear = filter.getByRole('button', { name: 'CLEAR', exact: true });
  await expect(clear).toHaveCSS('font-size', '12px');
  await expect(clear).toHaveCSS('line-height', '16px');
  await expect(clear).toHaveCSS('font-weight', '600');
  await expect(clear).toHaveCSS('padding', '4px 8px');
  await expect(clear).toHaveCSS('height', '24px');
  await expectBox(page.locator('.history-row').first(), { x: 312, width: 665, height: 114 });
  await expectBox(page.locator('.history-row').first().locator('.section-bubble'), { width: 64, height: 64 });
  await expect.poll(() => page.getByRole('button', { name: 'ATTEMPTS', exact: true }).evaluate((element) => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, border: style.borderColor, color: style.color, radius: style.borderRadius };
  })).toEqual({ background: 'rgb(255, 255, 255)', border: 'rgb(242, 71, 58)', color: 'rgb(51, 51, 51)', radius: '7px' });
  await expect.poll(() => page.getByRole('button', { name: 'QUESTIONS', exact: true }).evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(244, 244, 245)');
  // Australian short month names can be four letters, including June and Sept.
  const { day, clock } = await page.evaluate((timestamp: string) => {
    const saved = new Date(timestamp);
    const month = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
      .formatToParts(saved).find(part => part.type === 'month')!.value;
    const clock = saved.toLocaleTimeString('en-AU', { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
    return { day: `${saved.getDate()} ${month}, ${saved.getFullYear()}`, clock };
  }, submittedVr.submittedAt);
  await expect(page.locator('.history-row', { hasText: submittedVr.label }).locator('.history-copy > span').first())
    .toHaveText(`4 Questions / ${day}, ${clock}`);
  await expect(page.getByLabel('To date')).toBeDisabled();

  for (const viewport of [
    { width: 1440, height: 900, columns: 2 },
    { width: 1024, height: 768, columns: 2 },
    { width: 900, height: 800, columns: 2 },
    { width: 769, height: 800, columns: 2 },
    { width: 768, height: 700, columns: 2 },
    { width: 640, height: 800, columns: 2 },
    { width: 639, height: 800, columns: 1 },
    { width: 390, height: 844, columns: 1 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expectGridColumnCount(page.locator('.history-layout'), viewport.columns);
    await expectNoHorizontalOverflow(page);
  }

  await page.setViewportSize({ width: 1440, height: 900 });
  const sectionFilter = page.getByLabel('Subtest');
  await sectionFilter.selectOption('VR');
  await expect(page.locator('.history-row')).toHaveCount(2);
  await expect(page.locator('.history-row', { hasText: submittedVr.label })).toBeVisible();
  await expect(page.locator('.history-row', { hasText: activeVr.label })).toBeVisible();
  await selectAttemptState(page, 'Complete');
  await expect(page.locator('.history-row')).toHaveCount(1);
  await expect(page.locator('.history-row')).toContainText(submittedVr.label);
  await selectAttemptState(page, 'In Progress');
  await expect(page.locator('.history-row')).toHaveCount(1);
  await expect(page.locator('.history-row')).toContainText(activeVr.label);

  await page.getByLabel('From date').fill('2099-01-01');
  await expect(page.getByLabel('To date')).toBeEnabled();
  await expect(page.getByRole('heading', { name: 'No matching attempts' })).toBeVisible();
  await page.getByRole('button', { name: 'CLEAR', exact: true }).click();
  await expect(sectionFilter).toHaveValue('');
  await expect(page.getByLabel('All')).toBeChecked();
  await expect(page.getByLabel('From date')).toHaveValue('');
  await expect(page.getByLabel('To date')).toHaveValue('');
  await expect(page.getByLabel('To date')).toBeDisabled();
  await expect(page.locator('.history-row')).toHaveCount(4);

  const activeDmRow = page.locator('.history-row', { hasText: activeDm.label });
  const deleteActiveDm = activeDmRow.getByRole('button', { name: `Delete ${activeDm.label}` });
  await deleteActiveDm.click();
  const clearDialog = page.getByRole('dialog', { name: 'Clear this unfinished attempt?' });
  const cancelClear = clearDialog.getByRole('button', { name: 'CANCEL' });
  const confirmClear = clearDialog.getByRole('button', { name: 'CLEAR' });
  await expect(cancelClear).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(confirmClear).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(cancelClear).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(confirmClear).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(clearDialog).toBeHidden();
  await expect(deleteActiveDm).toBeFocused();
  await expect(activeDmRow).toBeVisible();
  await deleteActiveDm.click();
  const failClear = async (route: Route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary clear failure' }) });
  await page.route(`**/api/attempts/${activeDm.id}`, failClear);
  await confirmClear.click();
  await expect(clearDialog.getByRole('alert')).toHaveText('Temporary clear failure');
  await expect(clearDialog).toBeVisible();
  await expect(cancelClear).toBeEnabled();
  await expect(cancelClear).toBeFocused();
  await expect(confirmClear).toBeEnabled();
  await page.unroute(`**/api/attempts/${activeDm.id}`, failClear);
  let releaseSuccessfulClear!: () => void;
  let markSuccessfulClearStarted!: () => void;
  const successfulClearGate = new Promise<void>((resolve) => { releaseSuccessfulClear = resolve; });
  const successfulClearStarted = new Promise<void>((resolve) => { markSuccessfulClearStarted = resolve; });
  await page.route(`**/api/attempts/${activeDm.id}`, async (route) => {
    if (route.request().method() !== 'DELETE') return route.continue();
    markSuccessfulClearStarted();
    await successfulClearGate;
    await route.fulfill({ response: await route.fetch() });
  });
  let clearRequests = 0;
  page.on('request', (request) => {
    if (request.method() === 'DELETE' && new URL(request.url()).pathname === `/api/attempts/${activeDm.id}`) clearRequests += 1;
  });
  await confirmClear.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await successfulClearStarted;
  await page.keyboard.press('Escape');
  await expect(clearDialog).toBeVisible();
  releaseSuccessfulClear();
  await expect(activeDmRow).toHaveCount(0);
  await page.unroute(`**/api/attempts/${activeDm.id}`);
  expect(clearRequests).toBe(1);
  expect((await request.get(`${apiRoot}/attempts/${activeDm.id}`)).status()).toBe(404);

  await page.locator('.history-row', { hasText: activeVr.label }).getByRole('button', { name: 'CONTINUE' }).click();
  await expect(page).toHaveURL(new RegExp(`/attempt/${activeVr.id}$`));
  await page.goto('/ucat/qbank/history');
  await page.locator('.history-row', { hasText: submittedVr.label }).getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL(new RegExp(`/results/${submittedVr.id}$`));

  const immutableBeforeRetry = await (await request.get(`${apiRoot}/attempts/${submittedVr.id}`)).json();
  await page.goto('/ucat/qbank/history');
  let retryRequests = 0;
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === `/api/attempts/${submittedVr.id}/retry`) retryRequests += 1;
  });
  const retrySubmittedVr = page.locator('.history-row', { hasText: submittedVr.label }).getByRole('button', { name: 'RETRY' });
  await retrySubmittedVr.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
  await expect(page).toHaveURL(/\/attempt\//);
  expect(retryRequests).toBe(1);
  const retryId = page.url().split('/').at(-1) ?? '';
  const retryAttempt = await (await request.get(`${apiRoot}/attempts/${retryId}`)).json();
  expect(retryAttempt.activityType).toBe('practice');
  expect(retryAttempt.section).toBe('VR');
  expect(retryAttempt.mode).toBe('untimed');
  expect(retryAttempt.id).not.toBe(submittedVr.id);
  const immutableAfterRetry = await (await request.get(`${apiRoot}/attempts/${submittedVr.id}`)).json();
  expect(immutableAfterRetry.status).toBe('submitted');
  expect(immutableAfterRetry.submittedAt).toBe(immutableBeforeRetry.submittedAt);
  expect((await request.delete(`${apiRoot}/attempts/${retryId}`)).ok()).toBeTruthy();

  await page.goto('/ucat/qbank/history');
  await selectAttemptState(page, 'Complete');
  await page.getByRole('button', { name: 'QUESTIONS' }).click();
  await expect(page.locator('.question-history-row')).toHaveCount(9);
  await expect(page.getByRole('group', { name: 'Attempt State' })).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Review Status' })).toBeVisible();
  await expect(page.getByLabel('From date')).toBeVisible();
  await expect(page.getByLabel('To date')).toBeDisabled();
  await page.getByLabel('Reviewed', { exact: true }).check();
  await expect(page.locator('.question-history-row')).toHaveCount(1);
  await page.getByLabel('Not Reviewed', { exact: true }).check();
  await expect(page.locator('.question-history-row')).toHaveCount(8);
  await page.getByLabel('All', { exact: true }).check();
  await expect(page.locator('.question-history-row')).toHaveCount(9);
  await page.getByLabel('From date').fill('2099-01-01');
  await expect(page.getByLabel('To date')).toBeEnabled();
  await expect(page.locator('.question-history-row')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'No question history' })).toBeVisible();
  await page.getByRole('button', { name: 'CLEAR', exact: true }).click();
  await expect(page.getByLabel('All', { exact: true })).toBeChecked();
  await expect(page.getByLabel('From date')).toHaveValue('');
  await expect(page.getByLabel('To date')).toHaveValue('');
  await expect(page.getByLabel('To date')).toBeDisabled();
  await expect(page.locator('.question-history-row')).toHaveCount(9);
  await sectionFilter.selectOption('VR');
  await expect(page.locator('.question-history-row')).toHaveCount(4);
  await expect(page.getByRole('link', { name: /Review Verbal Reasoning question/ })).toHaveCount(4);
  await expect(page.locator('.question-history-row').first()).toContainText('Verbal Reasoning');
  await expect(page.locator('.question-history-row').first().locator('.question-history-meta'))
    .toHaveText(`Verbal Reasoning / ${submittedVr.review[0].category} / ${day}`);
  await expect(page.locator('.question-history-row').first().locator('.attempt-pill')).toHaveText('Attempt: 1');
  await expect.poll(() => page.locator('.question-history-row').first().locator('.question-history-heading strong').evaluate((element) => {
    const style = getComputedStyle(element);
    return { fontSize: style.fontSize, fontWeight: style.fontWeight, lineHeight: style.lineHeight };
  })).toEqual({ fontSize: '16px', fontWeight: '600', lineHeight: '24px' });

  for (const viewport of [
    { width: 1440, height: 900, columns: 2 },
    { width: 1024, height: 768, columns: 2 },
    { width: 900, height: 800, columns: 2 },
    { width: 769, height: 800, columns: 2 },
    { width: 768, height: 700, columns: 2 },
    { width: 640, height: 800, columns: 2 },
    { width: 639, height: 800, columns: 1 },
    { width: 600, height: 800, columns: 1 },
    { width: 390, height: 844, columns: 1 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expectGridColumnCount(page.locator('.history-layout'), viewport.columns);
    await expectNoHorizontalOverflow(page);
    await expectInsideViewport(page, page.locator('.history-main'));
    await expectInsideViewport(page, page.locator('.question-history-row').first());
    if (viewport.columns === 1) {
      await expectInsideViewport(page, page.getByRole('button', { name: 'FILTER', exact: true }));
      await expect(page.locator('.history-filter')).toBeHidden();
    } else {
      await expectInsideViewport(page, page.locator('.history-filter'));
      await expectInsideViewport(page, page.getByLabel('From date'));
      await expect(page.getByRole('button', { name: 'FILTER', exact: true })).toHaveCount(0);
    }
  }

  await page.locator('.question-history-row').first().click();
  await expect(page).toHaveURL(new RegExp(`/review/${submittedVr.id}/1$`));
  const submittedDmAfter = await (await request.get(`${apiRoot}/attempts/${submittedDm.id}`)).json();
  expect(submittedDmAfter.status).toBe('submitted');
});

test('Launch next mock never silently deletes an unfinished stale rehearsal', async ({ page, request }) => {
  const stale = await startAttempt(request, { activityType: 'full', definitionId: 'phase1-full-rehearsal' });
  expect((await request.post(`${apiRoot}/test/stale/${stale.id}`)).ok()).toBeTruthy();
  const mutations: string[] = [];
  page.on('request', req => {
    if (req.method() !== 'GET' && new URL(req.url()).pathname.startsWith('/api/attempts')) mutations.push(req.method());
  });
  await page.goto('/ucat/qbank/full-exam-mocks');
  const launch = page.getByRole('button', { name: 'LAUNCH NEXT MOCK (P1FD)' });
  const prompt = page.getByRole('dialog', { name: 'Restart with the updated question bank?' });
  await launch.click();
  await expect(prompt).toContainText(stale.label);
  await expect(prompt.getByRole('button', { name: 'CANCEL' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(launch).toBeFocused();
  expect(mutations).toEqual([]);
  await expectStaleMockRetained(request, stale.id);
  await launch.click();
  await prompt.getByRole('button', { name: 'CLEAR & RESTART' }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  expect(mutations.filter(method => method === 'DELETE' || method === 'POST')).toEqual(['DELETE', 'POST']);
  const replacement = page.url().split('/').at(-1);
  expect(replacement).not.toBe(stale.id);
  await request.delete(`${apiRoot}/attempts/${replacement}`);
});

for (const change of ['new bank version', 'empty section'] as const) {
  test(`History keeps Practice review but withdraws Retry (${change})`, async ({ page, request }) => {
    const saved = await submitAttempt(request, { activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' });
    await page.goto('/ucat/qbank/history');
    const row = page.locator('.history-row', { hasText: saved.label });
    const retry = row.getByRole('button', { name: 'RETRY', exact: true });
    await expect(retry).toBeEnabled();
    const score = await row.locator('.history-score').innerText();

    await page.route('**/api/bootstrap', async route => {
      const response = await route.fetch();
      const data = await response.json() as Bootstrap;
      if (change === 'new bank version') data.bankVersion += '-future-test';
      else data.fixtureCounts.VR = 0;
      await route.fulfill({ response, json: data });
    });
    await page.reload();
    await expect(row.getByRole('status')).toHaveText('Retry is unavailable for this saved attempt.');
    await expect(retry).toHaveCount(0);
    await expect(row.locator('.history-score')).toHaveText(score);
    await row.getByRole('button', { name: 'REVIEW', exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/results/${saved.id}$`));
  });
}

test('stale rehearsal attempts restart safely while completed results remain reviewable and retryable', async ({ page, request }) => {
  const submitted = await submitAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  const stale = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  const markedStale = await request.post(`${apiRoot}/test/stale/${stale.id}`);
  expect(markedStale.ok()).toBeTruthy();
  let replacementId = '';
  let retryId = '';

  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/ucat/qbank/subtest-mocks');
    const rehearsal = page.locator('.mock-row.rehearsal');
    await expect(rehearsal).toContainText('Question bank updated · restart required');
    await expect(rehearsal.getByRole('button', { name: 'CONTINUE' })).toHaveCount(0);
    await expect(rehearsal.getByRole('button', { name: 'REVIEW' })).toBeVisible();
    await expect(rehearsal.getByRole('button', { name: 'RESTART' })).toBeVisible();
    await page.getByRole('tab', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('No subtest mocks found');
    await page.getByRole('tab', { name: 'All', exact: true }).click();

    await page.setViewportSize({ width: 390, height: 844 });
    await expectNoHorizontalOverflow(page);
    await page.setViewportSize({ width: 1440, height: 900 });

    let staleDeletes = 0;
    let replacementStarts = 0;
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (request.method() === 'DELETE' && path === `/api/attempts/${stale.id}`) staleDeletes += 1;
      if (request.method() === 'POST' && path === '/api/attempts') replacementStarts += 1;
    });
    const restart = rehearsal.getByRole('button', { name: 'RESTART' });
    await restart.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    const confirmation = page.getByRole('dialog', { name: 'Restart with the updated question bank?' });
    await expect(confirmation).toContainText(stale.label);
    await confirmation.getByRole('button', { name: 'CANCEL' }).click();
    expect(staleDeletes).toBe(0);
    expect(replacementStarts).toBe(0);
    await restart.click();
    await confirmation.getByRole('button', { name: 'CLEAR & RESTART' }).evaluate((button: HTMLButtonElement) => { button.click(); button.click(); });
    await expect(page).toHaveURL(/\/attempt\//);
    expect(staleDeletes).toBe(1);
    expect(replacementStarts).toBe(1);
    replacementId = page.url().split('/').at(-1) ?? '';
    expect(replacementId).not.toBe(stale.id);
    expect((await request.get(`${apiRoot}/attempts/${stale.id}`)).status()).toBe(404);
    const replacement = await (await request.get(`${apiRoot}/attempts/${replacementId}`)).json();
    const bootstrap = await (await request.get(`${apiRoot}/bootstrap`)).json();
    expect(replacement.bankVersion).toBe(bootstrap.bankVersion);
    expect((await request.delete(`${apiRoot}/attempts/${replacementId}`)).ok()).toBeTruthy();
    replacementId = '';

    await page.route('**/api/bootstrap', async (route) => {
      const response = await route.fetch();
      const body = await response.json() as { bankVersion: string };
      await route.fulfill({ response, json: { ...body, bankVersion: `${body.bankVersion}-future-test` } });
    });
    await page.goto('/ucat/qbank/subtest-mocks');
    const historical = page.locator('.mock-row.rehearsal');
    await expect(historical).toContainText('Raw score:');
    await expect(historical.getByRole('button', { name: 'REVIEW' })).toBeVisible();
    await expect(historical.getByRole('button', { name: 'RETRY' })).toBeVisible();
    await expect(historical).not.toContainText('restart required');

    await historical.getByRole('button', { name: 'REVIEW' }).click();
    const decision = page.getByRole('dialog', { name: 'Review Attempt' });
    await expect(decision.getByRole('button', { name: 'RETRY' })).toBeDisabled();
    await decision.getByRole('button', { name: 'REVIEW' }).click();
    await expect(page).toHaveURL(new RegExp(`/results/${submitted.id}$`));
    await page.goto('/ucat/qbank/subtest-mocks');
    await page.locator('.mock-row.rehearsal').getByRole('button', { name: 'RETRY' }).click();
    await expect(page).toHaveURL(/\/attempt\//);
    retryId = page.url().split('/').at(-1) ?? '';
    expect(retryId).not.toBe(submitted.id);
    const submittedAfterRetry = await (await request.get(`${apiRoot}/attempts/${submitted.id}`)).json();
    expect(submittedAfterRetry.status).toBe('submitted');
    expect(submittedAfterRetry.submittedAt).toBe(submitted.submittedAt);
  } finally {
    if (replacementId) await request.delete(`${apiRoot}/attempts/${replacementId}`);
    if (retryId) await request.delete(`${apiRoot}/attempts/${retryId}`);
    await request.delete(`${apiRoot}/attempts/${stale.id}`);
  }
});

test('a failed stale replacement removes the dead identity and leaves a recoverable catalogue action', async ({ page, request }) => {
  const stale = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  expect((await request.post(`${apiRoot}/test/stale/${stale.id}`)).ok()).toBeTruthy();
  const failReplacement = async (route: Route) => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary replacement failure' }) });
  await page.route('**/api/attempts', failReplacement);

  await page.goto('/ucat/qbank/subtest-mocks');
  const rehearsal = page.locator('.mock-row.rehearsal');
  await rehearsal.getByRole('button', { name: 'RESTART' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'CLEAR & RESTART' }).click();
  await expect(page.getByRole('alert')).toHaveText('Temporary replacement failure');
  await expect(rehearsal).not.toContainText('restart required');
  await expect(rehearsal.getByRole('button', { name: 'RESTART' })).toHaveCount(0);
  await expect(rehearsal.getByRole('button', { name: 'ATTEMPT' })).toBeEnabled();
  expect((await request.get(`${apiRoot}/attempts/${stale.id}`)).status()).toBe(404);

  await page.unroute('**/api/attempts', failReplacement);
  await rehearsal.getByRole('button', { name: 'ATTEMPT' }).click();
  await expect(page).toHaveURL(/\/attempt\//);
  const replacementId = page.url().split('/').at(-1) ?? '';
  expect(replacementId).not.toBe(stale.id);
  expect((await request.delete(`${apiRoot}/attempts/${replacementId}`)).ok()).toBeTruthy();
});

test('Full Mock Past attempts opens earlier results without moving the current section break', async ({ page, request }) => {
  const paper = { activityType: 'full', definitionId: 'phase1-full-rehearsal' };
  const first = await submitAttempt(request, paper);
  const latest = await submitAttempt(request, paper);
  const active = await startAttempt(request, paper);
  const ended = await request.post(`${apiRoot}/attempts/${active.id}/section/submit`);
  expect(await ended.json()).toMatchObject({ status: 'transition' });
  const posts: string[] = [];
  page.on('request', req => { if (req.method() === 'POST') posts.push(new URL(req.url()).pathname); });
  const path = '/ucat/qbank/full-exam-mocks';
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(path);
  const row = page.locator('.mock-row.rehearsal');
  const trigger = row.getByRole('button', { name: 'Past attempts (1)' });
  const earlier = row.getByRole('button', { name: /^Attempt 1 · / });
  const dialog = page.getByRole('dialog', { name: 'Review Attempt' });
  const review = dialog.getByRole('button', { name: 'REVIEW' });
  await trigger.click();
  await expectInsideViewport(page, earlier);
  await expectNoHorizontalOverflow(page);
  await earlier.click();
  await expect(review).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'RETRY' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  await earlier.click();
  await review.click();
  await expect(page).toHaveURL('/results/' + first.id);
  await page.goto(path);
  await row.getByRole('button', { name: 'REVIEW', exact: true }).click();
  await review.click();
  await expect(page).toHaveURL('/results/' + latest.id);
  await page.goto(path);
  await row.getByRole('button', { name: 'CONTINUE' }).click();
  await expect(page).toHaveURL('/attempt/' + active.id);
  await expect(page.getByRole('button', { name: 'START NEXT SECTION' })).toBeFocused();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Verbal Reasoning' })).toBeVisible();
  expect(posts).toEqual([]);
});

test('Subtest Past attempts keeps each saved result distinct from the latest and active rehearsal', async ({ page, request }) => {
  const vr = { activityType: 'subtest', definitionId: 'phase1-vr-mock' };
  const first = await submitAttempt(request, vr);
  const second = await submitAttempt(request, vr);
  const latest = await submitAttempt(request, vr);
  await submitAttempt(request, { activityType: 'subtest', definitionId: 'phase1-dm-mock' });
  const active = await startAttempt(request, vr);
  const writes: string[] = [];
  page.on('request', req => {
    if (req.method() === 'POST') writes.push(new URL(req.url()).pathname);
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/subtest-mocks');
  const row = page.locator('.mock-row.rehearsal');
  const trigger = row.getByRole('button', { name: 'Past attempts (2)' });
  const list = row.getByRole('group', { name: 'Previous submissions' });
  const dialog = page.getByRole('dialog', { name: 'Review Attempt' });
  const review = dialog.getByRole('button', { name: 'REVIEW' });
  await expect(row.getByRole('button', { name: 'CONTINUE' })).toBeVisible();
  await trigger.press('Enter');
  await expect(list.getByRole('button')).toHaveText([/^Attempt 2 · /, /^Attempt 1 · /]);
  await page.keyboard.press('Tab');
  await expect(list.getByRole('button', { name: /^Attempt 2/ })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await trigger.press('Enter');
  await page.setViewportSize({ width: 320, height: 480 });
  await expectInsideViewport(page, list);
  await expectNoHorizontalOverflow(page);
  await list.getByRole('button', { name: /^Attempt 2/ }).click();
  await expect(review).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'RETRY' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(list).toBeHidden();
  for (const [ordinal, attempt] of [[1, first], [2, second]] as const) {
    await trigger.click();
    await list.getByRole('button', { name: new RegExp('^Attempt ' + ordinal) }).click();
    await review.click();
    await expect(page).toHaveURL('/results/' + attempt.id);
    await page.goto('/ucat/qbank/subtest-mocks');
  }
  await row.getByRole('button', { name: 'REVIEW', exact: true }).click();
  await review.click();
  await expect(page).toHaveURL('/results/' + latest.id);
  expect(writes).toEqual([]);
  expect((await (await request.get(apiRoot + '/attempts/' + active.id)).json()).status).toBe('active');
});

test('mock catalogue keeps the latest submitted result when older review metadata changes', async ({ page, request }) => {
  const older = await submitAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  await page.waitForTimeout(20);
  const newer = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  const questionId = newer.questionIds.VR[0];
  expect((await request.patch(`${apiRoot}/attempts/${newer.id}`, { data: { response: { questionId, value: 'C' } } })).ok()).toBeTruthy();
  expect((await request.post(`${apiRoot}/attempts/${newer.id}/submit`)).ok()).toBeTruthy();
  expect((await request.patch(`${apiRoot}/attempts/${older.id}`, {
    data: { reviewMeta: { questionId: older.questionIds.VR[0], note: 'Older review edited after the newer submission' } },
  })).ok()).toBeTruthy();

  await page.goto('/ucat/qbank/subtest-mocks');
  const rehearsal = page.locator('.mock-row.rehearsal');
  await expect(page.locator('.mock-section-rail button').first()).toContainText('0/10');
  await expect(rehearsal.locator('.score-label')).toHaveText(`Raw score: 1/${newer.questionIds.VR.length}`);
  await rehearsal.getByRole('button', { name: 'REVIEW' }).click();
  await page.getByRole('dialog', { name: 'Review Attempt' }).getByRole('button', { name: 'REVIEW' }).click();
  await expect(page).toHaveURL(new RegExp(`/results/${newer.id}$`));
});

async function selectAttemptState(page: Page, name: 'Complete' | 'In Progress') {
  // History derives these radios from the URL. The router may commit after
  // Playwright's immediate check() verification, particularly on slower CI.
  const radio = page.getByRole('group', { name: 'Attempt State' }).getByRole('radio', { name, exact: true });
  await radio.click();
  const expected = name === 'Complete' ? 'complete' : 'inprogress';
  await expect(page).toHaveURL(url => url.searchParams.get('attemptState') === expected);
  await expect(radio).toBeChecked();
}

async function startAttempt(request: APIRequestContext, data: Record<string, unknown>) {
  const response = await request.post(`${apiRoot}/attempts`, { data });
  expect(response.status()).toBe(201);
  return response.json();
}

async function submitAttempt(request: APIRequestContext, data: Record<string, unknown>) {
  const attempt = await startAttempt(request, data);
  if (data.activityType === 'full') {
    for (let section = 0; section < 3; section += 1) {
      const ended = await request.post(`${apiRoot}/attempts/${attempt.id}/section/submit`);
      expect(ended.ok()).toBeTruthy();
      const begun = await request.post(`${apiRoot}/attempts/${attempt.id}/section/begin`);
      expect(begun.ok()).toBeTruthy();
    }
  }
  const response = await request.post(`${apiRoot}/attempts/${attempt.id}/submit`);
  expect(response.ok()).toBeTruthy();
  return response.json();
}

async function expectCatalogDetails(locator: Locator) {
  for (const item of await locator.all()) {
    await expect(item).toBeEnabled();
    await expect(item).toHaveAttribute('aria-haspopup','dialog');
    await expect(item).toHaveAccessibleName(/^About /);
  }
}

async function expectBox(locator: Locator, expected: { x?: number; y?: number; width?: number; height?: number }) {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  if (expected.x !== undefined) expect(Math.round(box?.x ?? -1)).toBe(expected.x);
  if (expected.y !== undefined) expect(Math.round(box?.y ?? -1)).toBe(expected.y);
  if (expected.width !== undefined) expect(Math.round(box?.width ?? -1)).toBe(expected.width);
  if (expected.height !== undefined) expect(Math.round(box?.height ?? -1)).toBe(expected.height);
}

async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

async function expectInsideViewport(page: Page, locator: Locator) {
  await expect.poll(async () => {
    const [box, width] = await Promise.all([locator.boundingBox(), page.evaluate(() => window.innerWidth)]);
    return Boolean(box && box.x >= -1 && box.x + box.width <= width + 1);
  }).toBe(true);
}

async function expectGridColumnCount(locator: Locator, count: number) {
  await expect.poll(async () => locator.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(count);
}
