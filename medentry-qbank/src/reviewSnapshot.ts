import type { Attempt, ReviewQuestion } from './types';

// Results, History and direct Review links all use one-based positions across
// the submitted sections. Never renumber a partial or reordered snapshot.
export function submittedQuestions(attempt: Pick<Attempt, 'questionIds' | 'review'> | null): ReviewQuestion[] {
  const ids = attempt?.questionIds;
  const review = attempt?.review;
  if (!Array.isArray(review) || !ids || typeof ids !== 'object' || Array.isArray(ids)) return [];
  const seen = new Set<string>();
  let position = 0;
  for (const section of ['VR', 'DM', 'QR', 'SJT'] as const) {
    const sectionIds = ids[section];
    if (sectionIds === undefined) continue;
    if (!Array.isArray(sectionIds)) return [];
    for (const id of sectionIds) {
      if (typeof id !== 'string' || !id.trim() || seen.has(id) || review[position]?.id !== id) return [];
      seen.add(id);
      position++;
    }
  }
  return position === review.length ? review : [];
}

export function submittedFlags(flags: unknown) {
  return new Set(Array.isArray(flags) ? flags.filter((id): id is string => typeof id === 'string' && !!id.trim()) : []);
}
