import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { questionById } from '../../server/fixtures.js';
import { activePracticeQuestion } from '../../src/practiceBank.js';
import { AttemptMissing, historySearch, historySummary, sectionForHistory } from '../../server/history.js';
import { canPracticeAgain, continuationPath } from '../../src/practiceContinuation.js';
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
    challenge?: 'lighter'|'stretch'|'standard';
    extraTime?: number;
    expectedBankVersion?: string;
  }) => Promise<Attempt>;
  save: (id: string, input: {
    response?: { questionId: string; value: ResponseValue };
    toggleFlag?: string;
    reserveQuestions?: boolean;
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
  retry: (id: string, section?: Section) => Promise<Attempt>;
  remove: (id: string) => Promise<void>;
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
    vi.unstubAllGlobals();
  });

  it('distinguishes a peer clear from a damaged record without rewriting either history', async () => {
    const a = await demoApi.start({ activityType: 'practice', section: 'DM', mode: 'untimed', questionCount: 1 });
    await demoApi.remove(a.id);
    const afterClear = localStorage.getItem(storageKey);
    await expect(demoApi.remove(a.id)).rejects.toBeInstanceOf(AttemptMissing);
    expect(localStorage.getItem(storageKey)).toBe(afterClear);
    const damaged = JSON.stringify([{ id: a.id }]);
    localStorage.setItem(storageKey, damaged);
    await expect(demoApi.remove(a.id)).rejects.toThrow(/unreadable/i);
    expect(localStorage.getItem(storageKey)).toBe(damaged);
  });

  it('preserves complete VR groups and applies extra time only to the selected practice set', async()=>{
    const config={activityType:'practice', section:'VR' as const, questionCount:4, mode:'timed' as const};
    const normal=await demoApi.start(config);
    const timed=await demoApi.start({...config,challenge:'stretch',extraTime:1.25});
    expect(timed.deadline!-Date.parse(timed.createdAt)).toBe(150000);
    expect(normal.deadline!-Date.parse(normal.createdAt)).toBe(120000);
    expect(new Set(timed.questions.map(q=>q.groupId)).size).toBe(1);
    expect(new Set(timed.questions.map(q=>q.renderer)).size).toBe(1);
    expect(new Set(timed.questions.map(q=>q.id)).size).toBe(4);
    await expect(demoApi.start({...config,extraTime:-1})).rejects.toThrow('Invalid practice time');
    expect((await demoApi.bootstrap()).attempts).toHaveLength(2);
  });

  it('continues the saved section and category only when the current bank supports it', async () => {
    const storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', storage);
    const a = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 4, mode: 'timed' });
    const attempt = await demoApi.submit(a.id);
    const data = await demoApi.bootstrap();
    expect(continuationPath(attempt, data, true)).toBe('/ucat/qbank/practice/time');
    expect(storage.getItem('practice-section')).toBe('VR');
    expect(storage.getItem('practice-category-scope')).toBe('specific');
    expect(JSON.parse(storage.getItem('practice-categories')!)).toEqual(['Reading Comprehension']);
    expect(continuationPath(attempt, null, false)).toBe('/ucat/qbank/practice/subtest');
    expect(continuationPath(attempt, null, true)).toBeNull();
    expect(continuationPath({ ...attempt, bankVersion: 'other' }, data, true)).toBeNull();
    expect(continuationPath({ ...attempt, review: attempt.review!.slice(1) }, data, true)).toBeNull();
    expect(continuationPath({ ...attempt, review: [...attempt.review!].reverse() }, data, true)).toBeNull();
    expect(continuationPath(attempt, { ...data, categories: { ...data.categories, VR: [] } }, true)).toBeNull();
    const changed = { ...data, importedSections: ['VR'] as Section[] };
    expect(canPracticeAgain({ ...attempt, activityType: 'subtest' }, changed)).toBe(false);
    expect(canPracticeAgain(attempt, changed)).toBe(true);
    expect(continuationPath(attempt, { ...data, practiceSelection: {
      VR: { all: { counts: [], unitQuestionCounts: [] }, categories: {} },
    } }, true)).toBeNull();
    expect((await demoApi.bootstrap()).attempts).toHaveLength(1);
  });

  it('continues both VR categories when the submitted set contained both passage types', async () => {
    const storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', storage);
    const a = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 8, mode: 'timed' });
    const attempt = await demoApi.submit(a.id);
    const data = await demoApi.bootstrap();
    expect(continuationPath(attempt, data, true)).toBe('/ucat/qbank/practice/time');
    expect(storage.getItem('practice-category-scope')).toBe('all');
    expect(JSON.parse(storage.getItem('practice-categories')!)).toEqual(data.categories.VR);
  });

  it('does not resume a different section with a damaged mock definition', async () => {
    const dm = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-dm-mock' });
    const input = { activityType: 'subtest', definitionId: 'phase1-vr-mock' };
    localStorage.setItem(storageKey, JSON.stringify([{ ...dm, definitionId: input.definitionId }]));
    const vr = await demoApi.start(input);
    expect(vr.section).toBe('VR');
    expect(vr.id).not.toBe(dm.id);
    expect((await demoApi.start(input)).id).toBe(vr.id);
    expect((await demoApi.attempt(dm.id)).section).toBe('DM');
  });

  it.each([['DM', 5], ['DM', 10], ['QR', 4], ['QR', 8], ['QR', 12], ['SJT', 5], ['VR', 4]] as const)(
    'continues the entire selected %s bank after a short draw of %i questions', async (section, questionCount) => {
      const storage = new MemoryStorage();
      vi.stubGlobal('sessionStorage', storage);
      const categories = (await demoApi.bootstrap()).categories[section];
      const start = await demoApi.start({ activityType: 'practice', section, questionCount, mode: 'timed', categories });
      await demoApi.submit(start.id);
      const saved = await demoApi.attempt(start.id);
      const data = await demoApi.bootstrap();
      expect(saved.practiceFilter).toEqual({ all: true, categories });
      expect(continuationPath(saved, data, true)).toBe('/ucat/qbank/practice/time');
      expect(storage.getItem('practice-category-scope')).toBe('all');
      expect(JSON.parse(storage.getItem('practice-categories')!)).toEqual(categories);
      for (const malformed of [[], categories.slice(1), [...categories.slice(1), 'unknown'], [...categories, categories[0]]]) {
        expect(continuationPath({ ...saved, practiceFilter: { all: true, categories: malformed } }, data, true)).toBeNull();
      }
      expect(data.attempts).toHaveLength(1);
    });

  it('restores all chosen topics when fewer than the number selected were drawn', async () => {
    const storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', storage);
    const categories = ['Recognising Assumptions', 'Probability', 'Syllogisms'];
    const start = await demoApi.start({ activityType: 'practice', section: 'DM', questionCount: 1, mode: 'untimed', categories });
    const saved = await demoApi.submit(start.id);
    expect(continuationPath(saved, await demoApi.bootstrap(), true)).toBe('/ucat/qbank/practice/time');
    expect(storage.getItem('practice-category-scope')).toBe('specific');
    expect(JSON.parse(storage.getItem('practice-categories')!)).toEqual(categories);
    expect(continuationPath({ ...saved, practiceFilter: undefined }, await demoApi.bootstrap(), true)).toBe('/ucat/qbank/practice/time');
    expect(JSON.parse(storage.getItem('practice-categories')!)).toEqual([categories[0]]);
  });

  it('retains a DM multi-selection through submission, retry and Keep Practicing', async () => {
    const storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', storage);
    const bank = (await demoApi.bootstrap()).categories.DM;
    const categories = [bank[0], bank[2], bank[4]];
    const input = { activityType: 'practice', section: 'DM', mode: 'untimed', categories } as const;
    for (const invalid of [[bank[0], 'retired'], [bank[2], bank[2]]]) {
      await expect(demoApi.start({ ...input, categories: invalid })).rejects.toThrow('categories');
    }
    expect((await demoApi.bootstrap()).attempts).toHaveLength(0);
    const initial = await demoApi.start({ ...input, questionCount: categories.length });
    expect(initial.questions.map(q => q.category)).toEqual(categories);
    const saved = await demoApi.submit(initial.id);
    const data = await demoApi.bootstrap();
    expect(continuationPath(saved, data, true)).toBe('/ucat/qbank/practice/time');
    expect(storage.getItem('practice-category-scope')).toBe('specific');
    expect(JSON.parse(storage.getItem('practice-categories')!)).toEqual(categories);
    expect(data.retryAvailability?.DM?.count).toBe(categories.length);
    const retry = await demoApi.start({ ...input, retryQuestionIds: saved.questionIds.DM, categories: categories.slice(1) });
    expect(retry.questionIds.DM).toEqual(initial.questionIds.DM.slice(1));
    const reduced = { ...data, categoryCounts: { ...data.categoryCounts, DM: { ...data.categoryCounts.DM, [bank[2]]: 0 } } };
    expect(continuationPath(saved, reduced, true)).toBeNull();
    const all = await demoApi.start({ ...input, categories: bank });
    const completed = await demoApi.submit(all.id);
    expect(continuationPath(completed, await demoApi.bootstrap(), true)).toBe('/ucat/qbank/practice/time');
    expect(storage.getItem('practice-category-scope')).toBe('all');
    const larger = { ...data, categories: { ...data.categories, DM: [...bank, 'new'] },
      categoryCounts: { ...data.categoryCounts, DM: { ...data.categoryCounts.DM, new: 1 } } };
    expect(continuationPath(completed, larger, true)).toBeNull();
  });

  it('preserves a specific selection and fails safely on storage denial', async () => {
    const storage = new MemoryStorage();
    vi.stubGlobal('sessionStorage', storage);
    const a = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' });
    const attempt = await demoApi.submit(a.id);
    const data = await demoApi.bootstrap();
    expect(continuationPath(attempt, data, true)).toBe('/ucat/qbank/practice/time');
    expect(storage.getItem('practice-category-scope')).toBe('specific');
    expect(JSON.parse(storage.getItem('practice-categories')!)).toEqual([attempt.review![0].category]);
    vi.stubGlobal('sessionStorage', { removeItem() { throw Error('Denied'); } });
    expect(continuationPath(attempt, data, true)).toBeNull();
    expect(continuationPath(attempt, data, false)).toBe('/ucat/qbank/practice/subtest');
  });

  it('never supplies fixture poll percentages as cohort analytics, even on a saved review', async () => {
    const a = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
    const submitted = await demoApi.submit(a.id);
    expect(submitted.review).toHaveLength(4);
    for (const question of submitted.review!) expect(question).not.toHaveProperty('polls');
    const legacy = structuredClone(submitted);
    legacy.review![0].polls = { A: 8, B: 3, C: 84, D: 5 };
    const stored = JSON.stringify([legacy]);
    localStorage.setItem(storageKey, stored);
    const reopened = await demoApi.attempt(a.id);
    expect(reopened.review).toEqual(submitted.review);
    expect(reopened.score).toEqual(submitted.score);
    expect(localStorage.getItem(storageKey)).toBe(stored);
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
    expect(summary.historyCategories).toEqual(['Reading Comprehension']);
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
    await expect(demoApi.save(attempt.id, {
      response: { questionId: validQuestionId, value: 'B' },
      flag: { questionId: validQuestionId, flagged: false },
      reviewMeta: { questionId: validQuestionId, note: 'replacement' },
      currentIndex: 2,
    })).rejects.toThrow('Question index is outside the active section');
    expect(await demoApi.attempt(attempt.id)).toMatchObject({
      currentIndex: 1, visitedIndexes: [0, 1],
      responses: { [validQuestionId]: 'A' },
      flags: [validQuestionId],
      reviewMeta: { [validQuestionId]: { note: 'in scope' } },
    });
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

  it.each(['DM', 'VR', 'QR', 'SJT'] as const)('rejects malformed %s answers before saving any other fields', async section => {
    const attempt = await demoApi.start({ activityType: 'practice', section, mode: 'untimed', questionCount: 2 });
    const [first, next] = attempt.questionIds[section];
    const question = activePracticeQuestion(first)!;
    const value = section === 'DM' ? { s1: 'Yes' } : question.options![0].id;
    const response = { questionId: first, value };
    await demoApi.save(attempt.id, { response, flag: { questionId: first, flagged: true } });
    const before = localStorage.getItem(storageKey);
    for (const invalid of [null, false, [], 'answer', {}, { value }, { questionId: first },
      ...['', ' ', 0, null, [first]].map(questionId => ({ questionId, value }))]) {
      await expect(demoApi.save(attempt.id, {
        response: invalid as typeof response,
        currentIndex: 1,
        flag: { questionId: next, flagged: true },
        elapsedSeconds: 18,
        reviewMeta: { questionId: first, note: 'must not persist' },
      })).rejects.toThrow('Choose a valid answer');
      expect(localStorage.getItem(storageKey)).toBe(before);
    }
    const moved = await demoApi.save(attempt.id, { currentIndex: 1 });
    expect(moved).toMatchObject({ currentIndex: 1, responses: { [first]: value }, flags: [first] });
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

  it.each(['VR', 'DM', 'QR', 'SJT'] as const)('offers %s rehearsal retries only for intact current snapshots', async section => {
    const mock = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-' + section.toLowerCase() + '-mock' });
    const saved = await demoApi.submit(mock.id);
    const [first, ...rest] = saved.review!;
    for (const review of [rest, [{ ...first, category: 'retired' }, ...rest], [...rest, first]]) {
      const storage = JSON.stringify([{ ...saved, review }]);
      localStorage.setItem(storageKey, storage);
      const state = await demoApi.bootstrap();
      expect(state.attempts[0].retryUnavailable).toBe(true);
      expect(canPracticeAgain(state.attempts[0], state)).toBe(false);
      await expect(demoApi.retry(mock.id)).rejects.toThrow(/saved review/i);
      expect(localStorage.getItem(storageKey)).toBe(storage);
    }
    localStorage.setItem(storageKey, JSON.stringify([saved]));
    const state = await demoApi.bootstrap();
    expect(canPracticeAgain(state.attempts[0], state)).toBe(true);
    expect(state.retryAvailability?.[section]?.count).toBe(0);
    expect((await demoApi.retry(mock.id)).questionIds[section]).toEqual(saved.questionIds[section]);
  });

  it.each(['VR', 'DM', 'QR', 'SJT'] as const)('rejects incomplete %s retries without altering review history', async section => {
    const a = await demoApi.start({ activityType: 'practice', section, questionCount: 2 });
    const snapshot = await demoApi.submit(a.id);
    const [first, second] = snapshot.review!;
    const other: Section = section === 'DM' ? 'VR' : 'DM';
    for (const review of [[first], [first, first], [second, first], [first, { ...second, section: other }],
      [first, { ...second, correct: '' }], [first, second, first], undefined]) {
      const damaged = { ...snapshot, review };
      const saved = JSON.stringify([damaged]);
      localStorage.setItem(storageKey, saved);
      await expect(demoApi.retry(a.id)).rejects.toThrow(/saved review/i);
      const data = await demoApi.bootstrap();
      expect(canPracticeAgain(data.attempts[0], data)).toBe(false);
      expect(canPracticeAgain(damaged, data)).toBe(false);
      expect(localStorage.getItem(storageKey)).toBe(saved);
    }
    localStorage.setItem(storageKey, JSON.stringify([snapshot]));
    expect((await demoApi.retry(a.id)).questionIds[section]).toEqual(snapshot.questionIds[section]);
  });

  it.each(['VR', 'DM', 'QR', 'SJT'] as const)('keeps healthy %s retries independent from retired IDs and changed categories', async section => {
    const a = await demoApi.start({ activityType: 'practice', section, questionCount: 2 });
    const saved = await demoApi.submit(a.id);
    const [first, next] = saved.review!;
    const intact = { ...saved, id: 'intact', responses: { [first.id]: first.correct } };
    for (const item of [{ ...first, id: 'inactive' }, { ...first, category: 'mismatched' }, { ...first, category: '' }]) {
      for (const answered of [false, true]) {
        const bad = { ...saved, review: [item, next], responses: answered ? { [item.id]: item.correct } : {},
          questionIds: { ...saved.questionIds, [section]: [item.id, next.id] } };
        const before = JSON.stringify([bad, intact]);
        localStorage.setItem(storageKey, before);
        const data = await demoApi.bootstrap();
        expect(data.retryAvailability?.[section]).toEqual({ count: 1, categoryCounts: { [next.category]: 1 } });
        expect(data.attempts[0].retryUnavailable).toBe(true);
        expect(canPracticeAgain(bad, data)).toBe(false);
        expect(canPracticeAgain(data.attempts[1], data)).toBe(true);
        await expect(demoApi.retry(a.id)).rejects.toThrow(/saved review/i);
        expect(localStorage.getItem(storageKey)).toBe(before);
        expect((await demoApi.retry('intact')).questionIds[section]).toEqual([next.id]);
      }
    }
  });

  it.each(['VR', 'DM'] as const)('isolates malformed %s snapshots from the rest of History', async section => {
    const a = await demoApi.start({ activityType: 'practice', section, questionCount: 2 });
    const snapshot = await demoApi.submit(a.id);
    const [first, last] = snapshot.review!;
    const key = section === 'DM' ? 'statements' : 'options';
    const choices = first[key]!;
    const damaged = [null, 'broken', [...choices, null], [null, ...choices], [...choices, choices[0]]];
    for (const review of ['broken', [null, last], [first, null], ...damaged.map(value => [{ ...first, [key]: value }, last])]) {
      const saved = JSON.stringify([{ ...snapshot, review }, { ...snapshot, id: 'intact' }]);
      localStorage.setItem(storageKey, saved);
      const data = await demoApi.bootstrap();
      expect(data.attempts).toHaveLength(2);
      expect(canPracticeAgain(data.attempts[0], data)).toBe(false);
      expect(canPracticeAgain(data.attempts[1], data)).toBe(true);
      expect((await demoApi.attempt(a.id)).review).toBeUndefined();
      expect((await demoApi.attempt('intact')).review).toEqual(snapshot.review);
      await expect(demoApi.retry(a.id)).rejects.toThrow(/saved review/i);
      expect(localStorage.getItem(storageKey)).toBe(saved);
    }
  });

  it.each(['VR','DM','QR','SJT'] as const)('keeps explicitly quit %s questions out of ordinary practice', async section => {
    const initial = await demoApi.bootstrap();
    const input = { activityType: 'practice', section, mode: 'untimed' as const };
    const attempt = await demoApi.start({ ...input, questionCount: 2 });
    await demoApi.save(attempt.id, { currentIndex: 1 });
    expect((await demoApi.bootstrap()).practiceAvailability?.[section]).toBeUndefined();
    await demoApi.save(attempt.id, { currentIndex: 1, reserveQuestions: true });
    const updated = await demoApi.bootstrap();
    expect(updated.fixtureCounts).toEqual(initial.fixtureCounts);
    const available = initial.fixtureCounts[section] - (section === 'VR' ? 4 : section === 'SJT' ? 5 : 2);
    expect(updated.practiceAvailability?.[section]?.count).toBe(available);
    const next = await demoApi.start(input);
    expect(next.questionIds[section]).toHaveLength(available);
    if (section === 'VR') expect(next.questions.some(q => q.groupId === attempt.questions[0].groupId)).toBe(false);
    expect(next.questionIds[section].some(id => attempt.questionIds[section].includes(id))).toBe(false);
    await demoApi.save(next.id, { currentIndex: 0, reserveQuestions: true });
    expect((await demoApi.bootstrap()).practiceAvailability?.[section]?.count).toBe(0);
    await expect(demoApi.start(input)).rejects.toThrow(/No eligible/);
    expect((await demoApi.attempt(attempt.id)).currentIndex).toBe(1);
    await demoApi.remove(next.id);
    expect((await demoApi.start(input)).questionIds[section]).toEqual(next.questionIds[section]);
    await demoApi.submit(attempt.id);
    expect((await demoApi.bootstrap()).practiceAvailability?.[section]).toBeUndefined();
  });

  it.each(['VR', 'DM', 'QR', 'SJT'] as const)('counts unique missed %s questions independently of ordinary availability', async section => {
    const input = { activityType: 'practice', section, mode: 'untimed' as const, questionCount: 1 };
    expect((await demoApi.bootstrap()).retryAvailability?.[section]?.count).toBe(0);
    const correct = await demoApi.start(input);
    const id = correct.questionIds[section][0];
    const question = activePracticeQuestion(id)!;
    await demoApi.save(correct.id, { response: { questionId: id, value: question.correct } });
    await demoApi.submit(correct.id);
    expect((await demoApi.bootstrap()).retryAvailability?.[section]?.count).toBe(0);
    for (let i = 0; i < 2; i++) {
      const missed = await demoApi.start({ ...input, retryQuestionIds: [id] });
      expect(missed.questionIds[section]).toEqual([id]);
      if (section === 'DM') await demoApi.save(missed.id, { response: { questionId: id, value: { s1: 'Yes' } } });
      await demoApi.submit(missed.id);
    }
    const reserved = await demoApi.start(input);
    await demoApi.save(reserved.id, { reserveQuestions: true, currentIndex: 0 });
    const data = await demoApi.bootstrap();
    expect(data.retryAvailability?.[section]).toEqual({ count: 1, categoryCounts: { [question.category]: 1 } });
    expect(data.practiceAvailability?.[section]?.count).toBe(data.fixtureCounts[section] - (section === 'VR' ? 4 : section === 'SJT' ? 5 : 1));
    expect((await demoApi.start({ ...input, retryQuestionIds: [id] })).questionIds[section]).toEqual([id]);
    const stale: Attempt[] = JSON.parse(localStorage.getItem(storageKey)!);
    localStorage.setItem(storageKey, JSON.stringify(stale.map(a => ({ ...a, bankVersion: 'retired' }))));
    expect((await demoApi.bootstrap()).retryAvailability?.[section]?.count).toBe(0);
  });

  it.each(['{bad', 'null', '{}', 'false'])('preserves an unreadable store through refresh and start (%s)', async raw => {
    localStorage.setItem(storageKey, raw);
    await expect(demoApi.bootstrap()).rejects.toThrow(/original data has been kept/i);
    await expect(demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 4 })).rejects.toThrow(/original data has been kept/i);
    expect(localStorage.getItem(storageKey)).toBe(raw);
  });

  it('isolates malformed entries and ambiguous IDs while healthy entries remain usable', async () => {
    const good = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
    const invalid = [null, false, { ...good, id: 'incomplete', questionIds: null },
      { ...good, id: 'broken', questions: [null] }, { ...good, id: 'bad-date', updatedAt: 5 },
      { ...good, id: 'both' }, { ...good, id: 'both', currentIndex: 1 }];
    const raw = JSON.stringify([invalid[0], good, ...invalid.slice(1)], null, 2);
    localStorage.setItem(storageKey, raw);
    const history = await demoApi.bootstrap();
    expect(history.unreadableAttempts).toBe(invalid.length);
    expect(history.attempts.map(a => a.id)).toEqual([good.id]);
    expect(localStorage.getItem(storageKey)).toBe(raw);
    await expect(demoApi.attempt('both')).rejects.toThrow(/not found/);
    const edited = await demoApi.save(good.id, { currentIndex: 2 });
    expect(edited.currentIndex).toBe(2);
    expect((await demoApi.submit(good.id)).review).toHaveLength(4);
    const another = await demoApi.start({ activityType: 'practice', section: 'QR', questionCount: 1 });
    await demoApi.remove(another.id);
    const remaining = JSON.parse(localStorage.getItem(storageKey)!);
    expect(remaining.slice(1)).toEqual(invalid);
    expect((await demoApi.attempt(good.id)).status).toBe('submitted');
  });

  it('can read saved results with a full storage quota and avoids writes when nothing expires', async () => {
    const good = await demoApi.start({ activityType: 'practice', section: 'QR', questionCount: 1, mode: 'untimed' });
    await demoApi.submit(good.id);
    const setter = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Full'); });
    expect((await demoApi.bootstrap()).attempts.map(a => a.id)).toEqual([good.id]);
    expect(setter).not.toHaveBeenCalled();
    await expect(demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1 })).rejects.toThrow('Full');
    expect((await demoApi.attempt(good.id)).review).toHaveLength(1);
    setter.mockRestore();
  });

  it('isolates broken active mock navigation, deadlines and question snapshots', async () => {
    const good = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-vr-mock' });
    const problems = [{ currentIndex: -1 }, { currentIndex: 9999 }, { currentSection: {} },
      { questions: [] }, { questions: [...good.questions].reverse() }, { deadline: null },
      { questions: [{ ...good.questions[0], prompt: {} }, ...good.questions.slice(1)] }];
    const bad = problems.map((fields, i) => ({ ...good, id: 'broken' + i, ...fields }));
    const raw = JSON.stringify([...bad, good]);
    localStorage.setItem(storageKey, raw);
    const history = await demoApi.bootstrap();
    expect(history.unreadableAttempts).toBe(bad.length);
    expect(history.attempts.map(a => a.id)).toEqual([good.id]);
    expect((await demoApi.attempt(good.id)).questions).toEqual(good.questions);
    expect(localStorage.getItem(storageKey)).toBe(raw);
  });

  it('preserves a practice record with unaddressable answers without assigning a score', async () => {
    const a = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
    const raw = JSON.stringify([{ ...a, responses: { unknown: 'A' } }]);
    localStorage.setItem(storageKey, raw);
    await expect(demoApi.bootstrap()).resolves.toMatchObject({ unreadableAttempts: 1, attempts: [] });
    await expect(demoApi.submit(a.id)).rejects.toThrow('Attempt not found');
    expect(localStorage.getItem(storageKey)).toBe(raw);
  });

  it.each(['VR', 'DM', 'QR', 'SJT'] as const)('accepts explicit legacy omissions in %s practice without requiring a guess', async section => {
    const a = await demoApi.start({ activityType: 'practice', section, questionCount: section === 'SJT' ? 5 : 4, mode: 'untimed' });
    const [first, second] = a.questionIds[section];
    const responses = { [first]: '', [second]: {} };
    localStorage.setItem(storageKey, JSON.stringify([{ ...a, responses }]));
    const graded = await demoApi.submit(a.id);
    expect(graded.score).toMatchObject({ unanswered: a.questions.length, incorrect: 0, earned: 0 });
    expect((await demoApi.attempt(a.id)).responses).toEqual(responses);
    const data = await demoApi.bootstrap();
    expect(canPracticeAgain(graded, data)).toBe(true);
    expect(canPracticeAgain(data.attempts[0], data)).toBe(true);
    expect(data.retryAvailability?.[section]?.count).toBe(a.questions.length);
    const retry = await demoApi.retry(a.id);
    expect(retry.questionIds[section]).toEqual(a.questionIds[section]);
    expect(retry.responses).toEqual({});
    expect((await demoApi.attempt(a.id)).responses).toEqual(responses);
  });

  it('identifies a damaged practice response and keeps the original until the learner corrects it', async () => {
    const a = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 4, mode: 'untimed' });
    const question = a.questions[2];
    for (const invalid of [null, false, [], ['A'], 'retired', { unknown: 'No' }]) {
      const raw = JSON.stringify([{ ...a, responses: { [question.id]: invalid } }]);
      localStorage.setItem(storageKey, raw);
      await expect(demoApi.submit(a.id)).rejects.toThrow('Check the saved answer for question 3');
      expect(localStorage.getItem(storageKey)).toBe(raw);
      await expect(demoApi.attempt(a.id)).resolves.toMatchObject({ status: 'active' });
      await demoApi.save(a.id, { response: { questionId: question.id, value: question.options![0].id } });
      await expect(demoApi.submit(a.id)).resolves.toMatchObject({ status: 'submitted', score: { unanswered: 3 } });
    }
  });

  it('isolates damaged mock answers at expiry without dropping healthy scores or the original data', async () => {
    const practice = await demoApi.start({ activityType: 'practice', section: 'VR', mode: 'untimed', questionCount: 4 });
    const vr = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-vr-mock' });
    const dm = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-dm-mock' });
    const first = dm.questions.find(q => q.renderer === 'yesno')!;
    const statementId = first.statements![0].id;
    const value = { [statementId]: 'Yes' };
    const deadline = Date.now() - 100;
    const damaged = [
      { ...vr, deadline, responses: { [vr.questionIds.VR[0]]: null } },
      { ...dm, deadline, id: 'bad-statement', responses: { [first.id]: { [statementId]: 'maybe' } } },
      { ...dm, deadline, id: 'unknown-response', responses: { unknown: 'A' } },
    ];
    localStorage.setItem(storageKey, JSON.stringify([practice, ...damaged, { ...dm, deadline, responses: { [first.id]: value } }]));
    const history = await demoApi.bootstrap();
    expect(history.unreadableAttempts).toBe(damaged.length);
    expect(history.attempts).toHaveLength(2);
    const graded = await demoApi.attempt(dm.id);
    expect(graded).toMatchObject({ status: 'submitted', submittedAt: new Date(deadline).toISOString(), responses: { [first.id]: value } });
    expect(graded.score?.unanswered).toBe(dm.questions.length - 1);
    await expect(demoApi.attempt(vr.id)).rejects.toThrow(/not found/);
    await expect(demoApi.remove(vr.id)).rejects.toThrow(/not found/);
    await demoApi.save(practice.id, { currentIndex: 2 });
    expect((await demoApi.attempt(practice.id)).currentIndex).toBe(2);
    expect(JSON.parse(localStorage.getItem(storageKey)!).slice(2)).toEqual(damaged);
  });

  it('keeps damaged review fields out of the question renderer and retry inventory', async () => {
    const a = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1 });
    const saved = await demoApi.submit(a.id);
    const problems = [{ stimulus: {} }, { prompt: [] }, { explanation: {} }, { table: {} },
      { table: { caption: 'Table', columns: ['A'], rows: [[{}]] } },
      { statementExplanations: { 1: [] } }, { assets: [null] }, { assets: {} }, { statements: {} }];
    const bad = problems.map((fields, i) => ({ ...saved, id: 'bad' + i, review: [{ ...saved.review![0], ...fields }] }));
    const raw = JSON.stringify(bad);
    localStorage.setItem(storageKey, raw);
    const history = await demoApi.bootstrap();
    expect(history.retryAvailability?.VR?.count).toBe(0);
    for (const row of bad) {
      expect((await demoApi.attempt(row.id)).review).toBeUndefined();
      await expect(demoApi.retry(row.id)).rejects.toThrow(/saved review/i);
    }
    expect(localStorage.getItem(storageKey)).toBe(raw);
  });

  it('withholds scores contradicted by saved evidence before shrinking History and Mock summaries', async () => {
    const active = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 4 });
    const first = active.questions[0];
    const choice = first.options![0].id;
    await demoApi.save(active.id, { response: { questionId: first.id, value: choice } });
    const saved = await demoApi.submit(active.id);
    const rows = saved.review!;
    const altered = { ...rows[0], correct: rows[0].correct === choice ? first.options![1].id : choice };
    const raw = JSON.stringify([
      saved, { ...saved, id: 'reordered', review: [...rows].reverse() },
      { ...saved, id: 'conflict', activityType: 'subtest', review: [altered, ...rows.slice(1)] },
      { ...saved, id: 'full', activityType: 'full', section: null, review: [...rows].reverse() },
      { ...saved, id: 'invalid', review: [{ ...rows[0], correct: 'unknown' }, ...rows.slice(1)] },
      { ...saved, id: 'legacy', review: undefined },
    ]);
    localStorage.setItem(storageKey, raw);
    const summaries = (await demoApi.bootstrap()).attempts;
    expect(summaries).toHaveLength(6);
    for (const summary of summaries) {
      expect(summary).not.toHaveProperty('review');
      if (summary.id === saved.id || summary.id === 'legacy') expect(summary.score).toEqual(saved.score);
      else expect(summary.score).toBeUndefined();
    }
    expect((await demoApi.attempt('invalid')).score).toBeUndefined();
    expect((await demoApi.attempt('legacy')).score).toEqual(saved.score);
    expect(localStorage.getItem(storageKey)).toBe(raw);
  });

  it('isolates unsafe section and category values and rejects non-map responses on retry', async () => {
    const a = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1 });
    const saved = await demoApi.submit(a.id);
    const malformed = { toString: 1 };
    const raw = JSON.stringify([saved, { ...saved, id: 'section', section: malformed },
      { ...saved, id: 'category', review: [{ ...saved.review![0], category: malformed }] },
      ...[[], false, 7, 'bad'].map((responses, i) => ({ ...saved, id: 'map' + i, responses }))]);
    localStorage.setItem(storageKey, raw);
    const data = await demoApi.bootstrap();
    expect(data.unreadableAttempts).toBe(1);
    expect(data.attempts.find(r => r.id === 'category')?.historyCategories).toEqual([]);
    expect((await demoApi.attempt('category')).review).toBeUndefined();
    expect((await demoApi.attempt(a.id)).review).toEqual(saved.review);
    for (const row of data.attempts.filter(r => r.id !== a.id)) {
      expect(row.retryUnavailable).toBe(true);
      await expect(demoApi.retry(row.id)).rejects.toThrow(/saved review/i);
    }
    expect(localStorage.getItem(storageKey)).toBe(raw);
  });

  it('keeps healthy history and expired results readable while a mock save is pending', async () => {
    const good = await demoApi.start({ activityType: 'practice', section: 'QR', questionCount: 1 });
    const completed = await demoApi.submit(good.id);
    const active = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-vr-mock' });
    const deadline = Date.now() - 1000;
    const raw = JSON.stringify([completed, { ...active, deadline, activeStartedAt: deadline - 30000 }]);
    localStorage.setItem(storageKey, raw);
    const setter = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Full'); });
    const history = await demoApi.bootstrap();
    expect(history.pendingExpiry).toBe(true);
    expect(history.attempts.map(a => a.status)).toEqual(['submitted', 'submitted']);
    expect((await demoApi.attempt(good.id)).review).toEqual(completed.review);
    const expired = await demoApi.attempt(active.id);
    expect(expired.submittedAt).toBe(new Date(deadline).toISOString());
    expect(expired.elapsedSeconds).toBe(30);
    await expect(demoApi.save(active.id, { currentIndex: 1 })).rejects.toThrow('Full');
    expect(localStorage.getItem(storageKey)).toBe(raw);
    setter.mockRestore();
    expect((await demoApi.bootstrap()).pendingExpiry).toBeUndefined();
    expect(JSON.parse(localStorage.getItem(storageKey)!)[1]).toMatchObject({ status: 'submitted', submittedAt: expired.submittedAt });
  });

  it('does not write an obsolete attempt list after another tab has changed it', async () => {
    const good = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 2, mode: 'untimed' });
    const old = localStorage.getItem(storageKey);
    const fresh = JSON.stringify([{ ...good, currentIndex: 1 }]);
    localStorage.setItem(storageKey, fresh);
    const getter = vi.spyOn(localStorage, 'getItem').mockReturnValueOnce(old);
    await expect(demoApi.save(good.id, { toggleFlag: good.questions[0].id })).rejects.toThrow(/another tab/);
    expect(localStorage.getItem(storageKey)).toBe(fresh);
    getter.mockRestore();
  });

  it('refuses a stale selection even when the same IDs still exist', async () => {
    const input = { activityType: 'practice', section: 'VR' as const, retryQuestionIds: ['fx-vr-01'] };
    await expect(demoApi.start({ ...input, expectedBankVersion: 'retired' })).rejects.toThrow(/bank has changed/i);
    const data = await demoApi.bootstrap();
    expect(data.attempts).toHaveLength(0);
    expect((await demoApi.start({ ...input, expectedBankVersion: data.bankVersion })).questionIds.VR).toEqual(input.retryQuestionIds);
  });

  it('keeps a retired Practice review readable but cannot retry it against a new version', async () => {
    const a = await demoApi.start({ activityType: 'practice', section: 'DM', questionCount: 2, mode: 'untimed' });
    const snapshot = await demoApi.submit(a.id);
    snapshot.bankVersion = 'retired-synthetic';
    const saved = JSON.stringify([snapshot]);
    localStorage.setItem(storageKey, saved);
    expect((await demoApi.attempt(a.id)).review).toEqual(snapshot.review);
    await expect(demoApi.retry(a.id)).rejects.toThrow(/question bank has changed/i);
    expect(localStorage.getItem(storageKey)).toBe(saved);
  });

  it('does not silently drop retired or wrong-section retry IDs from mixed selections', async () => {
    for (const other of ['retired-synthetic', 'fx-dm-01']) {
      await expect(demoApi.start({ activityType: 'practice', section: 'VR',
        retryQuestionIds: ['fx-vr-01', other] })).rejects.toThrow(/no longer available/i);
    }
    expect((await demoApi.bootstrap()).attempts).toHaveLength(0);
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

  it('preserves a quit reservation across expiry without altering a timed answer or flag', async () => {
    vi.useFakeTimers();
    const a = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1, mode: 'timed' });
    vi.setSystemTime(new Date(a.deadline! + 1));
    const quit = { reserveQuestions: true, currentIndex: 0 };
    const questionId = a.questionIds.VR[0];
    await expect(demoApi.save(a.id, { ...quit, flag: { questionId, flagged: true } })).rejects.toThrow('expired');
    await expect(demoApi.save(a.id, { ...quit, response: { questionId, value: 'A' } })).rejects.toThrow('expired');
    await expect(demoApi.save(a.id, quit)).resolves.toMatchObject({ status: 'active', responses: {}, flags: [], deadline: a.deadline });
    const next = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' });
    expect(next.questionIds.VR).not.toContain(questionId);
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

  it('rejects a late subtest answer after clock rollback and keeps expiry through a storage failure', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance'] });
    const active = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-vr-mock' });
    const [first, second] = active.questionIds.VR;
    vi.advanceTimersByTime(90_000);
    vi.setSystemTime(Date.now() - 3_600_000);
    vi.advanceTimersByTime(269_999);
    await demoApi.save(active.id, { response: { questionId: first, value: 'A' } });
    expect((await demoApi.attempt(active.id)).practiceObservedAt).toBe(active.deadline! - 1);
    vi.advanceTimersByTime(1);
    const setter = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('Full'); });
    try {
      expect((await demoApi.bootstrap()).pendingExpiry).toBe(true);
      expect((await demoApi.attempt(active.id)).status).toBe('submitted');
    } finally {
      setter.mockRestore();
    }
    const result = await demoApi.save(active.id, { response: { questionId: second, value: 'B' } });
    expect(result).toMatchObject({ status: 'submitted', elapsedSeconds: 360, submittedAt: new Date(active.deadline!).toISOString() });
    expect(result.responses).toEqual({ [first]: 'A' });
    expect(localStorage.getItem(storageKey)).not.toContain('practiceObservedAt');
  });

  it('locks each full mock section independently after a rollback and excludes transition time', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'performance'] });
    const full = await demoApi.start({ activityType: 'full', definitionId: 'phase1-full-rehearsal' });
    vi.advanceTimersByTime(60_000);
    vi.setSystemTime(Date.now() - 3_600_000);
    vi.advanceTimersByTime(120_000);
    const locked = await demoApi.attempt(full.id);
    expect(locked).toMatchObject({ status: 'transition', elapsedSeconds: 180, lockedSections: ['VR'] });
    expect(locked).not.toHaveProperty('practiceObservedAt');
    vi.advanceTimersByTime(300_000);
    const next = await demoApi.beginSection(full.id);
    expect(next.practiceObservedAt).toBe(Date.now());
    expect(next.deadline).toBe(Date.now() + 180_000);
    expect(localStorage.getItem(storageKey)).not.toContain('practiceObservedAt');
    vi.advanceTimersByTime(12_000);
    vi.setSystemTime(Date.now() - 60_000);
    vi.advanceTimersByTime(5_000);
    expect((await demoApi.endSection(full.id)).elapsedSeconds).toBe(197);
  });

  it('preserves a rehearsal if its deadline passes before confirming deletion', async () => {
    vi.useFakeTimers();
    const active = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-vr-mock' });
    vi.setSystemTime(active.deadline!);
    await expect(demoApi.remove(active.id)).rejects.toThrow('Your result has been kept');
    const [record] = JSON.parse(localStorage.getItem(storageKey)!);
    expect(record).toMatchObject({ id: active.id, status: 'submitted', submittedAt: new Date(active.deadline!).toISOString() });
    const before = localStorage.getItem(storageKey);
    await expect(demoApi.remove(active.id)).rejects.toThrow('Your result has been kept');
    expect(localStorage.getItem(storageKey)).toBe(before);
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
      retryQuestionIds: ['fx-vr-02-v2', 'fx-vr-01', 'fx-vr-02-v2', 'fx-vr-01'],
    });

    expect(attempt.questionIds.VR).toEqual(['fx-vr-02-v2', 'fx-vr-01']);
    const submitted = await demoApi.submit(attempt.id);
    expect(submitted.score?.possible).toBe(2);
    expect(submitted.review?.map((question) => question.id)).toEqual(['fx-vr-02-v2', 'fx-vr-01']);
  });

  it('orders mixed offsets by instant and keeps invalid submissions reviewable at the end', async () => {
    const start = await demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1, mode: 'untimed' });
    const row = await demoApi.submit(start.id);
    const stored = JSON.stringify([
      { ...row, id: 'impossible', submittedAt: '2027-02-29T00:00:00Z' },
      { ...row, id: 'earlier', submittedAt: '2026-12-28T00:10:00+11:00' },
      { ...row, id: 'unknown', submittedAt: null, createdAt: '2027-01-01T00:00:00Z' },
      { ...row, id: 'later', submittedAt: '2026-12-27T13:20:00Z' },
      { ...row, id: 'same-instant', submittedAt: '2026-12-28T00:20:00+11:00' },
    ]);
    localStorage.setItem(storageKey, stored);
    const { attempts } = await demoApi.bootstrap();
    expect(attempts.map(a => a.id)).toEqual(['later', 'same-instant', 'earlier', 'impossible', 'unknown']);
    expect(localStorage.getItem(storageKey)).toEqual(stored);
    expect((await demoApi.attempt('impossible')).review).toEqual(row.review);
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

  it('retries only the selected full rehearsal misses in order without modifying the paper', async () => {
    let paper = await demoApi.start({ activityType: 'full', definitionId: 'phase1-full-rehearsal' });
    const { VR, DM, QR, SJT } = paper.questionIds;
    for (const section of ['VR', 'DM', 'QR', 'SJT']) {
      if (section === 'VR' || section === 'QR') {
        for (const id of section === 'VR' ? VR.slice(0, 1) : QR) {
          await demoApi.save(paper.id, { response: { questionId: id, value: questionById(id)!.correct } });
        }
      }
      if (section === 'DM') {
        const [entry] = Object.entries(questionById(DM[0])!.correct);
        await demoApi.save(paper.id, { response: { questionId: DM[0], value: Object.fromEntries([entry]) } });
      }
      paper = await demoApi.endSection(paper.id);
      if (section !== 'SJT') paper = await demoApi.beginSection(paper.id);
    }
    const before = await demoApi.attempt(paper.id);
    const history = await demoApi.bootstrap();
    expect(before.score?.partial).toBe(1);
    expect(history.attempts[0].retrySections).toEqual({ VR: VR.length - 1, DM: DM.length, SJT: SJT.length });
    expect(history.attempts[0]).not.toHaveProperty('review');
    expect(history.retryAvailability?.VR?.count).toBe(0);
    await expect(demoApi.retry(paper.id)).rejects.toThrow(/section/i);
    await expect(demoApi.retry(paper.id, 'QR')).rejects.toThrow(/eligible/i);
    expect((await demoApi.bootstrap()).attempts).toHaveLength(1);
    for (const [section, misses] of [['VR', VR.slice(1)], ['DM', DM], ['SJT', SJT]] as const) {
      const practice = await demoApi.retry(paper.id, section);
      expect(practice).toMatchObject({ activityType: 'practice', section, mode: 'untimed', deadline: null, responses: {} });
      expect(practice.id).not.toBe(paper.id);
      expect(practice.questions.map(q => q.id)).toEqual(misses);
      expect(practice.questions.every(q => !('correct' in q))).toBe(true);
    }
    expect(await demoApi.attempt(paper.id)).toEqual(before);
    const changed = historySummary(paper, paper.bankVersion, false, id => DM.includes(id) ? undefined : questionById(id));
    expect(changed.retrySections).toEqual({ VR: VR.length - 1, SJT: SJT.length });
  });

  it('never builds a section retry from a damaged, retired or unrelated full rehearsal', async () => {
    let paper = await demoApi.start({ activityType: 'full', definitionId: 'phase1-full-rehearsal' });
    for (let i = 0; i < 4; i++) {
      paper = await demoApi.endSection(paper.id);
      if (i < 3) paper = await demoApi.beginSection(paper.id);
    }
    const review = paper.review!;
    const extraStatement = review.map(q => q.renderer === 'yesno' ? {
      ...q, statements: [...q.statements!, { id: 'extra', text: 'Added item' }],
      correct: { ...(q.correct as Record<string, string>), extra: 'Yes' },
    } : q);
    for (const patch of [
      { review: review.slice(0, -1) }, { review: [...review].reverse() },
      { review: extraStatement },
      { review: [{ ...review[0], options: review[0].options!.slice(0, -1) }, ...review.slice(1)] },
      { review: [{ ...review[0], prompt: 'Changed item' }, ...review.slice(1)] },
      { review: review.map(q => q.table ? { ...q, table: { ...q.table, rows: q.table.rows.slice(1) } } : q) },
      { review: [{ ...review[0], correct: 'A' }, ...review.slice(1)] },
      { score: { ...paper.score, correct: 1 } }, { definitionId: 'official-definitions-phase2' },
      { bankVersion: 'retired' }, { questionIds: { ...paper.questionIds, QR: [] } },
    ]) {
      const raw = JSON.stringify([{ ...paper, ...patch }]);
      localStorage.setItem(storageKey, raw);
      const summary = (await demoApi.bootstrap()).attempts[0];
      expect(summary.retryUnavailable).toBe(true);
      expect(summary.retrySections).toEqual({});
      await expect(demoApi.retry(paper.id, 'DM')).rejects.toThrow();
      expect(localStorage.getItem(storageKey)).toBe(raw);
    }
  });

  it.each([17, 180])('recovers %i active seconds in a legacy second section without counting the break', async seconds => {
    vi.useFakeTimers();
    const full = await demoApi.start({ activityType: 'full', definitionId: 'phase1-full-rehearsal' });
    vi.advanceTimersByTime(30_000);
    await demoApi.endSection(full.id);
    vi.advanceTimersByTime(600_000);
    const next = await demoApi.beginSection(full.id);
    expect(next.currentSection).toBe(1);
    vi.advanceTimersByTime(seconds * 1000);
    const stored = JSON.parse(localStorage.getItem(storageKey)!) as Attempt[];
    const record = stored.find(row => row.id === full.id)!;
    record.activeStartedAt = null;
    record.timingVersion = null;
    record.updatedAt = new Date(Date.now() - 1_000).toISOString();
    localStorage.setItem(storageKey, JSON.stringify(stored));

    const locked = seconds === 180 ? await demoApi.attempt(full.id) : await demoApi.endSection(full.id);
    expect(locked).toMatchObject({
      status: 'transition', elapsedSeconds: 30 + seconds, lockedSections: ['VR', 'DM'], timingVersion: null,
    });
    vi.advanceTimersByTime(600_000);
    expect((await demoApi.attempt(full.id)).elapsedSeconds).toBe(30 + seconds);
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
