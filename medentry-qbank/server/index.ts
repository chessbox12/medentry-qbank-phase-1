import { adaptPool, checkPracticeOptions, questionLoad, type Challenge } from '../src/adaptivePractice.js';
import express from 'express';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ActivityType, Attempt, ResponseValue, Section } from '../src/types.js';
import { assertMockSection, MockSectionConflict } from './mock-section.js';
import { assertResponsePayload, assertValidQuestionResponse, practiceVisits, updatedFlags } from './response-validation.js';
import { practiceClocks } from './practice-clock.js';
import { newestFirst } from '../src/historyDate.js';
import { practiceFilter, rankCompletePassages } from './practice-selection.js';
import { AttemptCompleted, AttemptMissing, historySummary, practiceCoverage } from './history.js';
import { databaseIdentity, db, resetForTests } from './db.js';
import { authorizeAttemptAsset, BANK_VERSION, definitions, isImportedSection, publicQuestion, QUESTION_SOURCE, questionById, questionIds, rehearsalQuestionIds, readImportedAsset, scopeImportedAssets } from './question-source.js';
import { scoreAttempt } from './scoring.js';
import { activePracticeIds, completePassageGroups, retrySelection, leastSeenFirst, readableReview, passageUnitQuestionCounts, practiceAvailability, reachablePassageQuestionCounts, retryInventory, selectExactPassageQuestions, validateDmCategories, validatePracticeCount } from './practice-selection.js';

type Row = Record<string, any>;
const sections: Section[] = ['VR', 'DM', 'QR', 'SJT'];
const testForcedExpiryMutationCutoffs = new Map<string, number>();
const clocks = practiceClocks();
function timedNow(row: Row) {
  return row.mode === 'timed' && row.status === 'active'
    ? clocks.now(row.id) : Date.now();
}
const sectionNames: Record<Section, string> = { VR: 'Verbal Reasoning', DM: 'Decision Making', QR: 'Quantitative Reasoning', SJT: 'Situational Judgement' };
const sectionDurations: Record<Section, number> = { VR: 180, DM: 180, QR: 180, SJT: 180 };
const practiceTiming: Record<Section, { questions: number; seconds: number }> = {
  VR: { questions: 44, seconds: 1320 },
  DM: { questions: 35, seconds: 2220 },
  QR: { questions: 36, seconds: 1560 },
  SJT: { questions: 35, seconds: 791 },
};

