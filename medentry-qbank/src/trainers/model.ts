import type { ReactNode } from 'react';

export const trainerIds = [
  'inference', 'keyword-scanning', 'speed-reading', 'syllogisms',
  'venn-diagram', 'arithmetic', 'graph-table', 'numeric-keypad',
] as const;
export type TrainerId = typeof trainerIds[number];
export type Answers = Record<string, string>;
export interface ScoringProps {
  id: TrainerId;
  // Unversioned Inference drafts and results used one passage for all three questions.
  // Version 3 spreads clues beyond the fixed locations used by version 2.
  inferenceVersion?: 2 | 3;
  // Pin the story, since selecting the next one depends on recent attempts.
  // Older reading and scanning rounds select from the six original reports.
  reportId?: string;
  // Unversioned Syllogisms treated 'some' as a single existential witness.
  // Version 2 is also used by existing QBank sets. Version 3 adds partial overlaps.
  syllogismVersion?: 2 | 3;
  level: number;
  seed: number;
  data: Answers;
  elapsedMs: number;
  limitMs: number;
}
export interface Score {
  correct: number;
  total: number;
  explanation: string;
}
export interface ExerciseProps extends ScoringProps {
  preview: boolean;
  review: boolean;
  update: (data: Answers) => void;
  finish: (data: Answers) => void;
  timer: ReactNode;
  calculator: ReactNode;
}
