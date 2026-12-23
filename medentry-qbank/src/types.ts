export type Section = 'VR' | 'DM' | 'QR' | 'SJT';
export type ActivityType = 'practice' | 'subtest' | 'full';
export type AttemptStatus = 'active' | 'transition' | 'submitted';
export type ResponseValue = string | Record<string, string>;

export type Statement = { id: string; text: string };
export type Option = { id: string; text: string };

export type PublicQuestion = {
  id: string;
  section: Section;
  category: string;
  groupId?: string;
  renderer: 'single' | 'tfct' | 'yesno' | 'sjt' | 'table';
  stimulus?: string;
  prompt: string;
  options?: Option[];
  statements?: Statement[];
  table?: { caption: string; columns: string[]; rows: string[][] };
};

export type ReviewQuestion = PublicQuestion & {
  correct: ResponseValue;
  explanation: string;
  statementExplanations?: Record<string, string>;
  polls?: Record<string, number>;
};

export type Attempt = {
  id: string;
  activityType: ActivityType;
  label: string;
  definitionId: string | null;
  section: Section | null;
  mode: 'timed' | 'untimed';
  status: AttemptStatus;
  bankVersion: string;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  deadline: number | null;
  elapsedSeconds: number;
  currentIndex: number;
  currentSection: number;
  transitionPending: boolean;
  questionIds: Record<Section, string[]>;
  responses: Record<string, ResponseValue>;
  flags: string[];
  lockedSections: Section[];
  questions: PublicQuestion[];
  score?: Score;
  review?: ReviewQuestion[];
  reviewMeta?: Record<string, { note?: string; bookmarked?: boolean; mistakeReason?: string }>;
};

export type Score = {
  earned: number;
  possible: number;
  unanswered: number;
  correct: number;
  partial: number;
  incorrect: number;
  bySection: Partial<Record<Section, { earned: number; possible: number }>>;
};

export type Definition = {
  id: string;
  type: 'subtest' | 'full';
  label: string;
  reference: string;
  section?: Section;
  description: string;
  durationSeconds: number;
  available: boolean;
  rehearsal: boolean;
};

export type HistoryItem = Omit<Attempt, 'questions' | 'review'>;

export type Bootstrap = {
  bankVersion: string;
  fixtureCounts: Record<Section, number>;
  definitions: Definition[];
  attempts: HistoryItem[];
};
