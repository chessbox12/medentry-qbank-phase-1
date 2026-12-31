import type { ResponseValue, ReviewQuestion } from './types.js';
import { studyReply } from './studyGuide.js';

type Reply = ReturnType<typeof studyReply>;
const answer = (text: string): Reply => ({ text, links: [] });

/** Only use the saved review snapshot. A deployment can change the live bank. */
export function reviewReply(question: ReviewQuestion, response: ResponseValue | undefined, unavailable: boolean,
  message: string, previous = ''): Reply {
  const text = message.trim().toLowerCase();
  const topic = question.category + ' ' + question.section;
  if (/^(what should i practi[cs]e|practi[cs]e this skill|how (can|do) i improve|strategy|tips?)[?!.]*$/.test(text)) {
    if (/assumptions?/i.test(question.category)) return {
      text: 'Find the conclusion and the reason offered for it. Turn each proposed assumption into its opposite. If the reason can no longer support the conclusion, you have found a necessary assumption.',
      links: [{ label: 'Inference', to: '/ucat/skill-trainers/inference-trainer' }, { label: 'Open Practice', to: '/ucat/qbank/practice/subtest' }],
    };
    if (/probability/i.test(question.category)) return {
      text: 'List the possible outcomes. Mark the ones that count for the event in the question. Check whether an item is put back before you calculate the next probability.',
      links: [{ label: 'Arithmetic', to: '/ucat/skill-trainers/arithmetic-trainer' }, { label: 'Open Practice', to: '/ucat/qbank/practice/subtest' }],
    };
    return studyReply(topic);
  }
  const number = text.match(/\b(?:statement|row)\s*#?\s*(\d+)\b/)?.[1];
  const compare = /\b(my answer|my choice|did i|why|answer|explain|solution|compare|evidence)\b/.test(text);
  if (!number && !compare) return studyReply(message, previous || topic);

  const explanation = question.explanation.trim();
  const missing = unavailable ? 'Your saved answer is unavailable.' : 'You left this question unanswered.';
  if (question.statements?.length && typeof question.correct === 'object') {
    const statements = question.statements;
    const index = number ? Number(number) - 1 : undefined;
    if (index !== undefined && !statements[index]) return answer('Choose a statement from 1 to ' + statements.length + '.');
    const correct = question.correct;
    const chosen = typeof response === 'object' && !unavailable ? response : {};
    const details = statements.flatMap((s, i) => {
      if (index !== undefined && i !== index) return [];
      const selection = chosen[s.id];
      const status = unavailable ? '' : selection ? 'You chose ' + selection + '. ' : 'You left this blank. ';
      const reason = question.statementExplanations?.[s.id]?.trim();
      return [`Statement ${i + 1} — ${s.text}\n${status}Correct answer — ${correct[s.id]}.${reason ? ' ' + reason : ''}`];
    });
    if (index === undefined || !question.statementExplanations?.[statements[index].id]?.trim()) details.push(explanation);
    return answer([unavailable ? missing : '', ...details].filter(Boolean).join('\n\n'));
  }
  if (number) return answer('This question has a single answer. Choose “Explain my answer” to compare your choice with the solution.');
  const option = (id: string) => {
    const i = question.options?.findIndex(o => o.id === id) ?? -1;
    if (i < 0 || !question.options) return '';
    return (question.renderer === 'tfct' ? String.fromCharCode(65 + i) : id) + '. ' + question.options[i].text;
  };
  const chosen = !unavailable && typeof response === 'string' ? option(response) : '';
  const key = typeof question.correct === 'string' ? option(question.correct) : '';
  const summary = chosen ? 'Your choice — ' + chosen : missing;
  const verdict = chosen && chosen === key ? 'Your answer matches the solution.' : key ? 'Correct answer — ' + key : '';
  return answer([summary, verdict, explanation].filter(Boolean).join('\n\n'));
}
