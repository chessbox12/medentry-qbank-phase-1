import { readableReview } from '../server/practice-selection.js';
import type { Attempt, HistoryItem, ReviewQuestion } from './types.js';

type Reader = {
  submittedReviews?: () => Map<string, Attempt>;
  attempt: (id: string, signal?: AbortSignal) => Promise<Attempt>;
};

export type HistoryQuestion = {
  attempt: Pick<Attempt, 'id' | 'submittedAt'>;
  question: Pick<ReviewQuestion, 'id' | 'section' | 'category'>;
  index: number;
  reviewed: boolean;
};

// Never renumber an incomplete or reordered review. A row's index is its
// absolute position in the entire submitted paper, including prior sections.
function rowsFor(summary: HistoryItem, saved: Attempt | undefined) {
  if (!saved || saved.id !== summary.id || saved.activityType !== summary.activityType
    || saved.status !== 'submitted' || !Array.isArray(saved.review) || !saved.review.length) return;
  const attempt = { id: saved.id, submittedAt: saved.submittedAt };
  const rows: HistoryQuestion[] = [];
  const seen = new Set<string>();
  for (const section of ['VR', 'DM', 'QR', 'SJT'] as const) {
    const ids = summary.questionIds?.[section] === undefined ? [] : summary.questionIds[section];
    const savedIds = saved.questionIds?.[section] === undefined ? [] : saved.questionIds[section];
    if (!Array.isArray(ids) || !Array.isArray(savedIds) || ids.length !== savedIds.length
      || ids.some((id, i) => savedIds[i] !== id)) return;
    for (const id of ids) {
      const index = rows.length;
      const item = saved.review[index];
      if (typeof id !== 'string' || !id.trim() || seen.has(id) || item?.id !== id
        || item.section !== section || typeof item.category !== 'string') return;
      seen.add(id);
      rows.push({ attempt, question: { id, section, category: item.category }, index,
        reviewed: saved.reviewMeta?.[id]?.reviewed === true });
    }
  }
  if (rows.length === saved.review.length) return rows;
}

export async function historyQuestions(items: HistoryItem[], reader: Reader, signal: AbortSignal) {
  const rows: HistoryQuestion[] = [];
  let failed = 0;
  const completed = items.filter(item => item.status === 'submitted');
  if (!completed.length || signal.aborted) return { rows, failed };
  // Pages stores all attempts together. Re-reading it per attempt makes a
  // large history quadratic. Keep the same validation as demoApi.attempt.
  const local = reader.submittedReviews?.();
  for (let start = 0; start < completed.length && !signal.aborted; start += 4) {
    const batch = await Promise.allSettled(completed.slice(start, start + 4).map(async summary => {
      const saved = local ? local.get(summary.id) : await reader.attempt(summary.id, signal);
      if (local && !readableReview(saved?.review)) return;
      return rowsFor(summary, saved);
    }));
    for (const result of batch) {
      if (result.status === 'fulfilled' && result.value) rows.push(...result.value);
      else failed++;
    }
  }
  return { rows, failed };
}
