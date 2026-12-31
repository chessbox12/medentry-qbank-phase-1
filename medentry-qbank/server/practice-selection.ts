import type { Attempt, PublicQuestion, ReviewQuestion, Section } from '../src/types.js';
import { definitions, questionById, questionIds as rehearsalIds, responseScore } from './fixtures.js';
import { hasValidScore, isUnanswered, validSection } from '../src/scoreIntegrity.js';
import { isValidQuestionResponse } from './response-validation.js';
import { adaptPool, type Challenge } from '../src/adaptivePractice.js';

export const dmMaximumCategories = 4;

export function practiceFilter(section: Section, requested: string[] | undefined, available: string[], retry: boolean): Attempt['practiceFilter'] {
  // Single-category screens also pass the complete list for an explicit All
  // selection. Retain it even if the first unit covers only one category.
  if (!requested?.length && (retry || section === 'SJT' || section === 'VR')) return;
  const topics = requested?.length ? requested : available;
  const active = new Set(available);
  if (!topics.length || new Set(topics).size !== topics.length || topics.some(key => !active.has(key))) {
    throw new Error('Choose distinct, available Practice categories.');
  }
  return { all: topics.length === active.size, categories: [...topics] };
}

// Explicit selections must fit one subtest. A caller omitting a count is
// requesting the entire eligible set, including saved incorrect-only retries.
export function validatePracticeCount(requested: number | undefined, available: number, maximum: number) {
  if (requested === undefined) return available;
  if (!Number.isInteger(requested) || requested < 1) throw new Error('Choose a valid question count');
  if (requested > available) {
    throw new Error(`Only ${available} eligible ${available === 1 ? 'question is' : 'questions are'} available for this selection.`);
  }
  if (requested > maximum) throw new Error(`Max questions limit is ${maximum}.`);
  return requested;
}

// Keep passages together even if an individual item was previously retried.
// Stable ties retain the original bank order. Retrying saved IDs bypasses this.
export function leastSeenFirst(ids: string[], history: Iterable<string[]>, group: (id: string) => string | undefined) {
  const frequency = new Map<string, number>();
  for (const attempt of history) {
    if (!Array.isArray(attempt)) continue;
    for (const id of new Set(attempt)) frequency.set(id, (frequency.get(id) ?? 0) + 1);
  }
  if (!frequency.size) return ids;
  const units = new Map<string, { ids: string[]; seen: number }>();
  for (const id of ids) {
    const key = group(id) === undefined ? 'question:' + id : 'unit:' + group(id);
    const unit = units.get(key) ?? { ids: [], seen: 0 };
    unit.ids.push(id);
    unit.seen = Math.max(unit.seen, frequency.get(id) ?? 0);
    units.set(key, unit);
  }
  return Array.from(units.values()).sort((a, b) => a.seen - b.seen).flatMap(unit => unit.ids);
}

// Validate against the whole current bank, before reservations or a retry
// narrow the pool. An omitted/empty filter is the legacy All request.
export function validateDmCategories(categories: string[] | undefined, bank: Iterable<string>) {
  if (!categories?.length) return;
  const current = new Set(bank);
  const chosen = new Set(categories);
  if (chosen.size !== categories.length || categories.some(category => !current.has(category))) {
    throw new Error('Choose distinct, available Decision Making categories.');
  }
  if (chosen.size > dmMaximumCategories && chosen.size !== current.size) {
    throw new Error('Choose 1-4 Decision Making categories or All Question Types.');
  }
}

function strings(values: unknown): values is string[] {
  return Array.isArray(values) && values.every(s => typeof s === 'string');
}