type StartInput = {
  activityType: ActivityType;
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

function practiceDurationSeconds(section: Section, questionCount: number) {
  const timing = practiceTiming[section];
  return Math.max(1, Math.round((questionCount * timing.seconds) / timing.questions));
}

// The process binds a single immutable provider version at startup. Keep
// only selection metadata here, so configuring Practice does not clone
// every passage, option and explanation once per category and request.
const selectionIndex = new Map(sections.flatMap(section => questionIds(section).map(id => {
  const item=questionById(id)!;
  const { category, groupId } = item;
  return [id, { id, section, category, groupId, load:questionLoad(item) }] as const;
})));
const selectionMetadata = (id: string) => selectionIndex.get(id);
const groupedQr = isImportedSection('QR') && questionIds('QR').some(id => selectionMetadata(id)?.groupId);
const preserveUnits = (section: Section) => section === 'VR' || (section === 'QR' && groupedQr);
// A standalone QR item is a one-question unit beside grouped data sets.
// Keep that internal key out of the public question and review snapshot.
function unitMetadata(id: string) {
  const row = selectionMetadata(id);
  return row?.section === 'QR' && !row.groupId ? { ...row, groupId: 'single:' + id } : row;
}

function remainingPracticeIds(section: Section, challenge?: Challenge) {
  const rows = db.prepare("SELECT question_ids FROM attempts WHERE activity_type='practice' AND status='active' AND practice_reserved=1 AND section=? AND bank_version=?")
    .all(section, BANK_VERSION) as Array<{ question_ids: string }>;
  const ids = questionIds(section);
  const reserved = new Set(rows.flatMap(row => parse(row.question_ids, emptyQuestionMap())[section]));
  const available = ids.filter(id => !reserved.has(id));
  // Reserving a single retry also excludes its three siblings from new
  // passage sets. Retrying the missed item itself still uses the full index.
  const eligible = preserveUnits(section)
    ? rankCompletePassages(ids, available, challenge, unitMetadata)
    : adaptPool(available, challenge, selectionMetadata);
  if (!isImportedSection(section)) return eligible;
  const completed = db.prepare("SELECT question_ids FROM attempts WHERE activity_type='practice' AND status='submitted' AND section=? AND bank_version=?")
    .all(section, BANK_VERSION) as Array<{ question_ids: string }>;
  return leastSeenFirst(eligible, completed.map(row => parse(row.question_ids, emptyQuestionMap())?.[section]),
    id => selectionMetadata(id)?.groupId);
}

function categoryCounts(section: Section, sectionIds = questionIds(section)) {
  const raw = sectionIds.reduce<Record<string, number>>((counts, id) => {
    const category = selectionMetadata(id)?.category;
    if (category) counts[category] = (counts[category] ?? 0) + 1;
    return counts;
  }, Object.create(null));
  if (section !== 'VR' || !isImportedSection(section)) return raw;
  return Object.fromEntries(Object.keys(raw).map((category) => {
    const eligible = sectionIds.filter((id) => selectionMetadata(id)?.category === category);
    const count = completePassageGroups(sectionIds, eligible, selectionMetadata).flat().length;
    return [category, count];
  }));
}

function privatePracticeSelection() {
  if (!isImportedSection('VR')) return undefined;
  const section: Section = 'VR';
  const sectionIds = remainingPracticeIds(section);
  const contract = (eligibleIds: string[]) => {
    const groups = completePassageGroups(sectionIds, eligibleIds, selectionMetadata);
    return {
      counts: reachablePassageQuestionCounts(groups),
      unitQuestionCounts: passageUnitQuestionCounts(groups),
    };
  };
  const categories = [...new Set(sectionIds.map((id) => selectionMetadata(id)?.category).filter((value): value is string => Boolean(value)))];
  return {
    VR: {
      all: contract(sectionIds),
      categories: Object.fromEntries(categories.map((category) => [category, contract(sectionIds.filter((id) => selectionMetadata(id)?.category === category))])),
    },
  };
}

function emptyQuestionMap(): Record<Section, string[]> {
  return { VR: [], DM: [], QR: [], SJT: [] };
}

function parse<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string') return fallback;
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

const loopbackAuthority = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::([0-9]{1,5}))?$/i;

function isLoopbackHost(value: string | undefined) {
  if (!value) return false;
  const match = value.match(loopbackAuthority);
  if (!match) return false;
  if (match[1] === undefined) return true;
  const port = Number(match[1]);
  return Number.isInteger(port) && port >= 1 && port <= 65_535;
}

function hasSafeForwardedHost(value: string | string[] | undefined) {
  if (!value) return true;
  const values = (Array.isArray(value) ? value : [value]).flatMap((entry) => entry.split(','));
  return values.every((host) => isLoopbackHost(host.trim()));
}

function isSafeOrigin(value: string | undefined) {
  if (!value) return true;
  const match = value.match(/^https?:\/\/(.+)$/i);
  return Boolean(match && isLoopbackHost(match[1]));
}

function allAttemptQuestionIds(attempt: Attempt) {
  return sections.flatMap((section) => attempt.questionIds[section] ?? []);
}

function activeAttemptQuestionIds(attempt: Attempt) {
  const currentSection = attempt.activityType === 'full' ? sections[attempt.currentSection] : attempt.section;
  return currentSection ? attempt.questionIds[currentSection] ?? [] : [];
}

function assertTimedPracticeMutationBoundary(row: Row, input: Row, receivedAt: number) {
  const requestsActiveAttemptMutation = input.response?.questionId
    || input.toggleFlag !== undefined || input.flag !== undefined
    || input.currentIndex !== undefined;
  if (!requestsActiveAttemptMutation
    || row.activity_type !== 'practice'
    || row.status !== 'active'
    || row.mode !== 'timed'
    || !row.deadline) return false;

  const deadline = testForcedExpiryMutationCutoffs.get(String(row.id)) ?? Number(row.deadline);
  if (receivedAt < deadline) return false;

  const changesActiveAttempt = input.response?.questionId
    || input.toggleFlag !== undefined || input.flag !== undefined
    || (input.currentIndex !== undefined && input.currentIndex !== Number(row.current_index));
  if (!changesActiveAttempt) return true;

  const initiatedAt = input.mutationInitiatedAt;
  if (!Number.isSafeInteger(initiatedAt)
    || Number(initiatedAt) < activeStartFor(row)
    || Number(initiatedAt) >= deadline) {
    throw new Error('This timed Practice attempt has expired. Choose untimed mode or submit for grading before changing answers.');
  }
  return true;
}

