import { expect, it } from 'vitest';
import { studyTime } from '../../src/studyTime.js';

it('uses the selected calendar date across midnight and fractional offsets', () => {
  const midnight = Date.parse('2026-12-31T13:00:00Z');
  expect(studyTime('Australia/Melbourne', midnight)).toMatchObject({ date: '2027-01-01', time: '00:00' });
  expect(studyTime('Australia/Adelaide', midnight)).toMatchObject({ date: '2026-12-31', time: '23:30' });
  expect(studyTime('Asia/Seoul', midnight)).toMatchObject({ date: '2026-12-31', time: '22:00' });
  expect(studyTime('Unknown/City', midnight)).toEqual(studyTime('Local time', midnight));
});

it('follows both Melbourne daylight saving transitions without fixed offsets', () => {
  const read = (iso: string) => studyTime('Australia/Melbourne', Date.parse(iso)).time;
  expect(read('2026-04-04T15:59:00Z')).toBe('02:59');
  expect(read('2026-04-04T16:00:00Z')).toBe('02:00');
  expect(read('2026-10-03T15:59:00Z')).toBe('01:59');
  expect(read('2026-10-03T16:00:00Z')).toBe('03:00');
});
