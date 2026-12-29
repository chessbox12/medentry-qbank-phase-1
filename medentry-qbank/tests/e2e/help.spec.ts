import { expect, test } from '@playwright/test';

test('Practice Help closes a pre-existing drawer and leaves the highlighted row visible in landscape', async ({ page }) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await page.goto('/ucat/qbank/practice/subtest');
  await page.getByRole('button', { name: 'Open QBank navigation' }).click();
  const help = page.getByRole('button', { name: 'Help', exact: true });
  await help.click();
  await expect(page.locator('.mobile-qbank-menu')).toHaveCount(0);
  await page.getByRole('button', { name: 'Page Tour' }).click();
  for (const action of ['NEXT', 'NEXT', 'NEXT', 'GOT IT']) {
    const button = page.getByRole('dialog').getByRole('button', { name: action });
    await expect.poll(() => page.evaluate(() => {
      const hole = document.querySelector('.tour-window')!.getBoundingClientRect();
      const card = document.querySelector('.tour-card')!.getBoundingClientRect();
      return card.top >= 0 && card.bottom <= innerHeight && (card.top >= hole.bottom || card.bottom <= hole.top);
    })).toBe(true);
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
    await button.click();
  }
  await expect(help).toBeFocused();
  await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
});

test('Practice Help supports the tour, skip, Escape, keyboard focus and safe resource links', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/ucat/qbank/practice/subtest');
  const help = page.getByRole('button', { name: 'Help', exact: true });
  const tour = page.getByRole('button', { name: 'Page Tour', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Page Tour' });
  const next = dialog.getByRole('button', { name: 'NEXT' });
  await help.press('Enter');
  await expect.poll(() => page.locator('#platform-help').boundingBox()).toEqual({ x: 944, y: 56, width: 208, height: 160 });
  const links = page.locator('#platform-help a');
  await expect(links).toHaveText(['Platform Tutorials', 'Contact MedEntry', 'Platform Updates']);
  await expect(links.nth(0)).toHaveAttribute('href', 'https://masterucat.medentry.edu.au/walkthrough-videos');
  await expect(links.nth(1)).toHaveAttribute('href', 'https://medentry.edu.au/contact-us');
  await expect(links.nth(2)).toHaveAttribute('href', 'https://masterucat.medentry.edu.au/platform-updates');
  await expect(page.locator('#platform-help [target="_blank"][rel="noopener noreferrer"]')).toHaveCount(3);
  await help.press('Tab');
  await expect(tour).toBeFocused();
  await tour.press('Enter');
  await expect(next).toBeFocused();
  await expect(page.locator('body')).toHaveCSS('overflow', 'hidden');
  for (const [i, phrase] of ['subtest', 'category', 'time', 'Power Up with AI'].entries()) {
    await expect(dialog.locator('p')).toContainText(phrase);
    await expect.poll(() => page.evaluate((index) => {
      const target = document.querySelectorAll('.setup-rail .setup-step, .setup-rail .switch-row')[index].getBoundingClientRect();
      const hole = document.querySelector('.tour-window')!.getBoundingClientRect();
      const card = document.querySelector('.tour-card')!.getBoundingClientRect();
      return hole.x <= target.x && hole.right >= target.right && hole.y <= target.y + target.height / 2
        && hole.bottom >= target.y + target.height / 2 && (card.top >= hole.bottom || card.bottom <= hole.top);
    }, i)).toBe(true);
    if (i < 3) await next.press('Enter');
  }
  await dialog.getByRole('button', { name: 'GOT IT' }).click();
  await expect(help).toBeFocused();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL('/ucat/qbank/practice/subtest');
  for (const dismissal of ['Escape', 'skip']) {
    await help.click();
    await tour.click();
    if (dismissal === 'Escape') await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: /explore on my own/i }).click();
    await expect(help).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('');
  }
});

test('Practice Help exposes the real rail while touring on phone and releases it on dismissal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/ucat/qbank/practice/subtest');
  await expect(page.locator('.setup-rail')).toBeHidden();
  await page.getByRole('button', { name: 'Help', exact: true }).click();
  await expect.poll(() => page.locator('#platform-help').boundingBox()).toEqual({ x: 182, y: 56, width: 208, height: 160 });
  await page.getByRole('button', { name: 'Page Tour' }).click();
  await expect(page.locator('.setup-rail')).toBeVisible();
  await expect.poll(() => page.locator('.tour-window').boundingBox()).toEqual({ x: 0, y: 56, width: 268, height: 56 });
  for (const [i, width] of [320, 769, 390, 600].entries()) {
    await page.setViewportSize({ width, height: 720 });
    await expect.poll(() => page.locator('.tour-card').evaluate(card => {
      const b = card.getBoundingClientRect();
      return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
    })).toBe(true);
    await page.getByRole('dialog').getByRole('button', { name: i < 3 ? 'NEXT' : 'GOT IT' }).click();
  }
  await expect(page.locator('.setup-rail')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Help', exact: true })).toBeFocused();
});
