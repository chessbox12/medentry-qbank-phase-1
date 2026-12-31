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

it('merges only unsaved visits after a temporary read failure, even at a stopped clock', () => {
  const key = 'qbank:timing:v1:read';
  localStorage.setItem(key, '{"a":900}');
  let clock = 0;
  const visit = visitTimer('read', 'b', null, () => clock);
  const read = vi.spyOn(localStorage, 'getItem').mockImplementationOnce(() => { throw Error(); });
  clock = 450;
  visit();
  read.mockRestore();
  expect(localStorage.getItem(key)).toBe('{"a":900}');
  expect(timingIsTemporary('read')).toBe(true);
  expect(readDurations('read')).toEqual({ a: 900, b: 450 });
  localStorage.setItem(key, '{"a":950,"b":100}');
  visit(); visit();
  expect(timingIsTemporary('read')).toBe(false);
  expect(readDurations('read')).toEqual({ a: 950, b: 550 });
});

it.each(['{', 'null', '[]', '{"a":-1,"b":230}'])('leaves an unreadable timing record intact (%s)', raw => {
  const key = 'qbank:timing:v1:invalid';
  localStorage.setItem(key, raw);
  let clock = 0;
  const visit = visitTimer('invalid', 'c', null, () => clock);
  clock = 120;
  visit();
  clock = 220;
  visit();
  expect(localStorage.getItem(key)).toBe(raw);
  expect(readDurations('invalid').c).toBe(220);
  expect(timingIsTemporary('invalid')).toBe(true);
  clearDurations('invalid');
});

it('preserves unknown values and rounds correctly on a minute boundary', () => {
  expect(displayDuration()).toBe('—');
  expect(displayDuration(59990)).toBe('1:00.0');
  expect(overPace('VR', 30000)).toBe(false);
  expect(overPace('VR', 30001)).toBe(true);
  expect(overPace('DM', undefined)).toBe(false);
  expect(overPace('QR', 44000)).toBe(true);
});
