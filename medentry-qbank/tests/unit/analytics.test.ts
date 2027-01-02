import { describe, expect, it } from 'vitest';
import type { Attempt, ReviewQuestion } from '../../src/types.js';

const { analyticsRows, analyticsCsv, inPeriod, performanceGuidance } = await import('../../src/' + 'analytics.ts');

function submission(): Attempt {
  const date = '2026-02-12T06:00:00.000Z';
  const choice = {
    category: 'Test category', prompt: 'Private prompt', explanation: 'Private explanation',
    correct: 'answer-a', options: [{ id: 'answer-a', text: 'First' }, { id: 'answer-b', text: 'Second' }],
  };
  const review: ReviewQuestion[] = [
    { ...choice, id: 'v', section: 'VR', renderer: 'tfct' },
    { id: 'd', section: 'DM', category: 'Syllogisms', renderer: 'yesno', prompt: 'Private statements',
      statements: ['x', 'y', 'z'].map(id => ({ id, text: id })), correct: { x: 'Yes', y: 'No', z: 'Yes' },
      explanation: 'Private explanation' },
    { ...choice, id: 'q', section: 'QR', renderer: 'table' },
    { ...choice, id: 's', section: 'SJT', renderer: 'sjt' },
  ];
  return {
    id: 'private-attempt-id', label: 'Mock 1', activityType: 'full', status: 'submitted', section: null,
    definitionId: null, mode: 'timed', bankVersion: 'synthetic', createdAt: date, updatedAt: date, submittedAt: date,
    deadline: null, activeStartedAt: null, elapsedSeconds: 0, currentIndex: 0, currentSection: 0,
    timingVersion: null, transitionPending: false, flags: ['s'], lockedSections: [], questions: [],
    questionIds: { QR: ['q'], SJT: ['s'], VR: ['v'], DM: ['d'] }, review,
    responses: { v: 'answer-a', d: { x: 'Yes', y: 'Yes' }, s: 'answer-b' },
    reviewMeta: { d: { bookmarked: true, mistakeReason: 'Ran out of time', note: 'Private note' } },
    score: { earned: 1.33, possible: 4, correct: 1, partial: 1, unanswered: 1, incorrect: 1,
      bySection: { VR: { earned: 1, possible: 1 }, DM: { earned: 1 / 3, possible: 1 },
        QR: { earned: 0, possible: 1 }, SJT: { earned: 0, possible: 1 } } },
  };
}

