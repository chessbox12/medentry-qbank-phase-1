import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { countdown, profileKey, saveProfile } from '../../src/profile.js';

let raw: string | null;
const write = vi.fn((key: string, value: string) => {
  expect(key).toBe(profileKey);
  raw = value;
});
const read = vi.fn(() => raw);
const dispatchEvent = vi.fn();

beforeEach(() => {
  raw = null;
  read.mockReset().mockImplementation(() => raw);
  vi.clearAllMocks();
  vi.stubGlobal('window', { dispatchEvent });
  vi.stubGlobal('localStorage', { getItem: read, setItem: write });
});
afterEach(() => { vi.unstubAllGlobals(); });

it.each(['', 'not-json', 'null', 'false', '42', '[]', '{"name":null}', '{"zoom":"true"}', '{"extraTime":1e999}'])(
  'does not overwrite an unreadable profile (%s)', value => {
    raw = value;
    expect(() => saveProfile({ zoom: true })).toThrow();
    expect(raw).toBe(value);
    expect(write).not.toHaveBeenCalled();
    expect(dispatchEvent).not.toHaveBeenCalled();
  },
);

it('keeps a saved profile during a read outage and preserves unknown fields on retry', () => {
  const value = { name: 'Sample', future: { sample: true }, accessible: true };
  raw = JSON.stringify(value);
  read.mockImplementationOnce(() => { throw new Error('offline'); });
  expect(() => saveProfile({ zoom: true })).toThrow();
  expect(write).not.toHaveBeenCalled();
  saveProfile({ zoom: true });
  expect(JSON.parse(raw)).toMatchObject({ ...value, zoom: true });
  expect(dispatchEvent).toHaveBeenCalledOnce();
});

it('rejects competing changes to the same field, allows independent changes and accepts a matching update', () => {
  raw = JSON.stringify({ name: 'Peer', preference: 'Mixed', extraTime: 1.25 });
  expect(() => saveProfile({ name: 'Draft' }, { name: 'Original' })).toThrow(/another tab/i);
  expect(write).not.toHaveBeenCalled();
  saveProfile({ name: 'Peer' }, { name: 'Original' });
  saveProfile({ preference: 'Reading' }, { preference: 'Mixed' });
  expect(JSON.parse(raw)).toMatchObject({ name: 'Peer', preference: 'Reading', extraTime: 1.25 });
});

it.each([
  [{ year: '2027', examDate: '2027-07-19' }, { year: '2028' }],
  [{ year: '2028', examDate: '' }, { examDate: '2027-07-19' }],
])('keeps the exam date and year consistent during a peer edit to %o', (peer, changes) => {
  const snapshot = { year: '2027', examDate: '' };
  raw = JSON.stringify(peer);
  expect(() => saveProfile(changes, snapshot)).toThrow(/another tab/i);
  expect(write).not.toHaveBeenCalled();
  expect(raw).toBe(JSON.stringify(peer));
  saveProfile({ zoom: true });
  expect(JSON.parse(raw)).toMatchObject({ ...peer, zoom: true });
});

it('allows changing the year and clearing the previous date together', () => {
  const saved = { year: '2027', examDate: '2027-07-19' };
  raw = JSON.stringify(saved);
  saveProfile({ year: '2028', examDate: '' }, saved);
  expect(JSON.parse(raw)).toMatchObject({ year: '2028', examDate: '' });
});

it('preserves a profile that changes between reading and writing', () => {
  raw = '{"name":"First"}';
  read.mockImplementationOnce(() => raw).mockImplementationOnce(() => raw = '{"name":"Updated"}');
  expect(() => saveProfile({ zoom: true })).toThrow(/another tab/i);
  expect(write).not.toHaveBeenCalled();
  expect(raw).toBe('{"name":"Updated"}');
});

it('does not report a successful save if storage rejects the write', () => {
  write.mockImplementationOnce(() => { throw new Error('Quota'); });
  expect(() => saveProfile({ accessible: true })).toThrow('Quota');
  expect(dispatchEvent).not.toHaveBeenCalled();
  expect(raw).toBeNull();
  saveProfile({ accessible: true });
  expect(JSON.parse(raw!)).toMatchObject({ accessible: true });
});

it('counts study dates across year and leap days without displaying past or impossible dates', () => {
  expect(countdown('2028-03-01', '2028-02-28')).toBe('2 days until your UCAT');
  expect(countdown('2027-01-01', '2026-12-31')).toBe('1 day until your UCAT');
  expect(countdown('2027-07-01', '2027-07-01')).toBe('Your UCAT is today');
  for (const date of ['2027-02-29', '2026-12-01', '', '2027', 'not a date']) {
    expect(countdown(date, '2027-01-01')).toBe('');
  }
});