function attemptFromRow(row: Row): Attempt {
  const ids = parse<Record<Section, string[]>>(row.question_ids, emptyQuestionMap());
  const flat = sections.flatMap((section) => ids[section] ?? []);
  const review = parse<unknown>(row.review_json, undefined);
  const clientReview = readableReview(review) ? review.map((question) => {
    // This snapshot was just parsed from storage. Historical poll samples
    // lack an approved data source and must not be returned as analytics.
    delete question.polls;
    return scopeImportedAssets(question, row.id, ['question', 'explanation']);
  }) : undefined;
  return {
    id: row.id,
    activityType: row.activity_type,
    label: row.label,
    definitionId: row.definition_id,
    section: row.section,
    mode: row.mode,
    status: row.status,
    bankVersion: row.bank_version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    submittedAt: row.submitted_at,
    deadline: row.deadline,
    activeStartedAt: row.active_started_at ?? null,
    timingVersion: row.timing_version ?? null,
    elapsedSeconds: row.elapsed_seconds,
    currentIndex: row.current_index,
    ...(row.activity_type === 'practice' && {
      visitedIndexes: practiceVisits(parse(row.visited_indexes, []), flat.length, row.current_index),
      practiceFilter: parse<Attempt['practiceFilter']>(row.practice_filter, undefined),
    }),
    currentSection: row.current_section,
    transitionPending: Boolean(row.transition_pending),
    questionIds: ids,
    responses: parse(row.responses, {}),
    flags: parse(row.flags, []),
    lockedSections: parse(row.locked_sections, []),
    // A legacy row can lack review data. A present but unreadable snapshot
    // must not become a trusted score just because its rows were dropped.
    score: row.review_json != null && !clientReview ? undefined : parse(row.score_json, undefined),
    review: clientReview,
    reviewMeta: parse(row.review_meta, {}),
    questions: flat.map(questionById).filter(Boolean).map((question) => scopeImportedAssets(publicQuestion(question!), row.id, ['question'])),
  };
}

function getRow(id: string) {
  return db.prepare('SELECT * FROM attempts WHERE id = ?').get(id) as Row | undefined;
}

function assertCurrentBank(row: Row) {
  if (row.status !== 'submitted' && row.bank_version !== BANK_VERSION) {
    throw new Error('This unfinished attempt belongs to a different question-bank version. Clear it and start a new attempt.');
  }
}

function activeStartFor(row: Row) {
  const persistedStart = Number(row.active_started_at);
  const currentSection = sections[Math.max(0, Math.min(sections.length - 1, Number(row.current_section) || 0))];
  const inferredStart = row.activity_type === 'full' && Number(row.current_section) > 0 && row.deadline
    ? Number(row.deadline) - sectionDurations[currentSection] * 1000
    : new Date(row.created_at).getTime();
  return Number.isFinite(persistedStart) && persistedStart > 0 ? persistedStart : inferredStart;
}

function elapsedAtEnd(row: Row, endedAt: number) {
  if (row.status !== 'active' || row.mode !== 'timed') return Number(row.elapsed_seconds) || 0;
  const startedAt = activeStartFor(row);
  const cappedEnd = row.deadline ? Math.min(endedAt, Number(row.deadline)) : endedAt;
  const segmentSeconds = Math.max(1, Math.ceil(Math.max(0, cappedEnd - startedAt) / 1000));
  return (Number(row.elapsed_seconds) || 0) + segmentSeconds;
}

function finalize(id: string, submittedAt = new Date().toISOString()) {
  const row = getRow(id);
  if (!row) throw new Error('Attempt not found');
  if (row.status === 'submitted') return attemptFromRow(row);
  assertCurrentBank(row);
  const ids = parse<Record<Section, string[]>>(row.question_ids, emptyQuestionMap());
  const responses = parse<Record<string, ResponseValue>>(row.responses, {});
  const score = scoreAttempt(ids, responses);
  const review = sections.flatMap((section) => ids[section] ?? []).map(questionById).filter(Boolean);
  const elapsedSeconds = elapsedAtEnd(row, new Date(submittedAt).getTime());
  db.prepare(`UPDATE attempts SET status='submitted', submitted_at=?, updated_at=?, deadline=NULL,
    active_started_at=NULL, elapsed_seconds=?, transition_pending=0, score_json=?, review_json=? WHERE id=? AND status!='submitted'`)
    .run(submittedAt, submittedAt, elapsedSeconds, JSON.stringify(score), JSON.stringify(review), id);
  clocks.release(id);
  return attemptFromRow(getRow(id)!);
}

