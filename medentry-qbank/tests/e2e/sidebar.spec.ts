import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function expectCatalogueNavigation(page: Page, selector: string, articleCount: number, hrefs: string[] = []) {
  const catalogue = page.locator(selector);
  await expect(catalogue.getByRole('article')).toHaveCount(articleCount);
  const controls = catalogue.locator('a, button, [role="button"], [tabindex]');
  await expect(controls).toHaveCount(hrefs.length);
  const links = catalogue.getByRole('link');
  for (const [index, href] of hrefs.entries()) {
    const link = links.nth(index);
    await expect(link).toHaveAttribute('href', href);
    await expect(link).not.toHaveAttribute('target', '_blank');
  }

  if (hrefs.length) {
    await links.first().focus();
    for (let i = 1; i < hrefs.length; i++) {
      await page.keyboard.press('Tab');
      await expect(links.nth(i)).toBeFocused();
    }
    return;
  }
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let index = 0; index < 24; index += 1) {
    await page.keyboard.press('Tab');
    expect(await catalogue.evaluate((element) => element.contains(document.activeElement))).toBe(false);
  }
}

test('Home opens the study guide and fits the reference composer at both widths', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await page.getByRole('link', { name: 'ASK MAI', exact: true }).click();
  await expect(page).toHaveURL('/ucat/chatbot');
  await expect(page.getByRole('link', { name: 'Chat with Mai', exact: true })).toHaveClass(/active/);
  await expect(page.getByLabel('Collapse sidebar')).toBeVisible();
  const guide = page.locator('.study-chat');
  await expect(guide).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(guide.getByRole('heading', { name: 'Chat with Mai' })).toHaveText('Chat');
  await expect(guide).toContainText('Local UCAT study guide');
  await expect(guide.getByRole('link', { name: 'Open Practice' })).toHaveAttribute('href', '/ucat/qbank/practice/subtest');
  const learn = guide.getByRole('link', { name: 'Open Learn', exact: true });
  await expect(learn).toHaveAttribute('href', '/ucat/learn');
  await expect(guide.locator('a[target="_blank"], a[href^="http"]')).toHaveCount(0);
  const input = guide.getByRole('textbox', { name: 'Message' });
  const send = guide.getByRole('button', { name: 'Send' });
  const checkComposerType = async () => {
    await expect(input).toHaveCSS('font-family', /^["']?museo-sans["']?(?:,|$)/);
    await expect(input).toHaveCSS('font-size', '16px');
    await expect(input).toHaveCSS('line-height', '24px');
    await expect(input).toHaveCSS('color', 'rgb(0, 0, 0)');
  };
  await expect.poll(() => guide.boundingBox()).toEqual({ x: 288, y: 88, width: 960, height: 600 });
  await expect.poll(() => input.boundingBox()).toEqual({ x: 496, y: 600, width: 480, height: 54 });
  await checkComposerType();
  await expect.poll(() => send.boundingBox()).toEqual({ x: 992, y: 603, width: 48, height: 48 });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => guide.boundingBox()).toEqual({ x: 16, y: 72, width: 358, height: 724 });
  await expect.poll(() => input.boundingBox()).toEqual({ x: 24, y: 717, width: 286, height: 42 });
  await checkComposerType();
  await expect.poll(() => send.boundingBox()).toEqual({ x: 318, y: 714, width: 48, height: 48 });
  await guide.getByRole('button', { name: 'Calculate 15% of 240' }).click();
  await expect(guide.getByRole('log')).toContainText('36');
  await expect(input).toBeFocused();
  await page.setViewportSize({ width: 320, height: 480 });
  await input.fill('x'.repeat(1100));
  await expect(input).toHaveValue('x'.repeat(500));
  await send.click();
  await expect(guide.locator('.study-question')).toHaveCount(2);
  await expect(input).toHaveValue('');
  await expect.poll(() => guide.getByRole('log').evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(2);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await learn.click();
  await expect(page).toHaveURL('/ucat/learn');
});

test('Study guide suggestions preserve unsent drafts and return focus to the composer', async ({ page }) => {
  await page.goto('/ucat/chatbot');
  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('menu', { name: 'Account menu' }).getByRole('button', { name: 'Dark', exact: true }).click();
  const input = page.getByRole('textbox', { name: 'Message' });
  await expect(input).toHaveCSS('color', 'rgb(255, 255, 255)');
  const draft = 'Help me practise inference';
  const suggestion = 'Calculate 15% of 240';
  await input.fill(draft);
  await page.getByRole('button', { name: suggestion }).click();
  const questions = page.locator('.study-question');
  await expect(questions).toHaveText([suggestion]);
  await expect(input).toHaveValue(draft);
  await expect(input).toBeFocused();
  await input.press('Enter');
  await expect(questions).toHaveText([suggestion, draft]);
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
});

test('Study guide handles composition, feedback and history without sending or persisting messages', async ({ page }) => {
  await page.goto('/ucat/chatbot');
  const guide = page.locator('.study-chat');
  const input = guide.getByRole('textbox', { name: 'Message' });
  const send = guide.getByRole('button', { name: 'Send' });
  await input.fill('   ');
  await expect(send).toBeDisabled();
  const requests: string[] = [];
  page.on('request', req => requests.push(req.resourceType()));
  const prompt = 'How do I review a mock?';
  await input.fill(prompt);
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(input).toHaveValue(prompt);
  await input.press('Shift+Enter');
  await expect(input).toHaveValue(prompt + '\n');
  await input.press('Enter');
  await expect(input).toHaveValue('');
  await expect(guide.locator('.study-question')).toHaveText(prompt);
  const full = guide.getByRole('link', { name: 'Full Mock history' });
  await expect(full).toHaveAttribute('href', '/ucat/qbank/history/full-exam');
  const yes = guide.getByRole('button', { name: 'Helpful', exact: true });
  const no = guide.getByRole('button', { name: 'Not helpful', exact: true });
  await yes.click();
  await expect(yes).toHaveAttribute('aria-pressed', 'true');
  await no.click();
  await expect(yes).toHaveAttribute('aria-pressed', 'false');
  await expect(no).toHaveAttribute('aria-pressed', 'true');
  await input.fill('Draft stays here');
  await guide.getByRole('button', { name: 'Chat options' }).click();
  await guide.getByRole('menuitem', { name: 'Clear the chat' }).click();
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect(guide.locator('.study-question')).toHaveCount(0);
  await guide.getByRole('button', { name: prompt }).click();
  await expect(full).toBeVisible();
  expect(requests).toEqual([]);
  expect(await page.evaluate(q => [localStorage, sessionStorage].some(store =>
    Object.values(store).some(value => String(value).includes(q))), prompt)).toBe(false);
  await full.click();
  await expect(page).toHaveURL('/ucat/qbank/history/full-exam');
  await page.goBack();
  await expect(input).toHaveValue('');
  await expect(guide.locator('.study-question')).toHaveCount(0);
  await input.fill('Unsent');
  await page.reload();
  await expect(input).toHaveValue('');
});

test('Home opens working local routes without contacting the linked account', async ({ page }) => {
  const external: string[] = [];
  await page.route('https://masterucat.medentry.edu.au/**', route => {
    external.push(route.request().method());
    return route.abort();
  });
  await page.goto('/ucat/qbank/practice/subtest');
  const home = page.getByRole('link', { name: 'Home', exact: true });
  await home.click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  await expect(home).toHaveClass(/active/);
  await expect(page.getByLabel('Collapse sidebar')).toBeVisible();
  const dashboard = page.locator('.home-dashboard');
  await expect(dashboard).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(dashboard).toContainText('Ask the study guide about UCAT practice and revision.');
  for (const [name, path] of [
    ['ASK MAI', '/ucat/chatbot'],
    ['Open performance analytics', '/ucat/analytics/performance'],
    ['Open Learn', '/ucat/learn'],
    ['OPEN PRACTICE', '/ucat/qbank/practice/subtest'],
    ['Diagnostic Exam', '/ucat/qbank/full-exam-mocks'],
    ['View performance', '/ucat/analytics/performance'],
    ['View practice history', '/ucat/qbank/history'],
    ['Open Calendar', '/ucat/calendar'],
  ]) {
    const action = dashboard.getByRole('link', { name, exact: true });
    await expect(action).toHaveAttribute('href', path);
    await action.press('Enter');
    await expect(page).toHaveURL(path);
    await page.goBack();
    await expect(home).toHaveClass(/active/);
  }
  await expect(dashboard.locator('a[target="_blank"], a[href^="http"]')).toHaveCount(0);
  expect(external).toEqual([]);
});

test('Home Progress keeps manual keyboard activation and maps SJ to the correct local history filter', async ({ page }) => {
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({ response, json: { ...data, attempts: [
      { activityType: 'practice', section: 'VR', status: 'submitted' },
      { activityType: 'practice', section: 'VR', status: 'active' },
      { activityType: 'subtest', section: 'SJT', status: 'submitted' },
      { activityType: 'full', section: null, status: 'submitted' },
      { activityType: 'full', section: null, status: 'transition' },
    ] } });
  });
  await page.goto('/');
  const tabs = page.getByRole('tablist', { name: 'Progress by subtest' });
  const overall = tabs.getByRole('tab', { name: 'Overall' });
  const panel = page.getByRole('tabpanel');
  await expect(tabs.getByRole('tab')).toHaveText(['Overall', 'VR', 'DM', 'QR', 'SJ']);
  await expect(panel).toContainText('3 attempts completed');
  await overall.press('ArrowRight');
  await expect(tabs.getByRole('tab', { name: 'VR' })).toBeFocused();
  await expect(overall).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(panel).toHaveAccessibleName('VR');
  await expect(panel).toContainText('2 attempts completed');
  await expect(panel.getByRole('link').first()).toHaveAttribute('href', '/ucat/qbank/history?subtest=1&attemptState=complete');
  await page.keyboard.press('End');
  const sj = tabs.getByRole('tab', { name: 'SJ' });
  await expect(sj).toBeFocused();
  await expect(panel).toHaveAccessibleName('VR');
  await page.keyboard.press('Space');
  await expect(panel).toHaveAccessibleName('SJ');
  await expect(panel).toContainText('Situational Judgement');
  await expect(panel.getByRole('link').nth(1)).toHaveAttribute('href', '/ucat/qbank/history/subtest?subtest=5&attemptState=complete');
  await expect(panel.getByRole('link').last()).toHaveAttribute('href', '/ucat/qbank/history/full-exam?subtest=5&attemptState=complete');
  await page.keyboard.press('ArrowRight');
  await expect(overall).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(sj).toBeFocused();
  await page.keyboard.press('Home');
  await expect(overall).toBeFocused();
  await tabs.getByRole('tab', { name: 'DM' }).click();
  await expect(panel).toContainText('1 attempt completed');
  await expect(tabs.locator('[tabindex="0"]')).toHaveText('DM');
  await expect(panel.getByRole('link').first()).toHaveAttribute('href', '/ucat/qbank/history?subtest=2&attemptState=complete');
  await tabs.getByRole('tab', { name: 'QR' }).click();
  await expect(panel.getByRole('link').first()).toHaveAttribute('href', '/ucat/qbank/history?subtest=3&attemptState=complete');
});

test('Home Progress carries the selected subtest through Performance and Mai and restores it on Back', async ({ page }) => {
  await emptyAnalytics(page);
  await page.goto('/?section=unknown');
  const chart = page.getByRole('link', { name: 'Open performance analytics' });
  const tab = (name: string) => page.getByRole('tab', { name, exact: true });
  await expect(tab('Overall')).toHaveAttribute('aria-selected', 'true');
  await expect(chart).toHaveAttribute('href', '/ucat/analytics/performance');
  await tab('Overall').focus();
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey', 'isComposing', 'keyCode']) {
    const handled = await tab('Overall').evaluate((element, flag) => {
      const key = new KeyboardEvent('keydown', {
        bubbles: true, cancelable: true, key: 'ArrowLeft', [flag]: flag === 'keyCode' ? 229 : true,
      });
      return !element.dispatchEvent(key);
    }, modifier);
    expect(handled).toBe(false);
    await expect(tab('Overall')).toBeFocused();
  }
  await tab('Overall').press('End');
  await expect(tab('SJ')).toBeFocused();
  await expect(chart).toHaveAttribute('href', '/ucat/analytics/performance');
  await page.keyboard.press('Enter');
  await expect(chart).toHaveAttribute('href', '/ucat/analytics/performance?section=SJ');
  await chart.press('Enter');
  await expect(tab('SJ')).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: '30 D', exact: true }).click();
  await page.getByRole('link', { name: 'ASK MAI', exact: true }).click();
  await expect(page.getByRole('log')).toContainText('SJ · Last 30 days');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goBack();
  await expect(tab('SJ')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', { name: '30 D', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.goBack();
  await expect(page.getByRole('tabpanel', { name: 'SJ' })).toContainText('Situational Judgement');
  await page.reload();
  await expect(chart).toHaveAttribute('href', '/ucat/analytics/performance?section=SJ');
  await expect(page.getByRole('tabpanel').getByRole('link').first()).toHaveAttribute('href', '/ucat/qbank/history?subtest=5&attemptState=complete');
  await tab('Overall').click();
  await expect(page).toHaveURL('/');
  await expect(chart).toHaveAttribute('href', '/ucat/analytics/performance');
});

test('Home flags incomplete totals without dropping readable saved attempts', async ({ page }) => {
  let unreadableAttempts = 1;
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), unreadableAttempts, attempts: [
      { activityType: 'practice', section: 'VR', status: 'submitted' },
    ] } });
  });
  await page.goto('/');
  const panel = page.getByRole('tabpanel');
  await expect(panel).toContainText('1 attempt completed');
  await expect(panel.getByRole('status')).toContainText('Progress and Work exclude those entries');
  unreadableAttempts = 0;
  await page.reload();
  await expect(panel).toContainText('1 attempt completed');
  await expect(panel.getByRole('status')).toHaveCount(0);
});

