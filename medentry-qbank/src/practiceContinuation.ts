import type { Attempt, Bootstrap, HistoryItem, Section } from './types.js';
import { dmMaximumCategories, hasRetryReview } from '../server/practice-selection.js';
import { validResponses, validSection } from './scoreIntegrity.js';

export function storeConfiguration(section: Section, categories: string[], scope: 'all' | 'specific') {
  try {
    // A quota error must not pair a new section with an old selection.
    sessionStorage.removeItem('practice-categories');
    sessionStorage.removeItem('practice-category-scope');
    sessionStorage.setItem('practice-section', section);
    if (categories.length) {
      sessionStorage.setItem('practice-category-scope', scope);
      sessionStorage.setItem('practice-categories', JSON.stringify(categories));
    }
    return true;
  } catch {
    // Practice can still use its in-page state. A cross-route continuation
    // needs the selection to survive the navigation.
    return false;
  }
}

export function canPracticeAgain(attempt: Attempt | HistoryItem, data: Bootstrap | null) {
  const section = attempt.section;
  if (!validSection(section) || !validResponses(attempt.responses) || !data?.bankVersion || data.bankVersion !== attempt.bankVersion
    || attempt.status !== 'submitted' || attempt.activityType === 'full'
    || !(data.fixtureCounts[section] > 0)
    || ('questions' in attempt ? !hasRetryReview(attempt) || data.attempts.find(item => item.id === attempt.id)?.retryUnavailable : attempt.retryUnavailable)) return false;
  // Rehearsals always use synthetic questions, even if Practice has switched
  // to an approved bank for the same section.
  return attempt.activityType === 'practice' || !data.importedSections?.includes(section);
}

// GO opens local setup only. Never start a session or infer missing categories.
export function continuationPath(attempt: Attempt, data: Bootstrap | null, same: boolean): string | null {
  if (!same) return '/ucat/qbank/practice/subtest';
  const section = attempt.section;
  const review = attempt.review;
  if (!section || !data || !canPracticeAgain(attempt, data) || !review?.length || review.some(q => !q.category)) return null;
  const drawn = [...new Set(review.map(q => q.category))];
  const counts = data.categoryCounts[section];
  const active = new Set(data.categories[section].filter(category => (section !== 'QR' && section !== 'DM') || counts[category] > 0));
  // Older attempts have only the actual draw. Never invent a broader
  // selection for those, or restore damaged or obsolete category keys.
  const filter = attempt.practiceFilter;
  if (filter !== undefined && (!filter || attempt.activityType !== 'practice'
    || (section !== 'DM' && section !== 'QR') || typeof filter.all !== 'boolean'
    || !Array.isArray(filter.categories) || !filter.categories.length
    || filter.categories.length !== new Set(filter.categories).size
    || drawn.some(key => !filter.categories.includes(key))
    || filter.all !== (filter.categories.length === active.size))) return null;
  const categories = filter?.categories ?? drawn;
  if (categories.some(category => !active.has(category))) return null;
  const all = categories.length === active.size;
  if (!all) {
    if (section === 'DM' && categories.length > dmMaximumCategories) return null;
    if (section === 'QR' && categories.length < 4) return null;
    if (section !== 'DM' && section !== 'QR' && categories.length !== 1) return null;
  }
  const contract = data.practiceSelection?.[section];
  if (contract && !(all ? contract.all : contract.categories[categories[0]])?.counts.some(count => count > 0)) return null;
  if (!all && categories.some(category => !(counts[category] > 0))) return null;
  return storeConfiguration(section, categories, all ? 'all' : 'specific') ? '/ucat/qbank/practice/time' : null;
}