function expireIfNeeded(row: Row) {
  if (row.status !== 'submitted' && row.bank_version !== BANK_VERSION) return row;
  // Ordinary Practice follows the reference decision boundary: reaching zero
  // exposes an overtime modal, but does not grade or discard the active attempt.
  // The learner must explicitly switch to untimed mode or submit for grading.
  if (row.activity_type === 'practice') return row;
  if (row.status !== 'active' || row.mode !== 'timed' || !row.deadline || row.deadline > timedNow(row)) return row;
  if (row.activity_type === 'full' && row.current_section < sections.length - 1) {
    const locked = parse<Section[]>(row.locked_sections, []);
    const current = sections[row.current_section];
    if (!locked.includes(current)) locked.push(current);
    const now = new Date(row.deadline).toISOString();
    const elapsedSeconds = elapsedAtEnd(row, Number(row.deadline));
    db.prepare(`UPDATE attempts SET status='transition', transition_pending=1, deadline=NULL, active_started_at=NULL,
      elapsed_seconds=?, locked_sections=?, updated_at=? WHERE id=? AND status='active'`)
      .run(elapsedSeconds, JSON.stringify(locked), now, row.id);
    clocks.release(row.id);
    return getRow(row.id)!;
  }
  finalize(row.id, new Date(row.deadline).toISOString());
  return getRow(row.id)!;
}

function attemptCount(activityType: ActivityType, section: Section | null) {
  const result = db.prepare('SELECT count(*) AS count FROM attempts WHERE activity_type=? AND section IS ?').get(activityType, section) as { count: number };
  return Number(result.count) + 1;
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

function createAttempt(input: StartInput) {
  assertValidStartInput(input);
  if (input.activityType !== 'practice' && input.definitionId) {
    const expectedSection = definitions.find(d => d.id === input.definitionId && d.type === input.activityType)?.section ?? null;
    const existingRow = db.prepare("SELECT * FROM attempts WHERE definition_id=? AND activity_type=? AND section IS ? AND bank_version=? AND status!='submitted' ORDER BY datetime(updated_at) DESC LIMIT 1")
      .get(input.definitionId, input.activityType, expectedSection, BANK_VERSION) as Row | undefined;
    if (existingRow) {
      const current = expireIfNeeded(existingRow);
      if (current.status !== 'submitted') return attemptFromRow(current);
    }
  }
  const id = randomUUID();
  const now = new Date();
  const ids = emptyQuestionMap();
  let label: string;
  let section: Section | null = input.section ?? null;
  let mode = input.mode ?? 'timed';
  const definitionId = input.definitionId ?? null;
  let durationSeconds: number;

  if (input.activityType === 'practice') {
    if (!section || !sections.includes(section)) throw new Error('Choose a valid subtest');
    if (section === 'DM') validateDmCategories(input.categories, Object.keys(categoryCounts(section)));
    const sectionQuestions = input.retryQuestionIds === undefined ? remainingPracticeIds(section, input.challenge)
      : activePracticeIds(questionIds(section), input.retryQuestionIds);
    const filtered = input.categories?.length ? sectionQuestions.filter((id) => input.categories?.includes(selectionMetadata(id)?.category ?? '')) : sectionQuestions;
    const wholeUnits = preserveUnits(section) && isImportedSection(section) && !Array.isArray(input.retryQuestionIds);
    const passageGroups = wholeUnits ? completePassageGroups(sectionQuestions, filtered, unitMetadata) : [];
    const available = wholeUnits ? passageGroups.flat() : filtered;
    if (!available.length) throw new Error('No eligible questions are available');
    const count = validatePracticeCount(input.questionCount, available.length, practiceTiming[section].questions);
    const selected = wholeUnits ? selectExactPassageQuestions(passageGroups, count) : available.slice(0, count);
    if (!selected) throw new Error(`No complete ${sectionNames[section]} ${section === 'VR' ? 'passage' : 'question'} set contains exactly ${count} eligible questions.`);
    ids[section] = selected;
    label = `${sectionNames[section]} #${attemptCount('practice', section)}`;
    durationSeconds = Math.round(practiceDurationSeconds(section, count) * (input.extraTime ?? 1));
  } else if (input.activityType === 'subtest') {
    const definition = definitions.find((item) => item.id === definitionId && item.type === 'subtest');
    if (!definition?.available || !definition.section) throw new Error('This mock definition is unavailable');
    section = definition.section;
    ids[section] = rehearsalQuestionIds(section);
    label = definition.label;
    durationSeconds = Math.min(definition.durationSeconds, Math.max(120, ids[section].length * 45));
    mode = 'timed';
  } else {
    const definition = definitions.find((item) => item.id === definitionId && item.type === 'full');
    if (!definition?.available) throw new Error('This full mock definition is unavailable');
    for (const value of sections) ids[value] = rehearsalQuestionIds(value);
    label = definition.label;
    durationSeconds = sectionDurations.VR;
    mode = 'timed';
  }

  const created = now.toISOString();
  const filter = input.activityType === 'practice' && section
    ? practiceFilter(section, input.categories, Object.keys(categoryCounts(section)), input.retryQuestionIds !== undefined)
    : undefined;
  const deadline = mode === 'timed' ? now.getTime() + durationSeconds * 1000 : null;
  db.prepare(`INSERT INTO attempts (
    id, activity_type, label, definition_id, section, mode, status, bank_version, created_at, updated_at,
    deadline, active_started_at, timing_version, question_ids, responses, flags, locked_sections, review_meta, practice_filter
  ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, 1, ?, '{}', '[]', '[]', '{}', ?)`)
    .run(id, input.activityType, label, definitionId, section, mode, BANK_VERSION, created, created, deadline, now.getTime(), JSON.stringify(ids), filter ? JSON.stringify(filter) : null);
  const createdRow = getRow(id)!;
  timedNow(createdRow);
  return attemptFromRow(createdRow);
}

export const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  if (!isLoopbackHost(req.headers.host) || !hasSafeForwardedHost(req.headers['x-forwarded-host']) || !isSafeOrigin(req.headers.origin)) {
    return res.status(403).json({ error: 'The local evaluation API accepts loopback requests only' });
  }
  next();
});
app.use(express.json({ limit: '256kb' }));
app.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