test('Home distinguishes a failed revisit from an empty history and retries the current snapshot', async ({ page }) => {
  let unavailable = false;
  await page.route('**/api/bootstrap', async route => {
    if (unavailable) return route.fulfill({ status: 503, json: { error: 'Synthetic outage' } });
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), attempts: [] } });
  });
  await page.goto('/');
  const panel = page.getByRole('tabpanel');
  await expect(panel).toContainText('0 attempts completed');
  await panel.getByRole('link').first().click();
  await expect(page).toHaveURL('/ucat/qbank/history?attemptState=complete');
  await expect(page.getByText('No matching attempts')).toBeVisible();
  unavailable = true;
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText('Local activity could not be loaded.');
  await expect(panel).not.toContainText('0 attempts');
  await expect(panel.getByRole('link')).toHaveCount(0);
  await expect(page.locator('.home-work')).toContainText('Local activity is unavailable.');
  unavailable = false;
  await panel.getByRole('button', { name: 'TRY AGAIN' }).click();
  await expect(panel).toContainText('0 attempts completed');
  await expect(panel.getByRole('link')).toHaveCount(3);
});

test('Home Work follows local submission days, Monday-first calendar rows and year changes', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T10:00:00.000Z'));
  const submittedAt = '2026-12-07T23:35:00.000Z';
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), attempts: [
      { activityType: 'practice', status: 'submitted', submittedAt },
      { activityType: 'practice', status: 'submitted', submittedAt: 'invalid', updatedAt: '2026-12-12T10:00:00.000Z' },
      { activityType: 'practice', status: 'active', submittedAt: '2026-12-13T10:00:00.000Z' },
    ] } });
  });
  await page.goto('/');
  const work = page.getByRole('region', { name: 'Work' });
  const rows = work.locator('tbody tr');
  const marked = work.locator('td.has-work');
  await expect(work.locator('thead th')).toHaveText(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']);
  await expect(rows).toHaveCount(5);
  await expect(rows.first().locator('td').nth(1)).toHaveText('1');
  await expect(marked).toHaveCount(1);
  const day = await page.evaluate(stamp => new Date(stamp).getDate(), submittedAt);
  await expect(marked).toHaveText(day + ', 1 attempt submitted');
  const previous = work.getByRole('button', { name: 'Previous month' });
  const next = work.getByRole('button', { name: 'Next month' });
  await previous.press('Enter');
  await expect(work.getByRole('heading', { name: 'Nov 2026' })).toBeVisible();
  await expect(rows).toHaveCount(6);
  await expect(marked).toHaveCount(0);
  await next.click();
  await expect(marked).toHaveCount(1);
  await next.press('Space');
  await expect(work.getByRole('heading', { name: 'Jan 2027' })).toBeVisible();
  await expect(marked).toHaveCount(0);
  await page.reload();
  await expect(work.getByRole('heading', { name: 'Dec 2026' })).toBeVisible();
  await expect(marked).toHaveCount(1);
});

test('Home preserves both dashboard layouts and keeps selected progress across resizing', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T10:00:00.000Z'));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  const box = (selector: string) => page.locator(selector).first().evaluate(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return [x + window.scrollX, y + window.scrollY, width, height].map(Math.round);
  });
  await expect.poll(() => box('.home-ask')).toEqual([288, 88, 960, 90]);
  await expect.poll(() => box('.home-ask > a')).toEqual([1118, 108, 105, 50]);
  await expect.poll(() => box('.home-journey')).toEqual([780, 712, 468, 276]);
  await expect.poll(() => box('.home-progress')).toEqual([288, 194, 468, 506]);
  await expect.poll(() => box('.home-progress h2 a')).toEqual([712, 224, 20, 20]);
  await expect.poll(() => box('.home-progress [role="tablist"]')).toEqual([312, 266, 420, 33]);
  await expect.poll(() => box('.home-work')).toEqual([780, 194, 468, 494]);
  await expect.poll(() => box('.home-work-month button')).toEqual([854, 269, 22, 22]);
  await expect.poll(() => box('.home-work thead th')).toEqual([854, 310, 42, 32]);
  await expect.poll(() => box('.home-work tbody td')).toEqual([854, 346, 42, 42]);
  await expect.poll(() => box('.home-continue a')).toEqual([312, 804, 179, 100]);
  const tab = page.getByRole('tab', { name: 'QR' });
  await tab.click();
  await expect(tab).toHaveCSS('border-bottom-color', 'rgb(242, 71, 58)');
  for (const width of [1024, 769, 768, 390, 320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel')).toHaveAccessibleName('QR');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
  await expect.poll(() => box('.home-ask')).toEqual([16, 72, 358, 172]);
  await expect.poll(() => box('.home-ask > a')).toEqual([97, 193, 89, 34]);
  await expect.poll(() => box('.home-journey')).toEqual([16, 1536, 358, 276]);
  await expect.poll(() => box('.home-progress')).toEqual([16, 260, 358, 506]);
  await expect.poll(() => box('.home-work')).toEqual([16, 790, 358, 494]);
  await expect.poll(() => box('.home-work thead th')).toEqual([35, 906, 42, 32]);
  await expect.poll(() => box('.home-work tbody td')).toEqual([35, 942, 42, 42]);
  await expect.poll(() => box('.home-continue a')).toEqual([40, 1388, 124, 100]);
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect.poll(() => box('.home-work')).toEqual([780, 194, 468, 494]);
  await expect(tab).toHaveAttribute('aria-selected', 'true');
});

test('Community preserves the observed shell without copying or enabling connected content', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/community');

  const community = page.locator('.community-page');
  await expect(page.getByRole('heading', { name: 'Community', exact: true })).toBeVisible();
  await expect(community).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(community.locator('.community-discussion')).toHaveCount(4);
  await expect(community.locator('.community-discussion h2 button')).toHaveCount(4);
  await expect(community.getByRole('heading', { name: 'Meme of the Month', exact: true })).toBeVisible();
  await expect(community.getByRole('heading', { name: 'Weekly Question', exact: true })).toBeVisible();
  await expect(community.locator('a[target="_blank"], a[href^="http"]')).toHaveCount(0);
  await community.getByRole('button', { name: 'CREATE DISCUSSION' }).click();
  await expect(page.getByRole('dialog')).toContainText('Nothing is posted online');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Community', exact: true })).toHaveClass(/active/);

  await expect.poll(async () => {
    const box = await page.getByRole('heading', { name: 'Community', exact: true }).boundingBox();
    return { x: Math.round(box?.x ?? -1), y: Math.round(box?.y ?? -1), height: Math.round(box?.height ?? -1) };
  }).toEqual({ x: 312, y: 112, height: 28 });
  await expect.poll(async () => {
    const box = await page.locator('.community-create-boundary').boundingBox();
    return { x: Math.round(box?.x ?? -1), y: Math.round(box?.y ?? -1), width: Math.round(box?.width ?? -1), height: Math.round(box?.height ?? -1) };
  }).toEqual({ x: 785, y: 164, width: 191, height: 50 });
  await expect.poll(async () => {
    const box = await page.locator('.community-discussion').first().boundingBox();
    return { x: Math.round(box?.x ?? -1), y: Math.round(box?.y ?? -1), width: Math.round(box?.width ?? -1) };
  }).toEqual({ x: 376, y: 263, width: 600 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('Community reflows without refresh and keeps discussion controls usable', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/community');
  const navigationCount = await page.evaluate(() => performance.getEntriesByType('navigation').length);
  const heading = page.getByRole('heading', { name: 'Community', exact: true });

  for (const viewport of [
    { width: 1280, height: 720, columns: 2 },
    { width: 1024, height: 768, columns: 2 },
    { width: 768, height: 700, columns: 2 },
    { width: 600, height: 760, columns: 1 },
    { width: 390, height: 844, columns: 1 },
    { width: 1280, height: 720, columns: 2 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expect(heading).toBeVisible();
    if (viewport.width === 390) {
      await expect.poll(() => heading.boundingBox()).toEqual({ x: 40, y: 96, width: 310, height: 28 });
    } else if (viewport.width === 1280) {
      await expect.poll(() => heading.boundingBox()).toEqual({ x: 312, y: 112, width: 912, height: 28 });
    }
    await expect.poll(() => page.locator('.community-layout').evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(viewport.columns);
    await expect(page.locator('.community-create-boundary')).toBeVisible();
    await expect(page.locator('.community-discussion').first()).toBeVisible();
    await expect(page.locator('.community-create-boundary')).toBeEnabled();
    await expect(page.locator('.community-page a[href^="http"]')).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(navigationCount);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  }
});

test('signed-in shell uses retained-reference sidebar glyphs without changing navigation geometry', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/qbank/practice/subtest');

  const names = ['home', 'calendar', 'chat', 'live-teaching', 'learn', 'qbank', 'analytics', 'skill-trainers', 'interviews', 'university-admissions', 'community'];
  for (const name of names) {
    const icon = page.locator(`.sidebar [data-shell-icon="${name}"]`);
    await expect(icon).toHaveCount(1);
    await expect(icon).toHaveAttribute('aria-hidden', 'true');
    await expect(icon).toHaveAttribute('width', '16');
    await expect(icon).toHaveAttribute('height', '16');
    await expect.poll(async () => icon.evaluate((element) => {
      const box = element.getBoundingClientRect();
      return { width: Math.round(box.width), height: Math.round(box.height), flex: getComputedStyle(element).flexShrink };
    })).toEqual({ width: 16, height: 16, flex: '0' });
  }

  const avatar = page.locator('.topbar-actions .local-avatar');
  await expect(avatar).toHaveCount(1);
  await expect(avatar).toHaveAttribute('aria-hidden', 'true');
  await expect.poll(() => avatar.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return { width: Math.round(box.width), height: Math.round(box.height) };
  })).toEqual({ width: 32, height: 32 });
  await expect(page.getByRole('img', { name: 'MedEntry' })).toBeVisible();

  const help = page.getByRole('button', { name: 'Help', exact: true });
  await expect(help).toBeEnabled();
  await expect(help).toHaveAttribute('aria-expanded', 'false');
  await help.click();
  await expect(help).toHaveAttribute('aria-expanded', 'true');
  for (const name of ['Platform Tutorials', 'Contact MedEntry', 'Platform Updates']) {
    await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press('Escape');
  await expect(help).toHaveAttribute('aria-expanded', 'false');
  await expect(help).toBeFocused();
  await expect(page.getByRole('link', { name: 'Platform Tutorials', exact: true })).toBeHidden();
  await expect(page.getByRole('link', { name: 'My Library' })).toHaveAttribute('href', '/library/bookmarks');
  for (const name of ['Notifications', 'Account menu']) {
    const toggle = page.getByRole('button', { name, exact: true });
    await expect(toggle).toBeEnabled();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  }

  await expect(page.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', '/');
  await expect(page.getByRole('link', { name: 'Calendar', exact: true })).toHaveAttribute('href', '/ucat/calendar');
  await expect(page.getByRole('button', { name: 'Analytics', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('link', { name: 'Community', exact: true })).toHaveAttribute('href', '/community');
});

test('Full Mocks Help skips the unavailable tour and keeps local links reachable on phones', async ({ page }) => {
  await page.goto('/ucat/qbank/full-exam-mocks');
  const help = page.getByRole('button', { name: 'Help', exact: true });
  const menu = page.locator('#platform-help');
  const tour = menu.getByRole('button', { name: 'Page Tour', exact: true });
  const links = [
    ['Platform Tutorials', '/walkthrough-videos', 100],
    ['Contact MedEntry', '/contact-us', 136],
    ['Platform Updates', '/platform-updates', 172],
  ] as const;
  for (const [width, height, x] of [[1280, 720, 944], [390, 844, 182], [320, 568, 112]]) {
    await page.setViewportSize({ width, height });
    await help.press('Enter');
    await expect.poll(() => menu.boundingBox()).toEqual({ x, y: 56, width: 208, height: 160 });
    await expect(tour).toBeDisabled();
    await expect(tour).toHaveCSS('opacity', '0.25');
    await expect(tour).toHaveCSS('cursor', 'not-allowed');
    expect(await tour.boundingBox()).toEqual({ x, y: 64, width: 208, height: 36 });
    for (const [name, path, y] of links) {
      const link = menu.getByRole('link', { name, exact: true });
      await page.keyboard.press('Tab');
      await expect(link).toBeFocused();
      await expect(link).toHaveAttribute('href', path);
      await expect(link).not.toHaveAttribute('target', '_blank');
      expect(await link.boundingBox()).toEqual({ x, y, width: 208, height: 36 });
    }
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(help).toBeFocused();
  }
  await help.press('Enter');
  await menu.getByRole('link', { name: 'Platform Updates' }).press('Enter');
  await expect(page).toHaveURL('/platform-updates');
  await expect(page.getByRole('heading', { name: 'Platform Updates' })).toBeVisible();
  await expect(menu).toBeHidden();
});

test('Account and Notifications match desktop and phone bounds and return keyboard focus', async ({ page }) => {
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), attempts: [] } });
  });
  await page.goto('/ucat/qbank/practice/subtest');
  const account = page.getByRole('button', { name: 'Account menu', exact: true });
  const menu = page.getByRole('menu', { name: 'Account menu', exact: true });
  const bell = page.getByRole('button', { name: 'Notifications', exact: true });
  const region = page.getByRole('region', { name: 'Notifications', exact: true });
  for (const [width, height, x, panelWidth] of [[1280, 720, 784, 384], [390, 844, 102, 288]]) {
    await page.setViewportSize({ width, height });
    await account.press('Enter');
    await expect(account).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(() => menu.boundingBox()).toEqual({ x: width - 272, y: 56, width: 256, height: 269 });
    for (const [name, path] of [
      ['Shop', '/profile/my-purchases'], ['My Account', '/profile/personal-info'],
      ['Orientation', '/orientation'], ['Settings', '/profile/settings'],
    ]) {
      const item = menu.getByRole('menuitem', { name, exact: true });
      await expect(item).toHaveAttribute('href', path);
      await expect(item).not.toHaveAttribute('target', '_blank');
    }
    await expect(menu.getByRole('menuitem', { name: 'Log out' })).toHaveAttribute('href', '/signed-out');
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(account).toHaveAttribute('aria-expanded', 'false');
    await expect(account).toBeFocused();

    await bell.press('Space');
    await expect(bell).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(() => region.boundingBox()).toMatchObject({ x, y: 56, width: panelWidth });
    await expect(region.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(region).toBeHidden();
    await expect(bell).toHaveAttribute('aria-expanded', 'false');
    await expect(bell).toBeFocused();
  }
});

test('My Library keeps the active tab in view across reload, rotation, keyboard navigation and Back', async ({ page }) => {
  const rail = page.getByRole('tablist', { name: 'My Library' });
  const selected = async (name: string) => {
    const tab = rail.getByRole('tab', { name, exact: true, selected: true });
    await expect(tab).toBeVisible();
    await expect(rail.getByRole('tab', { selected: true })).toHaveCount(1);
    // Off-screen tabs are still in the DOM. Check before any focus or click can scroll them into view.
    await expect.poll(() => tab.evaluate(element => {
      const strip = element.closest('[role="tablist"]')!.getBoundingClientRect();
      const bounds = element.getBoundingClientRect();
      return bounds.left >= strip.left - 1 && bounds.right <= strip.right + 1
        && strip.left >= 0 && strip.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
    })).toBe(true);
    return tab;
  };
  await page.setViewportSize({ width: 320, height: 650 });
  await page.goto('/library/discussions');
  await selected('Discussions');
  await page.reload();
  await selected('Discussions');
  await page.setViewportSize({ width: 1280, height: 720 });
  await selected('Discussions');
  await page.setViewportSize({ width: 320, height: 650 });
  const last = await selected('Discussions');
  await last.press('Home');
  const first = await selected('Bookmarks');
  await expect(first).toBeFocused();
  for (const flag of ['shiftKey', 'metaKey', 'ctrlKey', 'altKey', 'isComposing', 'keyCode']) {
    const ignored = await first.evaluate((element, modifier) => element.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true, cancelable: true, key: 'ArrowRight', [modifier]: modifier === 'keyCode' ? 229 : true,
    })), flag);
    expect(ignored, flag).toBe(true);
    await expect(first).toBeFocused();
    await expect(page).toHaveURL('/library/bookmarks');
  }
  for (const [key, name] of [
    ['ArrowLeft', 'Discussions'], ['ArrowRight', 'Bookmarks'], ['End', 'Discussions'],
  ] as const) {
    await page.keyboard.press(key);
    await expect(await selected(name)).toBeFocused();
  }
  await page.goBack();
  await expect(await selected('Bookmarks')).toBeFocused();
  await page.goForward();
  await expect(await selected('Discussions')).toBeFocused();
});