describe('Performance analytics', () => {
  it('uses measured question visits across mixed topics without filling unknown times',()=>{
    const rows = analyticsRows(submission(),{v:1234,d:25555,q:-2,s:NaN});
    expect(rows.map((row:{questionSeconds?:number})=>row.questionSeconds)).toEqual([1.234,25.555,undefined,undefined]);
  });

  it('restricts coaching to the selected period and section and retains partial credit',()=>{
    const rows = analyticsRows({...submission(),submittedAt:new Date().toISOString()});
    const result=performanceGuidance(rows,'DM',7);
    expect(result.text).toContain('33%');
    expect(result.reviewPath).toBe('/ucat/analytics/error-log?section=DM&days=7');
    expect(performanceGuidance(rows,'Overall',90).reviewPath).toBe('/ucat/analytics/error-log?section=QR&days=90');
    expect(result.text).toContain('Syllogisms');
    expect(result.text).not.toMatch(/Private|Test category|answer-/);
    expect(performanceGuidance(rows,'VR',30).missed).toBe(false);
    expect(performanceGuidance([],null,0).text).toContain('No completed');
  });
  it('retains submitted positions and exact fractional credit across sections, without question content', () => {
    const rows = analyticsRows(submission());
    expect(rows).toMatchObject([
      { number: 1, section: 'VR', outcome: 'correct', earned: 1, possible: 1 },
      { number: 2, section: 'DM', outcome: 'partial', earned: 1 / 3, possible: 1, bookmarked: true, reason: 'Ran out of time' },
      { number: 3, section: 'QR', outcome: 'unanswered', earned: 0, possible: 1 },
      { number: 4, section: 'SJT', outcome: 'incorrect', earned: 0, possible: 1, bookmarked: false, reason: '' },
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/Private|answer-[ab]/);
  });

  it('rejects a whole inconsistent submission instead of shifting links or changing aggregate scores', () => {
    const a = submission();
    for (const patch of [
      { status: 'transition' }, { submittedAt: null }, { submittedAt: '2026-04-31' }, { score: undefined },
      { score: { ...a.score, earned: 1.5 } }, { responses: { ...a.responses, s: 'answer-a' } },
      { review: undefined }, { review: [...a.review!].reverse() }, { review: a.review!.slice(1) },
      { review: a.review!.map(q => q.id === 'q' ? { ...q, options: {} } : q) },
      { review: a.review!.map(q => q.id === 'd' ? { ...q, correct: { x: 'Yes' } } : q) },
    ]) expect(analyticsRows({ ...a, ...patch })).toEqual([]);
  });

  it('uses only versioned Full Mock totals without discarding recorded question visits', () => {
    const full = submission();
    for (const elapsedSeconds of [0, 197]) {
      for (const timingVersion of [null, 0, 2, 1]) {
        const rows = analyticsRows({ ...full, timingVersion, elapsedSeconds }, { v: 1234 });
        expect(rows).toHaveLength(4);
        expect(rows[0].questionSeconds).toBe(1.234);
        expect(rows[1].questionSeconds).toBeUndefined();
        expect(rows.map((row: { durationSeconds: number | null }) => row.durationSeconds))
          .toEqual(Array(4).fill(timingVersion === 1 ? elapsedSeconds : null));
      }
    }
  });

  it.each(['practice', 'subtest'] as const)('keeps %s duration at attempt scope and excludes it from CSV', activityType => {
    const full = submission();
    const attempt: Attempt = {
      ...full, activityType, section: 'VR', elapsedSeconds: 1893,
      questionIds: { VR: ['v'], DM: [], QR: [], SJT: [] }, review: full.review!.slice(0, 1),
      responses: { v: 'answer-a' },
      score: { earned: 1, possible: 1, correct: 1, incorrect: 0, unanswered: 0, partial: 0,
        bySection: { VR: { earned: 1, possible: 1 } } },
    };
    const rows = analyticsRows(attempt);
    expect(rows).toMatchObject([{ activityType, durationSeconds: 1893 }]);
    expect(analyticsCsv(rows)).not.toContain('1893');
    for (const elapsedSeconds of [NaN, Infinity, -1, 1.5]) {
      expect(analyticsRows({ ...attempt, elapsedSeconds })[0].durationSeconds).toBeNull();
    }
    expect(analyticsRows({ ...attempt, elapsedSeconds: 0 })[0].durationSeconds).toBe(0);
  });

  it('uses local days, including today and excluding all future days', () => {
    const now = new Date(2026, 2, 10, 1);
    expect(inPeriod(new Date(2026, 2, 4, 0).toISOString(), 7, now)).toBe(true);
    expect(inPeriod(new Date(2026, 2, 3, 23, 59).toISOString(), 7, now)).toBe(false);
    expect(inPeriod('2026-03-10', 1, now)).toBe(true);
    expect(inPeriod('2026-03-11', 0, now)).toBe(false);
    expect(inPeriod('2012-07-03', 0, now)).toBe(true);
    expect(inPeriod('invalid', 0, now)).toBe(false);
    expect(inPeriod('2025-02-29', 0, now)).toBe(false);
    expect(inPeriod('2026-03-10', 7, new Date(NaN))).toBe(false);
  });

  it('spans twelve calendar months through leap years', () => {
    for (const now of [new Date(2024, 1, 29), new Date(2024, 2, 31)]) {
      const prior = new Date(2023, now.getMonth() + 1, 0);
      expect(inPeriod(prior.toISOString(), 365, now)).toBe(false);
      prior.setDate(prior.getDate() + 1);
      expect(inPeriod(prior.toISOString(), 365, now)).toBe(true);
    }
  });

  it('quotes CSV delimiters and neutralises formulas without exporting identifiers or annotations', () => {
    const rows = analyticsRows(submission());
    const csv = analyticsCsv([{ ...rows[1], label: 'Mock, "two"\nline' }]);
    expect(csv).toContain('"Mock, ""two""\nline"');
    expect(csv).toContain('2,DM,Syllogisms,partial,');
    expect(csv).not.toMatch(/private|answer-[ab]|Ran out of time|reason/i);
    for (const prefix of ['=', ' +', '-', '@', '\t', '\r', '\n', '\uFEFF=', '＠']) {
      const text = prefix + 'SUM(3)';
      expect(analyticsCsv([{ ...rows[0], category: text }])).toContain("'" + text);
    }
  });
});
