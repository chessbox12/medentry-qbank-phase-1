import { expect, test } from '@playwright/test';
import { verifyStaleMockExit } from '../mock-section-check.js';

const api = 'http://127.0.0.1:4173/api';

test.beforeEach(async ({ request }) => {
  expect((await request.post(api + '/test/reset')).ok()).toBeTruthy();
});

test('An old VR tab reloads the saved DM position after a section conflict', async ({ page }) => {
  await verifyStaleMockExit(page, '');
});

test('A delayed full mock submit or begin cannot change a later section', async ({ request }) => {
  const created = await request.post(api + '/attempts', {
    data: { activityType: 'full', definitionId: 'phase1-full-rehearsal' },
  });
  expect(created.ok()).toBeTruthy();
  const url = api + '/attempts/' + (await created.json()).id;
  const handoff = (action: string, expectedSectionIndex: number) =>
    request.post(url + '/section/' + action, { data: { expectedSectionIndex } });
  expect((await handoff('submit', 0)).ok()).toBeTruthy();
  expect((await handoff('begin', 0)).ok()).toBeTruthy();
  expect((await handoff('submit', 0)).status()).toBe(409);
  expect(await (await request.get(url)).json()).toMatchObject({ status: 'active', currentSection: 1 });
  expect((await handoff('submit', 1)).ok()).toBeTruthy();
  expect((await handoff('begin', 0)).status()).toBe(409);
  expect(await (await request.get(url)).json()).toMatchObject({ status: 'transition', currentSection: 1 });
  expect((await handoff('begin', 1)).ok()).toBeTruthy();
});
