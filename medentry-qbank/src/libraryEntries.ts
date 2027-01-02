import { parseHistoryDate } from './historyDate';
import { submittedQuestions } from './reviewSnapshot';
import type { Attempt, Section } from './types';

export type LibraryEntry = {
  attemptId: string;
  number: number;
  section: Section;
  category: string;
  title: string;
  note: string;
  bookmarked: boolean;
  date: string;
  label: string;
  questionId: string;
};

const sectionNames: Record<Section, string> = {
  VR: 'Verbal Reasoning', DM: 'Decision Making', QR: 'Quantitative Reasoning', SJT: 'Situational Judgement',
};

function text(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function savedDate(value: unknown) {
  if (typeof value !== 'string') return '';
  const date = parseHistoryDate(value);
  if (!date) return '';
  // Preserve recorded ISO offsets. Give bare dates and legacy clocks the
  // same local meaning in the Library's sort and display as in History.
  return value[10] === 'T' ? value : date.toISOString();
}

export function libraryEntries(attempt: Attempt): LibraryEntry[] {
  const meta = attempt?.reviewMeta;
  if (attempt?.status !== 'submitted' || !text(attempt.id) || !meta || typeof meta !== 'object' || Array.isArray(meta)) return [];
  const date = savedDate(attempt.submittedAt) || savedDate(attempt.createdAt);
  const label = text(attempt.label) || 'Saved attempt';
  const entries: LibraryEntry[] = [];
  // Use the complete snapshot position before filtering by annotations.
  submittedQuestions(attempt).forEach((question, index) => {
    const { id, section } = question;
    if (typeof section !== 'string' || !Object.hasOwn(sectionNames, section)
      || !attempt.questionIds[section]?.includes(id) || !Object.hasOwn(meta, id)) return;
    const record = meta[id];
    if (!record || typeof record !== 'object' || Array.isArray(record)) return;
    const note = text(record.note);
    const bookmarked = record.bookmarked === true;
    if (!bookmarked && !note) return;
    const number = index + 1;
    entries.push({
      attemptId: attempt.id, number, section, category: text(question.category),
      title: text(question.prompt).replace(/\s+/g, ' ') || `Question ${number}`,
      note, bookmarked, date, label, questionId: id,
    });
  });
  return entries;
}

export function libraryMatches(
  entry: LibraryEntry, tab: 'bookmarks' | 'notes', type: 'all' | 'guide' | 'question', section: string, search: string,
): boolean {
  if (type === 'guide' || (section && entry.section !== section)) return false;
  if (tab === 'bookmarks' ? !entry.bookmarked : !entry.note) return false;
  const query = search.trim().toLowerCase();
  return !query || [entry.title, entry.note, entry.category, entry.label, entry.section,
    sectionNames[entry.section], `Question ${entry.number}`].some(value => value.toLowerCase().includes(query));
}
