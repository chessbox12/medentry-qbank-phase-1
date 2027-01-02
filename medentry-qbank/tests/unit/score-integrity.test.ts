import { describe, expect, it } from 'vitest';
import { hasValidScore, responseOutcome } from '../../src/scoreIntegrity.js';
import type { ResponseValue, ReviewQuestion, Score } from '../../src/types.js';

const review: ReviewQuestion[] = [
  {
    id: 'score-vr-1', section: 'VR', category: 'Synthetic', renderer: 'single',
    prompt: 'Synthetic single choice', options: [{ id: 'A', text: 'A' }, { id: 'B', text: 'B' }],
    correct: 'A', explanation: 'Synthetic explanation.',
  },
  {
    id: 'score-dm-1', section: 'DM', category: 'Synthetic', renderer: 'yesno',
    prompt: 'Synthetic statements', statements: [{ id: 's1', text: 'One' }, { id: 's2', text: 'Two' }],
    correct: { s1: 'Yes', s2: 'No' }, explanation: 'Synthetic explanation.',
  },
];
const responses: Record<string, ResponseValue> = {
  'score-vr-1': 'A',
  'score-dm-1': { s1: 'Yes' },
};
const questionIds = {
  VR: ['score-vr-1'],
  DM: ['score-dm-1'],
  QR: [],
  SJT: [],
};
const validScore: Score = {
  earned: 1.5,
  possible: 2,
  correct: 1,
  partial: 1,
  incorrect: 0,
  unanswered: 0,
  bySection: {
    VR: { earned: 1, possible: 1 },
    DM: { earned: 0.5, possible: 1 },
  },
};

