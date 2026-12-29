import { expect, test, type APIRequestContext, type Locator, type Page, type Route } from '@playwright/test';

const apiRoot = 'http://127.0.0.1:4173/api';

test.describe.configure({ mode: 'serial' });

test.beforeEach(async ({ request }) => {
  const response = await request.post(`${apiRoot}/test/reset`);
  expect(response.ok()).toBeTruthy();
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
  await expect(page.locator('.catalog-attempt')).toHaveCount(10);
  await expectAllDisabled(page.locator('.catalog-attempt'));
  await expect(page.locator('.catalog-attempt').first()).toHaveText('UNAVAILABLE');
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
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('.mock-row')).toHaveCount(1);
  await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
  await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.mock-row.official')).toHaveCount(26);
  await page.getByRole('link', { name: 'Subtest Mocks', exact: true }).click();
  await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.mock-section-rail button').first()).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Continue', exact: true }).click();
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
  await expect(page.locator('.vue-row button:enabled')).toHaveCount(4);

  const instructionsTrigger = page.getByRole('button', { name: 'How to use mocks' });
  await instructionsTrigger.click();
  const guide = page.getByRole('dialog', { name: 'How to use mocks' });
  const instructionsClose = guide.getByRole('button', { name: 'GOT IT' });
  await expect(guide).toContainText('Official mock instructions, breaks and transitions remain unverified');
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
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.locator('.mock-filter-empty')).toContainText('No exam mocks found');
  await expect(page.locator('.vue-row')).toHaveCount(4);
  await page.getByRole('button', { name: 'All', exact: true }).click();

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

test('raw performance charts show submitted rehearsal scores for the chosen section only', async ({ page, request }) => {
  const vr = await submitAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  const full = await submitAttempt(request, { activityType: 'full', definitionId: 'phase1-full-rehearsal' });
  await page.goto('/ucat/qbank/subtest-mocks');
  await page.getByRole('button', { name: 'Raw Score', exact: true }).click();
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
  await expect(page.locator('.mock-bar')).toContainText(`0/${full.score.bySection.DM.possible}`);
  await page.getByRole('button', { name: 'Scaled Score' }).click();
  await expect(page.locator('.chart-unavailable')).toContainText('Decision Making Scaled Score data is unavailable');
  await expect(page.locator('.mock-bar')).toHaveCount(0);
});

test('official mock shells stay unavailable under pointer, keyboard and stale client state', async ({ page, request }) => {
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
    await expect(page.locator('.mock-row.official .catalog-attempt')).toHaveCount(10);
    await expectAllDisabled(page.locator('.mock-row.official .catalog-attempt'));
    await expect(page.locator('.mock-row.official').getByRole('button', { name: /ATTEMPT|CONTINUE|RESTART|RETRY|REVIEW/ })).toHaveCount(0);
    await expect(page.locator('.mock-row.rehearsal')).toContainText('ISOLATED REHEARSAL');
    await expect(page.locator('.mock-row.rehearsal').getByRole('button', { name: 'CONTINUE' })).toBeEnabled();

    for (const button of await page.locator('.mock-row.official .catalog-attempt').all()) {
      await button.evaluate((element: HTMLButtonElement) => element.click());
    }
    await page.getByRole('button', { name: 'All', exact: true }).focus();
    for (let index = 0; index < 32; index += 1) {
      await page.keyboard.press('Tab');
      await expect(page.locator('.mock-row.official button:focus')).toHaveCount(0);
    }
    expect(createRequests).toBe(0);

    await page.getByRole('button', { name: /Decision Making/ }).click();
    await expect(page.locator('.mock-row.official')).toHaveCount(6);
    await expect(page.locator('.mock-row.official .catalog-attempt')).toHaveCount(6);
    await expectAllDisabled(page.locator('.mock-row.official .catalog-attempt'));
    await expect(page.locator('.mock-row.rehearsal')).toContainText('ISOLATED REHEARSAL');

    await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
    await expect(page.locator('.mock-row.official')).toHaveCount(26);
    await expect(page.locator('.mock-row.official .catalog-attempt')).toHaveCount(26);
    await expectAllDisabled(page.locator('.mock-row.official .catalog-attempt'));
    await expect(page.locator('.rehearsal-kicker')).toHaveText('ISOLATED PHASE 1 REHEARSAL');
    await expect(page.getByRole('button', { name: 'LAUNCH NEXT MOCK (P1FD)' })).toBeEnabled();
    await expect(page.locator('.vue-row a')).toHaveCount(4);
    await expect(page.locator('.vue-row button:enabled')).toHaveCount(4);
    for (const button of await page.locator('.mock-row.official .catalog-attempt').all()) {
      await button.evaluate((element: HTMLButtonElement) => element.click());
    }
    expect(createRequests).toBe(0);
  } finally {
    await page.unroute('**/api/bootstrap', rewriteBootstrap).catch(() => undefined);
    await request.delete(`${apiRoot}/attempts/${activeRehearsal.id}`);
  }
});

