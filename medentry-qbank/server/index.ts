import express from 'express';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ActivityType, Attempt, ResponseValue, Section } from '../src/types.js';
import { db, resetForTests } from './db.js';
import { BANK_VERSION, definitions, publicQuestion, questionById, questionIds, responseScore } from './fixtures.js';
import { scoreAttempt } from './scoring.js';

type Row = Record<string, any>;
const sections: Section[] = ['VR', 'DM', 'QR', 'SJT'];
const sectionNames: Record<Section, string> = { VR: 'Verbal Reasoning', DM: 'Decision Making', QR: 'Quantitative Reasoning', SJT: 'Situational Judgement' };
const sectionDurations: Record<Section, number> = { VR: 180, DM: 180, QR: 180, SJT: 180 };

function emptyQuestionMap(): Record<Section, string[]> {
  return { VR: [], DM: [], QR: [], SJT: [] };
}

function parse<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string') return fallback;
  try { return JSON.parse(value) as T; } catch { return fallback; }
}

function attemptFromRow(row: Row, includeReview = true): Attempt {
  const ids = parse<Record<Section, string[]>>(row.question_ids, emptyQuestionMap());
  const flat = sections.flatMap((section) => ids[section] ?? []);
  const review = parse<any[] | undefined>(row.review_json, undefined);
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
    elapsedSeconds: row.elapsed_seconds,
    currentIndex: row.current_index,
    currentSection: row.current_section,
    transitionPending: Boolean(row.transition_pending),
    questionIds: ids,
    responses: parse(row.responses, {}),
    flags: parse(row.flags, []),
    lockedSections: parse(row.locked_sections, []),
    score: parse(row.score_json, undefined),
    review: includeReview ? review : undefined,
    reviewMeta: parse(row.review_meta, {}),
    questions: flat.map(questionById).filter(Boolean).map((question) => publicQuestion(question!)),
  };
}

function getRow(id: string) {
  return db.prepare('SELECT * FROM attempts WHERE id = ?').get(id) as Row | undefined;
}

function finalize(id: string) {
  const row = getRow(id);
  if (!row) throw new Error('Attempt not found');
  if (row.status === 'submitted') return attemptFromRow(row);
  const ids = parse<Record<Section, string[]>>(row.question_ids, emptyQuestionMap());
  const responses = parse<Record<string, ResponseValue>>(row.responses, {});
  const score = scoreAttempt(ids, responses);
  const review = sections.flatMap((section) => ids[section] ?? []).map(questionById).filter(Boolean);
  const now = new Date().toISOString();
  db.prepare(`UPDATE attempts SET status='submitted', submitted_at=?, updated_at=?, deadline=NULL,
    transition_pending=0, score_json=?, review_json=? WHERE id=? AND status!='submitted'`)
    .run(now, now, JSON.stringify(score), JSON.stringify(review), id);
  return attemptFromRow(getRow(id)!);
}

function expireIfNeeded(row: Row) {
  if (row.status !== 'active' || row.mode !== 'timed' || !row.deadline || row.deadline > Date.now()) return row;
  if (row.activity_type === 'full' && row.current_section < sections.length - 1) {
    const locked = parse<Section[]>(row.locked_sections, []);
    const current = sections[row.current_section];
    if (!locked.includes(current)) locked.push(current);
    const now = new Date().toISOString();
    db.prepare(`UPDATE attempts SET status='transition', transition_pending=1, deadline=NULL, locked_sections=?, updated_at=? WHERE id=? AND status='active'`)
      .run(JSON.stringify(locked), now, row.id);
    return getRow(row.id)!;
  }
  finalize(row.id);
  return getRow(row.id)!;
}

function attemptCount(activityType: ActivityType, section: Section | null) {
  const result = db.prepare('SELECT count(*) AS count FROM attempts WHERE activity_type=? AND section IS ?').get(activityType, section) as { count: number };
  return Number(result.count) + 1;
}

