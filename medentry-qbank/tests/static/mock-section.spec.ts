import { test } from '@playwright/test';
import { verifyStaleMockExit } from '../mock-section-check.js';

test('An old VR tab cannot overwrite the saved DM position in the static mock', async ({ page }) => {
  await verifyStaleMockExit(page, '/medentry-qbank-phase-1');
});