// Check the data rendered by both the active question and saved review.
export function readableQuestion(value: unknown): value is PublicQuestion {
  if (!value || typeof value !== 'object') return false;
  const q = value as PublicQuestion;
  if (typeof q.id !== 'string' || !q.id.trim() || typeof q.category !== 'string'
    || !['VR', 'DM', 'QR', 'SJT'].includes(q.section)
    || !['single', 'tfct', 'yesno', 'sjt', 'table'].includes(q.renderer)
    || typeof q.prompt !== 'string' || (q.stimulus != null && typeof q.stimulus !== 'string')
    || (q.groupId != null && typeof q.groupId !== 'string')) return false;
  if (q.table != null && (typeof q.table.caption !== 'string' || !strings(q.table.columns)
    || !Array.isArray(q.table.rows) || !q.table.rows.every(strings))) return false;
  if (q.assets != null && (!Array.isArray(q.assets) || q.assets.some(asset => !asset
    || typeof asset.path !== 'string' || !['question', 'explanation', 'source-capture'].includes(asset.role)
    || (asset.view != null && typeof asset.view !== 'string')))) return false;
  for (const items of [q.options, q.statements]) {
    if (items != null && (!Array.isArray(items) || items.some(item =>
      !item || typeof item.id !== 'string' || !item.id.trim() || typeof item.text !== 'string')
      || new Set(items.map(item => item.id)).size !== items.length)) return false;
  }
  return !!(q.renderer === 'yesno' ? q.statements : q.options)?.length;
}

// A malformed row must never shift the question numbers in a saved set.
export function readableReview(rows: unknown): rows is ReviewQuestion[] {
  if (!Array.isArray(rows)) return false;
  return rows.every((q: ReviewQuestion) => {
    if (!readableQuestion(q) || typeof q.explanation !== 'string') return false;
    if (q.statementExplanations != null && (typeof q.statementExplanations !== 'object'
      || Array.isArray(q.statementExplanations)
      || Object.values(q.statementExplanations).some(text => typeof text !== 'string'))) return false;
    return isValidQuestionResponse(q, q.correct)
      && (q.renderer !== 'yesno' || Object.keys(q.correct).length === q.statements?.length);
  });
}

/** Retry is single-section. Never build a shorter or reordered set from
 * damaged history, or reconstruct a missing answer from the live bank. */
type ActiveQuestion = (id: string) => Pick<PublicQuestion, 'section' | 'category'> | undefined;

export function hasRetryReview(attempt: Attempt, lookup?: ActiveQuestion): attempt is Attempt & { section: Section; review: ReviewQuestion[] } {
  const { section, review, questionIds, responses } = attempt;
  if (!section || !['VR', 'DM', 'QR', 'SJT'].includes(section)
    || !responses || typeof responses !== 'object' || Array.isArray(responses)
    || attempt.status !== 'submitted' || attempt.activityType === 'full'
    || !readableReview(review) || !review.length || !Array.isArray(questionIds?.[section])) return false;
  const ids = questionIds[section];
  const unique = new Set(ids);
  if (ids.length !== review.length || unique.size !== ids.length
    || Object.entries(questionIds).some(([key, list]) => key !== section && (!Array.isArray(list) || list.length))
    || Object.keys(responses).some(id => !unique.has(id))) return false;
  return review.every((q, i) => {
    if (q.section !== section || q.id !== ids[i] || !q.category) return false;
    // Earlier Practice records stored blank choices explicitly. Apply the
    // same omission rule as grading, keeping rehearsal snapshots strict.
    if (Object.hasOwn(responses, q.id) && !isValidQuestionResponse(q, responses[q.id])
      && !(attempt.activityType === 'practice' && isUnanswered(responses[q.id]))) return false;
    // Check even correct answers. Only the metadata must still match,
    // never substitute a live answer key for a saved one.
    if (!lookup) return true;
    const current = lookup(q.id);
    return current?.section === section && current.category === q.category;
  });
}

// Compare the exercise that would actually be retried. Answer keys are maps
// (order-independent), whereas choices and table cells have a fixed order.
function rehearsalContent(q: ReviewQuestion) {
  const correct = q.correct;
  return JSON.stringify([
    q.prompt, q.stimulus, q.groupId, q.category, q.renderer,
    q.options?.map(({ id, text }) => [id, text]),
    q.statements?.map(({ id, text }) => [id, text]),
    q.table && [q.table.caption, q.table.columns, q.table.rows],
    q.assets?.map(({ role, path, view }) => [role, path, view]),
    typeof correct === 'string' ? correct : Object.keys(correct).sort().map(key => [key, correct[key]]),
  ]);
}

