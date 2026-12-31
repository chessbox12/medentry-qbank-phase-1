import { expect, it } from 'vitest';
import type { ReviewQuestion } from '../../src/types.js';
import { reviewReply } from '../../src/reviewGuide.js';

const question: ReviewQuestion = {
  id: 'case', section: 'VR', category: 'T/F/CT', renderer: 'tfct', prompt: 'The venue opened in May.',
  options: [{ id: 'yes', text: 'True' }, { id: 'no', text: 'False' }, { id: 'unknown', text: "Can't Tell" }],
  correct: 'unknown', explanation: 'The article gives the year but no month.',
};

it('compares the saved choice and solution using the same labels as Review', () => {
  const reply = reviewReply(question, 'yes', false, 'Why was my answer wrong?');
  expect(reply.text).toContain('A. True');
  expect(reply.text).toContain("C. Can't Tell");
  expect(reply.text).toContain(question.explanation);
  expect(reviewReply(question, undefined, true, 'Explain').text).toContain('unavailable');
  expect(reviewReply(question, undefined, false, 'Explain').text).toContain('unanswered');
  expect(reviewReply(question, 'unknown', false, 'Explain').text).toContain('matches the solution');
  expect(reviewReply(question, 'yes', false, 'What should I practise?').links[0].to).toMatch(/^\/ucat\//);
  expect(reviewReply(question, 'yes', false, 'Calculate 18% of 250').text).toContain('= 45');
});

it('matches individual decisions by statement ID, including omitted responses', () => {
  const dm: ReviewQuestion = {
    id: 'logic', section: 'DM', category: 'Syllogisms', renderer: 'yesno', prompt: 'Which conclusions follow?',
    statements: [{ id: 's2', text: 'Some gates are locked.' }, { id: 's1', text: 'All gates are locked.' }],
    correct: { s1: 'No', s2: 'Yes' }, explanation: 'Consider both gates.',
    statementExplanations: { s2: 'The east gate is locked.', s1: 'The west gate is open.' },
  };
  const ask = (text: string) => reviewReply(dm, { s1: 'Yes' }, false, text);
  expect(ask('Statement 1').text).toContain('You left this blank.');
  expect(ask('Statement 1').text).not.toContain('west');
  expect(ask('Why was row 2 wrong?').text).toContain('You chose Yes. Correct answer — No.');
  expect(ask('Statement 2').text).toContain('The west gate is open.');
  expect(ask('Statement 3').text).toContain('1 to 2');
  expect(ask('What should I practise?').links[0].to).toContain('/syllogisms-trainer');
});
