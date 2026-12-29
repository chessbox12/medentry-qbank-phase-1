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
    expect(hasValidScore(validScore, { review: review.slice(0, 1), responses, questionIds })).toBe(false);
    expect(hasValidScore(validScore, { review: [review[0], review[0]], responses, questionIds })).toBe(false);
    expect(hasValidScore(validScore, { review, responses: { ...responses, 'score-dm-1': { s1: 'Yes', s2: 'No' } }, questionIds })).toBe(false);
  });

  it('fails closed for a malformed statement renderer with no answer key', () => {
    const malformed: ReviewQuestion = {
      id: 'score-dm-empty', section: 'DM', category: 'Synthetic', renderer: 'yesno',
      prompt: 'Malformed synthetic statements', statements: [{ id: 's1', text: 'One' }],
      correct: {}, explanation: 'Synthetic explanation.',
    };
    expect(responseOutcome(malformed, { s1: 'Yes' })).toEqual({ state: 'incorrect', earned: 0 });
  });
});
