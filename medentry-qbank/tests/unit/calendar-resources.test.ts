import { describe, expect, it } from 'vitest';
import { calendarResources, dayKey, filterResources, parsePlan, planDate, planTimes, upcomingSession, updatePlan } from '../../src/calendarResources.js';
import type { Bootstrap } from '../../src/types.js';

const slot = { id: 'slot', resource: 'trainer-inference', date: '2028-02-29', time: '23:30' };

describe('local calendar', () => {
  it('finds the nearest usable reminder without relying on the order of saved sessions', () => {
    const resources = calendarResources(null);
    const now = { date: '2028-02-29', time: '22:30' };
    const deleted = { ...slot, id: 'deleted', resource: 'attempt-removed', time: '22:30' };
    const past = { ...slot, id: 'past', time: '22:00' };
    const present = { ...slot, id: 'now', time: '22:30' };
    const tomorrow = { ...slot, id: 'tomorrow', date: '2028-03-01', time: '00:00' };
    expect(upcomingSession([past, deleted], resources, now)).toBeUndefined();
    expect(upcomingSession([deleted, tomorrow, past, slot], resources, now)).toEqual({
      id: 'slot', title: 'Inference Trainer', when: '2028-02-29 23:30',
    });
    expect(upcomingSession([tomorrow, slot, present], resources, now)?.id).toBe('now');
    expect(upcomingSession([slot, tomorrow], resources, { ...now, time: '23:31' })?.id).toBe('tomorrow');
  });

  it('searches only working resources, resolves saved attempts and uses mock section numbering', () => {
    const data = { bankVersion: 'v2', attempts: [
      null, { id: 'bad', label: 100, activityType: 'practice', status: 'submitted' },
      { id: 'done', label: 'Reviewed Practice', activityType: 'practice', status: 'submitted', bankVersion: 'v1' },
      { id: 'open', label: 'Continue', activityType: 'practice', status: 'active', bankVersion: 'v2' },
      { id: 'old', label: 'Stale', activityType: 'practice', status: 'active', bankVersion: 'v1' },
      { id: '../other', label: 'Invalid', activityType: 'practice', status: 'submitted' },
    ], definitions: [
      null, { id: 'bad', label: {}, type: 'full', available: true, rehearsal: true },
      { id: 'sjt', label: 'Situational Judgement', type: 'subtest', section: 'SJT', available: true, rehearsal: true },
      { id: 'not-local', label: 'Not available', type: 'full', available: true, rehearsal: false },
    ] } as unknown as Bootstrap;
    const rows = calendarResources(data);
    expect(filterResources(rows, 'QBank Attempts', '').map(r => r.path)).toEqual(['/results/done', '/attempt/open']);
    expect(filterResources(rows, 'Full Mocks', '')).toEqual([]);
    expect(filterResources(rows, 'Subtest Mocks', '')[0].path).toBe('/ucat/qbank/subtest-mocks/4#mock-sjt');
    expect(filterResources(rows, '', '  INFE  trai ').map(r => r.path)).toEqual(['/ucat/skill-trainers/inference-trainer']);
    expect(filterResources(calendarResources(null), 'Skills Trainers', '')).toHaveLength(8);
  });

  it('preserves local dates and half-hour slots without accepting malformed entries or arbitrary links', () => {
    expect(dayKey(planDate(slot.date)!)).toBe(slot.date);
    expect(planTimes).toHaveLength(48);
    expect(parsePlan(null)).toEqual([]);
    expect(parsePlan(JSON.stringify([{ ...slot, path: 'https://example.com' }]))).toEqual([slot]);
    for (const row of [{ time: '18:75' }, { time: '24:00' }, { date: '2026-02-29' }, { date: '2028-13-01' },
      { resource: '../elsewhere' }, { id: '' }]) expect(parsePlan(JSON.stringify([{ ...slot, ...row }]))).toBeNull();
    expect(parsePlan('{')).toBeNull();
    expect(parsePlan(JSON.stringify([slot, slot]))).toBeNull();
    expect(parsePlan(JSON.stringify([slot, { ...slot, id: 'other' }]))).toBeNull();
  });

  it('preserves other sessions, rejects duplicate plans and detects stale edits and removals', () => {
    const second = { ...slot, id: 'earlier', time: '00:00' };
    const first = updatePlan([], null, slot);
    const both = updatePlan(first, null, second);
    expect(first).toEqual([slot]);
    expect(both).toEqual([second, slot]);
    expect(() => updatePlan(both, null, { ...slot, id: 'duplicate' })).toThrow(/already planned/);
    const moved = updatePlan(both, slot, { ...slot, date: '2028-03-01' });
    expect(() => updatePlan(moved, slot, null)).toThrow(/another tab/);
    expect(() => updatePlan(moved, slot, { ...slot, time: '13:00' })).toThrow(/another tab/);
    expect(updatePlan(moved, moved[1], null)).toEqual([second]);
  });
});
