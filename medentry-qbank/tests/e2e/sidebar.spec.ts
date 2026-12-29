import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function expectStaticCatalogue(page: Page, selector: string, articleCount: number) {
  const catalogue = page.locator(selector);
  await expect(catalogue.getByRole('article')).toHaveCount(articleCount);
  await expect(catalogue.locator('a, button, [role="button"], [tabindex]')).toHaveCount(0);

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let index = 0; index < 24; index += 1) {
    await page.keyboard.press('Tab');
    expect(await catalogue.evaluate((element) => element.contains(document.activeElement))).toBe(false);
  }
}

const boundaryDestinations = [
  ['/', 'Home'],
  ['/ucat/chatbot', 'Chat with Mai'],
] as const;

test('evidenced sidebar routes preserve the shell and expose an honest local boundary', async ({ page }) => {
  for (const [route, title] of boundaryDestinations) {
    await page.goto(route);
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(page.locator('.sidebar-destination-page')).toHaveAttribute('data-reference-status', 'unverified');
    await expect(page.getByRole('status')).toContainText('not enabled in this local evaluation');
    await expect(page.getByRole('link', { name: 'OPEN PRACTICE' })).toHaveAttribute('href', /\/ucat\/qbank\/practice\/subtest$/);
    await expect(page.getByRole('link', { name: title, exact: true })).toHaveClass(/active/);
    await expect(page.getByLabel('Collapse sidebar')).toBeVisible();
  }
});

