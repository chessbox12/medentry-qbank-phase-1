import { describe, expect, it } from 'vitest';
import { questionById } from '../../server/fixtures.js';
import { isValidQuestionResponse } from '../../server/response-validation.js';

function question(id: string) {
  const value = questionById(id);
  if (!value) throw new Error(`Missing fixture ${id}`);
  return value;
}

describe('question response validation', () => {
  it('accepts only declared option identifiers for option-based renderers', () => {
    for (const [id, valid] of [
      ['fx-vr-01', 'C'],
      ['fx-vr-05-v2', 'True'],
      ['fx-qr-01', 'B'],
      ['fx-sjt-01', 'A'],
    ]) {
      expect(isValidQuestionResponse(question(id), valid)).toBe(true);
      expect(isValidQuestionResponse(question(id), 'unknown-option')).toBe(false);
      expect(isValidQuestionResponse(question(id), '')).toBe(false);
      expect(isValidQuestionResponse(question(id), { A: 'selected' })).toBe(false);
    }
  });

  it('accepts valid partial five-statement progress and rejects malformed maps', () => {
    const dm = question('fx-dm-01');
    expect(isValidQuestionResponse(dm, { s1: 'Yes' })).toBe(true);
    expect(isValidQuestionResponse(dm, { s1: 'Yes', s2: 'No', s3: 'Yes', s4: 'No', s5: 'Yes' })).toBe(true);

    for (const invalid of [
      {},
      { s1: 'Maybe' },
      { unknown: 'Yes' },
      { s1: 'Yes', unknown: 'No' },
      ['Yes'],
      'Yes',
      null,
    ]) expect(isValidQuestionResponse(dm, invalid)).toBe(false);
  });
});
