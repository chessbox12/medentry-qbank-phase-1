export type Section = 'VR' | 'DM' | 'QR' | 'SJT';
export type ActivityType = 'practice' | 'subtest' | 'full';
export type AttemptStatus = 'active' | 'transition' | 'submitted';
export type ResponseValue = string | Record<string, string>;

export type Statement = { id: string; text: string };
export type Option = { id: string; text: string };
export type QuestionAsset = { path: string; role: 'source-capture' | 'question' | 'explanation'; view?: string };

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
  assets?: QuestionAsset[];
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
  /** Adapter time at load, never part of the mutation or persisted score. */
  readonly practiceObservedAt?: number;
  activeStartedAt: number | null;
  timingVersion: number | null;
  elapsedSeconds: number;
  currentIndex: number;
  /** Zero-based positions visited in this Practice set, independent of responses. */
  visitedIndexes?: number[];
  /** Static adapter persistence for an explicitly quit Practice set. */
  practiceReserved?: boolean;
  /** Topics requested at setup, including any absent from a short draw. */
  practiceFilter?: { all: boolean; categories: string[] };
  currentSection: number;
  transitionPending: boolean;
  questionIds: Record<Section, string[]>;
  responses: Record<string, ResponseValue>;
  flags: string[];
  lockedSections: Section[];
  questions: PublicQuestion[];
  score?: Score;
  review?: ReviewQuestion[];
  reviewMeta?: Record<string, { note?: string; bookmarked?: boolean; mistakeReason?: string; reviewed?: boolean }>;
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

export type HistoryItem = Omit<Attempt, 'questions' | 'review'> & {
  historyCategories?: string[];
  retryUnavailable?: boolean;
  /** Counts only. Submitted full rehearsals can open one untimed practice set at a time. */
  retrySections?: Partial<Record<Section, number>>;
};

export type Bootstrap = {
  bankVersion: string;
  /** Section-level availability only. Never expose source files or approval records. */
  importedSections?: Section[];
  fixtureCounts: Record<Section, number>;
  /** Distinct completed IDs still offered for ordinary practice, excluding retry-only material. */
  practiceProgress?: Partial<Record<Section, number>>;
  /** Completed practice questions by topic, excluding mock and retired items. */
  categoryProgress?: Partial<Record<Section, Record<string, number>>>;
  categories: Record<Section, string[]>;
  categoryCounts: Record<Section, Record<string, number>>;
  /** Unique misses in readable, current Practice reviews. No keys or answers. */
  retryAvailability?: Partial<Record<Section, { count: number; categoryCounts: Record<string, number> }>>;
  /** Ordinary Practice excludes questions held by unfinished, explicitly quit sessions. */
  practiceAvailability?: Partial<Record<Section, { count: number; categoryCounts: Record<string, number> }>>;
  practiceSelection?: Partial<Record<Section, {
    all: { counts: number[]; unitQuestionCounts: number[] };
    categories: Record<string, { counts: number[]; unitQuestionCounts: number[] }>;
  }>>;
  definitions: Definition[];
  attempts: HistoryItem[];
  unreadableAttempts?: number;
  pendingExpiry?: boolean;
};
