import { createElement as element } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

// Exercise the actual route with a restored selection, including reloads
// that arrive after a category disappears from the active bank.
const bank = ['A', 'B', 'C', 'D', 'E', 'F'];
const counts = Object.fromEntries(bank.map(category => [category, 2]));
vi.mock('../../src/context', () => ({
  useAppState: () => ({ data: {
    bankVersion: 'synthetic', attempts: [], categories: { DM: bank },
    categoryCounts: { DM: counts }, fixtureCounts: { DM: 12 },
  } }),
}));
afterEach(() => vi.unstubAllGlobals());

async function restored(categories: string[], step = 'category', scope = 'specific') {
  const { Practice } = await import('../../src/pages/' + 'Practice.tsx');
  const values = new Map([
    ['practice-section', 'DM'], ['practice-category-scope', scope],
    ['practice-categories', JSON.stringify(categories)],
  ]);
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => values.get(key) ?? null });
  return renderToStaticMarkup(element(MemoryRouter, {
    initialEntries: ['/ucat/qbank/practice/' + step],
  }, element(Practice)));
}

it.each([0, 1, 2, 3, 4, 5, 6])('restores %i DM checks and applies both limits to Continue', async n => {
  const html = await restored(bank.slice(0, n));
  expect(html).toContain('Please select 1-4 categories');
  expect(html.match(/class="category-card category-option"/g)).toHaveLength(6);
  expect(html.match(/checked=""/g) ?? []).toHaveLength(n);
  expect(html.includes('Multiple Categories')).toBe(n > 1);
  const button = html.match(/<button [^>]*category-continue[^>]*>/)?.[0];
  expect(button).toBeDefined();
  expect(button!.includes('disabled')).toBe(n === 0 || n > 4);
});

it('only enables timed DM starts supported by the restored selection', async () => {
  for (const [categories, scope, enabled] of [
    [['A', 'B'], 'specific', false], [['A', 'B', 'C'], 'specific', true],
    [['A', 'B', 'B'], 'specific', false], [['A', 'B', 'C', 'retired'], 'specific', false],
    [bank, 'specific', false], [bank, 'all', true],
  ] as const) {
    const html = await restored([...categories], 'time', scope);
    const start = html.match(/<button [^>]*start-practice[^>]*>/)?.[0];
    expect(start).toBeDefined();
    expect(start!.includes('disabled')).toBe(!enabled);
    if (categories.length === 2) expect(html).toContain('Choose Untimed to practise all 4 available questions.');
  }
});