test('Community preserves the observed shell without copying or enabling connected content', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/community');

  const community = page.locator('.community-page');
  await expect(page.getByRole('heading', { name: 'Community', exact: true })).toBeVisible();
  await expect(community).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(page.locator('#community-access-boundary')).toContainText('posts, profiles, counts, media and interactions are unavailable');
  await expect(page.locator('.community-discussion')).toHaveCount(4);
  await expect(page.locator('.community-discussion h2')).toHaveText([
    'Discussion unavailable · 1',
    'Discussion unavailable · 2',
    'Discussion unavailable · 3',
    'Discussion unavailable · 4',
  ]);
  await expect(page.locator('.community-discussion-copy > p')).toHaveText(Array(4).fill('Connected discussion content is not copied into this local evaluation.'));
  await expect(page.getByRole('heading', { name: 'Meme of the Month', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Weekly Question', exact: true })).toBeVisible();
  await expect(page.getByLabel(/unavailable locally$/)).toHaveCount(5);

  // Reference actions remain visible structural labels, not dead or externally
  // connected controls. No post, profile, social or media destination can open.
  await expect(community.locator('a, button, input, textarea, select, [role="button"]')).toHaveCount(0);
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

test('Community reflows without refresh while remaining non-interactive', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/community');
  const navigationCount = await page.evaluate(() => performance.getEntriesByType('navigation').length);

  for (const viewport of [
    { width: 1280, height: 720, columns: 2 },
    { width: 1024, height: 768, columns: 2 },
    { width: 768, height: 700, columns: 2 },
    { width: 600, height: 760, columns: 1 },
    { width: 390, height: 844, columns: 1 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expect(page.getByRole('heading', { name: 'Community', exact: true })).toBeVisible();
    await expect.poll(() => page.locator('.community-layout').evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(viewport.columns);
    await expect(page.locator('.community-create-boundary')).toBeVisible();
    await expect(page.locator('.community-discussion').first()).toBeVisible();
    await expect(page.locator('.community-page').locator('a, button, input, textarea, select, [role="button"]')).toHaveCount(0);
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

  for (const name of [
    'Help unavailable in this local evaluation',
    'Saved items unavailable in this local evaluation',
    'Notifications unavailable in this local evaluation',
    'Account menu unavailable in this local evaluation',
  ]) {
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
  }

  await expect(page.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('href', '/');
  await expect(page.getByRole('link', { name: 'Calendar', exact: true })).toHaveAttribute('href', '/ucat/calendar');
  await expect(page.getByRole('button', { name: 'Analytics', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('link', { name: 'Community', exact: true })).toHaveAttribute('href', '/community');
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
  await expect.poll(() => page.locator('.shell-workspace').evaluate((element) => Math.round(element.getBoundingClientRect().x))).toBe(64);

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
  await expect.poll(async () => Math.round((await sidebar.boundingBox())?.width ?? -1)).toBe(64);
  await expect.poll(async () => {
    const box = await workspace.boundingBox();
    return { x: Math.round(box?.x ?? -1), width: Math.round(box?.width ?? -1) };
  }).toEqual({ x: 64, width: 1376 });
  await expect(page.locator('.qbank-heading [data-shell-icon="qbank"]')).toBeVisible();
  await expect(page.locator('.qbank-links')).toBeHidden();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);

  await page.setViewportSize({ width: 768, height: 700 });
  await expect(sidebar).toBeHidden();
  await expect(expand).toBeHidden();
  await expect(page.getByRole('button', { name: 'Open QBank navigation' })).toBeVisible();
  await expect(page.locator('.topbar-brand .brand-mark')).toBeHidden();
  await expect.poll(() => page.locator('.topbar-brand').evaluate((element) => getComputedStyle(element, '::after').content)).toBe('"ME"');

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

test('Learn reproduces the observed catalogue without exposing connected lessons or progress', async ({ page }) => {
  await page.goto('/ucat/learn');
  await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
  await expect(page.locator('.learn-page')).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(page.getByRole('status')).toContainText('Lesson content and account progress are unavailable');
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
  await expect(introduction).toHaveAccessibleDescription('Lesson content and account progress are unavailable in this isolated evaluation.');
  await expectStaticCatalogue(page, '.learn-grid', 8);
  await expect(page.getByRole('link', { name: 'Learn', exact: true })).toHaveClass(/active/);
});

test('Skill Trainers reproduces the observed catalogue without launching a trainer', async ({ page }) => {
  await page.goto('/ucat/skill-trainers');
  await expect(page.getByRole('heading', { name: 'Skill Trainers', exact: true })).toBeVisible();
  await expect(page.locator('.skill-trainers-page')).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(page.getByRole('status')).toContainText('Trainer sessions and account levels are unavailable');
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
  const inferenceTrainer = page.getByRole('article', { name: 'Inference Trainer', exact: true });
  await expect(inferenceTrainer).toBeVisible();
  await expect(inferenceTrainer).toHaveAccessibleDescription('Trainer sessions and account levels are unavailable in this isolated evaluation.');
  await expectStaticCatalogue(page, '.skill-trainers-grid', 8);
  await expect(page.getByRole('link', { name: 'Skill Trainers', exact: true })).toHaveClass(/active/);
});

test('Live Teaching Classes preserves the observed catalogue without booking or enrolment actions', async ({ page }) => {
  await page.goto('/teaching/classes/bookings');
  await expect(page.getByRole('heading', { name: 'Classes', exact: true })).toBeVisible();
  const liveTeachingNavigation = page.getByRole('button', { name: 'Live Teaching' });
  await expect(liveTeachingNavigation).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('link', { name: 'Classes', exact: true })).toHaveClass(/active/);
  await expect(page.getByRole('button', { name: 'Simulated Exam unavailable until inspected' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'UCAT Tutoring unavailable until inspected' })).toBeDisabled();
  await liveTeachingNavigation.click();
  await expect(liveTeachingNavigation).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('link', { name: 'Classes', exact: true })).toHaveCount(0);
  await liveTeachingNavigation.click();
  await expect(page.locator('.live-teaching-page')).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(page.getByRole('link', { name: 'Bookings', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Classes Recordings', exact: true })).toHaveAttribute('href', '/teaching/classes/weekly-classes');
  await expect(page.getByRole('status')).toContainText('Current bookings are unavailable locally');
  await expect(page.locator('.live-teaching-card h2')).toHaveText(['Weekly UCAT Preparation Classes', 'Intensive UCAT Preparation Classes']);
  await expect(page.getByRole('button', { name: 'Learn More' })).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'ENROL' })).toHaveCount(2);
  await expect(page.locator('.live-teaching-card button:enabled')).toHaveCount(0);
});

test("Dr. Ray's Workshop preserves the observed catalogue without booking or enrolment actions", async ({ page }) => {
  await page.goto('/teaching/workshop/bookings');
  await expect(page.getByRole('heading', { name: "Dr. Ray's Workshop", exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: "Dr. Ray's Workshop", exact: true })).toHaveClass(/active/);
  await expect(page.getByRole('link', { name: 'Bookings', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Workshop Resources', exact: true })).toHaveAttribute('href', '/teaching/workshop/resources');
  await expect(page.getByRole('status')).toContainText('Current bookings are unavailable locally');
  await expect(page.locator('.live-teaching-card h2')).toHaveText(["Dr Ray's 2 Day UCAT Workshop"]);
  await expect(page.locator('.live-teaching-card button:enabled')).toHaveCount(0);
});

test('Live Teaching recordings and resources keep connected content explicitly unavailable', async ({ page }) => {
  for (const destination of [
    { route: '/teaching/classes/weekly-classes', title: 'Classes', tab: 'Classes Recordings', detail: 'Connected class recordings are unavailable' },
    { route: '/teaching/workshop/resources', title: "Dr. Ray's Workshop", tab: 'Workshop Resources', detail: 'Connected workshop resources are unavailable' },
  ]) {
    await page.goto(destination.route);
    await expect(page.getByRole('heading', { name: destination.title, exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: destination.tab, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { name: 'This area is unavailable', exact: true })).toBeVisible();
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

test('Interviews preserves only the observed destination catalogue and honest access boundary', async ({ page }) => {
  await page.goto('/interviews');
  await expect(page.getByRole('heading', { name: 'Interviews', exact: true })).toBeVisible();
  await expect(page.locator('.interviews-page')).toHaveAttribute('data-reference-status', 'shell-observed');
  await expect(page.getByRole('status')).toContainText('Interview content is unavailable locally');
  await expect(page.locator('.interview-destination-card h3')).toHaveText(['Home', 'Curriculum', 'Interview Practice Bank', 'Live Teaching', 'Interview Tutoring']);
  await expect(page.locator('.interview-destination-card')).toHaveCount(5);
  const homeDestination = page.getByRole('article', { name: 'Home', exact: true });
  await expect(homeDestination).toBeVisible();
  await expect(homeDestination).toHaveAccessibleDescription(/Interview content is unavailable locally/);
  await expectStaticCatalogue(page, '.interview-destination-grid', 5);
  await expect(page.locator('.interviews-page a, .interviews-page button, .interviews-page [role="button"]')).toHaveCount(0);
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

test('Analytics Performance preserves observed controls while keeping personal data unavailable', async ({ page }) => {
  await page.goto('/ucat/analytics/performance');
  await expect(page.getByRole('heading', { name: 'Performance', exact: true })).toBeVisible();
  await expect(page.locator('.analytics-page')).toHaveAttribute('data-reference-status', 'functional-partial');
  await expect(page.getByRole('button', { name: 'EXPORT RESULTS' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'ASK MAI' })).toBeDisabled();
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
  await expect(page.getByRole('tabpanel', { name: 'VR', exact: true })).toContainText('VR performance history for the last year is not loaded');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'SJ', exact: true })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(overallTab).toBeFocused();
  await page.getByRole('button', { name: '30 D' }).click();
  await expect(page.getByRole('button', { name: '30 D' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Overall', exact: true })).toContainText('Overall performance history for the last 30 days is not loaded');
  await expect(page.getByRole('tabpanel', { name: 'Overall', exact: true })).toHaveAttribute('aria-live', 'polite');
  await verbalReasoningTab.click();
  await expect(page.getByRole('tabpanel', { name: 'VR', exact: true })).toContainText('VR performance history for the last 30 days is not loaded');
  const fullMocksTab = page.getByRole('tab', { name: 'Full Mocks', exact: true });
  await fullMocksTab.focus();
  await page.keyboard.press('ArrowRight');
  const decisionMakingTab = page.getByRole('tab', { name: 'Decision Making', exact: true });
  await expect(page.getByRole('tab', { name: 'Verbal Reasoning', exact: true })).toBeFocused();
  await decisionMakingTab.click();
  await expect(decisionMakingTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: 'Decision Making', exact: true })).toContainText('Analytics data is unavailable');
  await expect(page.locator('.analytics-summary-grid > div:not(.analytics-range) strong')).toHaveText([
    'Unavailable locally',
    'Unavailable locally',
    'Unavailable locally',
  ]);
});

test('Analytics Performance reflows without refresh at required widths', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/ucat/analytics/performance');
  for (const viewport of [
    { width: 1440, height: 900, columns: 4 },
    { width: 1024, height: 768, columns: 2 },
    { width: 768, height: 700, columns: 2 },
    { width: 390, height: 844, columns: 1 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expect(page.getByRole('heading', { name: 'Performance', exact: true })).toBeVisible();
    await expect.poll(() => page.locator('.analytics-type-grid').first().evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(viewport.columns);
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

test('Analytics Errors preserves the observed catalogue while keeping account data unavailable', async ({ page }) => {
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
  await expect(page.locator('.error-statistics-table tbody td:nth-child(2)')).toHaveText(Array(8).fill('Unavailable locally'));
  await expect(page.getByRole('button', { name: 'Add Custom Reason' })).toBeDisabled();
  await expect(page.locator('.error-statistics-table tbody button')).toHaveCount(8);
  await expect(page.locator('.error-statistics-table tbody button:enabled')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Errors per Question Type', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Errors Over Time', exact: true })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'No Error log data available' })).toBeVisible();

  await page.getByRole('combobox', { name: 'UCAT section' }).selectOption('Decision Making');
  await page.getByRole('combobox', { name: 'Time period' }).selectOption('Last 30 Days');
  await expect(page.getByRole('status').filter({ hasText: 'Decision Making error rates for last 30 days are unavailable' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Error reason' }).selectOption('Ran out of time');
  await expect(page.getByRole('status').filter({ hasText: 'Ran out of time history is unavailable locally' })).toBeVisible();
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

test('Calendar exposes the evidenced month shell without personal events or resources', async ({ page }) => {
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
  await expect(page.getByRole('combobox', { name: 'Resource type' })).toBeDisabled();
  await expect(page.getByRole('searchbox', { name: 'Search resources' })).toBeDisabled();
  await expect(page.getByText('Resource data is unavailable')).toBeVisible();
  await expect(page.getByRole('button', { name: /create|add event/i })).toHaveCount(0);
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

  await page.getByRole('button', { name: 'WEEK' }).click();
  await expect(page.getByRole('button', { name: 'WEEK' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('status').filter({ hasText: 'Week view is not yet verified' })).toBeVisible();
  await expect(page.locator('.calendar-grid')).toHaveCount(0);

  await page.getByRole('button', { name: 'MONTH', exact: true }).click();
  await expect(page.getByRole('button', { name: 'MONTH', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.calendar-grid tbody tr')).toHaveCount(6);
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

test('observed Learn and Skill Trainer catalogues reflow without refresh at required widths', async ({ page }) => {
  for (const catalogue of [
    { route: '/ucat/learn', title: 'Learn', grid: '.learn-grid', desktopColumns: 3 },
    { route: '/ucat/skill-trainers', title: 'Skill Trainers', grid: '.skill-trainers-grid', desktopColumns: 2 },
  ]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(catalogue.route);
    for (const viewport of [
      { width: 1440, height: 900, columns: catalogue.desktopColumns },
      { width: 1024, height: 768, columns: 1 },
      { width: 768, height: 700, columns: 1 },
      { width: 390, height: 844, columns: 1 },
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

test('mobile navigation exposes observed non-QBank destinations without reload', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/learn');
  const navigationCount = await page.evaluate(() => performance.getEntriesByType('navigation').length);

  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  const mobile = page.getByRole('navigation', { name: 'Mobile QBank navigation' });
  for (const label of ['Home', 'Calendar', 'Chat with Mai', 'Live Teaching · Classes', 'Live Teaching · Workshop', 'Learn', 'Practice', 'Analytics · Performance', 'Analytics · Errors', 'Skill Trainers', 'Interviews · Free Trial', 'Community']) {
    await expect(mobile.getByRole('link', { name: label, exact: true })).toBeVisible();
  }
  await mobile.getByRole('link', { name: 'Analytics · Errors', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Errors', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await page.getByRole('navigation', { name: 'Mobile QBank navigation' }).getByRole('link', { name: 'Live Teaching · Workshop', exact: true }).click();
  await expect(page.getByRole('heading', { name: "Dr. Ray's Workshop", exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await page.getByRole('navigation', { name: 'Mobile QBank navigation' }).getByRole('link', { name: 'Interviews · Free Trial', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Interviews', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('.interviews-nav-group > button.nav-static')).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('link', { name: 'Practice', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  await page.getByRole('navigation', { name: 'Mobile QBank navigation' }).getByRole('link', { name: 'Analytics · Performance', exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.getByRole('button', { name: 'Analytics', exact: true })).toHaveAttribute('aria-expanded', 'true');
  expect(await page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(navigationCount);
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

  for (const viewport of [
    { width: 1440, height: 900 },
    { width: 1024, height: 768 },
    { width: 768, height: 700 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await page.evaluate(() => document.querySelector<HTMLAnchorElement>('a[href="/ucat/skill-trainers"]')?.click());
    await expect(page).toHaveURL(/\/ucat\/skill-trainers$/);
    await expect(page.getByRole('heading', { name: 'Skill Trainers', exact: true })).toBeVisible();
    await page.evaluate(() => document.querySelector<HTMLAnchorElement>('a[href="/ucat/learn"]')?.click());
    await expect(page).toHaveURL(/\/ucat\/learn$/);
    await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
    await expect.poll(() => page.evaluate(() => performance.getEntriesByType('navigation').length)).toBe(initialNavigationCount);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  }
});