function createAttempt(input: { activityType: ActivityType; section?: Section; categories?: string[]; questionCount?: number; mode?: 'timed' | 'untimed'; definitionId?: string; retryQuestionIds?: string[] }) {
  if (input.activityType !== 'practice' && input.definitionId) {
    const existingRow = db.prepare("SELECT * FROM attempts WHERE definition_id=? AND status!='submitted' ORDER BY datetime(updated_at) DESC LIMIT 1").get(input.definitionId) as Row | undefined;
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
    const sectionQuestions = input.retryQuestionIds?.length ? input.retryQuestionIds.filter((id) => questionById(id)?.section === section) : questionIds(section);
    const available = input.categories?.length ? sectionQuestions.filter((id) => input.categories?.includes(questionById(id)?.category ?? '')) : sectionQuestions;
    const count = Math.max(1, Math.min(input.questionCount ?? available.length, available.length));
    if (!available.length) throw new Error('No eligible Phase 1 fixture questions are available');
    ids[section] = available.slice(0, count);
    label = `${sectionNames[section]} #${attemptCount('practice', section)}`;
    durationSeconds = Math.max(60, Math.round(count * 30));
  } else if (input.activityType === 'subtest') {
    const definition = definitions.find((item) => item.id === definitionId && item.type === 'subtest');
    if (!definition?.available || !definition.section) throw new Error('This mock definition is unavailable');
    section = definition.section;
    ids[section] = questionIds(section);
    label = definition.label;
    durationSeconds = Math.min(definition.durationSeconds, Math.max(120, ids[section].length * 45));
    mode = 'timed';
  } else {
    const definition = definitions.find((item) => item.id === definitionId && item.type === 'full');
    if (!definition?.available) throw new Error('This full mock definition is unavailable');
    for (const value of sections) ids[value] = questionIds(value);
    label = definition.label;
    durationSeconds = sectionDurations.VR;
    mode = 'timed';
  }

  const created = now.toISOString();
  const deadline = mode === 'timed' ? now.getTime() + durationSeconds * 1000 : null;
  db.prepare(`INSERT INTO attempts (
    id, activity_type, label, definition_id, section, mode, status, bank_version, created_at, updated_at,
    deadline, question_ids, responses, flags, locked_sections, review_meta
  ) VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, '{}', '[]', '[]', '{}')`)
    .run(id, input.activityType, label, definitionId, section, mode, BANK_VERSION, created, created, deadline, JSON.stringify(ids));
  return attemptFromRow(getRow(id)!);
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '256kb' }));
app.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  next();
});

app.get('/api/health', (_req, res) => res.json({ ok: true, bankVersion: BANK_VERSION }));
if (process.env.NODE_ENV === 'test') {
  app.post('/api/test/reset', (_req, res) => { resetForTests(); res.status(204).end(); });
  app.post('/api/test/expire/:id', (req, res) => {
    const result = db.prepare('UPDATE attempts SET deadline=? WHERE id=?').run(Date.now() - 1000, req.params.id);
    if (!result.changes) return res.status(404).json({ error: 'Attempt not found' });
    res.status(204).end();
  });
}