test('My Library opens Bookmarks and keeps empty Notes search and filters usable on desktop and mobile', async ({ page }) => {
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), attempts: [] } });
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/library');
  await expect(page).toHaveURL('/library/bookmarks');
  await expect(page.getByText('0 Bookmarks', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Notes', exact: true }).click();
  await expect(page).toHaveURL('/library/notes');
  await expect(page.getByRole('tab', { name: 'Bookmarks' })).toHaveCSS('color', 'rgb(73, 73, 73)');
  await expect(page.getByRole('heading', { name: 'Filter', exact: true })).toHaveCSS('font-weight', '600');
  const input = page.getByRole('searchbox', { name: 'Search notes' });
  const type = page.getByRole('combobox', { name: 'Type', exact: true });
  await expect.poll(() => input.boundingBox()).toEqual({ x: 352, y: 225, width: 620, height: 56 });
  await expect(input).toHaveCSS('font-size', '16px');
  await expect(input).toHaveCSS('line-height', '24px');
  await expect(input).toHaveCSS('padding', '16px');
  await expect.poll(() => type.boundingBox()).toEqual({ x: 1021, y: 293, width: 203, height: 46 });
  await expect(type).toHaveValue('all');
  await expect(type).toHaveCSS('font-size', '16px');
  await expect(type).toHaveCSS('padding', '10px 16px');
  await expect(type).toHaveCSS('border-top-color', 'rgb(160, 160, 160)');
  await input.fill('synthetic search');
  await expect(page.getByText('0 Notes', { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => input.boundingBox()).toEqual({ x: 80, y: 225, width: 270, height: 56 });
  const filter = page.getByRole('button', { name: /^filter$/i });
  await expect.poll(() => filter.boundingBox()).toEqual({ x: 40, y: 297, width: 310, height: 50 });
  await expect(filter).toHaveCSS('line-height', '16px');
  await filter.click();
  const sheet = page.getByRole('dialog', { name: 'Filter' });
  const apply = sheet.getByRole('button', { name: /^apply$/i });
  await expect.poll(() => type.boundingBox()).toEqual({ x: 40, y: 189, width: 310, height: 46 });
  await expect.poll(() => apply.boundingBox()).toEqual({ x: 40, y: 259, width: 310, height: 48 });
  await type.selectOption('question');
  await sheet.getByRole('combobox', { name: 'Subtest', exact: true }).selectOption('DM');
  await apply.click();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL('/library/notes?type=question&section=DM');
  await expect(input).toHaveValue('synthetic search');
  await expect(page.getByText('0 Notes', { exact: true })).toBeVisible();
  await page.reload();
  await filter.click();
  await expect(type).toHaveValue('question');
  await expect(sheet.getByRole('combobox', { name: 'Subtest', exact: true })).toHaveValue('DM');
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test('Settings follows the measured layouts and leaves modified or composing navigation keys alone', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/profile/settings');
  const heading = page.getByRole('heading', { name: 'Settings', exact: true });
  const details = page.getByRole('tab', { name: /Your UCAT .*Details/ });
  const options = page.getByRole('tab', { name: 'Online Platform Options' });
  const mocks = page.getByRole('tab', { name: 'UCAT Practice Mocks' });
  const notifications = page.getByRole('tab', { name: 'Notifications' });
  const origin = () => heading.evaluate(element => {
    const { x, y } = element.getBoundingClientRect();
    return [Math.round(x), Math.round(y)];
  });
  await expect(details).toHaveAttribute('aria-selected', 'true');
  await expect.poll(origin).toEqual([558, 168]);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(origin).toEqual([40, 152]);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await details.focus();
  for (const modifier of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey', 'isComposing', 'keyCode']) {
    const ignored = await details.evaluate((element, flag) => element.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true, cancelable: true, key: 'ArrowRight', [flag]: flag === 'keyCode' ? 229 : true,
    })), modifier);
    expect(ignored, modifier).toBe(true);
    await expect(details).toBeFocused();
    await expect(details).toHaveAttribute('aria-selected', 'true');
  }
  for (const [key, tab] of [
    ['ArrowRight', options], ['End', notifications], ['ArrowLeft', mocks], ['Home', details],
    ['ArrowLeft', notifications], ['ArrowRight', details],
  ] as const) {
    await page.keyboard.press(key);
    await expect(tab).toBeFocused();
    await expect(tab).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { selected: true })).toHaveCount(1);
  }
});

const profileKey = 'ucat.profile.local.v1';
const readProfile = (page: Page) => page.evaluate(key => localStorage.getItem(key), profileKey);

test('Home counts down to the saved UCAT date in the study timezone and honours the notification switch', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T12:57:00Z') });
  await page.goto('/profile/settings');
  await page.getByRole('combobox', { name: 'UCAT Year', exact: true }).selectOption('2027');
  await page.getByLabel('UCAT 2027 Date', { exact: true }).fill('2027-07-01');
  await page.getByRole('tab', { name: 'Online Platform Options' }).click();
  await page.getByRole('combobox', { name: 'Timezone' }).selectOption('Australia/Melbourne');
  await page.goto('/');
  const reminder = page.getByRole('status', { name: 'UCAT exam countdown' });
  await expect(reminder).toHaveText('182 days until your UCAT');
  await page.reload();
  await expect(reminder).toHaveText('182 days until your UCAT');
  await page.clock.pauseAt(new Date('2026-12-31T12:59:59Z'));
  await page.clock.runFor(1000);
  await expect(reminder).toHaveText('181 days until your UCAT');
  await page.clock.resume();
  await page.goto('/profile/settings');
  await page.getByRole('tab', { name: 'Notifications' }).click();
  await page.getByRole('switch', { name: 'Hide UCAT Exam Countdown' }).check();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  await expect(reminder).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Home', exact: true })).toBeVisible();
  await expect(reminder).toHaveCount(0);
  expect(JSON.parse((await readProfile(page))!)).toMatchObject({ year: '2027', examDate: '2027-07-01', hideCountdown: true });
});

test('Settings retries a blocked profile read without replacing other preferences', async ({ page }) => {
  await page.goto('/profile/settings');
  await page.getByRole('tab', { name: 'Online Platform Options' }).click();
  const toggle = page.getByRole('switch', { name: 'Colour Accessibility Mode' });
  await expect(toggle).not.toBeChecked();
  const original = JSON.stringify({ name: 'Synthetic learner', accessible: false, notifications: false });
  await page.evaluate(({ key, original }) => {
    localStorage.setItem(key, original);
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (name) {
      if (this === localStorage && name === key && sessionStorage.getItem('block-profile') === 'true') {
        throw new DOMException('Storage unavailable', 'SecurityError');
      }
      return read.call(this, name);
    };
    sessionStorage.setItem('block-profile', 'true');
  }, { key: profileKey, original });
  await toggle.click();
  await expect(page.getByText(/could not be saved/i)).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await page.evaluate(() => sessionStorage.removeItem('block-profile'));
  expect(await readProfile(page)).toBe(original);
  await toggle.check();
  await expect.poll(async () => JSON.parse((await readProfile(page))!)).toMatchObject({
    name: 'Synthetic learner', accessible: true, notifications: false,
  });
  await page.reload();
  await page.getByRole('tab', { name: 'Online Platform Options' }).click();
  await expect(toggle).toBeChecked();
});

test('Personal Info keeps a draft and the original bytes when the stored profile is malformed', async ({ page }) => {
  await page.goto('/profile/personal-info');
  const name = page.getByRole('textbox', { name: 'Display name' });
  const save = page.getByRole('button', { name: 'Save changes' });
  await name.fill('Local draft');
  const malformed = '{"name":"Earlier profile"';
  await page.evaluate(({ key, malformed }) => localStorage.setItem(key, malformed), { key: profileKey, malformed });
  await save.click();
  await expect(page.getByText(/could not be saved/i)).toBeVisible();
  await expect(name).toHaveValue('Local draft');
  expect(await readProfile(page)).toBe(malformed);
  await page.evaluate(key => localStorage.removeItem(key), profileKey);
  await save.click();
  await expect.poll(async () => JSON.parse((await readProfile(page)) ?? 'null')).toMatchObject({ name: 'Local draft' });
  await page.reload();
  await expect(name).toHaveValue('Local draft');
});

test('Personal Info preserves a newer name in another tab and the unsaved local draft', async ({ page, context }) => {
  const peer = await context.newPage();
  const name = (tab: Page) => tab.getByRole('textbox', { name: 'Display name' });
  const save = (tab: Page) => tab.getByRole('button', { name: 'Save changes' });
  await Promise.all([page.goto('/profile/personal-info'), peer.goto('/profile/personal-info')]);
  await name(page).fill('First draft');
  await name(peer).fill('Peer edit');
  await save(peer).click();
  await expect.poll(async () => JSON.parse((await readProfile(page)) ?? 'null')).toMatchObject({ name: 'Peer edit' });
  const saved = await readProfile(page);
  await save(page).click();
  await expect(page.getByText(/another tab/i)).toBeVisible();
  await expect(name(page)).toHaveValue('First draft');
  expect(await readProfile(page)).toBe(saved);
  await page.reload();
  await expect(name(page)).toHaveValue('Peer edit');
});

test('Notifications remember read submissions and show a later completion separately', async ({ page }) => {
  const attempts = [
    { id: 'finished-1', label: 'Verbal Reasoning #1', activityType: 'practice', section: 'VR', status: 'submitted', submittedAt: '2026-12-29T10:00:00Z' },
    { id: 'in-progress', label: 'Verbal Reasoning #2', activityType: 'practice', section: 'VR', status: 'active', submittedAt: null },
  ];
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), attempts } });
  });
  const bell = page.getByRole('button', { name: 'Notifications', exact: true });
  const panel = page.getByRole('region', { name: 'Notifications', exact: true });
  const read = panel.getByRole('button', { name: 'Mark all as read' });
  const first = panel.getByRole('link', { name: 'Verbal Reasoning #1', exact: true });
  await page.goto('/');
  await bell.click();
  await expect(first).toHaveAttribute('href', '/results/finished-1');
  await expect(panel).not.toContainText('Verbal Reasoning #2');
  await expect(read).toBeEnabled();
  await page.keyboard.press('Escape');
  await page.goto('/profile/settings');
  await page.getByRole('tab', { name: 'Notifications' }).click();
  await page.getByRole('switch', { name: 'Show unread result indicator' }).uncheck();
  await expect(bell.locator('[aria-label="Unread results"]')).toHaveCount(0);
  await bell.click();
  await expect(first).toHaveAttribute('data-unread', 'true');
  await expect(read).toBeEnabled();
  await read.click();
  await expect(read).toBeDisabled();
  await page.reload();
  await bell.click();
  await expect(first).toBeVisible();
  await expect(read).toBeDisabled();

  attempts.unshift({ ...attempts[0], id: 'finished-3', label: 'Verbal Reasoning #3', submittedAt: '2026-12-30T10:00:00Z' });
  await page.reload();
  await bell.click();
  await expect(panel.getByRole('link', { name: 'Verbal Reasoning #3', exact: true })).toHaveAttribute('href', '/results/finished-3');
  await expect(read).toBeEnabled();
  await expect(first).toBeVisible();
});

