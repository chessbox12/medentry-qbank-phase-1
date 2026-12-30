import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoApi } from '../../src/demoApi.js';

describe('full mock section changes in another tab', () => {
  const storage = new Map<string, string>();

  beforeEach(() => {
    storage.clear();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  async function openTwoTabs() {
    const first = await demoApi.start({ activityType: 'full', definitionId: 'phase1-full-rehearsal' });
    const other = await demoApi.attempt(first.id);
    const handoff = await demoApi.endSection(first.id, first.currentSection);
    const dm = await demoApi.beginSection(first.id, handoff.currentSection);
    expect(dm).toMatchObject({ status: 'active', currentSection: 1 });
    return { other, handoff, dm };
  }

  it('keeps DM question 2 when the older VR tab saves question 1 on quit', async () => {
    const { other, dm } = await openTwoTabs();
    const saved = await demoApi.save(dm.id, { currentIndex: 1, expectedSectionIndex: dm.currentSection });
    expect(saved.currentIndex).toBe(1);
    const before = new Map(storage);
    await expect(demoApi.save(other.id, {
      currentIndex: other.currentIndex, expectedSectionIndex: other.currentSection,
    })).rejects.toThrow(/section/i);
    expect(storage).toEqual(before);
    expect(await demoApi.attempt(dm.id)).toMatchObject({ currentSection: 1, currentIndex: 1, status: 'active' });
  });

  it('does not end DM on a delayed VR submit', async () => {
    const { other, dm } = await openTwoTabs();
    const active = new Map(storage);
    await expect(demoApi.endSection(other.id, other.currentSection)).rejects.toThrow(/section/i);
    expect(storage).toEqual(active);
    expect(await demoApi.attempt(dm.id)).toMatchObject({ currentSection: 1, status: 'active', deadline: dm.deadline });
  });

  it('does not start QR from an old VR handoff', async () => {
    const { handoff, dm } = await openTwoTabs();
    const next = await demoApi.endSection(dm.id, dm.currentSection);
    expect(next).toMatchObject({ status: 'transition', currentSection: 1, deadline: null });
    const paused = new Map(storage);
    await expect(demoApi.beginSection(handoff.id, handoff.currentSection)).rejects.toThrow(/section/i);
    expect(storage).toEqual(paused);
    const qr = await demoApi.beginSection(dm.id, next.currentSection);
    expect(qr).toMatchObject({ currentSection: 2, currentIndex: 0, status: 'active' });
    expect(qr.deadline).toBeGreaterThan(0);
  });

  it('requires the current section before finalising a full mock', async () => {
    const { other, dm } = await openTwoTabs();
    await demoApi.endSection(dm.id, 1);
    await demoApi.beginSection(dm.id, 1);
    await demoApi.endSection(dm.id, 2);
    const final = await demoApi.beginSection(dm.id, 2);
    expect(final).toMatchObject({ currentSection: 3, status: 'active' });
    const before = new Map(storage);
    await expect(demoApi.endSection(other.id, other.currentSection)).rejects.toThrow(/section/i);
    expect(storage).toEqual(before);
    expect(await demoApi.endSection(final.id, final.currentSection)).toMatchObject({ status: 'submitted' });
  });
});
