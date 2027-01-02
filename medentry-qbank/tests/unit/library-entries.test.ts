import { expect, it } from 'vitest';

const { libraryEntries, libraryMatches } = await import('../../src/' + 'libraryEntries.ts');

function fixture() {
  return {
    id: 'synthetic-mock', status: 'submitted', label: 'Mock 4',
    createdAt: '2026-04-09T11:15:00Z', submittedAt: '2026-04-10T00:30:00+09:00',
    questionIds: { QR: ['q'], SJT: ['s'], DM: ['d'], VR: ['v1', 'v2'] },
    review: [
      { id: 'v1', section: 'VR', prompt: 'First prompt' },
      { id: 'v2', section: 'VR', prompt: 'Second prompt' },
      { id: 'd', section: 'DM', prompt: 'Which option?' },
      { id: 'q', section: 'QR', prompt: '  Which\n price? ', category: 'Rates' },
      { id: 's', section: 'SJT', prompt: 'Final prompt' },
    ],
    reviewMeta: {
      v1: { reviewed: true }, v2: { bookmarked: true }, d: { note: '  ' },
      q: { note: '  Check the units.\nTry again.  ', bookmarked: true }, s: { note: 'Discuss' },
      removed: { bookmarked: true },
    },
  };
}

it('keeps original full-mock positions and returns one entry even when both tabs match', () => {
  const attempt = fixture();
  const before = structuredClone(attempt);
  const entries = libraryEntries(attempt);
  expect(entries).toHaveLength(3);
  expect(entries[0]).toMatchObject({ number: 2, questionId: 'v2', bookmarked: true, note: '' });
  expect(entries[1]).toEqual({
    attemptId: 'synthetic-mock', number: 4, section: 'QR', category: 'Rates', title: 'Which price?',
    note: 'Check the units.\nTry again.', bookmarked: true, date: attempt.submittedAt, label: 'Mock 4', questionId: 'q',
  });
  expect(entries[2]).toMatchObject({ number: 5, questionId: 's', bookmarked: false, note: 'Discuss' });
  expect(attempt).toEqual(before);
});

it('excludes unfinished attempts, stale annotations and snapshots that would open a different question', () => {
  const attempt = fixture();
  for (const status of ['active', 'transition', null]) expect(libraryEntries({ ...attempt, status })).toEqual([]);
  for (const review of [undefined, attempt.review.slice(1), attempt.review.slice().reverse()]) {
    expect(libraryEntries({ ...attempt, review })).toEqual([]);
  }
  for (const reviewMeta of [null, {}, [], 'unreadable', { removed: { note: 'orphan' } }]) {
    expect(libraryEntries({ ...attempt, reviewMeta })).toEqual([]);
  }
  attempt.review[3].section = 'VR';
  expect(libraryEntries(attempt)).toMatchObject([{ number: 2 }, { number: 5 }]);
});

it('preserves valid text and bookmarks independently of damaged neighbouring fields', () => {
  const broken = { toString: false };
  const attempt = fixture();
  const review = attempt.review.map(row => row.id === 'q' ? { ...row, prompt: broken, category: broken } : row);
  const reviewMeta = {
    v1: null, v2: { bookmarked: 'false', note: 1 }, d: [],
    q: { bookmarked: true, note: broken }, s: { note: '  Save me ', bookmarked: 'true' },
  };
  const entries = libraryEntries({ ...attempt, review, reviewMeta, label: broken });
  expect(entries).toMatchObject([
    { number: 4, title: 'Question 4', label: 'Saved attempt', category: '', note: '', bookmarked: true },
    { number: 5, note: 'Save me', bookmarked: false },
  ]);
});

it('uses the saved creation date when submission time is invalid and never invents a date', () => {
  const attempt = fixture();
  for (const submittedAt of [null, 'bad', '', '2026-02-30T09:00:00Z', '2026-12-26 (broken)',
    '2026-12-26 01:20:00 (invalid)', '2026-12-26T01:20:00Z\n', 1, ['2026-01-01'], { toString: 0 }]) {
    expect(libraryEntries({ ...attempt, submittedAt })[0].date).toBe(attempt.createdAt);
    expect(libraryEntries({ ...attempt, submittedAt, createdAt: null })[0].date).toBe('');
  }
});

it('keeps local calendar dates consistent with History for legacy bookmarks and notes', () => {
  for (const [submittedAt, expected] of [
    ['2024-02-29', new Date(2024, 1, 29)],
    ['2024-02-29 19:30:00', new Date(2024, 1, 29, 19, 30)],
    ['2024-02-29 19:30:00+0530', new Date('2024-02-29T14:00:00Z')],
  ] as const) {
    const saved = libraryEntries({ ...fixture(), submittedAt });
    expect(saved).toHaveLength(3);
    for (const entry of saved) expect(new Date(entry.date)).toEqual(expected);
  }
});

it('combines tab, question type, section and case-insensitive search filters', () => {
  const [bookmark, both, note] = libraryEntries(fixture());
  expect(libraryMatches(bookmark, 'notes', 'all', '', '')).toBe(false);
  expect(libraryMatches(note, 'bookmarks', 'all', '', '')).toBe(false);
  expect(libraryMatches(note, 'notes', 'question', 'SJT', 'discuss')).toBe(true);
  for (const tab of ['bookmarks', 'notes']) {
    expect(libraryMatches(both, tab, 'guide', '', '')).toBe(false);
    expect(libraryMatches(both, tab, 'question', 'VR', '')).toBe(false);
    expect(libraryMatches(both, tab, 'all', 'QR', 'missing')).toBe(false);
    for (const search of [' ', 'Price', '  UNITS ', 'rates', 'Mock 4', 'question 4', 'qr', 'Quantitative']) {
      expect(libraryMatches(both, tab, 'question', 'QR', search)).toBe(true);
    }
  }
});
