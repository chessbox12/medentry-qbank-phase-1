import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { questionById } from '../../server/fixtures.js';
import { historySearch, historySummary, sectionForHistory } from '../../server/history.js';
import type { Attempt, Bootstrap, ResponseValue, Section } from '../../src/types.js';

const storageKey = 'medentry-qbank-phase1-attempts';
const demoModulePath = '../../src/demoApi.js';

type DemoApi = {
  attempt: (id: string) => Promise<Attempt>;
  start: (input: {
    activityType: string;
    section?: Section;
    categories?: unknown;
    questionCount?: number;
    mode?: 'timed' | 'untimed';
    definitionId?: string;
    retryQuestionIds?: unknown;
  }) => Promise<Attempt>;
  save: (id: string, input: {
    response?: { questionId: string; value: ResponseValue };
    toggleFlag?: string;
    flag?: { questionId: string; flagged: boolean };
    currentIndex?: number;
    elapsedSeconds?: number;
    reviewMeta?: { questionId: string; note?: string };
  }) => Promise<Attempt>;
  submit: (id: string) => Promise<Attempt>;
  switchToUntimed: (id: string) => Promise<Attempt>;
  bootstrap: () => Promise<Bootstrap>;
  endSection: (id: string) => Promise<Attempt>;
  beginSection: (id: string) => Promise<Attempt>;
  retry: (id: string) => Promise<Attempt>;
};

let demoApi: DemoApi;

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length() { return this.values.size; }

  clear() { this.values.clear(); }

  getItem(key: string) { return this.values.get(key) ?? null; }

  key(index: number) { return [...this.values.keys()][index] ?? null; }

  removeItem(key: string) { this.values.delete(key); }

  setItem(key: string, value: string) { this.values.set(key, String(value)); }
}

