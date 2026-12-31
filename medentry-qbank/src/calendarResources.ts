import { trainerIds } from './trainers/model.js';
import type { Bootstrap } from './types.js';

export const resourceTypes = ['Modules', 'QBank Attempts', 'Full Mocks', 'Subtest Mocks',
  'Official UCAT Practice Exams', 'Skills Trainers'] as const;

export type CalendarResource = {
  id: string;
  type: typeof resourceTypes[number];
  title: string;
  path: string;
};

const sectionNumber = { VR: 1, DM: 2, QR: 3, SJT: 4 };
const safeId = (id: string) => typeof id === 'string' && /^[a-z0-9_-]+$/i.test(id);

export function calendarResources(data: Bootstrap | null): CalendarResource[] {
  const items: CalendarResource[] = [
    { id: 'module-57', type: 'Modules', title: 'Introduction & How to Prepare', path: '/ucat/learn/module/57' },
    { id: 'module-58', type: 'Modules', title: 'Essential Strategies', path: '/ucat/learn/module/58' },
    { id: 'module-59', type: 'Modules', title: 'Verbal Reasoning', path: '/ucat/learn/module/59' },
    { id: 'module-60', type: 'Modules', title: 'Decision Making', path: '/ucat/learn/module/60' },
    { id: 'module-61', type: 'Modules', title: 'Quantitative Reasoning', path: '/ucat/learn/module/61' },
    { id: 'module-63', type: 'Modules', title: 'Situational Judgement', path: '/ucat/learn/module/63' },
    { id: 'module-64', type: 'Modules', title: 'The Lead Up & Test Day', path: '/ucat/learn/module/64' },
    { id: 'teaching-weekly', type: 'Modules', title: 'Weekly UCAT Preparation Classes', path: '/teaching/classes/weekly-classes?course=weekly' },
    { id: 'teaching-intensive', type: 'Modules', title: 'Intensive UCAT Preparation Classes', path: '/teaching/classes/weekly-classes?course=intensive' },
    { id: 'teaching-workshop', type: 'Modules', title: "Dr Ray's 2 Day UCAT Workshop", path: '/teaching/workshop/resources?course=workshop' },
  ];
  for (const paper of ['A', 'B', 'C', 'D']) {
    items.push({ id: 'vue-' + paper, type: 'Official UCAT Practice Exams', title: 'VUE Practice Test ' + paper,
      path: '/ucat/qbank/full-exam-mocks#vue-' + paper });
  }
  for (const a of Array.isArray(data?.attempts) ? data.attempts : []) {
    if (a?.activityType !== 'practice' || !safeId(a.id) || typeof a.label !== 'string' || !a.label.trim()) continue;
    if (a.status !== 'submitted' && (a.status !== 'active' || a.bankVersion !== data?.bankVersion)) continue;
    items.push({ id: 'attempt-' + a.id, type: 'QBank Attempts', title: a.label,
      path: (a.status === 'submitted' ? '/results/' : '/attempt/') + a.id });
  }
  for (const d of Array.isArray(data?.definitions) ? data.definitions : []) {
    if (d?.rehearsal !== true || d.available !== true || !safeId(d.id)
      || typeof d.label !== 'string' || !d.label.trim()) continue;
    const full = d.type === 'full';
    if (!full && (d.type !== 'subtest' || !d.section || !Object.hasOwn(sectionNumber, d.section))) continue;
    const destination = full ? 'full-exam-mocks' : 'subtest-mocks/' + sectionNumber[d.section!];
    items.push({ id: 'mock-' + d.id, type: full ? 'Full Mocks' : 'Subtest Mocks', title: d.label,
      path: '/ucat/qbank/' + destination + '#mock-' + d.id });
  }
  for (const id of trainerIds) {
    const title = id.replaceAll('-', ' ').replace(/\b\w/g, char => char.toUpperCase()) + ' Trainer';
    items.push({ id: 'trainer-' + id, type: 'Skills Trainers', title, path: '/ucat/skill-trainers/' + id + '-trainer' });
  }
  return items.sort((a, b) => resourceTypes.indexOf(a.type) - resourceTypes.indexOf(b.type)
    || (a.type === 'QBank Attempts' ? 0 : a.title.localeCompare(b.title, 'en', { numeric: true })));
}

export function filterResources(items: CalendarResource[], type: string, query: string) {
  const words = query.trim().toLowerCase().split(/\s+/);
  return items.filter(item => (!type || type === 'All Resource Types' || item.type === type)
    && words.every(word => item.title.toLowerCase().includes(word)));
}

// Store only a local catalogue key and wall-clock slot. Never follow a
// URL from storage or duplicate an attempt's label, responses or notes.
export type StudySlot = { id: string; resource: string; date: string; time: string };
export const planKey = 'ucat.calendar.v1';
export const planTimes = Array.from({ length: 48 }, (_, i) =>
  String(Math.floor(i / 2)).padStart(2, '0') + (i % 2 ? ':30' : ':00'));

export function dayKey(date: Date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

export function planDate(date: string) {
  const value = new Date(date + 'T12:00:00');
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && dayKey(value) === date ? value : null;
}

export function parsePlan(raw: string | null): StudySlot[] | null {
  if (raw === null) return [];
  try {
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows)) return null;
    const seen = new Set<string>();
    const occupied = new Set<string>();
    for (const row of rows) {
      if (!row || !safeId(row.id) || !safeId(row.resource) || typeof row.date !== 'string' || !planDate(row.date)
        || !planTimes.includes(row.time) || seen.has(row.id)) return null;
      const key = [row.resource, row.date, row.time].join('|');
      if (occupied.has(key)) return null;
      occupied.add(key);
      seen.add(row.id);
    }
    return rows.map(({ id, resource, date, time }) => ({ id, resource, date, time }));
  } catch { return null; }
}

// Clearing an attempt leaves its calendar entry available for manual removal.
// Skip that entry when suggesting the next session that can actually open.
export function upcomingSession(plan: StudySlot[], resources: CalendarResource[], now: Pick<StudySlot, 'date' | 'time'>) {
  const available = new Map(resources.map(item => [item.id, item.title]));
  const cutoff = now.date + ' ' + now.time;
  let next: { id: string; title: string; when: string } | undefined;
  for (const { id, resource, date, time } of plan) {
    const when = date + ' ' + time;
    const title = available.get(resource);
    if (title && when >= cutoff && (!next || when < next.when)) next = { id, title, when };
  }
  return next;
}

export function updatePlan(current: StudySlot[], previous: StudySlot | null, next: StudySlot | null) {
  const original = previous && current.find(row => row.id === previous.id);
  if (previous && (!original || original.resource !== previous.resource
    || original.date !== previous.date || original.time !== previous.time)) {
    throw Error('This session changed in another tab. Close and reopen it to see the latest time.');
  }
  const rows = current.filter(item => item.id !== previous?.id);
  if (next) {
    if (!parsePlan(JSON.stringify([next])) || rows.some(row => row.id === next.id)) throw Error('Choose a valid date and time.');
    if (rows.some(row => row.resource === next.resource && row.date === next.date && row.time === next.time)) {
      throw Error('This resource is already planned for that time.');
    }
    rows.push(next);
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}
