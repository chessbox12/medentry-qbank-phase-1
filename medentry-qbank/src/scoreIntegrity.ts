import type { Attempt, ResponseValue, ReviewQuestion, Score, Section } from './types.js';
import { isValidQuestionResponse } from '../server/response-validation.js';

type Outcome = { state: 'correct' | 'partial' | 'incorrect' | 'unanswered' | 'unavailable'; earned: number };
type ScoreEvidence = Pick<Attempt, 'questionIds' | 'responses'> & Partial<Pick<Attempt, 'section' | 'activityType' | 'review'>>;

const aggregateTolerance = 0.011;
const exactTolerance = 0.000_001;

export function validSection(value: unknown): value is Section {
  return value === 'VR' || value === 'DM' || value === 'QR' || value === 'SJT';
}

export function validResponseMap(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validResponse(value: unknown): value is ResponseValue {
  return typeof value === 'string' || (validResponseMap(value) &&
    Object.values(value).every(answer => answer === 'Yes' || answer === 'No'));
}

export function validResponses(value: unknown): value is Record<string, ResponseValue> {
  return validResponseMap(value) && Object.values(value).every(validResponse);
}

export function responseOutcome(question: ReviewQuestion, response: unknown): Outcome {
  // Partial student responses are valid. A partial answer key cannot
  // establish a denominator, even when the question was skipped.
  const correct = question.correct;
  const choices = question.renderer === 'yesno' ? question.statements : question.options;
  if (!Array.isArray(choices) || !choices.length ||
      choices.some(item => !item || typeof item.id !== 'string' || !item.id.trim()) ||
      new Set(choices.map(item => item.id)).size !== choices.length ||
      !isValidQuestionResponse(question, correct) ||
      (question.renderer === 'yesno' && Object.keys(correct).length !== choices.length)) {
    return { state: 'unavailable', earned: 0 };
  }
  // A damaged answer is neither an omitted answer nor a known wrong one.
  if (response === undefined) return { state: 'unanswered', earned: 0 };
  if (!validResponse(response)) return { state: 'unavailable', earned: 0 };
  if (isUnanswered(response)) return { state: 'unanswered', earned: 0 };
  if (!isValidQuestionResponse(question, response)) return { state: 'unavailable', earned: 0 };
  if (typeof correct === 'string') {
    return response === correct ? { state: 'correct', earned: 1 } : { state: 'incorrect', earned: 0 };
  }
  if (typeof response !== 'object') return { state: 'incorrect', earned: 0 };
  const keys = Object.keys(correct);
  if (!keys.length) return { state: 'incorrect', earned: 0 };
  const hits = keys.filter((key) => response[key] === correct[key]).length;
  return hits === keys.length
    ? { state: 'correct', earned: 1 }
    : hits > 0
      ? { state: 'partial', earned: hits / keys.length }
      : { state: 'incorrect', earned: 0 };
}

export function hasValidScore(
  score: Score | undefined,
  evidence?: ScoreEvidence,
): score is Score {
  if (!score || !Number.isFinite(score.earned) || !Number.isInteger(score.possible)
    || score.earned < 0 || score.possible <= 0 || score.earned > score.possible) return false;

  const counts = [score.correct, score.partial, score.incorrect, score.unanswered];
  if (counts.some((count) => !Number.isInteger(count) || count < 0)) return false;
  if (counts.reduce((total, count) => total + count, 0) !== score.possible) return false;

  if (score.earned + exactTolerance < score.correct || score.earned - exactTolerance > score.correct + score.partial) return false;
  if (score.partial === 0 && Math.abs(score.earned - score.correct) > exactTolerance) return false;
  if (score.partial > 0
    && (score.earned <= score.correct + exactTolerance || score.earned >= score.correct + score.partial - exactTolerance)) return false;

  if (!score.bySection || typeof score.bySection !== 'object' || Array.isArray(score.bySection)) return false;
  const sectionEntries = Object.entries(score.bySection) as [Section, { earned: number; possible: number }][];
  if (sectionEntries.some(([key, section]) => !validSection(key) || !section || !Number.isFinite(section.earned)
    || !Number.isInteger(section.possible) || section.earned < 0 || section.possible <= 0 || section.earned > section.possible)) return false;
  if (sectionEntries.length) {
    const sectionPossible = sectionEntries.reduce((total, [, section]) => total + section.possible, 0);
    const sectionEarned = sectionEntries.reduce((total, [, section]) => total + section.earned, 0);
    if (sectionPossible !== score.possible || Math.abs(sectionEarned - score.earned) > aggregateTolerance) return false;
  }

  if (!evidence) return true;
  const attemptIdsBySection = evidence.questionIds;
  if (!validResponses(evidence.responses) || !validResponseMap(attemptIdsBySection)) return false;
  if (evidence.activityType === 'full' ? evidence.section !== null
    : (evidence.activityType !== undefined || evidence.section !== undefined) && !validSection(evidence.section)) return false;
  if (Object.entries(attemptIdsBySection).some(([section, ids]) =>
    !validSection(section) || !Array.isArray(ids) || ids.some(id => typeof id !== 'string' || !id.trim())
    || (evidence.section && section !== evidence.section && ids.length > 0))) return false;
  // Results links use the submitted section sequence, regardless of the
  // order in which an adapter serialised the questionIds object.
  const attemptIds = (['VR', 'DM', 'QR', 'SJT'] as const).flatMap(section => attemptIdsBySection[section] ?? []);
  if (attemptIds.length !== score.possible || new Set(attemptIds).size !== attemptIds.length) return false;
  const attemptIdSet = new Set(attemptIds);
  if (Object.keys(evidence.responses).some((questionId) => !attemptIdSet.has(questionId))) return false;
  const answeredCount = attemptIds.filter((questionId) => !isUnanswered(evidence.responses[questionId])).length;
  if (score.unanswered !== score.possible - answeredCount
    || score.correct + score.partial + score.incorrect !== answeredCount) return false;

  const expectedSectionEntries = (Object.keys(attemptIdsBySection) as Section[])
    .filter((section) => (attemptIdsBySection[section] ?? []).length > 0);
  if (expectedSectionEntries.length !== sectionEntries.length) return false;
  if (expectedSectionEntries.some((section) => score.bySection[section]?.possible !== attemptIdsBySection[section].length)) return false;

  const review = evidence.review;
  const responses = evidence.responses;
  if (review === undefined) return true;
  if (!Array.isArray(review) || review.length !== score.possible || review.some((question, index) =>
    !question || question.id !== attemptIds[index] || !validSection(question.section)
    || !attemptIdsBySection[question.section]?.includes(question.id))) return false;

  const derived = {
    earned: 0,
    correct: 0,
    partial: 0,
    incorrect: 0,
    unanswered: 0,
    bySection: {} as Partial<Record<Section, { earned: number; possible: number }>>,
  };
  for (const question of review) {
    const outcome = responseOutcome(question, responses[question.id]);
    if (outcome.state === 'unavailable') return false;
    derived.earned += outcome.earned;
    derived[outcome.state] += 1;
    const section = derived.bySection[question.section] ?? { earned: 0, possible: 0 };
    section.earned += outcome.earned;
    section.possible += 1;
    derived.bySection[question.section] = section;
  }
  const roundedEarned = Number(derived.earned.toFixed(2));
  if (Math.abs(roundedEarned - score.earned) > aggregateTolerance
    || derived.correct !== score.correct
    || derived.partial !== score.partial
    || derived.incorrect !== score.incorrect
    || derived.unanswered !== score.unanswered) return false;

  const derivedSections = Object.entries(derived.bySection) as [Section, { earned: number; possible: number }][];
  if (sectionEntries.length !== derivedSections.length) return false;
  return derivedSections.every(([section, expected]) => {
    const actual = score.bySection[section];
    return Boolean(actual
      && actual.possible === expected.possible
      && Math.abs(actual.earned - expected.earned) <= aggregateTolerance);
  });
}

// Earlier saves can explicitly record an omitted answer. A corrupt null
// or array must not be scored as an intentional omission.
export function isUnanswered(response: unknown) {
  return response === undefined || response === '' || (validResponseMap(response) && Object.keys(response).length === 0);
}