// A full rehearsal is always synthetic. Check the complete saved paper in
// its original order before offering any part of it as a new practice set.
// Never substitute imported questions for an unavailable rehearsal section.
export function missedRehearsalSections(attempt: Attempt, lookup: ActiveQuestion) {
  const { review, responses } = attempt;
  if (attempt.activityType !== 'full' || attempt.status !== 'submitted' || attempt.section !== null
    || !definitions.some(d => d.type === 'full' && d.rehearsal && d.available && d.id === attempt.definitionId)
    || !readableReview(review) || !hasValidScore(attempt.score, attempt)) return null;
  const missed: Partial<Record<Section, string[]>> = {};
  let index = 0;
  for (const section of ['VR', 'DM', 'QR', 'SJT'] as const) {
    const expected = rehearsalIds(section);
    const ids = attempt.questionIds[section];
    if (!ids || ids.length !== expected.length) return null;
    const retryIds: string[] = [];
    let available = true;
    for (const [position, id] of ids.entries()) {
      const q = review[index++];
      const original = questionById(id);
      if (id !== expected[position] || q?.id !== id || q.section !== section || !original
        || rehearsalContent(q) !== rehearsalContent(original)
        || (Object.hasOwn(responses, id) && !isValidQuestionResponse(q, responses[id]))) return null;
      const current = lookup(id);
      if (current?.section !== section || current.category !== q.category) available = false;
      if (responseScore(q.correct, responses[id]).earned < 1) retryIds.push(id);
    }
    if (available && retryIds.length) missed[section] = retryIds;
  }
  return missed;
}

export function retrySelection(attempt: Attempt, section: unknown, lookup: ActiveQuestion) {
  if (attempt.activityType === 'full') {
    if (!validSection(section)) throw new Error('Choose a section to retry');
    const retryQuestionIds = missedRehearsalSections(attempt, lookup)?.[section];
    if (!retryQuestionIds?.length) throw new Error('No eligible missed questions in this saved section.');
    return { section, retryQuestionIds };
  }
  if (section !== undefined || !hasRetryReview(attempt, lookup)) {
    throw new Error('Cannot retry an incomplete or inconsistent saved review.');
  }
  const retryQuestionIds = attempt.review.filter(q => responseScore(q.correct, attempt.responses[q.id]).earned < 1).map(q => q.id);
  if (!retryQuestionIds.length) throw new Error('There are no incorrect questions to retry');
  return { section: attempt.section, retryQuestionIds };
}

type QuestionLookup = (id: string) => Pick<PublicQuestion, 'id' | 'groupId'> | undefined;

// Aggregate inside the adapter so question content and answer keys never
// need to be returned in bootstrap. Match the setup union, including a
// partial or unanswered response, and count a repeated miss only once.
export function retryInventory(sections: Section[], version: string, lookup: ActiveQuestion) {
  const missing = new Map(sections.map(section => [section, new Set<string>()]));
  const counts = Object.fromEntries(sections.map(section => [
    section, { count: 0, categoryCounts: Object.create(null) as Record<string, number> },
  ]));
  return {
    counts,
    include(a: Attempt) {
      if (a.activityType !== 'practice' || a.bankVersion !== version || !hasRetryReview(a, lookup)) return false;
      const seen = missing.get(a.section);
      if (!seen) return false;
      const totals = counts[a.section];
      for (const q of a.review) {
        if (seen.has(q.id) || responseScore(q.correct, a.responses[q.id]).earned === 1) continue;
        seen.add(q.id);
        totals.count++;
        totals.categoryCounts[q.category] = (totals.categoryCounts[q.category] ?? 0) + 1;
      }
      return true;
    },
  };
}

// The denominator for progress is the whole approved bank. Ordinary setup
// has a separate availability count while an ungraded set has been put aside.
export function practiceAvailability(
  sections: Section[], all: (section: Section) => string[], available: (section: Section) => string[],
  counts: (section: Section, ids: string[]) => Record<string, number>,
) {
  const result: Partial<Record<Section, { count: number; categoryCounts: Record<string, number> }>> = {};
  for (const section of sections) {
    const ids = available(section);
    if (ids.length !== all(section).length) result[section] = { count: ids.length, categoryCounts: counts(section, ids) };
  }
  return Object.keys(result).length ? result : undefined;
}

/** The lookup also contains rehearsal questions that a private bank may
 * have replaced. Only the active section index authorises Practice. */
export function activePracticeIds(current: string[], retry?: string[]): string[] {
  if (!retry) return current;
  const active = new Set(current);
  const requested = [...new Set(retry)];
  if (requested.some(id => !active.has(id))) {
    throw new Error('One or more retry questions are no longer available in this section.');
  }
  return requested;
}

