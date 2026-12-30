import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearDurations, displayDuration, overPace, readDurations, timingIsTemporary, visitTimer } from '../../src/questionTiming.js';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    removeItem: (k: string) => store.delete(k),
    setItem: (k: string, v: string) => store.set(k, v),
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('accumulates visits without double credit at checkpoints or after a deadline', () => {
  let clock = 0;
  const visit = visitTimer('timed', 'a', 5500, () => clock, 1000);
  clock = 1200;
  visit(); visit();
  expect(readDurations('timed')).toEqual({ a: 1200 });
  clock = 9300;
  visit();
  expect(readDurations('timed')).toEqual({ a: 4500 });
  const other = visitTimer('timed', 'b', null, () => clock);
  clock += 600;
  other();
  clock += 4000;
  const next = visitTimer('timed', 'a', null, () => clock);
  clock += 800;
  next();
  expect(readDurations('timed')).toEqual({ a: 5300, b: 600 });
  expect(readDurations('different')).toEqual({});
  clearDurations('different');
  expect(readDurations('timed').a).toBe(5300);
  clearDurations('timed');
  expect(readDurations('timed')).toEqual({});
});

it('keeps a failed checkpoint in memory until the next successful save', () => {
  let clock = 0;
  const visit = visitTimer('quota', 'x', null, () => clock);
  const write = vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw Error(); });
  clock = 35;
  visit();
  expect(timingIsTemporary('quota')).toBe(true);
  expect(readDurations('quota').x).toBe(35);
  clock = 80;
  visit();
  expect(timingIsTemporary('quota')).toBe(false);
  expect(readDurations('quota').x).toBe(80);
  write.mockRestore();
});

it('preserves unknown values and rounds correctly on a minute boundary', () => {
  expect(displayDuration()).toBe('—');
  expect(displayDuration(59990)).toBe('1:00.0');
  expect(overPace('VR', 30000)).toBe(false);
  expect(overPace('VR', 30001)).toBe(true);
  expect(overPace('DM', undefined)).toBe(false);
  expect(overPace('QR', 44000)).toBe(true);
});
