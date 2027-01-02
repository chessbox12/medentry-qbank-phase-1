import type { HistoryItem } from './types.js';

// Validate the recorded day before applying its time zone. JavaScript rolls
// 29 February of a non-leap year into March, affecting filters and ordering.
export function parseHistoryDate(value: string | null | undefined) {
  if (typeof value !== 'string') return null;
  const day = value.match(/^\d{4}-\d{2}-\d{2}(?=$|[T ])/i)?.[0];
  if (!day) return null;
  const calendar = new Date(day);
  if (!Number.isFinite(calendar.getTime()) || !calendar.toISOString().startsWith(day)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

// Keep invalid dates visible after dated rows in their original order.
// A later note edit must never move a completed paper up the list.
export function newestFirst<T extends Pick<HistoryItem, 'status' | 'submittedAt' | 'updatedAt'>>(rows: readonly T[]): T[] {
  return rows.map(row => {
    const value = row.status === 'submitted' ? row.submittedAt : row.updatedAt;
    return { row, time: parseHistoryDate(value)?.getTime() ?? -Infinity };
  }).sort((a, b) => a.time === b.time ? 0 : b.time - a.time).map(entry => entry.row);
}
