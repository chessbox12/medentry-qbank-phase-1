import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Bootstrap } from '../../src/types.js';

const bootstrap = vi.hoisted(() => vi.fn<() => Promise<Bootstrap>>());
vi.mock('../../src/api', () => ({ api: { bootstrap } }));
beforeEach(() => bootstrap.mockReset());

// Both operations must use the same mounted provider's generation counter.
async function providerRefresh() {
  const { AppStateProvider, useAppState } = await import('../../src/' + 'context.tsx');
  let refresh!: () => Promise<Bootstrap | null>;
  function Consumer() {
    refresh = useAppState().refresh;
    return null;
  }
  renderToStaticMarkup(createElement(AppStateProvider, null, createElement(Consumer)));
  return refresh;
}

test.each(['reject', 'resolve'])('superseded refresh returns null to its caller on late %s', async completion => {
  const refresh = await providerRefresh();
  let finish!: () => void;
  const latest = { bankVersion: 'latest' } as Bootstrap;
  bootstrap.mockImplementationOnce(() => new Promise<Bootstrap>((resolve, reject) => {
    finish = () => completion === 'reject' ? reject(new Error('obsolete failure')) : resolve({ bankVersion: 'old' } as Bootstrap);
  })).mockResolvedValueOnce(latest);
  const older = refresh();
  await expect(refresh()).resolves.toBe(latest);
  finish();
  await expect(older).resolves.toBeNull();
});

test('a current refresh failure still reaches the active caller', async () => {
  const refresh = await providerRefresh();
  const error = new Error('current failure');
  bootstrap.mockRejectedValueOnce(error);
  await expect(refresh()).rejects.toBe(error);
});
