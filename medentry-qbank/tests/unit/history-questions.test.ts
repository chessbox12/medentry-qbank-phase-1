import { expect, it, vi } from 'vitest';
import { newestFirst, parseHistoryDate } from '../../src/historyDate.js';
import { historyQuestions } from '../../src/historyQuestions.js';
import type { Attempt } from '../../src/types.js';

it('rejects damaged completion timestamps before native parsing can discard their suffix', () => {
  for (const value of [
    '2026-12-26 (broken)', '2026-12-26 01:20:00 (invalid)', '2026-12-26 GMT',
    '2026-12-26 5:4', '2026-12-26T24:01:00Z', '2026-12-26T00:01:60Z',
    '2026-12-26T00:00:00+10:60', '2025-02-29T23:59:59-0500', '2026-04-31',
    '2026-12-26T00:00:00Z\n', null, undefined,
  ]) expect(parseHistoryDate(value), String(value)).toBeNull();
});

it('keeps date-only history on its local day and respects offsets in saved timestamps', () => {
  expect(parseHistoryDate('2024-02-29')).toEqual(new Date(2024, 1, 29));
  expect(parseHistoryDate('2024-02-29 09:15')).toEqual(new Date(2024, 1, 29, 9, 15));
  for (const value of ['2024-03-01T00:15:23.019+11:00', '2024-03-01 00:15:23.019+1100', '2024-02-29t13:15:23.019z']) {
    expect(parseHistoryDate(value)?.toISOString()).toBe('2024-02-29T13:15:23.019Z');
  }
});

it('sorts undated entries last without substituting a note edit for submission', () => {
  const row = (id: string, submittedAt: string | null) => ({
    id, status: 'submitted' as const, submittedAt, updatedAt: '2026-12-30T09:00:00Z',
  });
  const items = [
    row('broken', '2026-12-26 (broken)'), row('west', '2026-12-24T23:00:00-09:00'),
    row('missing', null), row('east', '2026-12-25T08:00:00+11:00'),
  ];
  expect(newestFirst(items).map(item => item.id)).toEqual(['west', 'east', 'broken', 'missing']);
  expect(items[0].id).toBe('broken');
});

function saved(id: string) {
  return {
    id, activityType: 'full', status: 'submitted', submittedAt: '2026-01-01T00:01:00Z',
    questionIds: { VR: ['first'], QR: ['later'] },
    review: ['VR', 'QR'].map((section, index) => ({
      id: index ? 'later' : 'first', section, category: 'Synthetic', prompt: 'Test',
      renderer: 'single', options: [{ id: 'a', text: 'Option' }], correct: 'a', explanation: 'Sample',
    })),
    reviewMeta: { later: { reviewed: true } },
  } as unknown as Attempt;
}

it('reads local History once, strips content, and keeps full-paper indices and review metadata', async () => {
  const items = Array.from({ length: 10 }, (_, i) => saved('item-' + i));
  items[2].review![0].options = [];
  items[4].review!.reverse();
  items[6].status = 'active';
  const submittedReviews = vi.fn(() => new Map(items.map(a => [a.id, a])));
  const attempt = vi.fn();
  const { rows, failed } = await historyQuestions(items, { submittedReviews, attempt }, new AbortController().signal);
  expect(submittedReviews).toHaveBeenCalledTimes(1);
  expect(attempt).not.toHaveBeenCalled();
  expect(failed).toBe(2);
  expect(rows).toHaveLength(14);
  expect(rows[1]).toEqual({
    attempt: { id: 'item-0', submittedAt: '2026-01-01T00:01:00Z' },
    question: { id: 'later', section: 'QR', category: 'Synthetic' },
    index: 1, reviewed: true,
  });
});

it('does not link a saved review whose own question order disagrees with the summary', async () => {
  const summary = saved('example');
  for (const ids of [[], ['later'], ['first', 'extra']]) {
    const snapshot = saved('example');
    snapshot.questionIds.VR = ids;
    const result = await historyQuestions([summary], { attempt: async () => snapshot }, new AbortController().signal);
    expect(result).toEqual({ rows: [], failed: 1 });
  }
});

it('bounds server reads, preserves row order after a failed request and stops on a changed filter', async () => {
  const items = Array.from({ length: 11 }, (_, i) => saved(String(i)));
  const controller = new AbortController();
  let active = 0;
  let peak = 0;
  const attempt = vi.fn(async (id: string, signal?: AbortSignal) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    expect(signal).toBe(controller.signal);
    if (id === '1') throw Error('Unavailable');
    return saved(id);
  });
  const { rows, failed } = await historyQuestions(items, { attempt }, controller.signal);
  expect(peak).toBe(4);
  expect(failed).toBe(1);
  expect(rows.filter(row => !row.index).map(row => row.attempt.id))
    .toEqual(['0', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
  attempt.mockClear();
  const pending = historyQuestions(items, { attempt }, controller.signal);
  controller.abort();
  await pending;
  expect(attempt).toHaveBeenCalledTimes(4);
});
