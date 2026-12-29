import { trainerIds, type ScoringProps, type Score, type TrainerId } from './model.js';

export type Pace = 1 | 1.5 | 2;
export interface Round extends ScoringProps { pace: Pace; started: number }
export interface Result extends Round, Score { points: number; completed: number }
export interface TrainerStore {
  level: number;
  pace: Pace;
  automatic: boolean;
  draft?: Round;
  history: Result[];
  unavailable?: boolean;
}

export const emptyStore = (): TrainerStore => ({ level: 1, automatic: true, pace: 1, history: [] });
export const storeKey = (id: TrainerId) => 'ucat.trainer.v1.' + id;

const validLevel = (n: number) => Number.isInteger(n) && n >= 1 && n <= 10;
const validTime = (n: number) => Number.isFinite(n) && n >= 0 && n < 8.64e15;
function validStepTimes(r: Round) {
  const { stepStart, stepEnd, locked, step } = r.data;
  if (r.id !== 'graph-table') return locked === undefined;
  const start = Number(stepStart ?? 0);
  if (!validTime(start) || start > r.elapsedMs) return false;
  if (locked === '1') {
    const end = Number(stepEnd);
    return step === '2' && !!stepEnd && validTime(end) && end >= start && end <= r.elapsedMs;
  }
  return !locked && !stepEnd;
}
function validRound(r: Round, id: TrainerId) {
  return r && r.id === id && Number.isSafeInteger(r.seed) && validLevel(r.level) && [1, 1.5, 2].includes(r.pace)
    && validTime(r.started) && validTime(r.elapsedMs) && validTime(r.limitMs) && r.limitMs > 0
    && r.data && typeof r.data === 'object' && !Array.isArray(r.data)
    && Object.values(r.data).every(s => typeof s === 'string')
    && validStepTimes(r)
    && ['index', 'position'].every(k => r.data[k] === undefined || /^(?:\d|10)$/.test(r.data[k]));
}

export function parseStore(raw: string | null, id: TrainerId): TrainerStore {
  if (!raw) return emptyStore();
  const store = JSON.parse(raw);
  if (!store || !Array.isArray(store.history)) return emptyStore();
  return {
    level: validLevel(store.level) ? store.level : 1,
    automatic: store.automatic !== false,
    pace: [1, 1.5, 2].includes(store.pace) ? store.pace : 1,
    history: store.history.filter((r: Result) => validRound(r, id) && validTime(r.completed)
      && Number.isInteger(r.total) && r.total > 0 && Number.isInteger(r.correct) && r.correct >= 0 && r.correct <= r.total
      && Number.isInteger(r.points) && r.points >= 0 && r.points <= 250 && typeof r.explanation === 'string'),
    draft: validRound(store.draft, id) ? store.draft : undefined,
  };
}

export function loadProgress(id: TrainerId): TrainerStore {
  try { return parseStore(localStorage.getItem(storeKey(id)), id); }
  catch { return { ...emptyStore(), unavailable: true }; }
}

export function saveProgress(id: TrainerId, state: TrainerStore): TrainerStore {
  try {
    const saved = { ...state, unavailable: false };
    localStorage.setItem(storeKey(id), JSON.stringify(saved));
    return saved;
  } catch { return { ...state, unavailable: true }; }
}

export function finishRound(store: TrainerStore, round: Round, score: Score, completed: number): TrainerStore {
  if (store.history.some(r => r.started === round.started && r.seed === round.seed)) return store;
  const accuracy = score.correct / score.total;
  const pace = Math.min(1, round.limitMs / Math.max(1, round.elapsedMs));
  // Original practice rubric. Incorrect work never earns speed points.
  const points = Math.round(accuracy * (150 + 100 * pace));
  const result: Result = { ...round, ...score, completed, points };
  const passed = accuracy >= 0.8 && round.elapsedMs <= round.limitMs;
  const level = store.automatic && passed ? Math.min(10, store.level + 1) : store.level;
  return { ...store, level, draft: undefined, history: [result, ...store.history] };
}

export function trainerFromSlug(slug: string | undefined) {
  return trainerIds.find(id => id + '-trainer' === slug);
}

export function clockText(ms: number, roundUp = false) {
  const seconds = Math.max(0, (roundUp ? Math.ceil : Math.floor)(ms / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}
