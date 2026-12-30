import { beforeEach, expect, it, vi } from 'vitest';
import { activePracticeQuestion, practiceIds, practiceQuestion } from '../../src/practiceBank.js';
import { leastSeenFirst, readableReview } from '../../server/practice-selection.js';
import { legacyQuestions, questionIds as rehearsalIds, publicQuestion, questionById } from '../../server/fixtures.js';
import { createQuestionSource } from '../../server/question-source.js';
import { demoApi } from '../../src/demoApi.js';

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  return () => vi.unstubAllGlobals();
});

it.each([['VR', 52, 44], ['DM', 82, 35], ['QR', 184, 36]] as const)(
  'publishes complete original %s sets and retains their exact answers through History', async (section, size, count) => {
    const ids = practiceIds(section);
    const bank = ids.map(id => practiceQuestion(id)!);
    expect(bank).toHaveLength(size);
    expect(readableReview(bank)).toBe(true);
    expect(new Set(bank.map(q => JSON.stringify([q.stimulus, q.table, q.prompt]))).size).toBe(size);
    expect(bank.every(q => q.explanation && q.section === section && !q.assets)).toBe(true);
    for (const q of bank) {
      if (q.options) expect(new Set(q.options.map(o => o.text)).size).toBe(q.options.length);
      if (q.statements) expect(q.statements).toHaveLength(5);
      if (q.table) expect(q.table.rows.every(r => r.length === q.table!.columns.length)).toBe(true);
    }
    const config = { activityType: 'practice' as const, section, mode: 'timed' as const, questionCount: count };
    const start = await demoApi.start(config);
    expect(start.questions).toEqual(bank.slice(0, count).map(publicQuestion));
    expect(start.questions.some(q => 'correct' in q || 'explanation' in q || 'statementExplanations' in q)).toBe(false);
    for (const q of start.questions) {
      await demoApi.save(start.id, { response: { questionId: q.id, value: practiceQuestion(q.id)!.correct } });
    }
    await demoApi.submit(start.id);
    const saved = await demoApi.attempt(start.id);
    expect(saved.score).toMatchObject({ earned: count, possible: count, unanswered: 0 });
    expect(saved.review).toEqual(bank.slice(0, count));
    const second = await demoApi.start(config);
    const unique = new Set([...start.questionIds[section], ...second.questionIds[section]]);
    expect(unique.size).toBe(Math.min(size, count * 2));
    if (section === 'VR') {
      for (const set of [start, second]) {
        for (let i = 0; i < count; i += 4) {
          expect(new Set(set.questions.slice(i, i + 4).map(q => q.groupId)).size).toBe(1);
        }
      }
    }
    const rehearsal = await demoApi.start({ activityType: 'subtest', definitionId: 'phase1-' + section.toLowerCase() + '-mock' });
    expect(rehearsal.questionIds[section]).toEqual(rehearsalIds(section));
  });

it.each([['VR', 44], ['DM', 35], ['QR', 36]] as const)(
  'rejects oversized %s requests before writing a new attempt even when the pool is larger', async (section, limit) => {
    for (const mode of ['timed', 'untimed'] as const) {
      const config = { activityType: 'practice' as const, section, mode };
      await expect(demoApi.start({ ...config, questionCount: limit + 1 })).rejects.toThrow(`Max questions limit is ${limit}.`);
    }
    expect((await demoApi.bootstrap()).attempts).toHaveLength(0);
    const attempt = await demoApi.start({ activityType: 'practice', section, mode: 'untimed', questionCount: limit });
    expect(attempt.questionIds[section]).toHaveLength(limit);
  });

it('keeps every current passage together with exactly four questions of the same type', () => {
  const fixtures = createQuestionSource();
  for (const ids of [practiceIds('VR'), fixtures.questionIds('VR')]) {
    const groupIds = new Set<string>();
    const passages = new Set<string>();
    for (let i = 0; i < ids.length; i += 4) {
      const set = ids.slice(i, i + 4).map(id => activePracticeQuestion(id)!);
      const { groupId, stimulus, renderer } = set[0];
      expect(set).toHaveLength(4);
      expect(groupId).toBeTruthy();
      expect(stimulus).toBeTruthy();
      expect(groupIds.has(groupId!)).toBe(false);
      expect(passages.has(stimulus!)).toBe(false);
      groupIds.add(groupId!);
      passages.add(stimulus!);
      const tfct = renderer === 'tfct';
      for (const q of set) {
        expect(q).toMatchObject({ groupId, stimulus, renderer: tfct ? 'tfct' : 'single',
          category: tfct ? 'T/F/CT' : 'Reading Comprehension' });
        expect(q.options?.map(o => o.id)).toEqual(tfct ? ['True', 'False', "Can't Tell"] : ['A', 'B', 'C', 'D']);
      }
    }
  }
  expect(activePracticeQuestion('fx-vr-08-v2')?.correct).toBe("Can't Tell");
});