test('a delayed mock start cannot replace Full Mocks after a client-side kind change', async ({ page, request }) => {
  let createdId = '';
  let releaseCreate!: () => void;
  let markStarted!: () => void;
  let markCompleted!: () => void;
  const createGate = new Promise<void>((resolve) => { releaseCreate = resolve; });
  const createStarted = new Promise<void>((resolve) => { markStarted = resolve; });
  const createCompleted = new Promise<void>((resolve) => { markCompleted = resolve; });
  await page.route('**/api/attempts', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    markStarted();
    await createGate;
    const response = await route.fetch();
    const attempt = await response.json() as { id: string };
    createdId = attempt.id;
    await route.fulfill({ response });
    markCompleted();
  });

  try {
    await page.goto('/ucat/qbank/subtest-mocks');
    await page.locator('.mock-row.rehearsal').getByRole('button', { name: 'ATTEMPT' }).click();
    await createStarted;
    await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
    await expect(page).toHaveURL(/\/ucat\/qbank\/full-exam-mocks$/);
    releaseCreate();
    await createCompleted;
    await page.waitForTimeout(150);
    await expect(page).toHaveURL(/\/ucat\/qbank\/full-exam-mocks$/);
    await page.getByRole('link', { name: 'Subtest Mocks', exact: true }).click();
    await expect(page.locator('.mock-row.rehearsal').getByRole('button', { name: 'CONTINUE' })).toBeVisible();
  } finally {
    if (createdId) await request.delete(`${apiRoot}/attempts/${createdId}`);
  }
});

test('a delayed mock start cannot replace a newer subtest section selection', async ({ page, request }) => {
  let createdId = '';
  let releaseCreate!: () => void;
  let markStarted!: () => void;
  let markCompleted!: () => void;
  const createGate = new Promise<void>((resolve) => { releaseCreate = resolve; });
  const createStarted = new Promise<void>((resolve) => { markStarted = resolve; });
  const createCompleted = new Promise<void>((resolve) => { markCompleted = resolve; });
  const delayCreate = async (route: Route) => {
    if (route.request().method() !== 'POST') return route.continue();
    markStarted();
    await createGate;
    const response = await route.fetch();
    createdId = ((await response.json()) as { id: string }).id;
    await route.fulfill({ response });
    markCompleted();
  };
  await page.route('**/api/attempts', delayCreate);

  try {
    await page.goto('/ucat/qbank/subtest-mocks');
    await page.locator('.mock-row.rehearsal').getByRole('button', { name: 'ATTEMPT' }).click();
    await createStarted;
    const decisionMaking = page.getByRole('button', { name: /Decision Making/ });
    await decisionMaking.click();
    await expect(decisionMaking).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: 'Decision Making' })).toBeVisible();

    releaseCreate();
    await createCompleted;
    await page.waitForTimeout(150);
    await expect(page).toHaveURL(/\/ucat\/qbank\/subtest-mocks$/);
    await expect(decisionMaking).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('heading', { name: 'Decision Making' })).toBeVisible();
  } finally {
    releaseCreate();
    await page.unroute('**/api/attempts', delayCreate).catch(() => undefined);
    if (createdId) await request.delete(`${apiRoot}/attempts/${createdId}`);
  }
});

