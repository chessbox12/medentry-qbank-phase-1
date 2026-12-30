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
  inferenceVersion?: 2;
  // Unversioned Syllogisms treated 'some' as a single existential witness.
  syllogismVersion?: 2;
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