/**
 * Returns only complete passage groups, retaining source and question order.
 * A category filter that contains only part of a passage excludes that passage
 * instead of leaking questions from outside the selected category.
 */
export function completePassageGroups(
  sectionIds: string[],
  eligibleIds: string[],
  questionById: QuestionLookup,
): string[][] {
  const eligible = new Set(eligibleIds);
  const groups = new Map<string, string[]>();
  const invalidGroupIds = new Set<string>();
  const seenQuestionIds = new Set<string>();

  for (const id of sectionIds) {
    // A duplicated provider/index entry must never inflate a passage or make an
    // otherwise unreachable count appear selectable.
    if (seenQuestionIds.has(id)) continue;
    seenQuestionIds.add(id);
    const question = questionById(id);
    if (!question?.groupId) continue;
    if (question.id !== id) {
      invalidGroupIds.add(question.groupId);
      continue;
    }
    const group = groups.get(question.groupId) ?? [];
    group.push(id);
    groups.set(question.groupId, group);
  }

  return [...groups.entries()]
    .filter(([groupId, group]) => !invalidGroupIds.has(groupId) && group.length > 0 && group.every((id) => eligible.has(id)))
    .map(([, group]) => group);
}

// Validate membership against the full source first. completePassageGroups
// returns source order, so running it after ranking erases the chosen level.
export function rankCompletePassages(
  ids: string[], available: string[], challenge: Challenge | undefined,
  lookup: (id: string) => { id: string; groupId?: string; category: string; load: number } | undefined,
) {
  return adaptPool(completePassageGroups(ids, available, lookup).flat(), challenge, lookup);
}

function hasValidDistinctGroups(groups: string[][]) {
  const seen = new Set<string>();
  for (const group of groups) {
    if (group.length === 0) return false;
    for (const id of group) {
      if (!id.trim() || seen.has(id)) return false;
      seen.add(id);
    }
  }
  return true;
}

// A positive entry stores the first group (one-based) that completed a sum.
// Descending order ensures each group contributes at most once. Keep only a
// predecessor per sum, not a copied list of every passage selected so far.
function passageChoices(groups: string[][], limit: number) {
  const last = new Uint32Array(limit + 1);
  let bound = 0;
  for (const [index, group] of groups.entries()) {
    const size = group.length;
    if (size > limit) continue;
    bound = Math.min(limit, bound + size);
    for (let sum = bound; sum >= size; sum--) {
      if (last[sum] === 0 && (sum === size || last[sum - size])) last[sum] = index + 1;
    }
  }
  return last;
}

/** Selects whole passage groups whose combined size exactly matches the request. */
export function selectExactPassageQuestions(groups: string[][], requestedCount: number): string[] | null {
  if (!Number.isSafeInteger(requestedCount) || requestedCount < 0) return null;
  if (requestedCount === 0) return [];
  if (!hasValidDistinctGroups(groups)) return null;
  const total = groups.reduce((n, group) => n + group.length, 0);
  if (requestedCount > total) return null;
  if (requestedCount === total) return groups.flat();
  const size = groups[0].length;
  if (groups.every(group => group.length === size)) {
    return requestedCount % size ? null : groups.slice(0, requestedCount / size).flat();
  }
  const last = passageChoices(groups, requestedCount);
  if (!last[requestedCount]) return null;
  const selected: string[][] = [];
  for (let sum = requestedCount; sum > 0;) {
    const group = groups[last[sum] - 1];
    selected.push(group);
    sum -= group.length;
  }
  return selected.reverse().flat();
}

export function reachablePassageQuestionCounts(groups: string[][]): number[] {
  if (!hasValidDistinctGroups(groups)) return [];
  const size = groups[0]?.length;
  if (!size) return [];
  if (groups.every(group => group.length === size)) return groups.map((_, i) => (i + 1) * size);
  const last = passageChoices(groups, groups.reduce((n, group) => n + group.length, 0));
  const counts: number[] = [];
  for (let i = 1; i < last.length; i++) if (last[i]) counts.push(i);
  return counts;
}

export function passageUnitQuestionCounts(groups: string[][]): number[] {
  if (!hasValidDistinctGroups(groups)) return [];
  let total = 0;
  return groups.map((group) => {
    total += group.length;
    return total;
  });
}
