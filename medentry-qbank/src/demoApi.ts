import { adaptPool, checkPracticeOptions, questionLoad, type Challenge } from './adaptivePractice.js';
import { BANK_VERSION, definitions, publicQuestion, questionIds as rehearsalIds, responseScore } from '../server/fixtures.js';
import { activePracticeQuestion, practiceIds as questionIds, practiceQuestion as questionById, retryableIds } from './practiceBank.js';
import type { Attempt, Bootstrap, ResponseValue, Section } from './types.js';
import { assertMockSection } from '../server/mock-section.js';
import { isUnanswered } from './scoreIntegrity.js';
import { assertValidQuestionResponse, isValidQuestionResponse, practiceVisits, SavedAnswerError, updatedFlags } from '../server/response-validation.js';
import { AttemptCompleted, AttemptMissing, historySummary, practiceCoverage } from '../server/history.js';
import { practiceClocks } from '../server/practice-clock.js';
import { practiceFilter } from '../server/practice-selection.js';
import { activePracticeIds, completePassageGroups, retrySelection, leastSeenFirst, practiceAvailability, readableQuestion, readableReview, retryInventory, validateDmCategories, validatePracticeCount } from '../server/practice-selection.js';

const clocks = practiceClocks();
// Another tab can start the next section while this tab still has an
// elapsed-time anchor for the previous one.
function clockKey(attempt: Attempt) {
  return attempt.activityType === 'full' ? attempt.id + ':' + attempt.currentSection : attempt.id;
}
function timedNow(attempt: Attempt) {
  return attempt.mode === 'timed' && attempt.status === 'active'
    ? clocks.now(clockKey(attempt)) : Date.now();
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

function remainingPracticeIds(section: Section, attempts: Attempt[], categories?: string[], challenge?: Challenge) {
  const reserved = new Set(attempts.filter(a => a.activityType === 'practice' && a.status === 'active'
    && a.practiceReserved && a.bankVersion === BANK_VERSION && a.section === section).flatMap(a => a.questionIds[section]));
  const available = adaptPool(questionIds(section).filter(id => !reserved.has(id)), challenge, id => {
    const item=questionById(id);
    return item && { category:item.category, groupId:item.groupId, load:questionLoad(item) };
  });
  const completed = attempts.filter(a => a.activityType === 'practice' && a.status === 'submitted'
    && a.bankVersion === BANK_VERSION && a.section === section);
  // A paused retry may reserve just one item from a passage or scenario.
  // Never fill an ordinary unit with fragments of two different groups.
  const eligible = section === 'VR' || section === 'SJT' ? wholeUnits(section, available) : available;
  if ((section === 'QR' || section === 'DM') && categories && categories.length > 1
    && categories.length < Object.keys(categoryCounts(section)).length) {
    // For short mixed sets, give each selected topic a turn before repeating
    // one. Keep previously unseen questions ahead of repeat exposures.
    const history = completed.map(a => a.questionIds[section]);
    const groups = new Map(categories.map(category => [category, [] as string[]]));
    for (const id of leastSeenFirst(eligible, history, () => undefined)) {
      groups.get(questionById(id)!.category)?.push(id);
    }
    const mixed: string[] = [];
    for (let i = 0; ; i++) {
      const before = mixed.length;
      for (const group of groups.values()) if (i < group.length) mixed.push(group[i]);
      if (before === mixed.length) break;
    }
    return leastSeenFirst(mixed, history, () => undefined);
  }
  return leastSeenFirst(eligible, completed.map(a => a.questionIds[section]), id => questionById(id)?.groupId);
}

function wholeUnits(section: 'VR' | 'SJT', available: string[]) {
  const eligible = new Set(completePassageGroups(questionIds(section), available, questionById).flat());
  return available.filter(id => eligible.has(id));
}

function passageSelection(attempts: Attempt[]) {
  const available = remainingPracticeIds('VR', attempts);
  const contract = (ids: string[]) => {
    const counts = Array.from({ length: wholeUnits('VR', ids).length / 4 }, (_, i) => 4 * (i + 1));
    return { counts, unitQuestionCounts: counts };
  };
  return { all: contract(available), categories: Object.fromEntries(Object.keys(categoryCounts('VR')).map(category =>
    [category, contract(available.filter(id => questionById(id)?.category === category))])) };
}

function categoryCounts(section: Section, ids = questionIds(section)) {
  return ids.reduce<Record<string, number>>((counts, id) => {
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
  challenge?: Challenge;
  extraTime?: number;
  expectedBankVersion?: string;
};

export type SaveInput = {
  expectedSectionIndex?: number;
  reserveQuestions?: boolean;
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

type AttemptStore = { attempts: Attempt[]; unreadable: unknown[]; raw: string | null };

// A mock can be graded automatically on any read. Keep damaged, unfinished
// mocks in storage without grading them or blocking the rest of History.
// Practice and submitted snapshots retain their per-question recovery paths.
function readableAttempt(row: unknown): row is Attempt {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return false;
  const a = row as Attempt;
  if (typeof a.id !== 'string' || !a.id.trim() || typeof a.label !== 'string'
    || !['practice', 'subtest', 'full'].includes(a.activityType)
    || (a.activityType === 'full' ? a.section != null : !a.section || !sections.includes(a.section))
    || !Number.isInteger(a.currentSection) || !sections[a.currentSection]
    || !['active', 'submitted', 'transition'].includes(a.status)
    || typeof a.createdAt !== 'string' || typeof a.updatedAt !== 'string'
    || (a.submittedAt != null && typeof a.submittedAt !== 'string')
    || !a.questionIds || typeof a.questionIds !== 'object' || Array.isArray(a.questionIds)
    || !Object.values(a.questionIds).every(ids => Array.isArray(ids) && ids.every(id => typeof id === 'string'))
    || !Array.isArray(a.flags) || a.flags.some(id => typeof id !== 'string')) return false;
  if (a.status === 'submitted') return true;
  const section = a.activityType === 'full' ? sections[a.currentSection] : a.section;
  const ids = allAttemptQuestionIds(a);
  const timed = a.status === 'active' && a.mode === 'timed';
  return !!section && sections.includes(section) && !!a.questionIds[section]?.length
    && (a.mode === 'timed' || (a.mode === 'untimed' && a.activityType === 'practice'))
    && (a.status !== 'transition' || a.activityType === 'full')
    && Number.isInteger(a.currentIndex) && a.currentIndex >= 0 && a.currentIndex < a.questionIds[section].length
    && Array.isArray(a.questions) && a.questions.length === ids.length && new Set(ids).size === ids.length
    && a.questions.every((q, i) => readableQuestion(q) && q.id === ids[i] && a.questionIds[q.section]?.includes(q.id))
    && !!a.responses && typeof a.responses === 'object' && !Array.isArray(a.responses)
    && Object.keys(a.responses).every(id => ids.includes(id))
    && (a.activityType === 'practice' || a.bankVersion !== BANK_VERSION
      || Object.entries(a.responses).every(([id, value]) => {
        const question = a.questions.find(q => q.id === id);
        return !!question && isValidQuestionResponse(question, value);
      }))
    && Array.isArray(a.lockedSections) && a.lockedSections.every(s => sections.includes(s))
    && Number.isFinite(a.elapsedSeconds) && a.elapsedSeconds >= 0
    && (a.activeStartedAt == null || Number.isFinite(a.activeStartedAt))
    && (timed ? a.deadline != null && Number.isFinite(a.deadline) && a.deadline > 0 && a.deadline < 8.64e15 : a.deadline == null);
}

function readAttempts(): AttemptStore {
  const raw = localStorage.getItem(storageKey);
  let values: unknown;
  try { values = raw === null ? [] : JSON.parse(raw); }
  catch { throw new Error('Saved practice history is unreadable. The original data has been kept.'); }
  if (!Array.isArray(values)) throw new Error('Saved practice history has an unknown format. The original data has been kept.');
  const attempts: Attempt[] = [];
  const unreadable: unknown[] = [];
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const entry of values) {
    if (typeof entry?.id !== 'string') continue;
    if (seen.has(entry.id)) duplicates.add(entry.id);
    seen.add(entry.id);
  }
  for (const entry of values) {
    if (readableAttempt(entry) && !duplicates.has(entry.id)) attempts.push(entry);
    else unreadable.push(entry);
  }
  return { attempts, unreadable, raw };
}

function writeAttempts(store: AttemptStore, allowPendingExpiry = false) {
  const saved = JSON.stringify([...store.attempts, ...store.unreadable]);
  if (store.raw !== localStorage.getItem(storageKey)) {
    throw new Error('Practice history changed in another tab. Refresh before trying again.');
  }
  try { localStorage.setItem(storageKey, saved); }
  catch (error) {
    // Expiry can be recomputed from the original deadline on the next read.
    // User mutations and stale-tab conflicts must still fail explicitly.
    if (allowPendingExpiry) return false;
    throw error;
  }
  store.raw = saved;
  // Retain the anchor when a quota error leaves expiry pending on disk.
  for (const attempt of store.attempts) {
    if (attempt.status !== 'active' || attempt.mode !== 'timed') clocks.release(clockKey(attempt));
  }
  return true;
}

function findAttempt(id: string, operation?: 'remove') {
  const store = readAttempts();
  const { attempts } = store;
  const index = attempts.findIndex((attempt) => attempt.id === id);
  if (index < 0 && operation === 'remove') {
    if (store.unreadable.some(value => value && typeof value === 'object' && 'id' in value && value.id === id)) {
      throw new Error('Attempt not found in readable history. The unreadable entry has been kept.');
    }
    throw new AttemptMissing();
  }
  if (index < 0) throw new Error('Attempt not found');
  return { store, index, attempt: attempts[index] };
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

function saveAttempt(store: AttemptStore, index: number, attempt: Attempt) {
  store.attempts[index] = attempt;
  writeAttempts(store);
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
      if (!question) throw new Error('A saved question is unavailable. Your attempt has been kept.');
      if (!isUnanswered(attempt.responses[id]) && !isValidQuestionResponse(question, attempt.responses[id])) {
        throw new SavedAnswerError(id, score.possible + 1);
      }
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
  if (attempt.activityType === 'practice') return attempt;
  if (attempt.status !== 'active' || attempt.mode !== 'timed' || !attempt.deadline || attempt.deadline > timedNow(attempt)) return attempt;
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
      updatedAt: new Date(endedAt).toISOString(),
    };
  }
  return finalize(attempt, new Date(attempt.deadline).toISOString());
}

function withExpiry(id: string, readOnly = false) {
  const record = findAttempt(id);
  assertCurrentBank(record.attempt);
  const expired = expire(record.attempt);
  if (expired !== record.attempt) {
    record.store.attempts[record.index] = expired;
    writeAttempts(record.store, readOnly);
    return { ...record, attempt: expired };
  }
  return record;
}

function createAttempt(input: StartInput) {
  assertValidStartInput(input);
  const store = readAttempts();
  const { attempts } = store;
  if (input.activityType !== 'practice' && input.definitionId) {
    const expectedSection = definitions.find(d => d.id === input.definitionId && d.type === input.activityType)?.section ?? null;
    const index = attempts.findIndex(attempt => attempt.activityType === input.activityType && attempt.definitionId === input.definitionId
      && attempt.section === expectedSection && attempt.bankVersion === BANK_VERSION && attempt.status !== 'submitted');
    if (index >= 0) {
      const current = expire(attempts[index]);
      if (current !== attempts[index]) saveAttempt(store, index, current);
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
    if (section === 'DM') validateDmCategories(input.categories, Object.keys(categoryCounts(section)));
    const sectionQuestions = input.retryQuestionIds === undefined ? remainingPracticeIds(section, attempts, input.categories, input.challenge)
      : activePracticeIds(retryableIds(section), input.retryQuestionIds);
    const available = input.categories?.length
      ? sectionQuestions.filter((id) => input.categories?.includes(questionById(id)?.category ?? ''))
      : sectionQuestions;
    if (!available.length) throw new Error('No eligible practice questions are available');
    const count = validatePracticeCount(input.questionCount, available.length, practiceTiming[section].questions);
    ids[section] = available.slice(0, count);
    const nextNumber = attempts.filter(a => a.activityType === 'practice' && a.section === section).length + 1;
    label = `${sectionNames[section]} #${nextNumber}`;
    durationSeconds = Math.round(practiceDurationSeconds(section, count) * (input.extraTime ?? 1));
  } else if (input.activityType === 'subtest') {
    const definition = definitions.find((item) => item.id === input.definitionId && item.type === 'subtest');
    if (!definition?.available || !definition.section) throw new Error('This mock definition is unavailable');
    section = definition.section;
    ids[section] = rehearsalIds(section);
    label = definition.label;
    durationSeconds = Math.min(definition.durationSeconds, Math.max(120, ids[section].length * 45));
    mode = 'timed';
  } else {
    const definition = definitions.find((item) => item.id === input.definitionId && item.type === 'full');
    if (!definition?.available) throw new Error('This full mock definition is unavailable');
    for (const value of sections) ids[value] = rehearsalIds(value);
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
    ...(input.activityType === 'practice' && section && {
      practiceFilter: practiceFilter(section, input.categories, Object.keys(categoryCounts(section)), input.retryQuestionIds !== undefined),
    }),
    currentSection: 0,
    transitionPending: false,
    questionIds: ids,
    responses: {},
    flags: [],
    lockedSections: [],
    questions: flatIds.map(questionById).filter((question): question is NonNullable<typeof question> => Boolean(question)).map(publicQuestion),
    reviewMeta: {},
  };
  attempts.unshift(attempt);
  writeAttempts(store);
  timedNow(attempt);
  return structuredClone(attempt);
}

function assertValidStartInput(input: StartInput) {
  if (!input || typeof input !== 'object' || !['practice', 'subtest', 'full'].includes(input.activityType)) {
    throw new Error('Choose a valid activity type');
  }
  checkPracticeOptions(input);
  if (input.mode !== undefined && input.mode !== 'timed' && input.mode !== 'untimed') throw new Error('Choose a valid timing mode');
  if (input.activityType === 'practice') {
    if (input.definitionId !== undefined) throw new Error('Practice attempts cannot use a mock definition');
    if (input.expectedBankVersion !== undefined && input.expectedBankVersion !== BANK_VERSION) {
      throw new Error('The question bank has changed. Reload QBank before starting Practice.');
    }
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
  const store = readAttempts();
  const attempts = store.attempts.map(expire);
  let pendingExpiry = false;
  if (attempts.some((a, i) => a !== store.attempts[i])) {
    store.attempts = [...attempts];
    pendingExpiry = !writeAttempts(store, true);
  }
  attempts.sort((left, right) => {
    const leftTime = left.status === 'submitted' ? left.submittedAt ?? left.createdAt : left.updatedAt;
    const rightTime = right.status === 'submitted' ? right.submittedAt ?? right.createdAt : right.updatedAt;
    return rightTime.localeCompare(leftTime);
  });
  const retry = retryInventory(sections, BANK_VERSION, activePracticeQuestion);
  const history = attempts.map(attempt => historySummary(attempt, BANK_VERSION, retry.include(attempt), activePracticeQuestion));
  return {
    ...(store.unreadable.length && { unreadableAttempts: store.unreadable.length }),
    ...(pendingExpiry && { pendingExpiry }),
    bankVersion: BANK_VERSION,
    retryAvailability: retry.counts,
    ...practiceCoverage(sections, history, BANK_VERSION, questionIds, categoryCounts),
    practiceSelection: { VR: passageSelection(attempts) },
    fixtureCounts: Object.fromEntries(sections.map((section) => [section, questionIds(section).length])) as Record<Section, number>,
    categories: Object.fromEntries(sections.map((section) => [section, [...new Set(questionIds(section).map((id) => questionById(id)?.category).filter((value): value is string => Boolean(value)))] ])) as Record<Section, string[]>,
    categoryCounts: Object.fromEntries(sections.map((section) => [section, categoryCounts(section)])) as Record<Section, Record<string, number>>,
    definitions,
    practiceAvailability: practiceAvailability(sections, questionIds, section => remainingPracticeIds(section, attempts), categoryCounts),
    attempts: history,
  };
}

export const demoApi = {
  bootstrap: async () => bootstrap(),
  // Use a single immutable-by-convention snapshot while building a local
  // report. Looking up every attempt separately would reparse all of storage
  // for each result. The normal attempt endpoint still owns active timers.
  submittedReviews: () => new Map(readAttempts().attempts
    .filter(attempt => attempt.status === 'submitted')
    .map(attempt => [attempt.id, attempt])),
  attempt: async (id: string) => {
    const { attempt } = withExpiry(id, true);
    if (attempt.mode === 'timed' && attempt.status === 'active') {
      return structuredClone({ ...attempt, practiceObservedAt: timedNow(attempt) });
    }
    const snapshot = structuredClone(attempt);
    // Older rehearsals stored illustrative percentages. Do not present
    // these as poll evidence or rewrite the original record on read.
    if (!readableReview(snapshot.review)) delete snapshot.review;
    else for (const question of snapshot.review) delete question.polls;
    return snapshot;
  },
  start: async (input: StartInput) => createAttempt(input),
  save: async (id: string, input: SaveInput) => {
    const record = withExpiry(id);
    if (record.attempt.activityType === 'full') {
      assertMockSection(input.expectedSectionIndex, record.attempt.currentSection, record.attempt.status === 'active');
    }
    const receivedAt = timedNow(record.attempt);
    const reachedTimedPracticeBoundary = assertTimedPracticeMutationBoundary(record.attempt, input, receivedAt);
    if (reachedTimedPracticeBoundary
      && input.reserveQuestions !== true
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
        ...(input.reserveQuestions === true && { practiceReserved: true }),
        visitedIndexes: practiceVisits(attempt.visitedIndexes, activeQuestionIds.length, attempt.currentIndex, currentIndex),
      }),
      elapsedSeconds: attempt.status === 'active' && attempt.mode === 'untimed' && Number.isFinite(input.elapsedSeconds) ? Math.max(attempt.elapsedSeconds, Number(input.elapsedSeconds)) : attempt.elapsedSeconds,
      reviewMeta,
      updatedAt: new Date().toISOString(),
    };
    return saveAttempt(record.store, record.index, attempt);
  },
  submit: async (id: string) => {
    const record = withExpiry(id);
    if (record.attempt.activityType === 'full' && record.attempt.currentSection < sections.length - 1 && record.attempt.status !== 'submitted') {
      throw new Error('Complete each full-mock section before final submission');
    }
    return saveAttempt(record.store, record.index,
      finalize(record.attempt, new Date(timedNow(record.attempt)).toISOString()));
  },
  switchToUntimed: async (id: string) => {
    const record = withExpiry(id);
    const attempt = record.attempt;
    if (attempt.activityType !== 'practice' || attempt.status !== 'active' || attempt.mode !== 'timed') {
      throw new Error('Only an active timed Practice attempt can switch to untimed mode');
    }
    const switchedAt = timedNow(attempt);
    if (!attempt.deadline || attempt.deadline > switchedAt) {
      throw new Error('Timed mode can only be changed after time expires');
    }
    const startedAt = attempt.activeStartedAt ?? new Date(attempt.createdAt).getTime();
    const elapsedSeconds = attempt.elapsedSeconds
      + Math.max(1, Math.ceil(Math.max(0, switchedAt - startedAt) / 1000));
    return saveAttempt(record.store, record.index, {
      ...attempt,
      mode: 'untimed',
      deadline: null,
      activeStartedAt: null,
      elapsedSeconds,
      updatedAt: new Date(switchedAt).toISOString(),
    });
  },
  endSection: async (id: string, expectedSectionIndex?: number) => {
    const record = withExpiry(id);
    const attempt = record.attempt;
    if (attempt.activityType !== 'full') throw new Error('Only full mocks have section handoffs');
    assertMockSection(expectedSectionIndex, attempt.currentSection);
    if (attempt.status === 'submitted' || attempt.status === 'transition') return structuredClone(attempt);
    const endedAt = timedNow(attempt);
    if (attempt.currentSection >= sections.length - 1) {
      return saveAttempt(record.store, record.index, finalize(attempt, new Date(endedAt).toISOString()));
    }
    const current = sections[attempt.currentSection];
    return saveAttempt(record.store, record.index, {
      ...attempt,
      status: 'transition',
      transitionPending: true,
      deadline: null,
      activeStartedAt: null,
      elapsedSeconds: elapsedAtEnd(attempt, endedAt),
      lockedSections: attempt.lockedSections.includes(current) ? attempt.lockedSections : [...attempt.lockedSections, current],
      updatedAt: new Date(endedAt).toISOString(),
    });
  },
  beginSection: async (id: string, expectedSectionIndex?: number) => {
    const record = withExpiry(id);
    const attempt = record.attempt;
    assertMockSection(expectedSectionIndex, attempt.currentSection, attempt.status === 'transition');
    if (attempt.activityType !== 'full' || attempt.status !== 'transition') throw new Error('No section transition is pending');
    const currentSection = Math.min(attempt.currentSection + 1, sections.length - 1);
    const activeStartedAt = Date.now();
    const next = saveAttempt(record.store, record.index, {
      ...attempt,
      status: 'active',
      transitionPending: false,
      currentSection,
      currentIndex: 0,
      deadline: activeStartedAt + sectionDurations[sections[currentSection]] * 1000,
      activeStartedAt,
      updatedAt: new Date().toISOString(),
    });
    return { ...next, practiceObservedAt: timedNow(next) };
  },
  retry: async (id: string, requestedSection?: Section) => {
    const attempt = withExpiry(id).attempt;
    if (attempt.status !== 'submitted') throw new Error('Submit the original attempt before retrying');
    if (attempt.bankVersion !== BANK_VERSION) throw new Error('The question bank has changed. Review is still available.');
    const selection = retrySelection(attempt, requestedSection, activePracticeQuestion);
    return createAttempt({ activityType: 'practice', mode: 'untimed', ...selection });
  },
  remove: async (id: string) => {
    const record = findAttempt(id, 'remove');
    // Unlike withExpiry, allow an unfinished attempt from an older bank to
    // be cleared. Commit a newly expired result before rejecting deletion.
    const current = expire(record.attempt);
    if (current.status === 'submitted') {
      if (current !== record.attempt) {
        record.store.attempts[record.index] = current;
        writeAttempts(record.store);
      }
      throw new AttemptCompleted();
    }
    record.store.attempts.splice(record.index, 1);
    writeAttempts(record.store);
    clocks.release(clockKey(record.attempt));
  },
};