describe('static demo attempt integrity', () => {
  beforeEach(async () => {
    ({ demoApi } = await import(demoModulePath) as { demoApi: DemoApi });
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: new MemoryStorage(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('remembers accepted Practice visits without assuming skipped questions were seen', async () => {
    const a = await demoApi.start({ activityType: 'practice', section: 'QR', questionCount: 4, mode: 'untimed' });
    expect(a.visitedIndexes).toEqual([0]);
    await demoApi.save(a.id, { currentIndex: 3 });
    await demoApi.save(a.id, { currentIndex: 1 });
    await demoApi.save(a.id, { currentIndex: 3 });
    await expect(demoApi.save(a.id, { currentIndex: 4 })).rejects.toThrow('Question index');
    expect((await demoApi.attempt(a.id)).visitedIndexes).toEqual([0, 3, 1]);
    const stored: Attempt[] = JSON.parse(localStorage.getItem(storageKey)!);
    delete stored[0].visitedIndexes;
    localStorage.setItem(storageKey, JSON.stringify(stored));
    expect((await demoApi.save(a.id, { currentIndex: 2 })).visitedIndexes).toEqual([3, 2]);
    const submitted = await demoApi.submit(a.id);
    expect(submitted.visitedIndexes).toEqual([3, 2]);
    expect((await demoApi.save(a.id, { currentIndex: 1 })).visitedIndexes).toEqual([3, 2]);
  });

  it('preserves verified section and category URLs and rejects unrecognised subtests', () => {
    expect(historySearch('VR', 'T/F/CT', 'active')).toBe('subtest=1&category=1&attemptState=inprogress');
    expect(historySearch('DM', 'Venn Diagrams', 'submitted')).toBe('subtest=2&category=8&attemptState=complete');
    expect(historySearch('QR', 'Percentages', 'all')).toBe('subtest=3&category=22');
    expect(historySearch('SJT', 'Importance', 'all')).toBe('subtest=5&category=13');
    expect(sectionForHistory('4')).toBe('');
    expect(sectionForHistory('5')).toBe('SJT');
    expect(historySearch('', 'T/F/CT', 'all')).toBe('');
  });

  it('uses only category labels from the right bank or saved review for History', async () => {
    const active = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
    expect(historySummary(active, 'later-bank').historyCategories).toEqual([]);
    const summary = (await demoApi.bootstrap()).attempts[0];
    expect(summary.historyCategories?.sort()).toEqual(['Reading Comprehension', 'T/F/CT']);
    expect(summary).not.toHaveProperty('questions');
    const submitted = await demoApi.submit(active.id);
    const saved = historySummary({ ...submitted, questions: [] }, 'later-bank');
    expect(saved.historyCategories).toEqual(summary.historyCategories);
    expect(saved).not.toHaveProperty('review');
    expect(saved).not.toHaveProperty('questions');
  });

  it('rejects foreign question mutations and out-of-range active indices without persisting them', async () => {
    const attempt = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 2, mode: 'untimed' });
    const foreignId = 'foreign-question-id';

    await expect(demoApi.save(attempt.id, { response: { questionId: foreignId, value: 'A' } })).rejects.toThrow('Question is not in the active section');
    await expect(demoApi.save(attempt.id, { toggleFlag: foreignId })).rejects.toThrow('Question is not in the active section');
    await expect(demoApi.save(attempt.id, { reviewMeta: { questionId: foreignId, note: 'must not persist' } })).rejects.toThrow('Question is not in this attempt');
    await expect(demoApi.save(attempt.id, { currentIndex: -1 })).rejects.toThrow('Question index is outside the active section');
    await expect(demoApi.save(attempt.id, { currentIndex: 2 })).rejects.toThrow('Question index is outside the active section');
    await expect(demoApi.save(attempt.id, { currentIndex: 0.5 })).rejects.toThrow('Question index is outside the active section');

    const unchanged = await demoApi.attempt(attempt.id);
    expect(unchanged).toMatchObject({ currentIndex: 0, responses: {}, flags: [], reviewMeta: {} });

    const validQuestionId = attempt.questionIds.VR[0];
    const saved = await demoApi.save(attempt.id, {
      currentIndex: 1,
      response: { questionId: validQuestionId, value: 'A' },
      toggleFlag: validQuestionId,
      reviewMeta: { questionId: validQuestionId, note: 'in scope' },
    });
    expect(saved.currentIndex).toBe(1);
    expect(saved.responses[validQuestionId]).toBe('A');
    expect(saved.flags).toEqual([validQuestionId]);
    expect(saved.reviewMeta?.[validQuestionId]?.note).toBe('in scope');
  });

  it('replays a lost flag response without reversing the requested state', async () => {
    const attempt = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 2, mode: 'untimed' });
    const [questionId, other] = attempt.questionIds.VR;
    await demoApi.save(attempt.id, { toggleFlag: other });
    for (const flagged of [true, true, false, false]) {
      const saved = await demoApi.save(attempt.id, { flag: { questionId, flagged } });
      expect(saved.flags).toEqual(flagged ? [other, questionId] : [other]);
    }
    await expect(demoApi.save(attempt.id, {
      flag: { questionId, flagged: true }, toggleFlag: other, currentIndex: 1,
    })).rejects.toThrow('Choose one valid flag action');
    await expect(demoApi.save(attempt.id, {
      flag: { questionId: 'unknown', flagged: false },
    })).rejects.toThrow('Question is not in the active section');
    await expect(demoApi.attempt(attempt.id)).resolves.toMatchObject({ currentIndex: 0, flags: [other] });
  });

  it('rejects impossible answer payloads atomically while preserving valid partial DM progress', async () => {
    const attempt = await demoApi.start({ activityType: 'practice', section: 'DM', questionCount: 2, mode: 'untimed' });
    const [statementQuestionId, nextQuestionId] = attempt.questionIds.DM;

    for (const value of [
      'Yes',
      {},
      { s1: 'Maybe' },
      { s1: 'Yes', unknown: 'No' },
      ['Yes'],
    ]) {
      await expect(demoApi.save(attempt.id, {
        response: { questionId: statementQuestionId, value: value as ResponseValue },
        toggleFlag: nextQuestionId,
        currentIndex: 1,
        reviewMeta: { questionId: statementQuestionId, note: 'must not persist' },
      })).rejects.toThrow('Choose a valid answer');
    }

    await expect(demoApi.attempt(attempt.id)).resolves.toMatchObject({ currentIndex: 0, responses: {}, flags: [], reviewMeta: {} });

    const partial = await demoApi.save(attempt.id, {
      response: { questionId: statementQuestionId, value: { s1: 'Yes', s2: 'No' } },
    });
    expect(partial.responses[statementQuestionId]).toEqual({ s1: 'Yes', s2: 'No' });

    await expect(demoApi.save(attempt.id, {
      response: { questionId: nextQuestionId, value: 'unknown-option' },
    })).rejects.toThrow('Choose a valid answer');
  });

  it('derives retry correctness only from the submitted review snapshot', async () => {
    const attempt = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' });
    const questionId = attempt.questionIds.VR[0];
    const fixtureQuestion = questionById(questionId);
    expect(fixtureQuestion).toBeDefined();
    expect(typeof fixtureQuestion?.correct).toBe('string');

    await demoApi.save(attempt.id, { response: { questionId, value: fixtureQuestion!.correct } });
    await demoApi.submit(attempt.id);

    const stored = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as Array<{
      id: string;
      review?: Array<{ id: string; correct: string }>;
    }>;
    const submitted = stored.find((candidate) => candidate.id === attempt.id);
    const reviewedQuestion = submitted?.review?.find((question) => question.id === questionId);
    expect(reviewedQuestion).toBeDefined();
    reviewedQuestion!.correct = reviewedQuestion!.correct === 'A' ? 'B' : 'A';
    localStorage.setItem(storageKey, JSON.stringify(stored));

    const retry = await demoApi.retry(attempt.id);
    expect(retry.mode).toBe('untimed');
    expect(retry.questionIds.VR).toEqual([questionId]);
  });

  it('does not change submitted untimed duration', async () => {
    const attempt = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' });
    const active = await demoApi.save(attempt.id, { elapsedSeconds: 17 });
    expect(active.elapsedSeconds).toBe(17);

    const submitted = await demoApi.submit(attempt.id);
    const afterMutation = await demoApi.save(attempt.id, { elapsedSeconds: 999 });
    const persisted = await demoApi.attempt(attempt.id);

    expect(afterMutation.elapsedSeconds).toBe(17);
    expect(persisted.elapsedSeconds).toBe(17);
    expect(persisted.submittedAt).toBe(submitted.submittedAt);
    expect(persisted.score).toEqual(submitted.score);
  });

  it('keeps the expiry boundary and both decisions consistent after a wall-clock rollback', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance'] });
    const start = Date.now();
    const options = { activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' } as const;
    const first = await demoApi.start(options);
    const second = await demoApi.start(options);
    expect(first.deadline).toBe(start + 120_000);
    vi.advanceTimersByTime(60_000);
    vi.setSystemTime(start);
    vi.advanceTimersByTime(59_999);
    await expect(demoApi.switchToUntimed(first.id)).rejects.toThrow('after time expires');
    vi.advanceTimersByTime(1);
    const restored = await demoApi.attempt(first.id);
    expect(restored.practiceObservedAt).toBe(first.deadline);
    expect(localStorage.getItem(storageKey)).not.toContain('practiceObservedAt');
    await expect(demoApi.save(first.id, { currentIndex: 1 })).rejects.toThrow('expired');
    const switched = await demoApi.switchToUntimed(first.id);
    expect(switched).toMatchObject({ mode: 'untimed', elapsedSeconds: 120, deadline: null });
    expect(await demoApi.attempt(first.id)).not.toHaveProperty('practiceObservedAt');
    const submitted = await demoApi.submit(second.id);
    expect(submitted.elapsedSeconds).toBe(120);
    expect(submitted.submittedAt).toBe(new Date(start + 120_000).toISOString());
    const later = await demoApi.start(options);
    await expect(demoApi.switchToUntimed(later.id)).rejects.toThrow('after time expires');
  });

  it('keeps expired timed Practice active until an explicit timeout decision', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T10:00:00.000Z'));
    const attempt = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' });
    expect(attempt.deadline).not.toBeNull();

    vi.setSystemTime(new Date((attempt.deadline ?? Date.now()) + 2_000));
    await expect(demoApi.attempt(attempt.id)).resolves.toMatchObject({ status: 'active', mode: 'timed' });
    await expect(demoApi.save(attempt.id, {
      currentIndex: 0, flag: { questionId: attempt.questionIds.VR[0], flagged: true },
    })).rejects.toThrow('expired');
    await expect(demoApi.attempt(attempt.id)).resolves.toMatchObject({ flags: [] });

    const switched = await demoApi.switchToUntimed(attempt.id);
    expect(switched).toMatchObject({ status: 'active', mode: 'untimed', deadline: null, activeStartedAt: null });
    expect(switched.elapsedSeconds).toBeGreaterThanOrEqual(122);
    await expect(demoApi.switchToUntimed(attempt.id)).rejects.toThrow('Only an active timed Practice attempt can switch to untimed mode');
  });

  it('rejects activity and mock-definition combinations that do not match', async () => {
    const invalid = [
      { activityType: 'unknown', definitionId: 'phase1-full-rehearsal' },
      { activityType: 'practice', section: 'VR' as const, definitionId: 'phase1-full-rehearsal' },
      { activityType: 'subtest', definitionId: 'phase1-full-rehearsal' },
      { activityType: 'full', definitionId: 'phase1-vr-mock' },
      { activityType: 'subtest', definitionId: 'phase1-vr-mock', section: 'DM' as const },
      { activityType: 'full', definitionId: 'phase1-full-rehearsal', section: 'VR' as const },
      { activityType: 'subtest', definitionId: 'phase1-vr-mock', mode: 'untimed' as const },
      { activityType: 'practice', section: 'VR' as const, categories: 'Reading Comprehension' },
      { activityType: 'practice', section: 'VR' as const, retryQuestionIds: 'fx-vr-01' },
    ];

    for (const input of invalid) await expect(demoApi.start(input)).rejects.toThrow();
    expect(JSON.parse(localStorage.getItem(storageKey) ?? '[]')).toEqual([]);

    const valid = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-vr-mock' });
    expect(valid).toMatchObject({ activityType: 'subtest', definitionId: 'phase1-vr-mock', section: 'VR', mode: 'timed' });
  });

  it('records a lazily observed timed expiry at its deadline', async () => {
    const active = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-vr-mock' });
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as Attempt[];
    const record = stored.find((candidate) => candidate.id === active.id);
    expect(record).toBeDefined();
    const deadline = Date.now() - 1_000;
    record!.deadline = deadline;
    record!.createdAt = new Date(deadline - 30_000).toISOString();
    localStorage.setItem(storageKey, JSON.stringify(stored));

    const expired = await demoApi.attempt(active.id);
    expect(expired.status).toBe('submitted');
    expect(expired.submittedAt).toBe(new Date(deadline).toISOString());
    expect(expired.updatedAt).toBe(expired.submittedAt);
  });

  it('infers legacy active timing from immutable fields instead of mutable updatedAt', async () => {
    const active = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-vr-mock' });
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? '[]') as Attempt[];
    const record = stored.find((candidate) => candidate.id === active.id)!;
    const deadline = Date.now() - 1_000;
    record.createdAt = new Date(deadline - 30_000).toISOString();
    record.updatedAt = new Date(deadline - 5_000).toISOString();
    record.deadline = deadline;
    delete (record as unknown as Record<string, unknown>).activeStartedAt;
    delete (record as unknown as Record<string, unknown>).timingVersion;
    localStorage.setItem(storageKey, JSON.stringify(stored));

    const expired = await demoApi.attempt(active.id);
    expect(expired.status).toBe('submitted');
    expect(expired.elapsedSeconds).toBe(30);
    expect(expired.timingVersion).toBeUndefined();
  });

  it('deduplicates retry question IDs while preserving their first-seen order', async () => {
    const attempt = await demoApi.start({
      activityType: 'practice',
      section: 'VR',
      mode: 'untimed',
      retryQuestionIds: ['fx-vr-02', 'fx-vr-01', 'fx-vr-02', 'fx-vr-01'],
    });

    expect(attempt.questionIds.VR).toEqual(['fx-vr-02', 'fx-vr-01']);
    const submitted = await demoApi.submit(attempt.id);
    expect(submitted.score?.possible).toBe(2);
    expect(submitted.review?.map((question) => question.id)).toEqual(['fx-vr-02', 'fx-vr-01']);
  });

  it('orders submitted history by submission time after older review metadata changes', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T01:00:00.000Z'));
    const older = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' });
    await demoApi.submit(older.id);

    vi.setSystemTime(new Date('2026-12-27T01:01:00.000Z'));
    const newer = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' });
    await demoApi.submit(newer.id);

    vi.setSystemTime(new Date('2026-12-27T01:02:00.000Z'));
    await demoApi.save(older.id, { reviewMeta: { questionId: older.questionIds.VR[0], note: 'Edited later' } });
    const history = await demoApi.bootstrap();

    expect(history.attempts.slice(0, 2).map((attempt) => attempt.id)).toEqual([newer.id, older.id]);
    expect(history.attempts.find((attempt) => attempt.id === older.id)?.updatedAt).toBe('2026-12-27T01:02:00.000Z');
  });

  it('counts only active section time for a full mock', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T02:00:00.000Z'));
    let attempt = await demoApi.start({ activityType: 'full', definitionId: 'phase1-full-rehearsal' });
    const activeDurations = [30, 40, 50, 60];

    for (let section = 0; section < activeDurations.length; section += 1) {
      vi.advanceTimersByTime(activeDurations[section] * 1000);
      attempt = await demoApi.endSection(attempt.id);
      if (section < activeDurations.length - 1) {
        expect(attempt.status).toBe('transition');
        vi.advanceTimersByTime(10 * 60 * 1000);
        attempt = await demoApi.beginSection(attempt.id);
      }
    }

    expect(attempt.status).toBe('submitted');
    expect(attempt.elapsedSeconds).toBe(180);
    expect((new Date(attempt.submittedAt!).getTime() - new Date(attempt.createdAt).getTime()) / 1000).toBeGreaterThan(1_000);
  });
});