describe('shared score integrity', () => {
  it('rejects incomplete or invalid answer keys even if the stored score or an omission looks plausible', () => {
    const dm = review[1];
    const full = { ...validScore, earned: 2, correct: 2, partial: 0,
      bySection: { VR: { earned: 1, possible: 1 }, DM: { earned: 1, possible: 1 } } };
    const broken: ReviewQuestion = { ...dm, correct: { s1: 'Yes' } };
    expect(hasValidScore(full, { review: [review[0], broken], responses, questionIds })).toBe(false);
    for (const item of [broken, { ...dm, statements: [dm.statements![0], dm.statements![0]] },
      { ...review[0], correct: 'missing' }]) {
      for (const answer of [undefined, {}, 'A', dm.correct]) {
        expect(responseOutcome(item, answer)).toEqual({ state: 'unavailable', earned: 0 });
      }
    }
  });

  it('accepts a self-consistent partial score with or without a review snapshot', () => {
    expect(hasValidScore(validScore)).toBe(true);
    expect(hasValidScore(validScore, { review, responses, questionIds })).toBe(true);
    expect(responseOutcome(review[1], responses['score-dm-1'])).toEqual({ state: 'partial', earned: 0.5 });
  });

  it('rejects impossible aggregate outcome counts on every surface', () => {
    expect(hasValidScore({ ...validScore, incorrect: 1 })).toBe(false);
    expect(hasValidScore({ ...validScore, earned: 1, partial: 1 })).toBe(false);
    expect(hasValidScore({ ...validScore, earned: 2, partial: 1 })).toBe(false);
  });

  it('rejects section totals that disagree with the aggregate', () => {
    expect(hasValidScore({ ...validScore, bySection: { VR: { earned: 1, possible: 1 } } })).toBe(false);
    expect(hasValidScore({ ...validScore, bySection: { ...validScore.bySection, DM: { earned: 0.4, possible: 1 } } })).toBe(false);
  });

  it('rejects an internally plausible score that disagrees with persisted outcomes', () => {
    const hostile = {
      ...validScore,
      earned: 1,
      correct: 1,
      partial: 0,
      incorrect: 1,
      bySection: { VR: { earned: 1, possible: 1 }, DM: { earned: 0, possible: 1 } },
    };
    expect(hasValidScore(hostile)).toBe(true);
    expect(hasValidScore(hostile, { review, responses, questionIds })).toBe(false);
  });

  it('rejects incomplete, duplicate or mismatched review snapshots', () => {
    // Object insertion order is not submission order. A score must refer to
    // the exact questions that the chart can open at each recorded position.
    const ids = { DM: questionIds.DM, VR: questionIds.VR, QR: [], SJT: [] };
    expect(hasValidScore(validScore, { review, responses, questionIds: ids })).toBe(true);
    expect(hasValidScore(validScore, { review: [...review].reverse(), responses, questionIds: ids })).toBe(false);
    for (const section of ['DM', 'unknown', null, ['VR']]) {
      const changed = [{ ...review[0], section }, review[1]] as ReviewQuestion[];
      expect(hasValidScore(validScore, { review: changed, responses, questionIds: ids })).toBe(false);
    }
    expect(hasValidScore(validScore, { review: review.slice(0, 1), responses, questionIds })).toBe(false);
    expect(hasValidScore(validScore, { review: [review[0], review[0]], responses, questionIds })).toBe(false);
    expect(hasValidScore(validScore, { review, responses: { ...responses, 'score-dm-1': { s1: 'Yes', s2: 'No' } }, questionIds })).toBe(false);
  });

  it('separates absent answers from damaged answers without invalidating other review targets', () => {
    expect(responseOutcome(review[0], undefined).state).toBe('unanswered');
    expect(responseOutcome(review[1], {}).state).toBe('unanswered');
    for (const value of [null, false, 7, [], ['A'], { s1: null }, { wrong: 'Yes' }, 'missing']) {
      expect(responseOutcome(review[1], value).state).toBe('unavailable');
      const damaged = { ...responses, 'score-dm-1': value } as typeof responses;
      expect(hasValidScore(validScore, { review, responses: damaged, questionIds })).toBe(false);
      expect(responseOutcome(review[0], damaged['score-vr-1']).state).toBe('correct');
    }
  });

  it('rejects malformed containers, section coercion and score attribution to another subtest', () => {
    for (const value of [null, false, 'QR', 1, []]) {
      expect(hasValidScore(validScore, { review, responses: value as unknown as typeof responses, questionIds })).toBe(false);
      expect(hasValidScore(validScore, { review, responses, questionIds: value as unknown as typeof questionIds })).toBe(false);
    }
    const full = { review, responses, questionIds, section: null, activityType: 'full' as const };
    expect(hasValidScore(validScore, full)).toBe(true);
    expect(hasValidScore(validScore, { ...full, section: ['QR'] as unknown as 'QR' })).toBe(false);
    const single = { ...full, activityType: 'practice' as const, section: 'VR' as const };
    expect(hasValidScore(validScore, single)).toBe(false);
    expect(hasValidScore(validScore, { ...full, questionIds: { ...questionIds, VR: questionIds.DM, DM: questionIds.VR } })).toBe(false);
  });

  it('does not accept corrupted answers even when unanswered totals would otherwise match', () => {
    const empty = { ...validScore, correct: 0, partial: 0, unanswered: 2, earned: 0,
      bySection: { VR: { earned: 0, possible: 1 }, DM: { earned: 0, possible: 1 } } };
    expect(hasValidScore(empty, { review, responses: {}, questionIds })).toBe(true);
    for (const value of [null, [], { s1: false }]) {
      const damaged = { 'score-dm-1': value } as unknown as typeof responses;
      expect(hasValidScore(empty, { review, responses: damaged, questionIds })).toBe(false);
      expect(hasValidScore(empty, { responses: damaged, questionIds })).toBe(false);
    }
  });

  it('fails closed for a malformed statement renderer with no answer key', () => {
    const malformed: ReviewQuestion = {
      id: 'score-dm-empty', section: 'DM', category: 'Synthetic', renderer: 'yesno',
      prompt: 'Malformed synthetic statements', statements: [{ id: 's1', text: 'One' }],
      correct: {}, explanation: 'Synthetic explanation.',
    };
    expect(responseOutcome(malformed, { s1: 'Yes' })).toEqual({ state: 'unavailable', earned: 0 });
    expect(hasValidScore({ correct: 0, incorrect: 1, partial: 0, unanswered: 0, possible: 1,
      earned: 0, bySection: { DM: { earned: 0, possible: 1 } } },
      { questionIds: { VR: [], DM: [malformed.id], QR: [], SJT: [] },
        responses: { [malformed.id]: { s1: 'Yes' } }, review: [malformed] })).toBe(false);
  });
});
