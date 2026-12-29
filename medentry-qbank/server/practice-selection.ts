import type { PublicQuestion } from '../src/types.js';

type QuestionLookup = (id: string) => Pick<PublicQuestion, 'id' | 'groupId'> | undefined;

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

/** Selects whole passage groups whose combined size exactly matches the request. */
export function selectExactPassageQuestions(groups: string[][], requestedCount: number): string[] | null {
  if (!Number.isSafeInteger(requestedCount) || requestedCount < 0) return null;
  if (requestedCount === 0) return [];
  if (!hasValidDistinctGroups(groups)) return null;
  const exact = new Map<number, string[][]>([[0, []]]);

  for (const group of groups) {
    const prior = [...exact.entries()].sort(([left], [right]) => right - left);
    for (const [count, selected] of prior) {
      const next = count + group.length;
      if (next > requestedCount || exact.has(next)) continue;
      exact.set(next, [...selected, group]);
    }
  }

  const selected = exact.get(requestedCount);
  return selected ? selected.flat() : null;
}

export function reachablePassageQuestionCounts(groups: string[][]): number[] {
  if (!hasValidDistinctGroups(groups)) return [];
  const reachable = new Set<number>([0]);
  for (const group of groups) {
    for (const count of [...reachable].sort((left, right) => right - left)) reachable.add(count + group.length);
  }
  return [...reachable].filter((count) => count > 0).sort((left, right) => left - right);
}

export function passageUnitQuestionCounts(groups: string[][]): number[] {
  if (!hasValidDistinctGroups(groups)) return [];
  let total = 0;
  return groups.map((group) => {
    total += group.length;
    return total;
  });
}