app.get('/api/bootstrap', (_req, res) => {
  const rows = db.prepare('SELECT * FROM attempts ORDER BY datetime(updated_at) DESC').all() as Row[];
  const attempts = rows.map((raw) => {
    const attempt = attemptFromRow(expireIfNeeded(raw), false) as Partial<Attempt>;
    delete attempt.questions;
    delete attempt.review;
    return attempt;
  });
  res.json({
    bankVersion: BANK_VERSION,
    fixtureCounts: Object.fromEntries(sections.map((section) => [section, questionIds(section).length])),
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
    res.json(attemptFromRow(row));
  } catch (error) { next(error); }
});

app.patch('/api/attempts/:id', (req, res, next) => {
  try {
    let row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    row = expireIfNeeded(row);
    const attempt = attemptFromRow(row);
    const responses = { ...attempt.responses };
    const flags = [...attempt.flags];
    const reviewMeta = { ...(attempt.reviewMeta ?? {}) };

    if (req.body.reviewMeta?.questionId) {
      const { questionId, ...metadata } = req.body.reviewMeta;
      reviewMeta[questionId] = { ...(reviewMeta[questionId] ?? {}), ...metadata };
    }
    if (attempt.status === 'active' && req.body.response?.questionId) {
      const questionId = String(req.body.response.questionId);
      const currentSection = attempt.activityType === 'full' ? sections[attempt.currentSection] : attempt.section;
      if (!currentSection || !attempt.questionIds[currentSection].includes(questionId)) throw new Error('Question is not in the active section');
      responses[questionId] = req.body.response.value;
    }
    if (attempt.status === 'active' && req.body.toggleFlag) {
      const questionId = String(req.body.toggleFlag);
      const index = flags.indexOf(questionId);
      if (index >= 0) flags.splice(index, 1); else flags.push(questionId);
    }
    const currentIndex = attempt.status === 'active' && Number.isInteger(req.body.currentIndex)
      ? Math.max(0, Number(req.body.currentIndex)) : attempt.currentIndex;
    const elapsedSeconds = attempt.mode === 'untimed' && Number.isFinite(req.body.elapsedSeconds)
      ? Math.max(attempt.elapsedSeconds, Number(req.body.elapsedSeconds)) : attempt.elapsedSeconds;
    const updated = new Date().toISOString();
    db.prepare('UPDATE attempts SET responses=?, flags=?, current_index=?, elapsed_seconds=?, review_meta=?, updated_at=? WHERE id=?')
      .run(JSON.stringify(responses), JSON.stringify(flags), currentIndex, elapsedSeconds, JSON.stringify(reviewMeta), updated, attempt.id);
    res.json(attemptFromRow(getRow(attempt.id)!));
  } catch (error) { next(error); }
});

app.post('/api/attempts/:id/submit', (req, res, next) => {
  try {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    if (row.activity_type === 'full' && row.current_section < sections.length - 1 && row.status !== 'submitted') {
      return res.status(409).json({ error: 'Complete each full-mock section before final submission' });
    }
    res.json(finalize(row.id));
  } catch (error) { next(error); }
});

app.post('/api/attempts/:id/section/submit', (req, res, next) => {
  try {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    if (row.activity_type !== 'full') throw new Error('Only full mocks have section handoffs');
    if (row.status === 'submitted') return res.json(attemptFromRow(row));
    if (row.status === 'transition') return res.json(attemptFromRow(row));
    if (row.current_section >= sections.length - 1) return res.json(finalize(row.id));
    const locked = parse<Section[]>(row.locked_sections, []);
    const current = sections[row.current_section];
    if (!locked.includes(current)) locked.push(current);
    const now = new Date().toISOString();
    db.prepare(`UPDATE attempts SET status='transition', transition_pending=1, deadline=NULL, locked_sections=?, updated_at=? WHERE id=?`)
      .run(JSON.stringify(locked), now, row.id);
    res.json(attemptFromRow(getRow(row.id)!));
  } catch (error) { next(error); }
});

app.post('/api/attempts/:id/section/begin', (req, res, next) => {
  try {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    if (row.activity_type !== 'full' || row.status !== 'transition') throw new Error('No section transition is pending');
    const nextSection = Math.min(row.current_section + 1, sections.length - 1);
    const deadline = Date.now() + sectionDurations[sections[nextSection]] * 1000;
    const now = new Date().toISOString();
    db.prepare(`UPDATE attempts SET status='active', transition_pending=0, current_section=?, current_index=0, deadline=?, updated_at=? WHERE id=?`)
      .run(nextSection, deadline, now, row.id);
    res.json(attemptFromRow(getRow(row.id)!));
  } catch (error) { next(error); }
});

app.post('/api/attempts/:id/retry', (req, res, next) => {
  try {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    const attempt = attemptFromRow(row);
    if (attempt.status !== 'submitted') throw new Error('Submit the original attempt before retrying');
    const allIds = sections.flatMap((section) => attempt.questionIds[section] ?? []);
    const incorrect = allIds.filter((id) => {
      const question = questionById(id);
      return question && responseScore(question.correct, attempt.responses[id]).earned < 1;
    });
    const section = attempt.section ?? questionById(incorrect[0] ?? '')?.section;
    if (!section || !incorrect.length) throw new Error('There are no incorrect questions to retry');
    res.status(201).json(createAttempt({ activityType: 'practice', section, mode: 'untimed', retryQuestionIds: incorrect }));
  } catch (error) { next(error); }
});

app.delete('/api/attempts/:id', (req, res, next) => {
  try {
    const row = getRow(req.params.id);
    if (!row) return res.status(404).json({ error: 'Attempt not found' });
    if (row.status === 'submitted') return res.status(409).json({ error: 'Completed attempts are immutable' });
    db.prepare('DELETE FROM attempts WHERE id=?').run(row.id);
    res.status(204).end();
  } catch (error) { next(error); }
});

app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  void _next;
  console.error(error.message);
  res.status(400).json({ error: error.message || 'Request failed' });
});

const here = dirname(fileURLToPath(import.meta.url));
const dist = resolve(here, '..', 'dist');
if (process.env.NODE_ENV === 'production' && existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*path', (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}

const port = Number(process.env.PORT || 4173);
app.listen(port, '127.0.0.1', () => {
  console.log(`MedEntry QBank Phase 1 API ready at http://127.0.0.1:${port}`);
});
