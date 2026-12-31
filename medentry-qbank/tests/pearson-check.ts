import { expect, type Page } from '@playwright/test';

const base = 'https://www.ucat.edu.au/umbraco/surface/pearsonpracticetest/launch/ANZ_PT_';
export const pearsonUrls = ['A', 'B', 'C', 'D'].map(paper => base + paper);

export async function expectPearsonLink(page: Page, paper: string) {
  const row = page.getByRole('article', { name: 'Practice Test ' + paper, exact: true });
  const link = row.getByRole('link', { name: 'Attempt', exact: true });
  await expect(link).toHaveAttribute('href', base + paper);
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(row.getByRole('button', { name: 'Enter Results', exact: true })).toBeEnabled();
  return link;
}

export async function checkPearsonPopup(page: Page, paper: string, keyboard = false) {
  const parent = page.url();
  const link = await expectPearsonLink(page, paper);
  // Intercept the first navigation of the popup before any request reaches UCAT.
  await page.context().route(base + paper, route => route.fulfill({
    contentType: 'text/html', body: '<h1>Test launch intercepted</h1>',
  }), { times: 1 });
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    keyboard ? link.press('Enter') : link.click(),
  ]);
  try {
    await expect(popup).toHaveURL(base + paper);
    await expect(popup.getByRole('heading')).toHaveText('Test launch intercepted');
    expect(await popup.evaluate(() => window.opener === null && document.referrer === '')).toBe(true);
  } finally {
    await popup.close();
  }
  await expect(page).toHaveURL(parent);
}