app.get('/api/health', (_req, res) => res.json({
  ok: true,
  bankVersion: BANK_VERSION,
  questionSource: QUESTION_SOURCE,
  runtimeMode: process.env.NODE_ENV ?? 'development',
  databaseIdentity,
}));
app.get('/api/attempts/:attemptId/imported-assets/:role/:section/:file', (req, res, next) => {
  try {
    if (QUESTION_SOURCE !== 'private-local-import') return res.status(404).end();
    const row = getRow(String(req.params.attemptId));
    if (!row) return res.status(404).end();
    const questionSet = row.status === 'submitted'
      ? parse<any[]>(row.review_json, [])
      : sections.flatMap((section) => parse<Record<Section, string[]>>(row.question_ids, emptyQuestionMap())[section] ?? []).map(questionById).filter(Boolean);
    const authorized = authorizeAttemptAsset(
      { id: row.id, status: row.status, bankVersion: row.bank_version },
      BANK_VERSION,
      {
        attemptId: String(req.params.attemptId),
        role: String(req.params.role),
        section: String(req.params.section),
        file: String(req.params.file),
      },
      questionSet,
    );
    if (!authorized) return res.status(404).end();
    // Send the exact snapshot checked by the provider, including after a file replacement.
    const bytes = readImportedAsset(authorized.section, authorized.file);
    if (!bytes) return res.status(404).end();
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.type(extname(authorized.file)).send(bytes);
  } catch (error) { next(error); }
});
if (process.env.NODE_ENV === 'test') {
  app.post('/api/test/reset', (_req, res) => {
    resetForTests();
    testForcedExpiryMutationCutoffs.clear();
    clocks.clear();
    res.status(204).end();
  });
  app.post('/api/test/expire/:id', (req, res) => {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    const allocated = row.deadline ? Math.max(1, Number(row.deadline) - activeStartFor(row)) : 1000;
    const mutationCutoff = Date.now();
    const deadline = Date.now() - 1000;
    testForcedExpiryMutationCutoffs.set(row.id, mutationCutoff);
    if (row.active_started_at) {
      db.prepare('UPDATE attempts SET deadline=?, active_started_at=? WHERE id=?').run(deadline, deadline - allocated, req.params.id);
    } else if (row.activity_type === 'full' && Number(row.current_section) > 0) {
      db.prepare('UPDATE attempts SET deadline=? WHERE id=?').run(deadline, req.params.id);
    } else {
      db.prepare('UPDATE attempts SET deadline=?, created_at=? WHERE id=?').run(deadline, new Date(deadline - allocated).toISOString(), req.params.id);
    }
    res.json({ deadline, mutationCutoff });
  });
  app.post('/api/test/legacy-timing/:id', (req, res) => {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    db.prepare(`UPDATE attempts SET active_started_at=NULL, timing_version=NULL,
      elapsed_seconds=CASE WHEN ? THEN 0 ELSE elapsed_seconds END WHERE id=?`)
      .run(req.body.resetElapsed === true ? 1 : 0, row.id);
    res.status(204).end();
  });
  app.post('/api/test/stale/:id', (req, res) => {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    if (row.status === 'submitted') return res.status(409).json({ error: 'Completed attempts keep their original bank version' });
    const result = db.prepare('UPDATE attempts SET bank_version=? WHERE id=?').run(`${BANK_VERSION}-stale-test`, row.id);
    if (!result.changes) return res.status(404).json({ error: 'Attempt not found' });
    res.status(204).end();
  });
  app.post('/api/test/review-correct/:id', (req, res) => {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    if (row.status !== 'submitted') return res.status(409).json({ error: 'Only completed review snapshots can be changed by this test helper' });
    const questionId = String(req.body.questionId ?? '');
    const review = parse<any[]>(row.review_json, []);
    const index = review.findIndex((question) => question.id === questionId);
    if (index < 0) return res.status(404).json({ error: 'Question is not in this review snapshot' });
    review[index] = { ...review[index], correct: req.body.correct };
    db.prepare('UPDATE attempts SET review_json=? WHERE id=?').run(JSON.stringify(review), row.id);
    res.status(204).end();
  });
}

