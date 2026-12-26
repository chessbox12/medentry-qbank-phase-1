import { BANK_VERSION, definitions, publicQuestion, questionById, questionIds, responseScore } from '../server/fixtures';
import type { Attempt, Bootstrap, ResponseValue, Section } from './types';

const sections: Section[] = ['VR', 'DM', 'QR', 'SJT'];
const sectionNames: Record<Section, string> = {
  VR: 'Verbal Reasoning',
  DM: 'Decision Making',
  QR: 'Quantitative Reasoning',
  SJT: 'Situational Judgement',
};
const sectionDurations: Record<Section, number> = { VR: 180, DM: 180, QR: 180, SJT: 180 };
const storageKey = 'medentry-qbank-phase1-attempts';

type StartInput = {
  activityType: 'practice' | 'subtest' | 'full';
  section?: Section;
  categories?: string[];
  questionCount?: number;
  mode?: 'timed' | 'untimed';
  definitionId?: string;
  retryQuestionIds?: string[];
};

type SaveInput = {
  response?: { questionId: string; value: ResponseValue };
  toggleFlag?: string;
  currentIndex?: number;
  elapsedSeconds?: number;
  reviewMeta?: { questionId: string; note?: string; bookmarked?: boolean; mistakeReason?: string };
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

function finalize(attempt: Attempt) {
  if (attempt.status === 'submitted') return attempt;
  const now = new Date().toISOString();
  const review = sections
    .flatMap((section) => attempt.questionIds[section] ?? [])
    .map(questionById)
    .filter((question): question is NonNullable<typeof question> => Boolean(question));
  return {
    ...attempt,
    status: 'submitted' as const,
    submittedAt: now,
    updatedAt: now,
    deadline: null,
    transitionPending: false,
    score: scoreAttempt(attempt),
    review,
  };
}

function expire(attempt: Attempt) {
  if (attempt.status !== 'active' || attempt.mode !== 'timed' || !attempt.deadline || attempt.deadline > Date.now()) return attempt;
  if (attempt.activityType === 'full' && attempt.currentSection < sections.length - 1) {
    const current = sections[attempt.currentSection];
    return {
      ...attempt,
      status: 'transition' as const,
      transitionPending: true,
      deadline: null,
      lockedSections: attempt.lockedSections.includes(current) ? attempt.lockedSections : [...attempt.lockedSections, current],
      updatedAt: new Date().toISOString(),
    };
  }
  return finalize(attempt);
}

function withExpiry(id: string) {
  const record = findAttempt(id);
  const expired = expire(record.attempt);
  if (expired !== record.attempt) return { ...record, attempt: saveAttempt(record.attempts, record.index, expired) };
  return record;
}

function attemptCount(activityType: Attempt['activityType'], section: Section | null) {
  return readAttempts().filter((attempt) => attempt.activityType === activityType && attempt.section === section).length + 1;
}

function historyAttempt(attempt: Attempt): Bootstrap['attempts'][number] {
  const history: Partial<Attempt> = { ...attempt };
  delete history.questions;
  delete history.review;
  return history as Bootstrap['attempts'][number];
}

function createAttempt(input: StartInput) {
  if (input.activityType !== 'practice' && input.definitionId) {
    const attempts = readAttempts();
    const index = attempts.findIndex((attempt) => attempt.definitionId === input.definitionId && attempt.status !== 'submitted');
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
    const sectionQuestions = input.retryQuestionIds?.length
      ? input.retryQuestionIds.filter((id) => questionById(id)?.section === section)
      : questionIds(section);
    const available = input.categories?.length
      ? sectionQuestions.filter((id) => input.categories?.includes(questionById(id)?.category ?? ''))
      : sectionQuestions;
    if (!available.length) throw new Error('No eligible Phase 1 fixture questions are available');
    const count = Math.max(1, Math.min(input.questionCount ?? available.length, available.length));
    ids[section] = available.slice(0, count);
    label = `${sectionNames[section]} #${attemptCount('practice', section)}`;
    durationSeconds = Math.max(60, Math.round(count * 30));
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
    elapsedSeconds: 0,
    currentIndex: 0,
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
  return structuredClone(attempt);
}

function bootstrap(): Bootstrap {
  const attempts = readAttempts().map(expire).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  writeAttempts(attempts);
  return {
    bankVersion: BANK_VERSION,
    fixtureCounts: Object.fromEntries(sections.map((section) => [section, questionIds(section).length])) as Record<Section, number>,
    definitions,
    attempts: attempts.map(historyAttempt),
  };
}

export const demoApi = {
  bootstrap: async () => bootstrap(),
  attempt: async (id: string) => structuredClone(withExpiry(id).attempt),
  start: async (input: StartInput) => createAttempt(input),
  save: async (id: string, input: SaveInput) => {
    const record = withExpiry(id);
    let attempt = record.attempt;
    const responses = { ...attempt.responses };
    const flags = [...attempt.flags];
    const reviewMeta = { ...(attempt.reviewMeta ?? {}) };

    if (input.reviewMeta?.questionId) {
      const { questionId, ...metadata } = input.reviewMeta;
      reviewMeta[questionId] = { ...(reviewMeta[questionId] ?? {}), ...metadata };
    }
    if (attempt.status === 'active' && input.response?.questionId) {
      const currentSection = attempt.activityType === 'full' ? sections[attempt.currentSection] : attempt.section;
      if (!currentSection || !attempt.questionIds[currentSection].includes(input.response.questionId)) throw new Error('Question is not in the active section');
      responses[input.response.questionId] = input.response.value;
    }
    if (attempt.status === 'active' && input.toggleFlag) {
      const index = flags.indexOf(input.toggleFlag);
      if (index >= 0) flags.splice(index, 1); else flags.push(input.toggleFlag);
    }
    attempt = {
      ...attempt,
      responses,
      flags,
      currentIndex: attempt.status === 'active' && Number.isInteger(input.currentIndex) ? Math.max(0, Number(input.currentIndex)) : attempt.currentIndex,
      elapsedSeconds: attempt.mode === 'untimed' && Number.isFinite(input.elapsedSeconds) ? Math.max(attempt.elapsedSeconds, Number(input.elapsedSeconds)) : attempt.elapsedSeconds,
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
    return saveAttempt(record.attempts, record.index, finalize(record.attempt));
  },
  endSection: async (id: string) => {
    const record = withExpiry(id);
    const attempt = record.attempt;
    if (attempt.activityType !== 'full') throw new Error('Only full mocks have section handoffs');
    if (attempt.status === 'submitted' || attempt.status === 'transition') return structuredClone(attempt);
    if (attempt.currentSection >= sections.length - 1) return saveAttempt(record.attempts, record.index, finalize(attempt));
    const current = sections[attempt.currentSection];
    return saveAttempt(record.attempts, record.index, {
      ...attempt,
      status: 'transition',
      transitionPending: true,
      deadline: null,
      lockedSections: attempt.lockedSections.includes(current) ? attempt.lockedSections : [...attempt.lockedSections, current],
      updatedAt: new Date().toISOString(),
    });
  },
  beginSection: async (id: string) => {
    const record = withExpiry(id);
    const attempt = record.attempt;
    if (attempt.activityType !== 'full' || attempt.status !== 'transition') throw new Error('No section transition is pending');
    const currentSection = Math.min(attempt.currentSection + 1, sections.length - 1);
    return saveAttempt(record.attempts, record.index, {
      ...attempt,
      status: 'active',
      transitionPending: false,
      currentSection,
      currentIndex: 0,
      deadline: Date.now() + sectionDurations[sections[currentSection]] * 1000,
      updatedAt: new Date().toISOString(),
    });
  },
  retry: async (id: string) => {
    const attempt = withExpiry(id).attempt;
    if (attempt.status !== 'submitted') throw new Error('Submit the original attempt before retrying');
    const allIds = sections.flatMap((section) => attempt.questionIds[section] ?? []);
    const incorrect = allIds.filter((questionId) => {
      const question = questionById(questionId);
      return question && responseScore(question.correct, attempt.responses[questionId]).earned < 1;
    });
    const section = attempt.section ?? questionById(incorrect[0] ?? '')?.section;
    if (!section || !incorrect.length) throw new Error('There are no incorrect questions to retry');
    return createAttempt({ activityType: 'practice', section, mode: 'untimed', retryQuestionIds: incorrect });
  },
  remove: async (id: string) => {
    const record = findAttempt(id);
    if (record.attempt.status === 'submitted') throw new Error('Completed attempts are immutable');
    record.attempts.splice(record.index, 1);
    writeAttempts(record.attempts);
  },
};
