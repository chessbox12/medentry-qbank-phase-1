import { BANK_VERSION, definitions, publicQuestion, questionById, questionIds, responseScore } from '../server/fixtures';
import type { Attempt, Bootstrap, ResponseValue, Section } from './types';
import { assertValidQuestionResponse, practiceVisits, updatedFlags } from '../server/response-validation';
import { historySummary } from '../server/history';
import { practiceClocks } from '../server/practice-clock';

const clocks = practiceClocks();
function practiceNow(attempt: Attempt) {
  return attempt.activityType === 'practice' && attempt.mode === 'timed' && attempt.status === 'active'
    ? clocks.now(attempt.id) : Date.now();
}

const sections: Section[] = ['VR', 'DM', 'QR', 'SJT'];
const sectionNames: Record<Section, string> = {
  VR: 'Verbal Reasoning',
  DM: 'Decision Making',
  QR: 'Quantitative Reasoning',
  SJT: 'Situational Judgement',
};
const sectionDurations: Record<Section, number> = { VR: 180, DM: 180, QR: 180, SJT: 180 };
const practiceTiming: Record<Section, { questions: number; seconds: number }> = {
  VR: { questions: 44, seconds: 1320 },
  DM: { questions: 35, seconds: 2220 },
  QR: { questions: 36, seconds: 1560 },
  SJT: { questions: 35, seconds: 791 },
};
const storageKey = 'medentry-qbank-phase1-attempts';

function practiceDurationSeconds(section: Section, questionCount: number) {
  const timing = practiceTiming[section];
  return Math.max(1, Math.round((questionCount * timing.seconds) / timing.questions));
}

function categoryCounts(section: Section) {
  return questionIds(section).reduce<Record<string, number>>((counts, id) => {
    const category = questionById(id)?.category;
    if (category) counts[category] = (counts[category] ?? 0) + 1;
    return counts;
  }, {});
}

function allAttemptQuestionIds(attempt: Attempt) {
  return sections.flatMap((section) => attempt.questionIds[section] ?? []);
}

function activeAttemptQuestionIds(attempt: Attempt) {
  const currentSection = attempt.activityType === 'full' ? sections[attempt.currentSection] : attempt.section;
  return currentSection ? attempt.questionIds[currentSection] ?? [] : [];
}

type StartInput = {
  activityType: 'practice' | 'subtest' | 'full';
  section?: Section;
  categories?: string[];
  questionCount?: number;
  mode?: 'timed' | 'untimed';
  definitionId?: string;
  retryQuestionIds?: string[];
};

export type SaveInput = {
  response?: { questionId: string; value: ResponseValue };
  flag?: { questionId: string; flagged: boolean };
  toggleFlag?: string;
  currentIndex?: number;
  elapsedSeconds?: number;
  reviewMeta?: { questionId: string; note?: string; bookmarked?: boolean; mistakeReason?: string; reviewed?: boolean };
  mutationInitiatedAt?: number;
};

function emptyQuestionMap(): Record<Section, string[]> {
  return { VR: [], DM: [], QR: [], SJT: [] };
}