app.get('/api/bootstrap', (_req, res) => {
  const rows = db.prepare('SELECT * FROM attempts').all() as Row[];
  const retry = retryInventory(sections, BANK_VERSION, selectionMetadata);
  const attempts = newestFirst(rows.map((raw) => {
    const attempt = attemptFromRow(expireIfNeeded(raw));
    return historySummary(attempt, BANK_VERSION, retry.include(attempt), selectionMetadata);
  }));
  res.json({
    bankVersion: BANK_VERSION,
    importedSections: sections.filter(section => isImportedSection(section)),
    ...practiceCoverage(sections, attempts, BANK_VERSION, questionIds, categoryCounts),
    fixtureCounts: Object.fromEntries(sections.map((section) => [section, questionIds(section).length])),
    categories: Object.fromEntries(sections.map((section) => [section, [...new Set(questionIds(section).map((id) => selectionMetadata(id)?.category).filter((value): value is string => Boolean(value)))] ])),
    categoryCounts: Object.fromEntries(sections.map((section) => [section, categoryCounts(section)])),
    practiceSelection: privatePracticeSelection(),
    retryAvailability: retry.counts,
    practiceAvailability: practiceAvailability(sections, questionIds, remainingPracticeIds, categoryCounts),
    definitions,
    attempts,
  });
});

app.post('/api/attempts', (req, res, next) => {
  try { res.status(201).json(createAttempt(req.body)); } catch (error) { next(error); }
});

app.get('/api/attempts/:id', (req, res, next) => {
  try {
    let row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    row = expireIfNeeded(row);
    assertCurrentBank(row);
    const attempt = attemptFromRow(row);
    if (attempt.mode === 'timed' && attempt.status === 'active') {
      return res.json({ ...attempt, practiceObservedAt: timedNow(row) });
    }
    res.json(attempt);
  } catch (error) { next(error); }
});