test('Account theme survives a reload and can be switched back to light', async ({ page }) => {
  await page.goto('/ucat/qbank/practice/subtest');
  const account = page.getByRole('button', { name: 'Account menu', exact: true });
  const menu = page.getByRole('menu', { name: 'Account menu', exact: true });
  const root = page.locator('html');
  await account.click();
  await menu.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(account).toBeVisible();
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await account.click();
  await menu.getByRole('button', { name: 'Light', exact: true }).click();
  await expect(root).not.toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(account).toBeVisible();
  await expect(root).not.toHaveAttribute('data-theme', 'dark');
});

test('shell typography metrics and disclosure transitions preserve the observed navigation contract', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/analytics/performance');

  const calendar = page.getByRole('link', { name: 'Calendar', exact: true });
  await expect.poll(() => calendar.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      family: style.fontFamily.split(',')[0].replaceAll('"', '').trim(),
      size: style.fontSize,
      weight: style.fontWeight,
      lineHeight: style.lineHeight,
    };
  })).toEqual({ family: 'museo-sans', size: '14px', weight: '400', lineHeight: '20px' });

  const brand = page.getByRole('img', { name: 'MedEntry' });
  await expect(brand).toHaveCount(1);
  await expect.poll(() => brand.evaluate((element) => ({
    full: getComputedStyle(element.querySelector('.brand')!).opacity,
    compact: getComputedStyle(element.querySelector('.brand-mark')!).opacity,
  }))).toEqual({ full: '1', compact: '0' });

  const analytics = page.getByRole('button', { name: 'Analytics', exact: true });
  await expect(analytics).toHaveAttribute('aria-controls', 'analytics-navigation-links');
  await expect(analytics).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#analytics-navigation-links')).toBeVisible();
  await expect.poll(() => analytics.locator('.nav-chevron').evaluate((element) => getComputedStyle(element).transform)).not.toBe('none');

  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect.poll(() => brand.evaluate((element) => ({
    full: getComputedStyle(element.querySelector('.brand')!).opacity,
    compact: getComputedStyle(element.querySelector('.brand-mark')!).opacity,
  }))).toEqual({ full: '0', compact: '1' });
  await expect(page.locator('#analytics-navigation-links')).toBeHidden();
  await expect.poll(() => page.locator('.shell-workspace').evaluate((element) => Math.round(element.getBoundingClientRect().x))).toBe(48);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(() => page.locator('.app-shell').evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0s');
  await expect.poll(() => brand.locator('.brand').evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0s');
});

test('desktop sidebar collapse keeps workspace geometry, active state and resize recovery coherent', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/qbank/practice/subtest');

  const shell = page.locator('.app-shell');
  const sidebar = page.getByRole('complementary', { name: 'Desktop navigation' });
  const workspace = page.locator('.shell-workspace');
  const collapse = page.getByRole('button', { name: 'Collapse sidebar' });
  const qbank = page.locator('.qbank-heading');
  await expect(collapse).toHaveAttribute('aria-controls', 'desktop-navigation');
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await expect(qbank).toHaveClass(/active/);
  await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width ?? -1)).toBe(256);
  await expect.poll(async () => Math.round((await workspace.boundingBox())?.x ?? -1)).toBe(256);

  await collapse.focus();
  await collapse.press('Enter');
  const expand = page.getByRole('button', { name: 'Expand sidebar' });
  await expect(shell).toHaveClass(/sidebar-collapsed/);
  await expect(expand).toHaveAttribute('aria-expanded', 'false');
  await expect(expand).toBeFocused();
  await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width ?? -1)).toBe(48);
  await expect.poll(async () => {
    const box = await workspace.boundingBox();
    return { x: Math.round(box?.x ?? -1), width: Math.round(box?.width ?? -1) };
  }).toEqual({ x: 48, width: 1392 });
  await expect(page.locator('.qbank-heading [data-shell-icon="qbank"]')).toBeVisible();
  await expect(page.locator('.qbank-links')).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  await page.setViewportSize({ width: 768, height: 700 });
  await expect(sidebar).toBeHidden();
  await expect(expand).toBeHidden();
  await expect(page.getByRole('button', { name: 'Open QBank navigation' })).toBeVisible();
  const mark = page.locator('.topbar-brand .brand-mark');
  await expect(mark).toBeVisible();
  await expect(mark).toHaveCSS('opacity', '1');
  await expect.poll(() => mark.boundingBox()).toMatchObject({ width: 26, height: 24 });
  await expect.poll(() => page.locator('.topbar-brand').evaluate((element) => getComputedStyle(element, '::after').content)).toBe('none');

  const mobileToggle = page.getByRole('button', { name: 'Open QBank navigation' });
  await mobileToggle.click();
  await expect(page.getByRole('navigation', { name: 'Mobile QBank navigation' })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('navigation', { name: 'Mobile QBank navigation' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Expand sidebar' })).toBeVisible();
  await page.setViewportSize({ width: 768, height: 700 });
  await expect(page.getByRole('navigation', { name: 'Mobile QBank navigation' })).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.getByRole('button', { name: 'Expand sidebar' }).click();
  await expect(shell).not.toHaveClass(/sidebar-collapsed/);
  await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(async () => Math.round((await workspace.boundingBox())?.x ?? -1)).toBe(256);

  await page.getByRole('link', { name: 'Learn', exact: true }).click();
  await expect(qbank).not.toHaveClass(/active/);
  await expect(page.getByRole('link', { name: 'Learn', exact: true })).toHaveClass(/active/);
});

test('Subtest Mocks keeps the measured compact rail and selected section through the mobile breakpoint', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/subtest-mocks/4');
  const rail = page.getByRole('complementary', { name: 'Desktop navigation' });
  const toggle = page.locator('.collapse-button');
  const title = page.getByRole('heading', { name: 'Subtest Mocks', exact: true });
  const section = page.getByRole('heading', { name: 'Situational Judgement', exact: true });
  const mark = page.locator('.topbar-brand .brand-mark');
  const geometry = async () => {
    const sidebar = await rail.boundingBox();
    const heading = await title.boundingBox();
    const selected = await section.boundingBox();
    const button = await toggle.boundingBox();
    return {
      railWidth: sidebar?.width,
      heading: [heading?.x, heading?.y],
      section: [Math.round(selected?.x ?? -1), selected?.y],
      button,
    };
  };
  await expect(section).toBeVisible();
  await expect(toggle).toHaveCSS('cursor', 'pointer');
  const expanded = {
    railWidth: 256, heading: [312, 112], section: [538, 168],
    button: { x: 248, y: 20, width: 16, height: 16 },
  };
  const compact = {
    railWidth: 48, heading: [104, 112], section: [330, 168],
    button: { x: 40, y: 20, width: 16, height: 16 },
  };
  await expect.poll(geometry).toEqual(expanded);
  await toggle.press('Space');
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAccessibleName('Expand sidebar');
  await expect.poll(geometry).toEqual(compact);
  await expect.poll(() => mark.boundingBox()).toEqual({ x: 11, y: 16, width: 26, height: 24 });
  await expect.poll(() => rail.locator('[data-shell-icon="qbank"]').boundingBox())
    .toEqual({ x: 12, y: 314, width: 16, height: 16 });
  for (const width of [1024, 769]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(rail).toHaveCSS('width', '48px');
    await expect.poll(() => toggle.boundingBox()).toEqual(compact.button);
  }
  await page.setViewportSize({ width: 768, height: 720 });
  await expect(rail).toBeHidden();
  await expect(toggle).toBeHidden();
  const menu = page.getByRole('button', { name: 'Open QBank navigation' });
  await menu.click();
  const mobile = page.getByRole('navigation', { name: 'Mobile QBank navigation' });
  await expect(mobile.getByRole('link', { name: 'Subtest Mocks' })).toHaveAttribute('aria-current', 'page');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(mobile).toHaveCount(0);
  await expect.poll(geometry).toEqual(compact);
  await expect(page).toHaveURL('/ucat/qbank/subtest-mocks/4');
  await toggle.click();
  await expect.poll(geometry).toEqual(expanded);
  await expect(rail.getByRole('link', { name: 'Subtest Mocks' })).toHaveAttribute('aria-current', 'page');
});

test('QBank toggles its expanded links and opens a compact flyout without expanding the sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/practice/subtest');
  const rail = page.getByRole('complementary', { name: 'Desktop navigation' });
  const qbank = rail.getByRole('button', { name: 'QBank', exact: true });
  const links = ['Practice', 'Subtest Mocks', 'Full Mocks', 'History'];
  await expect(qbank).toHaveAttribute('aria-expanded', 'true');
  for (const name of links) await expect(rail.getByRole('link', { name, exact: true })).toBeVisible();
  await qbank.click();
  await expect(qbank).toHaveAttribute('aria-expanded', 'false');
  for (const name of links) await expect(rail.getByRole('link', { name, exact: true })).toBeHidden();
  await qbank.press('Enter');
  await expect(qbank).toHaveAttribute('aria-expanded', 'true');
  for (const name of links) await expect(rail.getByRole('link', { name, exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(rail).toHaveCSS('width', '48px');
  await expect(qbank).toHaveAttribute('aria-expanded', 'false');
  await qbank.press('Enter');
  await expect(qbank).toHaveAttribute('aria-expanded', 'true');
  await expect(qbank).toHaveAttribute('aria-controls', 'qbank-navigation-links');
  const flyout = page.locator('#qbank-navigation-links');
  await expect(flyout).toHaveCSS('position', 'fixed');
  await expect.poll(() => flyout.boundingBox()).toEqual({ x: 40, y: 226, width: 256, height: 192 });
  const practice = flyout.getByRole('link', { name: 'Practice', exact: true });
  await qbank.press('Tab');
  await expect(practice).toBeFocused();
  const analytics = rail.getByRole('button', { name: 'Analytics', exact: true });
  await analytics.hover();
  await expect(practice).toBeFocused();
  await expect(analytics).toHaveAttribute('aria-expanded', 'false');
  await expect(rail.locator('.nav-flyout')).toHaveCount(1);
  await expect.poll(() => flyout.locator('a').evaluateAll(anchors => anchors.every(anchor => {
    const rect = anchor.getBoundingClientRect();
    return [0.1, 0.5, 0.9].every(fraction =>
      document.elementFromPoint(rect.x + rect.width * fraction, rect.y + rect.height / 2)?.closest('a') === anchor);
  }))).toBe(true);
  for (const [index, name] of links.entries()) {
    const row = flyout.getByRole('link', { name, exact: true });
    await expect.poll(() => row.boundingBox()).toMatchObject({ y: 226 + index * 48, height: 48 });
  }
  await page.keyboard.press('Escape');
  await expect(flyout).toBeHidden();
  await expect(flyout).toHaveCSS('display', 'none');
  await expect(rail.locator('.nav-flyout')).toHaveCount(0);
  await expect(analytics).toHaveAttribute('aria-expanded', 'false');
  await expect(qbank).toHaveAttribute('aria-expanded', 'false');
  await expect(qbank).toBeFocused();
  await qbank.press('Enter');
  await qbank.press('Tab');
  await expect(practice).toBeFocused();
  await analytics.click();
  await expect(analytics).toHaveAttribute('aria-expanded', 'true');
  await expect(flyout).toBeHidden();
  await expect(rail.locator('.nav-flyout')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(analytics).toBeFocused();
  await expect(rail.locator('.nav-flyout')).toHaveCount(0);
  await qbank.click();
  await expect(flyout).toBeVisible();
  await flyout.getByRole('link', { name: 'Subtest Mocks', exact: true }).click();
  await expect(page).toHaveURL('/ucat/qbank/subtest-mocks');
  await expect(page.getByRole('heading', { name: 'Subtest Mocks', exact: true })).toBeVisible();
  await expect(flyout).toBeHidden();
  await expect(qbank).toHaveAttribute('aria-expanded', 'false');
  await expect(rail).toHaveCSS('width', '48px');
});

test('compact navigation survives reload, route changes and new tabs while keeping icon links named', async ({ page, context }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  const expectCompact = async (tab: Page) => {
    const rail = tab.getByRole('complementary', { name: 'Desktop navigation' });
    await expect(tab.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute('aria-expanded', 'false');
    await expect(rail).toHaveCSS('width', '48px');
    for (const name of ['Home', 'Calendar', 'Chat with Mai', 'Learn', 'Skill Trainers', 'Community']) {
      await expect(rail.getByRole('link', { name, exact: true })).toBeVisible();
    }
  };
  await expectCompact(page);
  await page.reload();
  await expectCompact(page);
  await page.getByRole('link', { name: 'Learn', exact: true }).click();
  await expect(page).toHaveURL('/ucat/learn');
  await expectCompact(page);

  const other = await context.newPage();
  try {
    await other.setViewportSize({ width: 1440, height: 900 });
    await other.goto('/ucat/qbank/subtest-mocks/4');
    await expectCompact(other);
    await other.getByRole('button', { name: 'Expand sidebar' }).click();
    await expect(other.getByRole('complementary', { name: 'Desktop navigation' })).toHaveCSS('width', '256px');
  } finally {
    await other.close();
  }
  await page.reload();
  await expect(page.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('complementary', { name: 'Desktop navigation' })).toHaveCSS('width', '256px');
});

test('desktop sidebar remains usable in the current page when local preferences are blocked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('Preferences unavailable in this test', 'SecurityError'); },
    });
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/subtest-mocks/4');
  const rail = page.getByRole('complementary', { name: 'Desktop navigation' });
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await expect(rail).toHaveCSS('width', '48px');
  await page.getByRole('button', { name: 'Expand sidebar' }).click();
  await expect(rail).toHaveCSS('width', '256px');
  await expect(rail.getByRole('link', { name: 'Subtest Mocks' })).toHaveAttribute('aria-current', 'page');
});