test('a delayed stale-mock replacement cannot hijack a newer mock kind', async ({ page, request }) => {
  const stale = await startAttempt(request, { activityType: 'subtest', definitionId: 'phase1-vr-mock' });
  expect((await request.post(`${apiRoot}/test/stale/${stale.id}`)).ok()).toBeTruthy();
  let replacementId = '';
  let releaseCreate!: () => void;
  let markStarted!: () => void;
  let markCompleted!: () => void;
  const createGate = new Promise<void>((resolve) => { releaseCreate = resolve; });
  const createStarted = new Promise<void>((resolve) => { markStarted = resolve; });
  const createCompleted = new Promise<void>((resolve) => { markCompleted = resolve; });
  await page.route('**/api/attempts', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    markStarted();
    await createGate;
    const response = await route.fetch();
    const attempt = await response.json() as { id: string };
    replacementId = attempt.id;
    await route.fulfill({ response });
    markCompleted();
  });

  try {
    await page.goto('/ucat/qbank/subtest-mocks');
    await page.locator('.mock-row.rehearsal').getByRole('button', { name: 'RESTART' }).click();
    await createStarted;
    await page.getByRole('link', { name: 'Full Mocks', exact: true }).click();
    await expect(page).toHaveURL(/\/ucat\/qbank\/full-exam-mocks$/);
    releaseCreate();
    await createCompleted;
    await page.waitForTimeout(150);
    await expect(page).toHaveURL(/\/ucat\/qbank\/full-exam-mocks$/);
    await page.getByRole('link', { name: 'Subtest Mocks', exact: true }).click();
    await expect(page.locator('.mock-row.rehearsal').getByRole('button', { name: 'CONTINUE' })).toBeVisible();
  } finally {
    if (replacementId) await request.delete(`${apiRoot}/attempts/${replacementId}`);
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
    await expect(page.getByRole('heading', { name: 'No matching attempts' })).toBeVisible();
  } finally {
    releaseRetry();
    await page.unroute(`**/api/attempts/${submittedPractice.id}/retry`, delayRetry).catch(() => undefined);
    if (retryId) await request.delete(`${apiRoot}/attempts/${retryId}`);
    await request.delete(`${apiRoot}/attempts/${submittedPractice.id}`);
  }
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
  await page.goto('/ucat/qbank/history');
  const activeRow = page.locator('.history-row', { hasText: activePractice.label });
  await activeRow.getByRole('button', { name: `Delete ${activePractice.label}` }).click();
  await page.getByRole('dialog', { name: 'Clear this unfinished attempt?' }).getByRole('button', { name: 'CLEAR' }).click();
  await deleteStarted;
  await page.getByRole('link', { name: 'Practice', exact: true }).evaluate((link: HTMLAnchorElement) => link.click());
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
  expect(historyRetry.activityType).toBe('subtest');
  expect(historyRetry.definitionId).toBe('phase1-vr-mock');
  expect(historyRetry.id).not.toBe(submittedSubtest.id);

  await page.goto('/ucat/qbank/history');
  await page.getByRole('tab', { name: 'Subtest Mocks' }).click();

  await page.getByLabel('Complete').check();
  await expect(page.locator('.history-row')).toHaveCount(1);
  await expect(page.locator('.history-row')).toContainText('Phase 1 Rehearsal');
  await page.getByLabel('In Progress').check();
  await expect(page.locator('.history-row')).toHaveCount(1);
  await expect(page.locator('.history-row').getByRole('button', { name: 'CONTINUE' })).toBeVisible();
  await page.getByRole('button', { name: 'CLEAR' }).click();
  await expect(page.locator('.history-row')).toHaveCount(2);

  await page.getByLabel('Complete').check();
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
  await expect(fullHistoryRow.getByRole('button', { name: 'RETRY' })).toHaveCount(0);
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
  await page.getByLabel('From date').fill('2099-01-01');
  await expect(page.getByRole('heading', { name: 'No matching attempts' })).toBeVisible();
  await page.getByRole('button', { name: 'CLEAR' }).click();
  await expect(page.getByText(submittedFull.label, { exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoHorizontalOverflow(page);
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
  const vr = { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' };
  await startAttempt(request, vr);
  await startAttempt(request, { ...vr, section: 'DM' });
  await submitAttempt(request, vr);
  await page.goto('/ucat/qbank/practice/subtest');
  await page.locator('.incomplete-banner').getByRole('button', { name: 'CONTINUE' }).click();
  await expect(page).toHaveURL(/history\?attemptState=inprogress$/);
  await expect(page.getByLabel('In Progress')).toBeChecked();
  await expect(page.locator('.history-row')).toHaveCount(2);
  await page.getByLabel('Subtest').selectOption('VR');
  await page.getByLabel('Category').selectOption('T/F/CT');
  await expect(page.locator('.history-row')).toHaveCount(1);
  await page.getByLabel('Complete').check();
  await expect(page).toHaveURL(/history\?subtest=1&category=1&attemptState=complete$/);
  await page.reload();
  await expect(page.getByLabel('Category')).toHaveValue('T/F/CT');
  await expect(page.getByLabel('Complete')).toBeChecked();
  await page.getByRole('button', { name: 'QUESTIONS' }).click();
  await expect(page.locator('.question-history-row')).toHaveCount(2);
  await expect(page.locator('.question-history-row').first()).toContainText('T/F/CT');
  await page.getByRole('button', { name: 'CLEAR', exact: true }).click();
  await expect(page).toHaveURL(/\/history$/);
  await expect(page.locator('.question-history-row')).toHaveCount(4);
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
  await expectBox(page.locator('.history-row').first(), { x: 312, width: 665, height: 114 });
  await expectBox(page.locator('.history-row').first().locator('.section-bubble'), { width: 64, height: 64 });
  await expect.poll(() => page.getByRole('button', { name: 'ATTEMPTS', exact: true }).evaluate((element) => {
    const style = getComputedStyle(element);
    return { background: style.backgroundColor, border: style.borderColor, color: style.color, radius: style.borderRadius };
  })).toEqual({ background: 'rgb(255, 255, 255)', border: 'rgb(242, 71, 58)', color: 'rgb(51, 51, 51)', radius: '7px' });
  await expect.poll(() => page.getByRole('button', { name: 'QUESTIONS', exact: true }).evaluate((element) => getComputedStyle(element).backgroundColor)).toBe('rgb(244, 244, 245)');
  await expect(page.locator('.history-row', { hasText: submittedVr.label }).locator('.history-copy > span').first()).toHaveText(/4 Questions \/ \d{1,2} \w{3}, \d{4}, \d{2}:\d{2}/);
  await expect(page.getByLabel('To date')).toBeDisabled();

  for (const viewport of [
    { width: 1440, height: 900, columns: 2 },
    { width: 1024, height: 768, columns: 2 },
    { width: 900, height: 800, columns: 1 },
    { width: 768, height: 700, columns: 1 },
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
  await page.getByLabel('Complete').check();
  await expect(page.locator('.history-row')).toHaveCount(1);
  await expect(page.locator('.history-row')).toContainText(submittedVr.label);
  await page.getByLabel('In Progress').check();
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
  await expect(page.getByRole('alert')).toHaveText('Temporary clear failure');
  await expect(clearDialog).toBeVisible();
  await expect(cancelClear).toBeEnabled();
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
  await page.getByLabel('Complete').check();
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
  await expect(page.locator('.question-history-row').first()).toContainText(/Verbal Reasoning \/ .+ \/ \d{1,2} \w{3}, \d{4}/);
  await expect(page.locator('.question-history-row').first().locator('.attempt-pill')).toHaveText('Attempt: 1');
  await expect.poll(() => page.locator('.question-history-row').first().locator('.question-history-heading strong').evaluate((element) => {
    const style = getComputedStyle(element);
    return { fontSize: style.fontSize, fontWeight: style.fontWeight, lineHeight: style.lineHeight };
  })).toEqual({ fontSize: '16px', fontWeight: '600', lineHeight: '24px' });

  for (const viewport of [
    { width: 1440, height: 900, columns: 2 },
    { width: 1024, height: 768, columns: 2 },
    { width: 900, height: 800, columns: 1 },
    { width: 768, height: 700, columns: 1 },
    { width: 600, height: 800, columns: 1 },
    { width: 390, height: 844, columns: 1 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expectGridColumnCount(page.locator('.history-layout'), viewport.columns);
    await expectNoHorizontalOverflow(page);
    await expectInsideViewport(page, page.locator('.history-main'));
    await expectInsideViewport(page, page.locator('.question-history-row').first());
    await expectInsideViewport(page, page.locator('.history-filter'));
  }

  await page.locator('.question-history-row').first().click();
  await expect(page).toHaveURL(new RegExp(`/review/${submittedVr.id}/1$`));
  const submittedDmAfter = await (await request.get(`${apiRoot}/attempts/${submittedDm.id}`)).json();
  expect(submittedDmAfter.status).toBe('submitted');
});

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
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('No subtest mocks found');
    await page.getByRole('button', { name: 'All', exact: true }).click();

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
  await expect(page).toHaveURL(new RegExp(`/results/${newer.id}$`));
});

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

async function expectAllDisabled(locator: Locator) {
  for (const item of await locator.all()) await expect(item).toBeDisabled();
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
