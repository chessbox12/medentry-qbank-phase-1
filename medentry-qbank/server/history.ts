import type { Attempt, HistoryItem, Section } from '../src/types.js';
import { hasValidScore } from '../src/scoreIntegrity.js';
import { hasRetryReview, missedRehearsalSections, readableReview } from './practice-selection.js';

export class AttemptCompleted extends Error {
  constructor() {
    super('This attempt is complete. Your result has been kept.');
  }
}

export class AttemptMissing extends Error {
  constructor() {
    super('Attempt not found. It may have been cleared in another tab.');
  }
}

// Intersect with the current Practice pool before counting. A retry can
// include a single question or a retired item, and a mock can share its ID.
export function practiceCoverage(sections: readonly Section[], history: HistoryItem[], bankVersion: string,
  ids: (section: Section) => string[], counts: (section: Section, ids: string[]) => Record<string, number>) {
  const practiceProgress: Partial<Record<Section, number>> = {};
  const categoryProgress: Partial<Record<Section, Record<string, number>>> = {};
  for (const section of sections) {
    const seen = new Set<string>();
    for (const attempt of history) {
      if (attempt.activityType !== 'practice' || attempt.section !== section || attempt.bankVersion !== bankVersion
        || attempt.status !== 'submitted' || attempt.retryUnavailable) continue;
      for (const id of attempt.questionIds[section]) seen.add(id);
    }
    const completed = seen.size ? ids(section).filter(id => seen.has(id)) : [];
    practiceProgress[section] = completed.length;
    categoryProgress[section] = counts(section, completed);
  }
  return { practiceProgress, categoryProgress };
}

// Only include category names in history. The active bank may have changed
// since submission, so a submitted attempt uses its saved review snapshot.
export function historySummary(attempt: Attempt, bankVersion: string, eligible?: boolean,
  lookup?: Parameters<typeof hasRetryReview>[1]): HistoryItem {
  const { questions, review, ...summary } = attempt;
  // Once the review is omitted, an inconsistent answer key or shifted
  // position cannot be detected by consumers of the compact summary.
  if (attempt.status === 'submitted' && review !== undefined
    && (!readableReview(review) || !hasValidScore(attempt.score, attempt))) delete summary.score;
  if (attempt.activityType === 'full' && attempt.status === 'submitted') {
    const missed = lookup && attempt.bankVersion === bankVersion && missedRehearsalSections(attempt, lookup);
    return missed
      ? { ...summary, retrySections: Object.fromEntries(Object.entries(missed).map(([key, ids]) => [key, ids.length])) }
      : { ...summary, retryUnavailable: true, retrySections: {} };
  }
  // Rehearsals do not contribute to the ordinary Practice retry inventory.
  // Validate their snapshot before omitting review rows from the summary.
  if (attempt.activityType === 'subtest' && attempt.status === 'submitted' &&
      (attempt.bankVersion !== bankVersion || !hasRetryReview(attempt, lookup))) {
    return { ...summary, retryUnavailable: true };
  }
  if (attempt.activityType !== 'practice') return summary;
  const source = attempt.status === 'submitted' ? (readableReview(review) ? review : [])
    : attempt.bankVersion === bankVersion ? questions : [];
  const categories = new Set((source ?? []).map(item => item.category).filter(Boolean));
  return { ...summary, historyCategories: [...categories],
    ...(attempt.status === 'submitted' && !(eligible ?? hasRetryReview(attempt)) && { retryUnavailable: true }) };
}

const subtests: Record<Section, string> = { VR: '1', DM: '2', QR: '3', SJT: '5' };
const observed: Record<Section, Map<string, string>> = {
  VR: new Map([['T/F/CT', '1'], ['Reading Comprehension', '2']]),
  DM: new Map([
    ['Conclusions Yes/No - Interpreting Information', '3'], ['Interpreting Information', '3'],
    ['Conclusions Yes/No - Syllogisms', '4'], ['Syllogisms', '4'],
    ['Logic Games', '5'], ['Recognising Assumptions', '6'], ['Probability', '7'], ['Venn Diagrams', '8'],
  ]),
  QR: new Map([['Percentages', '22']]),
  SJT: new Map([['Appropriateness', '12'], ['Importance', '13']]),
};

export function sectionForHistory(id: string | null): Section | '' {
  return (Object.keys(subtests) as Section[]).find(key => subtests[key] === id) ?? '';
}

// Unmapped bank categories get an explicit local namespace. Never infer an
// official numeric identifier from the order of the available categories.
export function historyCategoryId(section: Section, label: string) {
  return observed[section].get(label) ?? 'local-' + label;
}

export function historySearch(section: Section | '', category: string, status: string) {
  const search = new URLSearchParams();
  if (section) {
    search.set('subtest', subtests[section]);
    if (category) search.set('category', historyCategoryId(section, category));
  }
  if (status === 'active') search.set('attemptState', 'inprogress');
  if (status === 'submitted') search.set('attemptState', 'complete');
  return search.toString();
}