test('Learn opens all eight guides in the same tab and keeps keyboard navigation local', async ({ page }) => {
  await page.goto('/ucat/learn');
  await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
  await expect(page.locator('.learn-page')).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(page.getByRole('status')).toContainText('Each card opens a guide on this site.');
  await expect(page.locator('.learn-card')).toHaveCount(8);
  await expect(page.locator('.learn-card h2')).toHaveText([
    'Learning Curriculum Introduction Video',
    'Introduction & How to Prepare',
    'Essential Strategies',
    'Verbal Reasoning',
    'Decision Making',
    'Quantitative Reasoning',
    'Situational Judgement',
    'The Lead Up & Test Day',
  ]);
  await expect(page.locator('.sidebar-catalogue-duration')).toHaveText([
    '2 minutes',
    '5 hours, 51 mins',
    '4 hours, 25 mins',
    '9 hours, 24 mins',
    '13 hours, 24 mins',
    '14 hours, 52 mins',
    '6 hours, 52 mins',
    '2 hours, 41 mins',
  ]);
  const introduction = page.getByRole('article', { name: 'Learning Curriculum Introduction Video', exact: true });
  await expect(introduction).toBeVisible();
  await expect(introduction).toHaveAccessibleDescription(/The introduction is available as text/);
  const paths = ['/ucat/learn/introduction/1', ...[57, 58, 59, 60, 61, 63, 64].map(id => '/ucat/learn/module/' + id)];
  await expectCatalogueNavigation(page, '.learn-grid', 8, paths);
  for (const [index, path] of paths.entries()) {
    if (index === 1) continue; // The full Module 1 flow is checked below.
    await page.locator('.learn-grid').getByRole('link').nth(index).click();
    await expect(page).toHaveURL(path);
    await page.goBack();
    await expect(page).toHaveURL('/ucat/learn');
  }
  await expect(page.getByRole('link', { name: 'Learn', exact: true })).toHaveClass(/active/);
  const moduleLink = page.locator('.learn-grid').getByRole('link', { name: /Introduction & How to Prepare/ });
  await moduleLink.press('Enter');
  await expect(page).toHaveURL('/ucat/learn/module/57');
  const guide = page.getByRole('link', { name: /Using the Practice Section/ });
  await expect(guide).toHaveAttribute('href', '/ucat/learn/using-the-practice-section/1');
  await guide.click();
  await expect(page).toHaveURL('/ucat/learn/using-the-practice-section/1');
  await expect(page.getByRole('heading', { name: 'Using the Practice Section', exact: true })).toBeVisible();
  await page.goBack();
  await expect(guide).toBeVisible();
  await page.goBack();
  await expect(moduleLink).toBeVisible();
});

const admissionsReaders = [
  { title: 'Introduction', base: '/university-admission/introduction/uniadmissions/book/university-admissions-introduction/', count: 9 },
  { title: 'Written Application Guide', base: '/university-admission/written/uniadmissions/book/written-application-guide/', count: 8 },
] as const;

test.describe('University Admissions', () => {
  const host = 'https://masterucat.medentry.edu.au';
  test.beforeEach(async ({ context }) => {
    // A failed local routing assertion must never send traffic to a signed-in service.
    await context.route(host + '/**', route => route.abort());
  });

  test('opens the five measured entries and exposes account resources only as explicit links', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/ucat/qbank/practice/subtest');
    const sidebar = page.getByRole('complementary', { name: 'Desktop navigation' });
    const trigger = sidebar.getByRole('button', { name: 'University Admissions', exact: true });
    await expect(trigger).toBeEnabled();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await trigger.press('Enter');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const id = await trigger.getAttribute('aria-controls');
    expect(id).toBeTruthy();
    const links = sidebar.locator('#' + id).getByRole('link');
    await expect(links).toHaveCount(5);
    const destinations = [
      [admissionsReaders[0].title, admissionsReaders[0].base + '1'],
      ['Admissions Guide', '/university-admission/new-guide'],
      [admissionsReaders[1].title, admissionsReaders[1].base + '1'],
      ['Virtual Work Experience', '/university-admission/work-experience'],
      ['Extra Experiences', '/university-admission/extra-experiences'],
    ];
    for (const [index, [name, href]] of destinations.entries()) {
      const link = links.nth(index);
      await expect(link).toContainText(name);
      await expect(link).toHaveAttribute('href', href);
      await expect.poll(() => link.boundingBox()).toMatchObject({ height: 48 });
      await expect(link).not.toHaveAttribute('target', '_blank');
    }
    await trigger.press('Space');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(links).toHaveCount(0);
    await expect(page).toHaveURL('/ucat/qbank/practice/subtest');
  });

  test('Admissions Guide keeps the search and three filters aligned through phone and desktop resizes', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/university-admission/new-guide');
    const panel = page.locator('.teach-page');
    const title = panel.getByRole('heading', { name: 'University Admissions Guide', exact: true });
    const search = panel.locator('.admission-search');
    const filters = panel.getByRole('combobox');
    await expect(search.getByRole('searchbox', { name: 'Search', exact: true })).toBeVisible();
    await expect(panel.getByText('Filter by:', { exact: true })).toBeVisible();
    await expect(filters).toHaveCount(3);
    // Introductory copy is local. Measure the controls relative to each other.
    for (const width of [1280, 390, 320, 1280]) {
      await page.setViewportSize({ width, height: width === 1280 ? 720 : 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
      await expect(panel.getByRole('button', { name: 'Show Selected' })).toBeVisible();
      if (width === 320) continue;
      const desktop = width === 1280;
      const bounds = desktop ? { x: 312, width: 912 } : { x: 40, width: 310 };
      await expect.poll(() => title.boundingBox()).toEqual({ ...bounds, y: desktop ? 112 : 96, height: desktop ? 32 : 28 });
      await expect(title).toHaveCSS('font-size', desktop ? '24px' : '20px');
      await expect(title).toHaveCSS('line-height', desktop ? '32px' : '28px');
      await expect(title).toHaveCSS('font-weight', '600');
      await expect.poll(() => search.boundingBox()).toMatchObject({ ...bounds, height: 50 });
      await expect(search).toHaveCSS('border-top-color', 'rgb(160, 160, 160)');
      for (const filter of await filters.all()) {
        await expect.poll(() => filter.boundingBox()).toMatchObject(desktop ? { height: 46 } : { ...bounds, height: 46 });
        await expect(filter).toHaveCSS('font-size', '16px');
        await expect(filter).toHaveCSS('padding', '10px 16px');
        await expect(filter).toHaveCSS('border-top-color', 'rgb(160, 160, 160)');
      }
      await expect.poll(() => filters.evaluateAll(items => {
        const positions = items.map(item => item.getBoundingClientRect().top);
        return positions.map(y => y - positions[0]);
      })).toEqual(desktop ? [0, 0, 0] : [0, 94, 188]);
    }
  });

  test('Admissions Guide combines filters and restores a keyboard-selected shortlist after reload', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/university-admission/new-guide');
    const panel = page.locator('.teach-page');
    const search = panel.getByRole('searchbox', { name: 'Search', exact: true });
    const schools = panel.locator('.admission-school');
    const button = (name: string) => panel.getByRole('button', { name, exact: true });
    const filters = ['All Courses', 'All States', 'All Entries'].map(name => panel.getByRole('combobox', { name, exact: true }));
    await expect(schools).toHaveCount(7);
    await search.fill('synthetic-no-match');
    await expect(schools).toHaveCount(0);
    await expect(panel.getByText(/No courses match these filters/)).toBeVisible();
    await button('Reset filters').press('Enter');
    await expect(search).toHaveValue('');
    await expect(schools).toHaveCount(7);
    await search.fill('Melbourne');
    await expect(schools).toHaveCount(2);
    for (const filter of filters) {
      await page.keyboard.press('Tab');
      await expect(filter).toBeFocused();
    }
    await filters[0].selectOption('Dentistry');
    await filters[1].selectOption('VIC');
    await filters[2].selectOption('School leaver');
    await expect(schools).toHaveCount(0);
    await filters[2].selectOption('Graduate');
    await expect(schools).toHaveCount(1);
    await expect(schools).toContainText('DDS');
    await schools.getByRole('checkbox').press('Space');
    await expect(schools.getByRole('checkbox')).toBeChecked();
    await page.reload();
    await button('Show Selected').press('Enter');
    await expect(schools).toHaveCount(1);
    await expect(schools).toContainText('DDS');
    await expect(schools.getByRole('checkbox')).toBeChecked();
    await button('Show All').press('Space');
    await expect(schools).toHaveCount(7);
    await button('Show Selected').press('Enter');
    await schools.getByRole('checkbox').press('Space');
    await expect(schools).toHaveCount(0);
    await button('Reset filters').click();
    await expect(schools).toHaveCount(7);
    await expect(schools.getByRole('checkbox', { checked: true })).toHaveCount(0);
  });

  for (const { title, base, count } of admissionsReaders) {
    test(title + ' keeps every reading local through selection, reload and mobile navigation', async ({ page }) => {
      const external: string[] = [];
      page.context().on('request', request => {
        if (request.url().startsWith(host + '/')) external.push(request.method());
      });
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto('/ucat/qbank/practice/subtest');
      await page.getByRole('button', { name: 'University Admissions' }).click();
      await page.getByRole('link', { name: title, exact: true }).click();
      await expect(page).toHaveURL(base + '1');
      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { name: title, exact: true })).toBeVisible();
      const rail = main.getByRole('tablist', { name: title, exact: true });
      await expect.poll(() => rail.boundingBox()).toEqual({ x: 288, y: 184, width: 239, height: 496 });
      const tabs = rail.getByRole('tab');
      await expect(tabs).toHaveCount(count);
      const open = page.getByRole('button', { name: 'Open lesson index' });
      await page.setViewportSize({ width: 390, height: 844 });
      await open.click();
      await expect.poll(() => tabs.first().boundingBox()).toEqual({ x: 0, y: 104, width: 256, height: 92 });
      await page.keyboard.press('Escape');
      await expect(open).toBeFocused();
      await expect(rail).toBeHidden();
      await page.setViewportSize({ width: 1280, height: 720 });
      for (let i = 0; i < count; i++) {
        await tabs.nth(i).click();
        await expect(page).toHaveURL(base + (i + 1));
        await expect(tabs.nth(i)).toHaveAttribute('aria-selected', 'true');
        await expect(rail.locator('[aria-selected="true"]')).toHaveCount(1);
        const panel = main.getByRole('tabpanel');
        await expect(panel.locator('.local-reading p').first()).not.toBeEmpty();
        await expect(panel.locator('a[target="_blank"]')).toHaveCount(0);
        await expect(panel.getByRole('link', { name: 'My Library', exact: true }).last()).toHaveAttribute('href', '/library/bookmarks?type=guide');
        await expect(main.locator('iframe, video, form')).toHaveCount(0);
      }
      await page.reload();
      await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
      await expect(tabs.last()).toBeInViewport({ ratio: 0.99 });
      await page.setViewportSize({ width: 390, height: 844 });
      await expect(rail).toBeHidden();
      await open.press('Enter');
      await expect(tabs.last()).toBeFocused();
      await tabs.last().press('Home');
      await expect(tabs.first()).toBeFocused();
      await expect(page).toHaveURL(base + count);
      await tabs.first().press('Enter');
      await expect(page).toHaveURL(base + '1');
      await expect(open).toBeFocused();
      await expect(rail).toBeHidden();
      await page.goBack();
      await expect(page).toHaveURL(base + count);
      await page.setViewportSize({ width: 1280, height: 720 });
      await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
      await expect(tabs.last()).toBeInViewport({ ratio: 0.99 });
      expect(external).toEqual([]);
    });
  }
});

