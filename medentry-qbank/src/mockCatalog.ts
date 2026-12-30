import type { Section } from './types';

// Mock routes use 4 for Situational Judgement, whereas History uses 5.
export const mockSections: Section[] = ['VR', 'DM', 'QR', 'SJT'];
export const subtestReferences: Record<Section, string[]> = {
  VR: ['V16', 'V15', 'V94', 'V03', 'V78', 'V09', 'V44', 'V72', 'V06', 'V10'],
  DM: ['D81', 'D42', 'D85', 'D12', 'D55', 'D08'],
  QR: ['Q77', 'Q59', 'Q27', 'Q76', 'Q21', 'Q09', 'Q46', 'Q18', 'Q69'],
  SJT: ['S05', 'S43', 'S77', 'S09', 'S29', 'S01'],
};

export const mockTotals = Object.fromEntries(
  mockSections.map(section => [section, subtestReferences[section].length]),
) as Record<Section, number>;
