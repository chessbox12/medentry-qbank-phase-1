import { expect, it } from 'vitest';

const { submittedFlags, submittedQuestions } = await import('../../src/' + 'reviewSnapshot.ts');
const questionIds = { SJT: ['s1'], QR: ['q1', 'q10'], VR: ['v1'], DM: ['d1'] };
const review = ['v1', 'd1', 'q1', 'q10', 's1'].map(id => ({ id }));

it('uses submission order across sections independently of object key order and optional metadata', () => {
  expect(submittedQuestions({ questionIds, review })).toBe(review);
  const qr = review.slice(2, 4);
  expect(submittedQuestions({ questionIds: { QR: questionIds.QR }, review: qr })).toBe(qr);
});

it('never assigns saved positions to a shifted, repeated, missing or unreadable question', () => {
  for (const rows of [review.slice(1), review.slice().reverse(), [...review, ...review],
    [null, ...review.slice(1)], [review[1], ...review.slice(1)], null, {}, undefined]) {
    expect(submittedQuestions({ questionIds, review: rows })).toEqual([]);
  }
  for (const ids of [null, undefined, {}, [], { ...questionIds, DM: null }, { ...questionIds, VR: 'v1' }]) {
    expect(submittedQuestions({ questionIds: ids, review })).toEqual([]);
  }
  expect(submittedQuestions({ questionIds: { QR: ['q1', 'q1'] }, review: [review[2], review[2]] })).toEqual([]);
});

it('matches exact flagged IDs, retains valid neighbours and ignores malformed flag stores', () => {
  for (const flags of [null, undefined, true, {}, 'q10', [' ', 1, false]]) {
    expect(submittedFlags(flags).size).toBe(0);
  }
  const flags = submittedFlags(['q10', 'q10', null, 1, 's1']);
  expect(flags.size).toBe(2);
  expect(flags.has('q10')).toBe(true);
  expect(flags.has('q1')).toBe(false);
  expect(flags.has('s1')).toBe(true);
});