test('Skill Trainers catalogue heading preserves reference typography and bounds on resize', async ({ page }) => {
  await page.goto('/ucat/skill-trainers');
  const heading = page.getByRole('heading', { name: 'Skill Trainers', level: 1, exact: true });
  for (const [width, height, x, y, titleWidth] of [
    [1280, 720, 312, 112, 912],
    [390, 844, 40, 96, 310],
    [320, 640, 40, 96, 240],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(heading).toHaveCSS('font-weight', '600');
    await expect(heading).toHaveCSS('font-size', '24px');
    await expect(heading).toHaveCSS('line-height', '32px');
    await expect.poll(() => heading.boundingBox()).toEqual({ x, y, width: titleWidth, height: 32 });
  }
});

test('Skill Trainers catalogue links to all eight trainers without starting a round', async ({ page }) => {
  await page.goto('/ucat/skill-trainers');
  await expect(page.getByRole('heading', { name: 'Skill Trainers', exact: true })).toBeVisible();
  await expect(page.locator('.skill-trainers-page')).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(page.locator('.skill-trainers-grid a')).toHaveCount(8);
  await expect(page.locator('.skill-trainer-card')).toHaveCount(8);
  await expect(page.locator('.skill-trainer-card h2')).toHaveText([
    'Inference Trainer',
    'Keyword Scanning Trainer',
    'Speed Reading Trainer',
    'Syllogisms Trainer',
    'Venn Diagram Trainer',
    'Arithmetic Trainer',
    'Graph / Table Trainer',
    'Numeric Keypad Trainer',
  ]);
  await expect(page.locator('.skill-level-boundary')).toHaveCount(8);
  const inferenceTrainer = page.getByRole('link', { name: 'Inference Trainer', exact: true });
  await expect(inferenceTrainer).toBeVisible();
  await expect(inferenceTrainer).toHaveAttribute('href', '/ucat/skill-trainers/inference-trainer');
  await expect(inferenceTrainer).toHaveAccessibleDescription('Level: N/A');
  await expect(page.locator('.skill-trainer-card strong')).toHaveText(Array(8).fill('N/A'));
  await expect(page.getByRole('link', { name: 'Skill Trainers', exact: true })).toHaveClass(/active/);
});

test('Skill Trainers shows the same emphasis on hover and keyboard focus, including reduced motion and dark theme', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/ucat/skill-trainers');
  const card = page.getByRole('link', { name: 'Inference Trainer', exact: true });
  const heading = card.getByRole('heading');
  const accent = 'rgb(242, 71, 58)';
  const shadow = 'rgba(0, 0, 0, 0.1) 0px 10px 15px -3px, rgba(0, 0, 0, 0.05) 0px 4px 6px -2px';
  await expect(card).toHaveCSS('border-top-color', 'rgb(224, 224, 224)');
  await expect(card.locator('.sidebar-catalogue-eyebrow')).toHaveCSS('color', 'rgb(160, 160, 160)');
  await expect(heading).toHaveCSS('color', 'rgb(32, 32, 32)');
  await expect(card.locator('p')).toHaveCSS('color', 'rgb(32, 32, 32)');
  await expect(card.locator('.skill-level-boundary')).toHaveCSS('color', 'rgb(73, 73, 73)');
  await expect(card.locator('strong')).toHaveCSS('color', 'rgb(138, 195, 74)');
  await expect(card.locator('strong')).toHaveCSS('font-weight', '600');
  await expect(card).toHaveCSS('transition-property', 'box-shadow, border-color');
  await expect(heading).toHaveCSS('transition-property', 'color');
  for (const element of [card, heading]) {
    await expect(element).toHaveCSS('transition-duration', '0.3s');
    await expect(element).toHaveCSS('transition-timing-function', 'cubic-bezier(0.4, 0, 0.2, 1)');
  }
  await card.hover();
  await expect(card).toHaveCSS('border-top-color', accent);
  await expect(heading).toHaveCSS('color', accent);
  await expect(card).toHaveCSS('box-shadow', shadow);
  await expect(card).toHaveCSS('transform', 'none');
  await page.mouse.move(0, 0);
  await expect(card).toHaveCSS('box-shadow', 'none');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const element of [card, heading]) await expect(element).toHaveCSS('transition-duration', '0s');
  await page.getByRole('link', { name: 'Keyword Scanning Trainer', exact: true }).focus();
  await page.keyboard.press('Shift+Tab');
  await expect(card).toBeFocused();
  await expect(card).toHaveCSS('outline-style', 'solid');
  await expect(card).toHaveCSS('border-top-color', accent);
  await expect(heading).toHaveCSS('color', accent);
  await expect(card).toHaveCSS('box-shadow', shadow);
  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('menu', { name: 'Account menu', exact: true }).getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(card).toHaveCSS('background-color', 'rgb(32, 37, 46)');
  await expect(heading).toHaveCSS('color', 'rgb(242, 244, 248)');
  await card.hover();
  await expect(heading).toHaveCSS('color', 'rgb(255, 147, 137)');
});

test('Live Teaching Classes preserves the observed catalogue without booking or enrolment actions', async ({ page }) => {
  await page.goto('/teaching/classes/bookings');
  await expect(page.getByRole('heading', { name: 'Classes', exact: true })).toBeVisible();
  const liveTeachingNavigation = page.getByRole('button', { name: 'Live Teaching' });
  await expect(liveTeachingNavigation).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('link', { name: 'Classes', exact: true })).toHaveClass(/active/);
  await expect(page.getByRole('link', { name: 'Simulated Exam' })).toHaveAttribute('href', '/teaching/simulated-exam');
  await expect(page.getByRole('link', { name: 'UCAT Tutoring' })).toHaveAttribute('href', '/tutoring');
  await liveTeachingNavigation.click();
  await expect(liveTeachingNavigation).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('link', { name: 'Classes', exact: true })).toHaveCount(0);
  await liveTeachingNavigation.click();
  await expect(page.locator('.live-teaching-page')).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(page.getByRole('link', { name: 'Bookings', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Classes Recordings', exact: true })).toHaveAttribute('href', '/teaching/classes/weekly-classes');
  await expect(page.getByRole('status')).toContainText('Live seats are not booked.');
  await expect(page.locator('.live-teaching-card h2')).toHaveText(['Weekly UCAT Preparation Classes', 'Intensive UCAT Preparation Classes']);
  await expect(page.getByRole('button', { name: 'Learn More' })).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'ENROL' })).toHaveCount(2);
  await expect(page.locator('.live-teaching-card button:enabled')).toHaveCount(4);
});

