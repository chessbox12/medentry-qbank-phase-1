import { beforeEach, expect, it, vi } from 'vitest';
import { practiceIds, practiceQuestion } from '../../src/practiceBank.js';
import { leastSeenFirst, readableReview } from '../../server/practice-selection.js';
import { questionIds as rehearsalIds, publicQuestion } from '../../server/fixtures.js';
import { demoApi } from '../../src/demoApi.js';

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
  return () => vi.unstubAllGlobals();
});

it.each([['VR', 52, 44], ['DM', 70, 35], ['QR', 72, 36]] as const)(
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
