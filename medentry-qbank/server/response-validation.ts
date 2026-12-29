import type { PublicQuestion, ResponseValue } from '../src/types.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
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
