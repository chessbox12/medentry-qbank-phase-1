import type { HistoryItem } from './types.js';

// Current ISO timestamps and legacy space-separated clock values. Native
// parsing alone also accepts comments and ignores some damaged suffixes.
const recordedDate = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?$/i;

// Validate the recorded day before applying its time zone. JavaScript rolls
// 29 February of a non-leap year into March, affecting filters and ordering.
export function parseHistoryDate(value: string | null | undefined) {
  if (typeof value !== 'string') return null;
  const parts = recordedDate.exec(value);
  if (!parts) return null;
  const [, day, time = '00:00:00', zone = ''] = parts;
  const calendar = new Date(day);
  if (!Number.isFinite(calendar.getTime()) || !calendar.toISOString().startsWith(day)) return null;
  // A bare date is a local calendar day, just as it is in Analytics.
  const offset = zone.length === 5 ? zone.slice(0, 3) + ':' + zone.slice(3) : zone.toUpperCase();
  const date = new Date(day + 'T' + time + offset);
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
