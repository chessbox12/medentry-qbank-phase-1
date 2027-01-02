import type { PublicQuestion, ResponseValue } from '../src/types.js';

export class SavedAnswerError extends Error {
  readonly questionId: string;
  constructor(questionId: string, number: number) {
    super(`Check the saved answer for question ${number} before submitting. Your attempt has been kept.`);
    this.questionId = questionId;
  }
}

// Only include the saved position and accepted navigation targets. A jump
// from the first to the last question says nothing about the ones in between.
export function practiceVisits(stored: unknown, count: number, ...positions: number[]): number[] {
  const visits = new Set<number>();
  for (const index of [...(Array.isArray(stored) ? stored : []), ...positions]) {
    if (Number.isInteger(index) && index >= 0 && index < count) visits.add(index);
  }
  return [...visits];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// A navigation-only save can omit the answer. A malformed answer must not
// turn a combined edit into a successful navigation, flag or note update.
export function assertResponsePayload(response: unknown) {
  if (response === undefined) return;
  if (!isRecord(response) || !Object.hasOwn(response, 'questionId')
    || typeof response.questionId !== 'string' || !response.questionId.trim()
    || !Object.hasOwn(response, 'value')) {
    throw new Error('Choose a valid answer');
  }
}

// An absolute update can be replayed safely when the first response was lost.
// Keep toggleFlag for older clients but reject ambiguous requests.
export function updatedFlags(current: string[], activeIds: string[], input: { flag?: unknown; toggleFlag?: unknown }) {
  const { flag, toggleFlag } = input;
  if (flag === undefined && toggleFlag === undefined) return current;
  if (flag !== undefined && (toggleFlag !== undefined || !isRecord(flag) || typeof flag.flagged !== 'boolean')) {
    throw new Error('Choose one valid flag action');
  }
  const id = flag === undefined ? toggleFlag : flag.questionId;
  if (typeof id !== 'string' || !activeIds.includes(id)) throw new Error('Question is not in the active section');
  const flagged = flag === undefined ? !current.includes(id) : flag.flagged;
  if (!flagged) return current.filter(value => value !== id);
  return current.includes(id) ? current : [...current, id];
}

export function isValidQuestionResponse(question: PublicQuestion, value: unknown): value is ResponseValue {
  if (question.renderer === 'yesno') {
    if (!isRecord(value)) return false;
    const entries = Object.entries(value);
    if (!entries.length) return false;
    const statementIds = new Set((question.statements ?? []).map((statement) => statement.id));
    return statementIds.size > 0
      && entries.every(([statementId, answer]) => statementIds.has(statementId) && (answer === 'Yes' || answer === 'No'));
  }

  if (typeof value !== 'string') return false;
  return Boolean(question.options?.some((option) => option.id === value));
}

export function assertValidQuestionResponse(question: PublicQuestion, value: unknown): asserts value is ResponseValue {
  if (!isValidQuestionResponse(question, value)) throw new Error('Choose a valid answer');
}
