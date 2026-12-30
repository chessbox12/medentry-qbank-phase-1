import type { Section } from './types';

export const unspecified = 'Not specified';
export const defaultReasons: Record<Section, string[]> = {
  VR: [
    "Didn't read fast enough", "Didn't understand vocabulary", 'Fell for a wrong answer trap',
    'Made a logical reasoning error', 'Misread the question stem', 'Ran out of time', 'Used prior knowledge',
  ],
  DM: [
    'Fell for a wrong answer trap', 'Made a logical reasoning error', 'Made an incorrect calculation', 'Misinterpreted data',
    'Misread the question stem', 'Misunderstood key words (eg. some, most)', 'Ran out of time',
  ],
  QR: [
    'Error when using calculator', 'Fell for a wrong answer trap', 'Incorrect calculation performed',
    'Mental math error', 'Misinterpreted data', 'Misread the question stem', 'Ran out of time',
  ],
  SJT: [
    'Did not understand principles of medical ethics', 'Fell for a wrong answer trap', 'Misread the question stem',
    'Misunderstood the passage', 'Over-thinking the question', 'Ran out of time', 'Read with an incorrect mindset',
  ],
};

const key = (section: Section) => 'ucat.error-reasons.v1.' + section;
export function customReasons(section: Section): string[] {
  const saved: unknown = JSON.parse(localStorage.getItem(key(section)) ?? '[]');
  if (!Array.isArray(saved) || saved.some(value => typeof value !== 'string' || !value.trim())) {
    throw new Error('Unreadable reasons');
  }
  return saved;
}

export function addReason(section: Section, name: string) {
  const saved = customReasons(section);
  if (saved.some(item => item.toLowerCase() === name.toLowerCase())) return saved;
  const next = [...saved, name];
  localStorage.setItem(key(section), JSON.stringify(next));
  return next;
}

export function reviewReasons(section: Section, saved: string) {
  let custom: string[] = [];
  const known = typeof section === 'string' && Object.hasOwn(defaultReasons, section);
  try { if (known) custom = customReasons(section); } catch { /* Existing annotations remain editable. */ }
  return Array.from(new Set([
    ...(known ? defaultReasons[section] : []), ...custom,
    'Misread the question', 'Knowledge gap', 'Ran out of time', 'Calculation error', saved,
  ].filter(Boolean)));
}