it('classifies the original QR and DM exercises according to the calculation or answer format', () => {
  expect(new Set(practiceIds('QR').map(id => activePracticeQuestion(id)!.category)))
    .toEqual(new Set(['Tables', 'Percentages', 'Rates', 'Ratios', 'Effective Noteboard Use', 'Eyeballing Data',
      'Fractions', 'Logical Reasoning Principles', 'Mean/Median/Mode', 'Mental Maths', 'Percentage Increase/Decrease',
      'Rounding/estimating', 'Speed/Time/Distance', 'Stimulus - Graph (Bar or Line)', 'Stimulus - Graph (Pie)',
      'Stimulus - Text only', 'Unit Conversions']));
  for (const id of practiceIds('QR')) {
    const q = activePracticeQuestion(id)!;
    if (q.category === 'Tables' || q.category === 'Rates') expect(q.table).toBeDefined();
    if (q.category === 'Rates') {
      expect(q.prompt).toContain('per hour');
      const rates = q.table!.rows.map(([, total, hours]) => Number(total) / Number(hours));
      expect(q.correct).toBe(q.options![rates.indexOf(Math.max(...rates))].id);
    }
    if (q.id.startsWith('data-')) {
      const answer = q.options!.find(o => o.id === q.correct)!.text;
      if (q.category === 'Percentages') expect(answer).toMatch(/^\d+%$/);
      if (q.category === 'Ratios') expect(answer).toMatch(/^\d+:\d+$/);
    }
  }
  for (const id of practiceIds('DM')) {
    const q = activePracticeQuestion(id)!;
    const matrix = q.category === 'Syllogisms' || q.category === 'Interpreting Information';
    expect(q.renderer).toBe(matrix ? 'yesno' : 'single');
    if (q.category === 'Venn Diagrams') expect(q.prompt).toMatch(/neither.*both/);
  }
});

it('covers all 23 DM and QR topics and scores every new exercise from the saved review', async () => {
  const data = await demoApi.bootstrap();
  expect(data.categories.DM).toHaveLength(6);
  expect(data.categories.QR).toHaveLength(17);
  for (const section of ['DM', 'QR'] as const) {
    const original = practiceIds(section).filter(id => /^(topic|assumption)-v\d+-/.test(id));
    expect(original).toHaveLength(section === 'DM' ? 12 : 112);
    for (let start = 0; start < original.length; start += 30) {
      const ids = original.slice(start, start + 30);
      const active = await demoApi.start({ activityType: 'practice', section, mode: 'untimed',
        retryQuestionIds: ids, questionCount: ids.length });
      expect(active.questions.map(q => q.id)).toEqual(ids);
      for (const q of active.questions) {
        expect(q).not.toHaveProperty('correct');
        const value = practiceQuestion(q.id)!.correct;
        expect(q.options!.filter(o => o.id === value)).toHaveLength(1);
        await demoApi.save(active.id, { response: { questionId: q.id, value } });
      }
      await demoApi.submit(active.id);
      const submitted = await demoApi.attempt(active.id);
      expect(submitted.score).toMatchObject({ earned: ids.length, possible: ids.length });
      expect(submitted.review).toEqual(ids.map(practiceQuestion));
    }
  }
});

it('keeps mixed QR topics in short sessions with fresh items, readable charts and ordered retries', async () => {
  const categories = ['Stimulus - Graph (Bar or Line)', 'Stimulus - Graph (Pie)', 'Ratios', 'Fractions'];
  const input = { activityType: 'practice', section: 'QR', categories, questionCount: 4, mode: 'untimed' } as const;
  const seen = new Set<string>();
  for (let run = 0; run < 8; run++) {
    const active = await demoApi.start(input);
    expect(active.questions.map(q => q.category)).toEqual(categories);
    for (const q of active.questions) {
      expect(seen.has(q.id)).toBe(false);
      seen.add(q.id);
    }
    const submitted = await demoApi.submit(active.id);
    const [bars, pie] = submitted.review!;
    const answer = (q: typeof bars) => Number(q.options!.find(option => option.id === q.correct)!.text);
    const counts = bars.table!.rows.map(row => Number(row[1]));
    const shares = pie.table!.rows.map(row => Number(row[1]));
    expect(answer(bars)).toBe(counts[1] - counts[3]);
    expect(shares.reduce((sum, n) => sum + n)).toBe(100);
    expect(answer(pie)).toBe(Number(pie.prompt.match(/\d+/)![0]) * shares[2] / 100);
    const reversed = active.questionIds.QR.slice().reverse();
    const retry = await demoApi.start({ ...input, retryQuestionIds: reversed });
    expect(retry.questionIds.QR).toEqual(reversed);
  }
});

