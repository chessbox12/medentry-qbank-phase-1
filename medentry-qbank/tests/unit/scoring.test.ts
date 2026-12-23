import { describe, expect, it } from 'vitest';
import type { ResponseValue, Section } from '../../src/types.js';
import { questionIds, responseScore } from '../../server/fixtures.js';
import { scoreAttempt } from '../../server/scoring.js';

describe('Phase 1 scoring', () => {
  it('distinguishes correct, partial, incorrect and unanswered matrix responses', () => {
    const key = { s1: 'Yes', s2: 'No', s3: 'Yes', s4: 'No', s5: 'Yes' };
    expect(responseScore(key, undefined)).toMatchObject({ earned: 0, state: 'unanswered' });
    expect(responseScore(key, { s1: 'Yes' })).toMatchObject({ earned: 0.2, state: 'partial' });
    expect(responseScore(key, { s1: 'No', s2: 'Yes', s3: 'No', s4: 'Yes', s5: 'No' })).toMatchObject({ earned: 0, state: 'incorrect' });
    expect(responseScore(key, key)).toMatchObject({ earned: 1, state: 'correct' });
  });

  it('scores section totals without inventing scaled marks', () => {
    const ids: Record<Section, string[]> = { VR: questionIds('VR').slice(0, 2), DM: [], QR: [], SJT: [] };
    const responses: Record<string, ResponseValue> = { [ids.VR[0]]: 'C', [ids.VR[1]]: 'False' };
    const score = scoreAttempt(ids, responses);
    expect(score).toMatchObject({ earned: 1, possible: 2, correct: 1, incorrect: 1, unanswered: 0 });
    expect(score.bySection.VR).toEqual({ earned: 1, possible: 2 });
  });
});