function readAttempts(): Attempt[] {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeAttempts(attempts: Attempt[]) {
  localStorage.setItem(storageKey, JSON.stringify(attempts));
}

function findAttempt(id: string) {
  const attempts = readAttempts();
  const index = attempts.findIndex((attempt) => attempt.id === id);
  if (index < 0) throw new Error('Attempt not found');
  return { attempts, index, attempt: attempts[index] };
}

function assertCurrentBank(attempt: Attempt) {
  if (attempt.status !== 'submitted' && attempt.bankVersion !== BANK_VERSION) {
    throw new Error('This unfinished attempt belongs to a different question-bank version. Clear it and start a new attempt.');
  }
}

function assertTimedPracticeMutationBoundary(attempt: Attempt, input: SaveInput, receivedAt: number) {
  const requestsActiveAttemptMutation = input.response?.questionId
    || input.toggleFlag !== undefined || input.flag !== undefined
    || input.currentIndex !== undefined;
  if (!requestsActiveAttemptMutation
    || attempt.activityType !== 'practice'
    || attempt.status !== 'active'
    || attempt.mode !== 'timed'
    || !attempt.deadline) return false;
  if (receivedAt < attempt.deadline) return false;

  const changesActiveAttempt = input.response?.questionId
    || input.toggleFlag !== undefined || input.flag !== undefined
    || (input.currentIndex !== undefined && input.currentIndex !== attempt.currentIndex);
  if (!changesActiveAttempt) return true;

  const initiatedAt = input.mutationInitiatedAt;
  const activeStartedAt = attempt.activeStartedAt ?? new Date(attempt.createdAt).getTime();
  if (!Number.isSafeInteger(initiatedAt)
    || Number(initiatedAt) < activeStartedAt
    || Number(initiatedAt) >= attempt.deadline) {
    throw new Error('This timed Practice attempt has expired. Choose untimed mode or submit for grading before changing answers.');
  }
  return true;
}

function saveAttempt(attempts: Attempt[], index: number, attempt: Attempt) {
  attempts[index] = attempt;
  writeAttempts(attempts);
  return structuredClone(attempt);
}

function scoreAttempt(attempt: Attempt) {
  const score: NonNullable<Attempt['score']> = {
    earned: 0,
    possible: 0,
    unanswered: 0,
    correct: 0,
    partial: 0,
    incorrect: 0,
    bySection: {},
  };

  for (const section of sections) {
    const ids = attempt.questionIds[section] ?? [];
    if (!ids.length) continue;
    let sectionEarned = 0;
    for (const id of ids) {
      const question = questionById(id);
      if (!question) continue;
      const result = responseScore(question.correct, attempt.responses[id]);
      score.earned += result.earned;
      score.possible += result.possible;
      sectionEarned += result.earned;
      score[result.state] += 1;
    }
    score.bySection[section] = { earned: sectionEarned, possible: ids.length };
  }
  score.earned = Number(score.earned.toFixed(2));
  return score;
}

function elapsedAtEnd(attempt: Attempt, endedAt: number) {
  if (attempt.status !== 'active' || attempt.mode !== 'timed') return attempt.elapsedSeconds;
  const currentSection = sections[Math.max(0, Math.min(sections.length - 1, attempt.currentSection))];
  const inferredStart = attempt.activityType === 'full' && attempt.currentSection > 0 && attempt.deadline
    ? attempt.deadline - sectionDurations[currentSection] * 1000
    : new Date(attempt.createdAt).getTime();
  const startedAt = attempt.activeStartedAt ?? inferredStart;
  const cappedEnd = attempt.deadline ? Math.min(endedAt, attempt.deadline) : endedAt;
  const segmentSeconds = Math.max(1, Math.ceil(Math.max(0, cappedEnd - startedAt) / 1000));
  return attempt.elapsedSeconds + segmentSeconds;
}

function finalize(attempt: Attempt, submittedAt = new Date().toISOString()) {
  if (attempt.status === 'submitted') return attempt;
  const review = sections
    .flatMap((section) => attempt.questionIds[section] ?? [])
    .map(questionById)
    .filter((question): question is NonNullable<typeof question> => Boolean(question));
  return {
    ...attempt,
    status: 'submitted' as const,
    submittedAt,
    updatedAt: submittedAt,
    deadline: null,
    activeStartedAt: null,
    elapsedSeconds: elapsedAtEnd(attempt, new Date(submittedAt).getTime()),
    transitionPending: false,
    score: scoreAttempt(attempt),
    review,
  };
}

function expire(attempt: Attempt) {
  if (attempt.status !== 'submitted' && attempt.bankVersion !== BANK_VERSION) return attempt;
  if (attempt.status !== 'active' || attempt.mode !== 'timed' || !attempt.deadline || attempt.deadline > Date.now()) return attempt;
  if (attempt.activityType === 'practice') return attempt;
  if (attempt.activityType === 'full' && attempt.currentSection < sections.length - 1) {
    const current = sections[attempt.currentSection];
    const endedAt = attempt.deadline;
    return {
      ...attempt,
      status: 'transition' as const,
      transitionPending: true,
      deadline: null,
      activeStartedAt: null,
      elapsedSeconds: elapsedAtEnd(attempt, endedAt),
      lockedSections: attempt.lockedSections.includes(current) ? attempt.lockedSections : [...attempt.lockedSections, current],
      updatedAt: new Date().toISOString(),
    };
  }
  return finalize(attempt, new Date(attempt.deadline).toISOString());
}

function withExpiry(id: string) {
  const record = findAttempt(id);
  assertCurrentBank(record.attempt);
  const expired = expire(record.attempt);
  if (expired !== record.attempt) return { ...record, attempt: saveAttempt(record.attempts, record.index, expired) };
  return record;
}

function attemptCount(activityType: Attempt['activityType'], section: Section | null) {
  return readAttempts().filter((attempt) => attempt.activityType === activityType && attempt.section === section).length + 1;
}

function createAttempt(input: StartInput) {
  assertValidStartInput(input);
  if (input.activityType !== 'practice' && input.definitionId) {
    const attempts = readAttempts();
    const index = attempts.findIndex((attempt) => attempt.activityType === input.activityType && attempt.definitionId === input.definitionId && attempt.bankVersion === BANK_VERSION && attempt.status !== 'submitted');
    if (index >= 0) {
      const current = expire(attempts[index]);
      if (current !== attempts[index]) saveAttempt(attempts, index, current);
      if (current.status !== 'submitted') return structuredClone(current);
    }
  }
  const now = new Date();
  const ids = emptyQuestionMap();
  let label: string;
  let section: Section | null = input.section ?? null;
  let mode = input.mode ?? 'timed';
  let durationSeconds: number;

  if (input.activityType === 'practice') {
    if (!section || !sections.includes(section)) throw new Error('Choose a valid subtest');
    const sectionQuestions = Array.isArray(input.retryQuestionIds)
      ? [...new Set(input.retryQuestionIds)].filter((id) => questionById(id)?.section === section)
      : questionIds(section);
    const available = input.categories?.length
      ? sectionQuestions.filter((id) => input.categories?.includes(questionById(id)?.category ?? ''))
      : sectionQuestions;
    if (!available.length) throw new Error('No eligible Phase 1 fixture questions are available');
    if (input.questionCount !== undefined && (!Number.isInteger(input.questionCount) || input.questionCount < 1)) throw new Error('Choose a valid question count');
    if (input.questionCount !== undefined && input.questionCount > available.length) {
      throw new Error(`Only ${available.length} eligible ${available.length === 1 ? 'question is' : 'questions are'} available for this selection.`);
    }
    const count = input.questionCount ?? available.length;
    ids[section] = available.slice(0, count);
    label = `${sectionNames[section]} #${attemptCount('practice', section)}`;
    durationSeconds = practiceDurationSeconds(section, count);
  } else if (input.activityType === 'subtest') {
    const definition = definitions.find((item) => item.id === input.definitionId && item.type === 'subtest');
    if (!definition?.available || !definition.section) throw new Error('This mock definition is unavailable');
    section = definition.section;
    ids[section] = questionIds(section);
    label = definition.label;
    durationSeconds = Math.min(definition.durationSeconds, Math.max(120, ids[section].length * 45));
    mode = 'timed';
  } else {
    const definition = definitions.find((item) => item.id === input.definitionId && item.type === 'full');
    if (!definition?.available) throw new Error('This full mock definition is unavailable');
    for (const value of sections) ids[value] = questionIds(value);
    label = definition.label;
    durationSeconds = sectionDurations.VR;
    mode = 'timed';
  }

  const createdAt = now.toISOString();
  const flatIds = sections.flatMap((value) => ids[value]);
  const attempt: Attempt = {
    id: crypto.randomUUID(),
    activityType: input.activityType,
    label,
    definitionId: input.definitionId ?? null,
    section,
    mode,
    status: 'active',
    bankVersion: BANK_VERSION,
    createdAt,
    updatedAt: createdAt,
    submittedAt: null,
    deadline: mode === 'timed' ? now.getTime() + durationSeconds * 1000 : null,
    activeStartedAt: now.getTime(),
    timingVersion: 1,
    elapsedSeconds: 0,
    currentIndex: 0,
    ...(input.activityType === 'practice' && { visitedIndexes: [0] }),
    currentSection: 0,
    transitionPending: false,
    questionIds: ids,
    responses: {},
    flags: [],
    lockedSections: [],
    questions: flatIds.map(questionById).filter((question): question is NonNullable<typeof question> => Boolean(question)).map(publicQuestion),
    reviewMeta: {},
  };
  writeAttempts([attempt, ...readAttempts()]);
  practiceNow(attempt);
  return structuredClone(attempt);
}

function assertValidStartInput(input: StartInput) {
  if (!input || typeof input !== 'object' || !['practice', 'subtest', 'full'].includes(input.activityType)) {
    throw new Error('Choose a valid activity type');
  }
  if (input.mode !== undefined && input.mode !== 'timed' && input.mode !== 'untimed') throw new Error('Choose a valid timing mode');
  if (input.activityType === 'practice') {
    if (input.definitionId !== undefined) throw new Error('Practice attempts cannot use a mock definition');
    if (input.categories !== undefined && (!Array.isArray(input.categories) || input.categories.some((value) => typeof value !== 'string'))) {
      throw new Error('Choose valid Practice categories');
    }
    if (input.retryQuestionIds !== undefined && (!Array.isArray(input.retryQuestionIds) || input.retryQuestionIds.some((value) => typeof value !== 'string'))) {
      throw new Error('Choose valid retry questions');
    }
    return;
  }
  if (typeof input.definitionId !== 'string' || !input.definitionId) throw new Error('Choose a valid mock definition');
  if (input.categories !== undefined || input.questionCount !== undefined || input.retryQuestionIds !== undefined) {
    throw new Error('Mock attempts cannot use Practice question selection');
  }
  if (input.mode !== undefined && input.mode !== 'timed') throw new Error('Mock attempts must be timed');
  const definition = definitions.find((item) => item.id === input.definitionId && item.type === input.activityType);
  if (!definition?.available) throw new Error(input.activityType === 'full' ? 'This full mock definition is unavailable' : 'This mock definition is unavailable');
  if (input.activityType === 'subtest' && input.section !== undefined && input.section !== definition.section) {
    throw new Error('The selected subtest does not match its mock definition');
  }
  if (input.activityType === 'full' && input.section !== undefined) throw new Error('Full mocks cannot select a single subtest');
}

function bootstrap(): Bootstrap {
  const attempts = readAttempts().map(expire).sort((left, right) => {
    const leftTime = left.status === 'submitted' ? left.submittedAt ?? left.createdAt : left.updatedAt;
    const rightTime = right.status === 'submitted' ? right.submittedAt ?? right.createdAt : right.updatedAt;
    return rightTime.localeCompare(leftTime);
  });
  writeAttempts(attempts);
  return {
    bankVersion: BANK_VERSION,
    fixtureCounts: Object.fromEntries(sections.map((section) => [section, questionIds(section).length])) as Record<Section, number>,
    categories: Object.fromEntries(sections.map((section) => [section, [...new Set(questionIds(section).map((id) => questionById(id)?.category).filter((value): value is string => Boolean(value)))] ])) as Record<Section, string[]>,
    categoryCounts: Object.fromEntries(sections.map((section) => [section, categoryCounts(section)])) as Record<Section, Record<string, number>>,
    definitions,
    attempts: attempts.map(attempt => historySummary(attempt, BANK_VERSION)),
  };
}

export const demoApi = {
  bootstrap: async () => bootstrap(),
  attempt: async (id: string) => {
    const { attempt } = withExpiry(id);
    if (attempt.activityType === 'practice' && attempt.mode === 'timed' && attempt.status === 'active') {
      return structuredClone({ ...attempt, practiceObservedAt: practiceNow(attempt) });
    }
    return structuredClone(attempt);
  },
  start: async (input: StartInput) => createAttempt(input),
  save: async (id: string, input: SaveInput) => {
    const record = withExpiry(id);
    const receivedAt = practiceNow(record.attempt);
    const reachedTimedPracticeBoundary = assertTimedPracticeMutationBoundary(record.attempt, input, receivedAt);
    if (reachedTimedPracticeBoundary
      && !input.response?.questionId
      && input.toggleFlag === undefined
      && input.flag === undefined
      && input.currentIndex === record.attempt.currentIndex
      && !input.reviewMeta?.questionId) {
      return structuredClone(record.attempt);
    }
    let attempt = record.attempt;
    const responses = { ...attempt.responses };
    const reviewMeta = { ...(attempt.reviewMeta ?? {}) };
    const allQuestionIds = new Set(allAttemptQuestionIds(attempt));
    const activeQuestionIds = activeAttemptQuestionIds(attempt);

    if (input.reviewMeta?.questionId) {
      const { questionId, ...metadata } = input.reviewMeta;
      if (!allQuestionIds.has(questionId)) throw new Error('Question is not in this attempt');
      reviewMeta[questionId] = { ...(reviewMeta[questionId] ?? {}), ...metadata };
    }
    if (attempt.status === 'active' && input.response?.questionId) {
      const currentSection = attempt.activityType === 'full' ? sections[attempt.currentSection] : attempt.section;
      if (!currentSection || !attempt.questionIds[currentSection].includes(input.response.questionId)) throw new Error('Question is not in the active section');
      const question = questionById(input.response.questionId);
      if (!question) throw new Error('Question is not in the active section');
      assertValidQuestionResponse(question, input.response.value);
      responses[input.response.questionId] = input.response.value;
    }
    const flags = attempt.status === 'active' ? updatedFlags(attempt.flags, activeQuestionIds, input) : attempt.flags;
    let currentIndex = attempt.currentIndex;
    if (attempt.status === 'active' && input.currentIndex !== undefined) {
      if (!Number.isInteger(input.currentIndex) || input.currentIndex < 0 || input.currentIndex >= activeQuestionIds.length) {
        throw new Error('Question index is outside the active section');
      }
      currentIndex = input.currentIndex;
    }
    attempt = {
      ...attempt,
      responses,
      flags,
      currentIndex,
      ...(attempt.activityType === 'practice' && attempt.status === 'active' && {
        visitedIndexes: practiceVisits(attempt.visitedIndexes, activeQuestionIds.length, attempt.currentIndex, currentIndex),
      }),
      elapsedSeconds: attempt.status === 'active' && attempt.mode === 'untimed' && Number.isFinite(input.elapsedSeconds) ? Math.max(attempt.elapsedSeconds, Number(input.elapsedSeconds)) : attempt.elapsedSeconds,
      reviewMeta,
      updatedAt: new Date().toISOString(),
    };
    return saveAttempt(record.attempts, record.index, attempt);
  },
  submit: async (id: string) => {
    const record = withExpiry(id);
    if (record.attempt.activityType === 'full' && record.attempt.currentSection < sections.length - 1 && record.attempt.status !== 'submitted') {
      throw new Error('Complete each full-mock section before final submission');
    }
    const result = saveAttempt(record.attempts, record.index,
      finalize(record.attempt, new Date(practiceNow(record.attempt)).toISOString()));
    clocks.release(id);
    return result;
  },
  switchToUntimed: async (id: string) => {
    const record = withExpiry(id);
    const attempt = record.attempt;
    if (attempt.activityType !== 'practice' || attempt.status !== 'active' || attempt.mode !== 'timed') {
      throw new Error('Only an active timed Practice attempt can switch to untimed mode');
    }
    const switchedAt = practiceNow(attempt);
    if (!attempt.deadline || attempt.deadline > switchedAt) {
      throw new Error('Timed mode can only be changed after time expires');
    }
    const startedAt = attempt.activeStartedAt ?? new Date(attempt.createdAt).getTime();
    const elapsedSeconds = attempt.elapsedSeconds
      + Math.max(1, Math.ceil(Math.max(0, switchedAt - startedAt) / 1000));
    const result = saveAttempt(record.attempts, record.index, {
      ...attempt,
      mode: 'untimed',
      deadline: null,
      activeStartedAt: null,
      elapsedSeconds,
      updatedAt: new Date(switchedAt).toISOString(),
    });
    clocks.release(id);
    return result;
  },
  endSection: async (id: string) => {
    const record = withExpiry(id);
    const attempt = record.attempt;
    if (attempt.activityType !== 'full') throw new Error('Only full mocks have section handoffs');
    if (attempt.status === 'submitted' || attempt.status === 'transition') return structuredClone(attempt);
    if (attempt.currentSection >= sections.length - 1) return saveAttempt(record.attempts, record.index, finalize(attempt));
    const current = sections[attempt.currentSection];
    const endedAt = Date.now();
    return saveAttempt(record.attempts, record.index, {
      ...attempt,
      status: 'transition',
      transitionPending: true,
      deadline: null,
      activeStartedAt: null,
      elapsedSeconds: elapsedAtEnd(attempt, endedAt),
      lockedSections: attempt.lockedSections.includes(current) ? attempt.lockedSections : [...attempt.lockedSections, current],
      updatedAt: new Date().toISOString(),
    });
  },
  beginSection: async (id: string) => {
    const record = withExpiry(id);
    const attempt = record.attempt;
    if (attempt.activityType !== 'full' || attempt.status !== 'transition') throw new Error('No section transition is pending');
    const currentSection = Math.min(attempt.currentSection + 1, sections.length - 1);
    const activeStartedAt = Date.now();
    return saveAttempt(record.attempts, record.index, {
      ...attempt,
      status: 'active',
      transitionPending: false,
      currentSection,
      currentIndex: 0,
      deadline: activeStartedAt + sectionDurations[sections[currentSection]] * 1000,
      activeStartedAt,
      updatedAt: new Date().toISOString(),
    });
  },
  retry: async (id: string) => {
    const attempt = withExpiry(id).attempt;
    if (attempt.status !== 'submitted') throw new Error('Submit the original attempt before retrying');
    const reviewed = new Map((attempt.review ?? []).map((question) => [question.id, question]));
    const allIds = sections.flatMap((section) => attempt.questionIds[section] ?? []);
    const incorrect = allIds.filter((questionId) => {
      const question = reviewed.get(questionId);
      return question && responseScore(question.correct, attempt.responses[questionId]).earned < 1;
    });
    const section = attempt.section ?? reviewed.get(incorrect[0] ?? '')?.section;
    if (!section || !incorrect.length) throw new Error('There are no incorrect questions to retry');
    return createAttempt({ activityType: 'practice', section, mode: 'untimed', retryQuestionIds: incorrect });
  },
  remove: async (id: string) => {
    const record = findAttempt(id);
    if (record.attempt.status === 'submitted') throw new Error('Completed attempts are immutable');
    record.attempts.splice(record.index, 1);
    writeAttempts(record.attempts);
    clocks.release(id);
  },
};