it('retains old keys for grading without offering superseded questions in new sets', async () => {
  for (const i of [2, 3]) {
    const oldId = 'assumption-v1-' + i;
    const original = practiceQuestion(oldId)!;
    const current = activePracticeQuestion('assumption-v2-' + i)!;
    expect(original.stimulus).not.toBe(current.stimulus);
    expect(current.options).toEqual(original.options);
    expect(current.correct).toEqual(original.correct);
    expect(activePracticeQuestion(oldId)).toBeUndefined();
    expect(practiceIds('DM')).not.toContain(oldId);
  }
  const fixtures = createQuestionSource();
  for (const q of legacyQuestions) {
    expect(activePracticeQuestion(q.id)).toBeUndefined();
    expect(rehearsalIds(q.section)).not.toContain(q.id);
    expect(fixtures.questionIds(q.section)).not.toContain(q.id);
    expect(fixtures.questionById(q.id)).toEqual(q);
    expect(practiceQuestion(q.id)).toEqual(q);
  }
  const a = await demoApi.start({ activityType: 'practice', section: 'VR', mode: 'untimed', questionCount: 4 });
  const ids = ['fx-vr-01', 'fx-vr-02', 'fx-vr-03', 'fx-vr-04'];
  const old = ids.map(id => questionById(id)!);
  a.questionIds.VR = ids;
  a.questions = old.map(publicQuestion);
  a.responses = { 'fx-vr-01': 'C', 'fx-vr-02': 'True' };
  localStorage.setItem('medentry-qbank-phase1-attempts', JSON.stringify([a]));
  expect((await demoApi.attempt(a.id)).questions).toEqual(a.questions);
  await demoApi.save(a.id, { response: { questionId: 'fx-vr-04', value: "Can't Tell" } });
  expect((await demoApi.submit(a.id)).score).toMatchObject({ correct: 3, unanswered: 1 });
  expect((await demoApi.attempt(a.id)).review).toEqual(old);
  await expect(demoApi.start({ activityType: 'practice', section: 'VR', questionCount: 1, retryQuestionIds: ['fx-vr-02'] })).rejects.toThrow();
});

it('keeps each category and partial retry reservation aligned to whole passages', async () => {
  const config = { activityType: 'practice' as const, section: 'VR' as const, questionCount: 4 };
  const first = await demoApi.start({ ...config, questionCount: 1 });
  await demoApi.save(first.id, { reserveQuestions: true });
  const setup = (await demoApi.bootstrap()).practiceSelection!.VR!;
  expect(setup.all.counts.at(-1)).toBe(48);
  for (const [category, contract] of Object.entries(setup.categories)) {
    const count = contract.counts.at(-1)!;
    const attempt = await demoApi.start({ ...config, categories: [category], questionCount: count });
    expect(attempt.questions.every(q => q.category === category)).toBe(true);
    expect(new Set(attempt.questions.map(q => q.groupId)).size).toBe(count / 4);
    expect(attempt.questions.some(q => q.groupId === first.questions[0].groupId)).toBe(false);
    await expect(demoApi.start({ ...config, categories: [category], questionCount: count + 4 })).rejects.toThrow();
  }
});

it('explains the some-but-not-all rule on each generated syllogism', () => {
  const items = practiceIds('DM').map(id => practiceQuestion(id)!).filter(q => q.id.startsWith('logic-') && q.category === 'Syllogisms');
  expect(items).toHaveLength(13);
  for (const q of items) {
    expect(q.stimulus).toContain('at least two but not all');
    for (const s of q.statements!) {
      if (s.text.startsWith('Some ') && q.stimulus!.includes(s.text.replace('Some ', 'All '))) {
        expect((q.correct as Record<string, string>)[s.id]).toBe('No');
      }
    }
  }
});

it('rotates whole units and leaves replay order and source data untouched', () => {
  const ids = ['a1', 'a2', 'b1', 'b2', 'c1', 'c2', 'd1', 'd2'];
  expect(leastSeenFirst(ids, [['a2', 'b2'], ['a1', 'a2']], id => id[0]))
    .toEqual(['c1', 'c2', 'd1', 'd2', 'b1', 'b2', 'a1', 'a2']);
  expect(ids[0]).toBe('a1');
});