app.patch('/api/attempts/:id', (req, res, next) => {
  try {
    let row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    const receivedAt = timedNow(row);
    row = expireIfNeeded(row);
    assertCurrentBank(row);
    if (row.activity_type === 'full') {
      assertMockSection(req.body?.expectedSectionIndex, row.current_section, row.status === 'active');
    }
    assertResponsePayload(req.body.response);
    const reachedTimedPracticeBoundary = assertTimedPracticeMutationBoundary(row, req.body, receivedAt);
    const attempt = attemptFromRow(row);
    if (reachedTimedPracticeBoundary
      && req.body.reserveQuestions !== true
      && !req.body.response?.questionId
      && req.body.toggleFlag === undefined
      && req.body.flag === undefined
      && req.body.currentIndex === attempt.currentIndex
      && !req.body.reviewMeta?.questionId) {
      return res.json(attempt);
    }
    const responses = { ...attempt.responses };
    const reviewMeta = { ...(attempt.reviewMeta ?? {}) };
    const allQuestionIds = new Set(allAttemptQuestionIds(attempt));
    const activeQuestionIds = activeAttemptQuestionIds(attempt);

    if (req.body.reviewMeta?.questionId) {
      const questionId = String(req.body.reviewMeta.questionId);
      if (!allQuestionIds.has(questionId)) throw new Error('Question is not in this attempt');
      const { questionId: _questionId, ...metadata } = req.body.reviewMeta;
      void _questionId;
      reviewMeta[questionId] = { ...(reviewMeta[questionId] ?? {}), ...metadata };
    }
    if (attempt.status === 'active' && req.body.response !== undefined) {
      const questionId = req.body.response.questionId;
      const currentSection = attempt.activityType === 'full' ? sections[attempt.currentSection] : attempt.section;
      if (!currentSection || !attempt.questionIds[currentSection].includes(questionId)) throw new Error('Question is not in the active section');
      const question = questionById(questionId);
      if (!question) throw new Error('Question is not in the active section');
      assertValidQuestionResponse(question, req.body.response.value);
      responses[questionId] = req.body.response.value;
    }
    const flags = attempt.status === 'active' ? updatedFlags(attempt.flags, activeQuestionIds, req.body) : attempt.flags;
    let currentIndex = attempt.currentIndex;
    if (attempt.status === 'active' && req.body.currentIndex !== undefined) {
      if (!Number.isInteger(req.body.currentIndex) || req.body.currentIndex < 0 || req.body.currentIndex >= activeQuestionIds.length) {
        throw new Error('Question index is outside the active section');
      }
      currentIndex = Number(req.body.currentIndex);
    }
    const elapsedSeconds = attempt.status === 'active' && attempt.mode === 'untimed' && Number.isFinite(req.body.elapsedSeconds)
      ? Math.max(attempt.elapsedSeconds, Number(req.body.elapsedSeconds)) : attempt.elapsedSeconds;
    const updated = new Date().toISOString();
    const visits = attempt.activityType === 'practice' && attempt.status === 'active'
      ? JSON.stringify(practiceVisits(attempt.visitedIndexes, activeQuestionIds.length, currentIndex))
      : row.visited_indexes;
    const reserve = attempt.activityType === 'practice' && attempt.status === 'active' && req.body.reserveQuestions === true;
    db.prepare('UPDATE attempts SET responses=?, flags=?, current_index=?, visited_indexes=?, elapsed_seconds=?, review_meta=?, updated_at=?, practice_reserved=? WHERE id=?')
      .run(JSON.stringify(responses), JSON.stringify(flags), currentIndex, visits, elapsedSeconds, JSON.stringify(reviewMeta), updated, reserve ? 1 : row.practice_reserved, attempt.id);
    res.json(attemptFromRow(getRow(attempt.id)!));
  } catch (error) { next(error); }
});

app.post('/api/attempts/:id/submit', (req, res, next) => {
  try {
    let row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    assertCurrentBank(row);
    row = expireIfNeeded(row);
    if (row.activity_type === 'full' && row.current_section < sections.length - 1 && row.status !== 'submitted') {
      return res.status(409).json({ error: 'Complete each full-mock section before final submission' });
    }
    res.json(finalize(row.id, new Date(timedNow(row)).toISOString()));
  } catch (error) { next(error); }
});

app.post('/api/attempts/:id/switch-to-untimed', (req, res, next) => {
  try {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    assertCurrentBank(row);
    if (row.activity_type !== 'practice' || row.status !== 'active' || row.mode !== 'timed') {
      throw new Error('Only an active timed Practice attempt can switch to untimed mode');
    }
    const switchedAt = timedNow(row);
    if (!row.deadline || Number(row.deadline) > switchedAt) {
      throw new Error('Timed mode can only be changed after time expires');
    }
    const startedAt = activeStartFor(row);
    const elapsedSeconds = (Number(row.elapsed_seconds) || 0)
      + Math.max(1, Math.ceil(Math.max(0, switchedAt - startedAt) / 1000));
    const updatedAt = new Date(switchedAt).toISOString();
    db.prepare(`UPDATE attempts SET mode='untimed', deadline=NULL, active_started_at=NULL,
      elapsed_seconds=?, updated_at=? WHERE id=? AND status='active' AND mode='timed'`)
      .run(elapsedSeconds, updatedAt, row.id);
    clocks.release(row.id);
    res.json(attemptFromRow(getRow(row.id)!));
  } catch (error) { next(error); }
});