test("Dr. Ray's Workshop preserves the observed catalogue without booking or enrolment actions", async ({ page }) => {
  await page.goto('/teaching/workshop/bookings');
  await expect(page.getByRole('heading', { name: "Dr. Ray's Workshop", exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: "Dr. Ray's Workshop", exact: true })).toHaveClass(/active/);
  await expect(page.getByRole('link', { name: 'Bookings', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Workshop Resources', exact: true })).toHaveAttribute('href', '/teaching/workshop/resources');
  await expect(page.getByRole('status')).toContainText('Live seats are not booked.');
  await expect(page.locator('.live-teaching-card h2')).toHaveText(["Dr Ray's 2 Day UCAT Workshop"]);
  await expect(page.locator('.live-teaching-card button:enabled')).toHaveCount(2);
});

test('Live Teaching recordings and resources keep connected content explicitly unavailable', async ({ page }) => {
  for (const destination of [
    { route: '/teaching/classes/weekly-classes', title: 'Classes', tab: 'Classes Recordings', detail: 'Connected class recordings are unavailable' },
    { route: '/teaching/workshop/resources', title: "Dr. Ray's Workshop", tab: 'Workshop Resources', detail: 'Connected workshop resources are unavailable' },
  ]) {
    await page.goto(destination.route);
    await expect(page.getByRole('heading', { name: destination.title, exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: destination.tab, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.local-guide').getByRole('checkbox')).toHaveCount(3);
    await expect(page.locator('.local-guide a[download]')).toHaveCount(1);
    await expect(page.getByRole('status')).toContainText(destination.detail);
    await expect(page.getByRole('button', { name: /play|join|book|enrol/i })).toHaveCount(0);
  }
});

test('Live Teaching catalogues reflow without refresh at required widths', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/teaching/classes/bookings');
  const initialNavigationCount = await page.evaluate(() => performance.getEntriesByType('navigation').length);
  for (const viewport of [
    { width: 1440, height: 900, columns: 3 },
    { width: 1024, height: 768, columns: 3 },
    { width: 768, height: 700, columns: 2 },
    { width: 390, height: 844, columns: 1 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expect.poll(() => page.locator('.live-teaching-card').first().evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(viewport.columns);
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(initialNavigationCount);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
});

test('Interviews opens curriculum, events and the tutoring access panel without booking anything', async ({ page }) => {
  await page.goto('/interviews');
  await expect(page.getByRole('heading', { name: 'Interviews', exact: true })).toBeVisible();
  const home = page.locator('.interview-destination-grid');
  await expect(home.locator('h3')).toHaveText(['Interview Curriculum', 'Interview Practice Bank', 'Live Teaching', 'Interview Tutoring']);
  await expect(home.getByRole('link')).toHaveCount(4);
  await home.getByRole('link', { name: /Interview Curriculum/ }).click();
  await expect(page.locator('.teach-modules a')).toHaveCount(11);
  await expect(page.locator('.teach-modules a').nth(1)).toHaveAttribute('href', '/ucat/interviews/module/81');
  await page.goBack();
  await home.getByRole('link', { name: /Live Teaching/ }).click();
  await expect(page.locator('.teach-events a')).toHaveCount(6);
  await page.locator('.teach-events').getByRole('link', { name: 'Interview Tutoring' }).click();
  await expect(page.getByRole('heading', { name: 'One-on-One Tutoring' })).toBeVisible();
  await expect(page.locator('.teach-page a[href*="add-to-cart"]')).toHaveCount(0);
});

test('Interviews destination catalogue reflows without refresh at required widths', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/interviews');
  const initialNavigationCount = await page.evaluate(() => performance.getEntriesByType('navigation').length);
  for (const viewport of [
    { width: 1440, height: 900, columns: 2 },
    { width: 1024, height: 768, columns: 2 },
    { width: 768, height: 700, columns: 1 },
    { width: 390, height: 844, columns: 1 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expect.poll(() => page.locator('.interview-destination-grid').evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(viewport.columns);
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(initialNavigationCount);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
});

async function emptyAnalytics(page: Page) {
  await page.route('**/api/bootstrap', async route => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json()), attempts: [], unreadableAttempts: 0 } });
  });
}

test('Analytics Performance keeps filters accessible with no completed attempts', async ({ page }) => {
  await emptyAnalytics(page);
  await page.goto('/ucat/analytics/performance');
  await expect(page.getByRole('heading', { name: 'Performance', exact: true })).toBeVisible();
  await expect(page.locator('.analytics-page')).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(page.getByRole('button', { name: 'EXPORT RESULTS' })).toBeDisabled();
  await expect(page.getByRole('link', { name: 'ASK MAI', exact: true })).toHaveAttribute('href', '/ucat/chatbot?from=performance&section=Overall&days=365');
  for (const heading of ['Performance Over Time', 'Mock Performance', 'Performance by Question Type', 'Timing by Question Type']) {
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }
  const overallTab = page.getByRole('tab', { name: 'Overall', exact: true });
  const verbalReasoningTab = page.getByRole('tab', { name: 'VR', exact: true });
  await expect(overallTab).toHaveAttribute('aria-selected', 'true');
  await expect(overallTab).toHaveAttribute('tabindex', '0');
  await expect(verbalReasoningTab).toHaveAttribute('tabindex', '-1');
  await overallTab.focus();
  await page.keyboard.press('ArrowRight');
  await expect(verbalReasoningTab).toBeFocused();
  await expect(verbalReasoningTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'VR', exact: true })).toContainText('No VR results for the last year');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'SJ', exact: true })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(overallTab).toBeFocused();
  await page.getByRole('button', { name: '30 D' }).click();
  await expect(page.getByRole('button', { name: '30 D' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Overall', exact: true })).toContainText('No Overall results for the last 30 days');
  await expect(page.getByRole('tabpanel', { name: 'Overall', exact: true })).toHaveAttribute('aria-live', 'polite');
  await verbalReasoningTab.click();
  await expect(page.getByRole('tabpanel', { name: 'VR', exact: true })).toContainText('No VR results for the last 30 days');
  const fullMocksTab = page.getByRole('tab', { name: 'Full Mocks', exact: true });
  await fullMocksTab.focus();
  await page.keyboard.press('ArrowRight');
  const decisionMakingTab = page.getByRole('tab', { name: 'Decision Making', exact: true });
  await expect(page.getByRole('tab', { name: 'Verbal Reasoning', exact: true })).toBeFocused();
  await decisionMakingTab.click();
  await expect(decisionMakingTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Decision Making', exact: true })).toContainText('No completed results for Decision Making');
  await expect(page.locator('.analytics-summary-grid > div:not(.analytics-range) strong')).toHaveText([
    '0', '0', '—',
  ]);
  await page.getByRole('combobox', { name: 'Mock score' }).selectOption('marks');
  await page.getByRole('combobox', { name: 'Performance by Question Type range' }).selectOption('90');
  await page.locator('.performance-types').first().locator('summary').first().click();
  await expect(page.locator('.performance-types').first().locator('details[open]')).toContainText('No completed questions');
});

test('Analytics Performance reflows without refresh at required widths', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/analytics/performance');
  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 768, height: 700 },
    { width: 390, height: 844 },
    { width: 320, height: 720 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expect(page.getByRole('heading', { name: 'Performance', exact: true })).toBeVisible();
    const list = page.locator('.performance-types').first();
    await expect(list.locator('summary')).toHaveCount(4);
    expect(await list.locator('summary').evaluateAll(rows => rows.every(row =>
      row.getBoundingClientRect().left === rows[0].getBoundingClientRect().left && row.scrollWidth <= row.clientWidth + 1))).toBe(true);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
});

test('Analytics navigation switches Performance and Errors without a document reload', async ({ page }) => {
  await page.goto('/ucat/analytics/performance');
  const analyticsNavigation = page.getByRole('button', { name: 'Analytics' });
  await expect(analyticsNavigation).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('link', { name: 'Performance', exact: true })).toHaveClass(/active/);
  await analyticsNavigation.click();
  await expect(analyticsNavigation).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('link', { name: 'Performance', exact: true })).toHaveCount(0);
  await analyticsNavigation.click();
  await page.getByRole('link', { name: 'Errors', exact: true }).click();
  await expect(page).toHaveURL(/\/ucat\/analytics\/error-log$/);
  await expect(page.getByRole('heading', { name: 'Errors', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Errors', exact: true })).toHaveClass(/active/);
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1);
  await page.getByRole('link', { name: 'Performance', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Performance', exact: true })).toBeVisible();
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(1);
});

test('Analytics Errors uses section-specific reasons and persists custom reasons with no submitted questions', async ({ page }) => {
  await emptyAnalytics(page);
  await page.goto('/ucat/analytics/error-log');
  await expect(page.getByRole('heading', { name: 'Errors', exact: true })).toBeVisible();
  await expect(page.locator('.analytics-errors-page')).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(page.getByRole('combobox', { name: 'UCAT section' })).toHaveValue('Verbal Reasoning');
  await expect(page.getByRole('combobox', { name: 'Time period' })).toHaveValue('All Time');
  await expect(page.getByRole('group', { name: 'Error log filters' })).toBeVisible();
  await expect(page.locator('.error-statistics-table thead th')).toHaveText(['Reason', 'Questions', 'Frequency', 'Favourites', 'Actions']);
  await expect(page.locator('.error-statistics-table tbody tr')).toHaveCount(8);
  await expect(page.locator('.error-statistics-table tbody th')).toHaveText([
    "Didn't read fast enough",
    "Didn't understand vocabulary",
    'Fell for a wrong answer trap',
    'Made a logical reasoning error',
    'Misread the question stem',
    'Ran out of time',
    'Used prior knowledge',
    'Not specified',
  ]);
  await expect(page.locator('.error-statistics-table tbody td:nth-child(2)')).toHaveText(Array(8).fill('0'));
  await expect(page.getByRole('button', { name: 'Add Custom Reason' })).toBeEnabled();
  await expect(page.locator('.error-statistics-table tbody button')).toHaveCount(8);
  await expect(page.locator('.error-statistics-table tbody button:enabled')).toHaveCount(7);
  await page.locator('.error-statistics-table tbody button').first().click();
  await expect(page.getByRole('dialog')).toContainText('Read the question first');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Add Custom Reason' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Missed a double negative');
  await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click();
  await page.reload();
  await expect(page.locator('.error-statistics-table')).toContainText('Missed a double negative');
  await expect(page.getByRole('heading', { name: 'Errors per Question Type', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Errors Over Time', exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'No Error log data available' })).toBeVisible();

  await page.getByRole('combobox', { name: 'UCAT section' }).selectOption('Decision Making');
  await page.getByRole('combobox', { name: 'Time period' }).selectOption('Last 30 Days');
  await expect(page.locator('.error-statistics-table')).not.toContainText('Missed a double negative');
  await expect(page.locator('.error-statistics-table')).toContainText('Misinterpreted data');
  await expect(page.getByRole('status').filter({ hasText: 'No submitted Decision Making questions' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Error reason' }).selectOption('Ran out of time');
  await expect(page.getByRole('status').filter({ hasText: 'No errors recorded for “Ran out of time”' })).toBeVisible();
  await expect(page.getByRole('link', { name: /advice|review/i })).toHaveCount(0);
});

test('Analytics Errors reflows without refresh at required widths', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/analytics/error-log');
  const initialNavigationCount = await page.evaluate(() => performance.getEntriesByType('navigation').length);
  for (const viewport of [
    { width: 1440, height: 900, direction: 'row' },
    { width: 1024, height: 768, direction: 'row' },
    { width: 768, height: 700, direction: 'column' },
    { width: 390, height: 844, direction: 'column' },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expect(page.getByRole('heading', { name: 'Errors', exact: true })).toBeVisible();
    await expect.poll(() => page.locator('.error-log-heading').evaluate((element) => getComputedStyle(element).flexDirection)).toBe(viewport.direction);
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(initialNavigationCount);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
});

test('Calendar month pairs an empty personal calendar with local study resources', async ({ page }) => {
  await page.goto('/ucat/calendar');
  await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();
  await expect(page.locator('.calendar-page')).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(page.getByRole('button', { name: 'Previous month' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Next month' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'TODAY' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'MONTH', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'WEEK' })).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('group', { name: 'Calendar month navigation' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Calendar view' })).toBeVisible();
  await expect(page.locator('.calendar-grid tbody tr')).toHaveCount(6);
  await expect(page.locator('.calendar-grid tbody td')).toHaveCount(42);
  await expect(page.locator('.calendar-grid thead th')).toHaveText(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  await expect(page.getByRole('status').filter({ hasText: 'No personal events are loaded' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Resource type' })).toBeEnabled();
  await expect(page.getByRole('searchbox', { name: 'Search resources' })).toBeEnabled();
  await expect(page.getByRole('region', { name: 'Skills Trainers' }).getByRole('link')).toHaveCount(3);
  await expect(page.getByRole('button', { name: /create|add event/i })).toHaveCount(0);
});

test('Calendar filters local resources, expands trainer rows and opens an exercise without launching it', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/calendar');
  const panel = page.getByRole('region', { name: 'Resources', exact: true });
  const groups = panel.getByRole('region', { name: 'Skills Trainers', exact: true });
  const links = groups.getByRole('link');
  const more = groups.getByRole('button', { name: 'Load More Skills Trainers' });
  const type = panel.getByRole('combobox', { name: 'Resource type' });
  const search = panel.getByRole('searchbox', { name: 'Search resources' });
  await expect(type.locator('option')).toHaveText(['All Resource Types', 'Modules', 'QBank Attempts', 'Full Mocks',
    'Subtest Mocks', 'Official UCAT Practice Exams', 'Skills Trainers']);
  await expect(links).toHaveText(['Arithmetic Trainer', 'Graph Table Trainer', 'Inference Trainer']);
  await more.press('Enter');
  await expect(links).toHaveCount(6);
  await expect(links.nth(3)).toBeFocused();
  await more.click();
  await expect(links).toHaveCount(8);
  await expect(links.nth(6)).toBeFocused();
  await expect(more).toHaveCount(0);
  await type.selectOption('Official UCAT Practice Exams');
  const papers = panel.getByRole('link');
  await expect(papers).toHaveCount(4);
  for (const [i, paper] of ['A', 'B', 'C', 'D'].entries()) {
    await expect(papers.nth(i)).toHaveText('VUE Practice Test ' + paper);
    await expect(papers.nth(i)).toHaveAttribute('href', '/ucat/qbank/full-exam-mocks#vue-' + paper);
    await expect(papers.nth(i)).not.toHaveAttribute('target', '_blank');
  }
  await type.selectOption('Skills Trainers');
  await expect(links).toHaveCount(8);
  await search.fill('absent resource');
  await expect(panel.getByText('No matches')).toBeVisible();
  await search.press('Escape');
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();
  await search.fill('  INFE  ');
  await expect(links).toHaveText(['Inference Trainer']);
  await panel.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toBeFocused();
  await expect(links).toHaveCount(8);
  await type.selectOption('');
  await expect(links).toHaveCount(3);
  await search.fill('infe');
  await expect(links).toHaveCount(1);
  await links.press('Enter');
  await expect(page).toHaveURL('/ucat/skill-trainers/inference-trainer');
});

test('Calendar keeps phone resource search separate from week navigation and restores focus', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/ucat/calendar');
  const trigger = page.getByRole('button', { name: 'Resources', exact: true });
  const search = page.getByRole('searchbox', { name: 'Search resources' });
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(search).toBeHidden();
  await page.getByRole('button', { name: 'WEEK', exact: true }).click();
  await trigger.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  await search.fill('keypad');
  await expect(page.getByRole('link', { name: 'Numeric Keypad Trainer' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await search.press('Escape');
  await expect(search).toHaveValue('');
  await search.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(search).toBeHidden();
  await expect(page.getByRole('button', { name: 'WEEK', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await trigger.click();
  await search.fill('graph');
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(trigger).toBeHidden();
  await expect(search).toHaveValue('graph');
  await expect(page.getByRole('link', { name: 'Graph Table Trainer' })).toBeVisible();
});

test('Calendar month and view controls change only the isolated local shell', async ({ page }) => {
  await page.goto('/ucat/calendar');
  const monthHeading = page.locator('.calendar-month-navigation h2');
  const initialMonth = await monthHeading.textContent();

  await page.getByRole('button', { name: 'Previous month' }).click();
  await expect(monthHeading).not.toHaveText(initialMonth ?? '');
  await expect(page.getByRole('button', { name: 'TODAY' })).toBeEnabled();
  await expect(page.locator('.calendar-grid tbody td')).toHaveCount(42);

  await page.getByRole('button', { name: 'TODAY' }).click();
  await expect(monthHeading).toHaveText(initialMonth ?? '');
  await expect(page.getByRole('button', { name: 'TODAY' })).toBeDisabled();

  await page.getByRole('button', { name: 'WEEK', exact: true }).click();
  await expect(page.getByRole('button', { name: 'WEEK', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('group', { name: 'Calendar week navigation' })).toBeVisible();
  await expect(page.locator('.calendar-week-grid thead th[aria-label]')).toHaveCount(7);
  await expect(page.locator('.calendar-week-grid tbody tr')).toHaveCount(48);
  await expect(page.getByRole('status').filter({ hasText: 'No personal events are loaded' })).toBeVisible();
  await expect(page.locator('.calendar-grid')).toHaveCount(0);

  await page.getByRole('button', { name: 'MONTH', exact: true }).click();
  await expect(page.getByRole('button', { name: 'MONTH', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.calendar-grid tbody tr')).toHaveCount(6);
});

test('Calendar Week follows Sunday boundaries through New Year with keyboard navigation', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T10:00:00Z'));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/calendar');
  const title = page.locator('.calendar-month-navigation h2');
  const today = page.getByRole('button', { name: 'TODAY', exact: true });
  const week = page.getByRole('button', { name: 'WEEK', exact: true });
  const previous = page.getByRole('button', { name: 'Previous week' });
  const next = page.getByRole('button', { name: 'Next week' });
  const grid = page.locator('.calendar-week-grid');

  await expect(title).toHaveText('December 2026');
  await week.press('Enter');
  await expect(week).toBeFocused();
  await expect(week).toHaveAttribute('aria-pressed', 'true');
  await expect(today).toBeDisabled();
  await expect(today).toHaveAttribute('title', 'This week');
  await expect(title).toHaveText('Dec 27, 2026 – Jan 2, 2027');
  await expect(grid).toHaveAccessibleName('Dec 27, 2026 – Jan 2, 2027');
  await expect(grid.locator('thead th[aria-label]')).toHaveText(['Sun 27/12', 'Mon 28/12', 'Tue 29/12', 'Wed 30/12', 'Thu 31/12', 'Fri 1/1', 'Sat 2/1']);
  await expect(grid.locator('thead [aria-current="date"]')).toHaveCount(1);
  await expect(grid.locator('tbody th')).toHaveCount(48);
  await expect(grid.locator('tbody th').first()).toHaveText('12am');
  await expect(grid.locator('tbody th').nth(24)).toHaveText('12pm');
  await expect(grid.locator('tbody th').last()).toHaveAccessibleName('23:30');
  await expect(grid.locator('tbody td')).toHaveCount(336);
  expect(await grid.locator('tbody td').evaluateAll((nodes) => nodes.every((node) => node.childNodes.length === 0))).toBe(true);
  await expect(page.getByRole('combobox', { name: 'Resource type' })).toBeEnabled();
  await expect(page.getByRole('searchbox', { name: 'Search resources' })).toBeEnabled();

  await next.press('Space');
  await expect(next).toBeFocused();
  await expect(title).toHaveText('Jan 3 – 9, 2027');
  await expect(grid.locator('thead [aria-current="date"]')).toHaveCount(0);
  await expect(today).toBeEnabled();
  await previous.click();
  await expect(title).toHaveText('Dec 27, 2026 – Jan 2, 2027');
  await previous.click();
  await expect(title).toHaveText('Dec 20 – 26, 2026');
  await today.press('Enter');
  await expect(title).toHaveText('Dec 27, 2026 – Jan 2, 2027');
  await expect(today).toBeDisabled();
  await expect(week).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'MONTH', exact: true }).press('Space');
  await expect(title).toHaveText('December 2026');
  await expect(grid).toHaveCount(0);
});

test('Calendar desktop geometry and phone controls survive resize and reload', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-29T10:00:00Z'));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/calendar');
  const rect = (selector: string) => page.locator(selector).first().evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return [x, y, width, height].map(Math.round);
  });
  await expect.poll(() => rect('.calendar-page h1')).toEqual([312, 112, 912, 32]);
  await expect.poll(() => rect('.calendar-icon-button')).toEqual([312, 168, 66, 58]);
  await expect.poll(() => rect('.calendar-today')).toEqual([659, 171, 96, 52]);
  await expect.poll(() => rect('.calendar-grid thead th')).toEqual([313, 251, 95, 57]);
  await expect.poll(() => rect('.calendar-grid tbody td')).toEqual([313, 308, 95, 73]);
  await expect.poll(() => rect('.calendar-resources')).toEqual([1002, 168, 222, 596]);
  await expect.poll(() => rect('.calendar-resources-heading select')).toEqual([1027, 220, 197, 50]);
  await expect.poll(() => rect('.calendar-resource-search input')).toEqual([1027, 286, 197, 48]);
  await expect.poll(() => rect('.calendar-resource-results')).toEqual([1027, 334, 197, 430]);
  const week = page.getByRole('button', { name: 'WEEK', exact: true });
  await week.hover();
  await expect(week).toHaveCSS('background-color', 'rgb(242, 71, 58)');
  await week.click();
  await expect.poll(() => rect('.calendar-week-grid thead th')).toEqual([313, 291, 51, 81]);
  await expect.poll(() => rect('.calendar-week-grid tbody th')).toEqual([313, 372, 51, 64]);
  await page.getByRole('button', { name: 'Next week' }).click();

  for (const width of [1024, 769, 768, 390, 320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(width);
    await expect(page.locator('.calendar-month-navigation h2')).toHaveText('Jan 3 – 9, 2027');
    await expect(week).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.locator('.calendar-month-navigation button').evaluateAll((buttons) => buttons.every((button) => {
      const { left, right } = button.getBoundingClientRect();
      return left >= 0 && right <= document.documentElement.clientWidth;
    }))).toBe(true);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
  const scroll = page.getByRole('region', { name: 'Calendar week dates' });
  await scroll.press('ArrowRight');
  await expect.poll(() => scroll.evaluate((node) => node.scrollLeft)).toBeGreaterThan(0);
  // Keyboard focus does not scroll the document equally on every platform.
  await page.evaluate(() => window.scrollTo(0, window.innerHeight));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.reload();
  await expect.poll(() => rect('.calendar-page h1')).toEqual([40, 96, 310, 32]);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect.poll(() => rect('.calendar-icon-button')).toEqual([40, 152, 50, 50]);
  await expect.poll(() => rect('.calendar-grid tbody td')).toEqual([41, 292, 44, 84]);
  await expect(page.locator('.calendar-month-navigation h2')).toHaveText('December 2026');
  await expect(page.getByRole('button', { name: 'TODAY' })).toBeDisabled();
});

test('sidebar boundary pages remain usable after mobile resize without a refresh', async ({ page }) => {
  await page.goto('/ucat/calendar');
  for (const width of [1440, 1024, 768, 390]) {
    await page.setViewportSize({ width, height: 760 });
    await expect(page.getByRole('heading', { name: 'Calendar', exact: true })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }

  const previousMonth = page.getByRole('button', { name: 'Previous month' });
  await previousMonth.focus();
  await expect(previousMonth).toBeFocused();
});

test('Learn keeps Module 1 aligned with its icon and its links inside each card on resize', async ({ page }) => {
  await page.goto('/ucat/learn');
  const moduleOne = page.locator('.learn-card').nth(1);
  for (const [width, x, y, cardWidth] of [
    [1280, 624, 164, 288], [1100, 564, 164, 228], [1024, 539, 164, 203],
    [769, 521, 160, 197], [640, 328, 144, 276], [390, 36, 294, 318],
  ]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(moduleOne).toHaveCSS('padding', '24px');
    await expect.poll(() => moduleOne.evaluate(card => {
      const box = card.getBoundingClientRect();
      const label = card.querySelector('.sidebar-catalogue-eyebrow')!.getBoundingClientRect();
      return [box.x, box.y, box.width, box.height, label.x, label.y].map(Math.round);
    })).toEqual([x, y, cardWidth, 186, x + 105, y + 29]);
    expect(await page.locator('.learn-card').evaluateAll(cards => cards.every(card => {
      const bounds = card.getBoundingClientRect();
      return Array.from(card.querySelectorAll('a, .sidebar-catalogue-duration, .module-source')).every(item => {
        const rect = item.getBoundingClientRect();
        return rect.left >= bounds.left && rect.right <= bounds.right && rect.bottom <= bounds.bottom;
      });
    }))).toBe(true);
  }
});

test('Skill Trainers preserves mobile title wrapping, description heights and keyboard navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/skill-trainers');
  const titles = page.locator('.skill-trainer-card h2');
  await expect(titles.first()).toHaveCSS('font-weight', '600');
  await expect.poll(() => titles.evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect();
    return [box.x, box.y, box.width, box.height].map(Math.round);
  }))).toEqual([201, 483, 761, 1019, 1277, 1511, 1769, 2027].map((y, i) =>
    [153, y, 172, i === 1 || i === 7 ? 40 : 20]));
  const details = page.locator('.skill-trainer-card p');
  for (const width of [393, 389, 375, 360, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(titles.nth(2)).toHaveCSS('height', width === 320 ? '60px' : width < 389 ? '40px' : '20px');
    if (width === 389) await expect(details.first()).toHaveCSS('height', '120px');
    if (width === 320) {
      await expect(details.nth(4)).toHaveCSS('height', '120px');
      await expect(details.nth(6)).toHaveCSS('height', '144px');
    }
  }
  await page.locator('.skill-trainer-card').first().focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('.skill-trainer-card').nth(1)).toBeFocused();
});

test('trainer names and descriptions wrap with their columns without clipping progress', async ({ page }) => {
  await page.goto('/ucat/skill-trainers');
  const cards = page.locator('.skill-trainer-card');
  await expect(cards).toHaveCount(8);
  const keyword = cards.nth(1).getByRole('heading');
  const arithmetic = cards.nth(5).locator('p');
  const graph = cards.nth(6);
  for (const [width, keywordLines, graphLines] of [[375, 2, 2], [390, 2, 1], [414, 2, 1], [430, 1, 1]]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(keyword).toHaveCSS('height', keywordLines * 20 + 'px');
    await expect(graph.getByRole('heading')).toHaveCSS('height', graphLines * 20 + 'px');
  }
  for (const [width, arithmeticLines, graphLines] of [
    [768, 2, 1], [960, 5, 4], [1023, 4, 3], [1024, 4, 3], [1100, 4, 3], [1280, 2, 2],
  ]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(arithmetic).toHaveCSS('height', arithmeticLines * 24 + 'px');
    await expect(graph.locator('p')).toHaveCSS('height', graphLines * 24 + 'px');
  }
  for (const width of [320, 769, 805, 806, 865]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await cards.evaluateAll(nodes => nodes.every(card => {
      const bounds = card.getBoundingClientRect();
      return Array.from(card.querySelectorAll('h2, p, .skill-level-boundary')).every(item => {
        const box = item.getBoundingClientRect();
        return box.left >= bounds.left && box.left + item.scrollWidth <= bounds.right && box.bottom <= bounds.bottom;
      });
    }))).toBe(true);
  }
});

test('observed Learn and Skill Trainer catalogues reflow without refresh at required widths', async ({ page }) => {
  for (const catalogue of [
    { route: '/ucat/learn', title: 'Learn', grid: '.learn-grid', desktopColumns: 3, tabletColumns: 2 },
    { route: '/ucat/skill-trainers', title: 'Skill Trainers', grid: '.skill-trainers-grid', desktopColumns: 2, tabletColumns: 1 },
  ]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(catalogue.route);
    for (const viewport of [
      { width: 1440, height: 900, columns: catalogue.desktopColumns },
      { width: 1024, height: 768, columns: catalogue.desktopColumns },
      { width: 1023, height: 768, columns: 2 },
      { width: 769, height: 700, columns: 2 },
      { width: 768, height: 700, columns: catalogue.tabletColumns },
      { width: 640, height: 700, columns: catalogue.tabletColumns },
      { width: 639, height: 700, columns: 1 },
      { width: 390, height: 844, columns: 1 },
      { width: 320, height: 640, columns: 1 },
    ]) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
      await expect(page.getByRole('heading', { name: catalogue.title, exact: true })).toBeVisible();
      await expect.poll(() => page.locator(catalogue.grid).evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(viewport.columns);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(1);
    }
  }
});

test('mobile navigation matches the measured Subtest drawer and dismisses outside without following a link', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/subtest-mocks/4');
  const toggle = page.getByRole('button', { name: 'Open QBank navigation' });
  const brand = page.locator('.topbar-brand .brand-mark');
  await expect.poll(() => toggle.locator('svg').boundingBox()).toMatchObject({ x: 17, width: 16, height: 16 });
  await expect.poll(() => brand.boundingBox()).toMatchObject({ x: 45, width: 26, height: 24 });
  await expect(brand).toHaveCSS('opacity', '1');
  await toggle.click();

  const drawer = page.getByRole('navigation', { name: 'Mobile QBank navigation' });
  const backdrop = page.locator('.mobile-menu-backdrop');
  await expect.poll(() => drawer.boundingBox()).toMatchObject({ x: 0, y: 56, width: 256 });
  await expect(backdrop).toHaveCSS('position', 'fixed');
  await expect(backdrop).toHaveCSS('background-color', 'rgba(32, 32, 32, 0.4)');
  const qbank = drawer.getByRole('button', { name: 'QBank', exact: true });
  const analytics = drawer.getByRole('button', { name: 'Analytics', exact: true });
  await expect(qbank).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => qbank.boundingBox()).toMatchObject({ y: 346, height: 48 });
  const destinations = ['Practice', 'Subtest Mocks', 'Full Mocks', 'History'];
  for (const [index, name] of destinations.entries()) {
    const row = drawer.getByRole('link', { name, exact: true });
    await expect.poll(() => row.boundingBox()).toMatchObject({ y: 394 + 48 * index, height: 48 });
    await expect(row).toBeInViewport({ ratio: 1 });
  }
  await expect(drawer.getByRole('link', { name: 'Subtest Mocks' })).toHaveAttribute('aria-current', 'page');
  await expect.poll(() => analytics.boundingBox()).toMatchObject({ y: 586, height: 48 });
  await qbank.click();
  await expect(qbank).toHaveAttribute('aria-expanded', 'false');
  for (const name of destinations) await expect(drawer.getByRole('link', { name, exact: true })).toBeHidden();
  await expect.poll(() => analytics.boundingBox()).toMatchObject({ y: 394, height: 48 });
  await qbank.press('Enter');
  await expect(qbank).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(() => analytics.boundingBox()).toMatchObject({ y: 586, height: 48 });

  await expect.poll(() => backdrop.evaluate(element => element === document.elementFromPoint(310, 184))).toBe(true);
  await page.mouse.click(310, 184);
  await expect(drawer).toHaveCount(0);
  await expect(backdrop).toBeHidden();
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
  await expect(page).toHaveURL('/ucat/qbank/subtest-mocks/4');
});

test('mobile navigation scrolls independently and keeps the last destination reachable on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  const drawer = page.getByRole('navigation', { name: 'Mobile QBank navigation' });
  const last = drawer.getByRole('link', { name: 'Community', exact: true });
  await expect(drawer).toHaveCSS('overflow-y', 'auto');
  await expect.poll(() => drawer.evaluate(e => e.scrollHeight > e.clientHeight)).toBe(true);
  await expect.poll(() => drawer.evaluate(e => e.scrollWidth - e.clientWidth)).toBe(0);
  await expect(last).not.toBeInViewport();
  const initialPageY = await page.evaluate(() => window.scrollY);
  await drawer.hover();
  await page.mouse.wheel(0, 900);
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect.poll(() => drawer.evaluate(e => e.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(initialPageY);
  await last.click();
  await expect(page).toHaveURL('/community');
  await expect(drawer).toHaveCount(0);
  await expect(page.locator('.mobile-menu-backdrop')).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
  await expect(page.getByRole('heading', { name: 'Community', exact: true })).toBeVisible();
});

test('mobile navigation exposes observed non-QBank destinations without reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/learn');
  const navigationCount = await page.evaluate(() => performance.getEntriesByType('navigation').length);
  const initialTimeOrigin = await page.evaluate(() => performance.timeOrigin);

  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  const mobile = page.getByRole('navigation', { name: 'Mobile QBank navigation' });
  for (const label of ['Home', 'Calendar', 'Chat with Mai', 'Learn', 'Practice', 'Skill Trainers', 'Community']) {
    await expect(mobile.getByRole('link', { name: label, exact: true })).toBeVisible();
  }
  const openGroup = async (name: string) => {
    const button = mobile.getByRole('button', { name, exact: true });
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await button.click();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
  };
  await openGroup('Analytics');
  await expect(mobile.getByRole('link', { name: 'Performance', exact: true })).toHaveAttribute('href', '/ucat/analytics/performance');
  await mobile.getByRole('link', { name: 'Errors', exact: true }).click();
  await expect(mobile).toHaveCount(0);
  await expect(page).toHaveURL('/ucat/analytics/error-log');
  await expect(page.getByRole('heading', { name: 'Errors', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await openGroup('Live Teaching');
  await expect(mobile.getByRole('link', { name: 'Classes', exact: true })).toHaveAttribute('href', '/teaching/classes/bookings');
  await mobile.getByRole('link', { name: "Dr. Ray's Workshop", exact: true }).click();
  await expect(mobile).toHaveCount(0);
  await expect(page).toHaveURL('/teaching/workshop/bookings');
  await expect(page.getByRole('heading', { name: "Dr. Ray's Workshop", exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await openGroup('Interviews');
  const interviews = mobile.locator('a[href="/interviews"]');
  await expect(interviews).toHaveAccessibleName('Home');
  await interviews.click();
  await expect(mobile).toHaveCount(0);
  await expect(page).toHaveURL('/interviews');
  await expect(page.getByRole('heading', { name: 'Interviews', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('.interviews-nav-group > button.nav-static')).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await openGroup('Analytics');
  await mobile.getByRole('link', { name: 'Performance', exact: true }).click();
  await expect(mobile).toHaveCount(0);
  await expect(page).toHaveURL('/ucat/analytics/performance');
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('button', { name: 'Analytics', exact: true })).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(navigationCount);
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(initialTimeOrigin);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
});

test('mobile navigation exposes state and restores keyboard focus on Escape', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/practice/subtest');

  const toggle = page.getByRole('button', { name: 'Open QBank navigation' });
  await expect(toggle).toHaveAttribute('aria-controls', 'mobile-qbank-navigation');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.focus();
  await page.keyboard.press('Enter');

  const closeToggle = page.getByRole('button', { name: 'Close QBank navigation' });
  await expect(closeToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('navigation', { name: 'Mobile QBank navigation' })).toHaveAttribute('id', 'mobile-qbank-navigation');
  await expect(page.getByRole('link', { name: 'Home', exact: true })).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation', { name: 'Mobile QBank navigation' })).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');

  await toggle.click();
  await page.getByRole('navigation', { name: 'Mobile QBank navigation' }).getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('navigation', { name: 'Mobile QBank navigation' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden');
  await page.goBack();
  await expect(page).toHaveURL(/\/ucat\/qbank\/practice\/subtest$/);
  await expect(page.getByRole('navigation', { name: 'Mobile QBank navigation' })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
});

test('Learn and Skill Trainers transition through the client router without document reloads', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/learn');
  const initialNavigationCount = await page.evaluate(() => performance.getEntriesByType('navigation').length);
  const initialTimeOrigin = await page.evaluate(() => performance.timeOrigin);
  const visit = async (width: number, destination: 'Learn' | 'Skill Trainers') => {
    if (width <= 768) {
      await page.getByRole('button', { name: 'Open QBank navigation' }).click();
    }
    const menu = width <= 768
      ? page.getByRole('navigation', { name: 'Mobile QBank navigation' })
      : page.getByRole('complementary', { name: 'Desktop navigation' });
    await menu.getByRole('link', { name: destination, exact: true }).click();
    if (width <= 768) await expect(menu).toHaveCount(0);
  };

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 768, height: 700 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await visit(viewport.width, 'Skill Trainers');
    await expect(page).toHaveURL(/\/ucat\/skill-trainers$/);
    await expect(page.getByRole('heading', { name: 'Skill Trainers', exact: true })).toBeVisible();
    await visit(viewport.width, 'Learn');
    await expect(page).toHaveURL(/\/ucat\/learn$/);
    await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(initialNavigationCount);
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(initialTimeOrigin);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
});