app.post('/api/attempts/:id/section/submit', (req, res, next) => {
  try {
    let row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    if (row.activity_type !== 'full') throw new Error('Only full mocks have section handoffs');
    assertMockSection(req.body?.expectedSectionIndex, row.current_section);
    row = expireIfNeeded(row);
    if (row.status === 'submitted') return res.json(attemptFromRow(row));
    assertCurrentBank(row);
    if (row.status === 'transition') return res.json(attemptFromRow(row));
    const endedAt = timedNow(row);
    const now = new Date(endedAt).toISOString();
    if (row.current_section >= sections.length - 1) return res.json(finalize(row.id, now));
    const locked = parse<Section[]>(row.locked_sections, []);
    const current = sections[row.current_section];
    if (!locked.includes(current)) locked.push(current);
    const elapsedSeconds = elapsedAtEnd(row, endedAt);
    db.prepare(`UPDATE attempts SET status='transition', transition_pending=1, deadline=NULL, active_started_at=NULL,
      elapsed_seconds=?, locked_sections=?, updated_at=? WHERE id=?`)
      .run(elapsedSeconds, JSON.stringify(locked), now, row.id);
    clocks.release(row.id);
    res.json(attemptFromRow(getRow(row.id)!));
  } catch (error) { next(error); }
});

app.post('/api/attempts/:id/section/begin', (req, res, next) => {
  try {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    assertCurrentBank(row);
    assertMockSection(req.body?.expectedSectionIndex, row.current_section, row.status === 'transition');
    if (row.activity_type !== 'full' || row.status !== 'transition') throw new Error('No section transition is pending');
    const nextSection = Math.min(row.current_section + 1, sections.length - 1);
    const activeStartedAt = Date.now();
    const deadline = activeStartedAt + sectionDurations[sections[nextSection]] * 1000;
    const now = new Date().toISOString();
    db.prepare(`UPDATE attempts SET status='active', transition_pending=0, current_section=?, current_index=0,
      deadline=?, active_started_at=?, updated_at=? WHERE id=?`)
      .run(nextSection, deadline, activeStartedAt, now, row.id);
    const started = getRow(row.id)!;
    res.json({ ...attemptFromRow(started), practiceObservedAt: timedNow(started) });
  } catch (error) { next(error); }
});

app.post('/api/attempts/:id/retry', (req, res, next) => {
  try {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    const attempt = attemptFromRow(row);
    if (attempt.status !== 'submitted') throw new Error('Submit the original attempt before retrying');
    if (attempt.bankVersion !== BANK_VERSION) throw new Error('The question bank has changed. Review is still available.');
    const selection = retrySelection(attempt, req.body?.section, selectionMetadata);
    res.status(201).json(createAttempt({ activityType: 'practice', mode: 'untimed', ...selection }));
  } catch (error) { next(error); }
});

app.delete('/api/attempts/:id', (req, res, next) => {
  try {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: new AttemptMissing().message, code: 'ATTEMPT_MISSING' });
    // A timer can end while History has the confirmation dialog open.
    if (expireIfNeeded(row).status === 'submitted') {
      return res.status(409).json({ error: new AttemptCompleted().message, code: 'ATTEMPT_COMPLETED' });
    }
    db.prepare('DELETE FROM attempts WHERE id=?').run(row.id);
    clocks.release(row.id);
    res.status(204).end();
  } catch (error) { next(error); }
});

app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  void _next;
  if (error instanceof MockSectionConflict) {
    res.status(409).json({ error: error.message, code: 'MOCK_SECTION_CHANGED' });
    return;
  }
  console.error(error.message);
  res.status(400).json({ error: error.message || 'Request failed' });
});

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, '..', 'dist');
if (process.env.NODE_ENV === 'production' && existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*path', (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}

// Importing the application for an isolated in-process check must not claim
// a shared port or affect an already running website.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  app.listen(port, '127.0.0.1', (error?: Error) => {
    if (error) {
      console.error('QBank API could not start:', error.message);
      process.exitCode = 1;
      return;
    }
    console.log(`MedEntry QBank Phase 1 API ready at http://127.0.0.1:${port}`);
  });
}
