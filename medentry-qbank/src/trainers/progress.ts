import { trainerIds, type ScoringProps, type Score, type TrainerId } from './model.js';
import { advanceDifficulty, displayLevel, stages } from './levels.js';
import { scoreRound } from './catalogue.js';
import { keypadProgress, keypadSequence } from './quantitative.js';
import { validReportId } from './verbal.js';

export type Pace = 1 | 1.5 | 2;
export interface Round extends ScoringProps { pace: Pace; started: number }
export interface Result extends Round, Score { points: number; completed: number }
export interface TrainerStore {
  level: number;
  pace: Pace;
  automatic: boolean;
  draft?: Round;
  history: Result[];
  // Retain the original record across saves, separate from rank and reviews.
  unverifiedHistory?: unknown[];
  unverifiedDrafts?: unknown[];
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
    && (r.inferenceVersion === undefined || (id === 'inference' && [2, 3].includes(r.inferenceVersion)))
    && (r.reportId === undefined || ((id === 'speed-reading' || id === 'keyword-scanning') && validReportId(r.reportId)))
    && (r.syllogismVersion === undefined || (id === 'syllogisms' && [2, 3].includes(r.syllogismVersion)))
    && validTime(r.started) && validTime(r.elapsedMs) && validTime(r.limitMs) && r.limitMs > 0
    && r.data && typeof r.data === 'object' && !Array.isArray(r.data)
    && Object.values(r.data).every(s => typeof s === 'string')
    && (id !== 'numeric-keypad' || keypadProgress(keypadSequence(r.seed, r.level), r.data).valid)
    && validStepTimes(r)
    && ['index', 'position'].every(k => r.data[k] === undefined || /^(?:\d|10)$/.test(r.data[k]));
}

function pointsFor(round: Round, score: Score) {
  // Original practice rubric. Incorrect work never earns speed points.
  const pace = Math.min(1, round.limitMs / Math.max(1, round.elapsedMs));
  return Math.round((score.correct / score.total) * (150 + 100 * pace));
}

const identity = (r: Round) => r.started + ':' + r.seed;

function verifiedResult(r: Result, id: TrainerId) {
  if (!validRound(r, id) || !validTime(r.completed) || typeof r.explanation !== 'string'
    || !Number.isSafeInteger(r.total) || r.total < 1 || !Number.isSafeInteger(r.correct)
    || r.correct < 0 || r.correct > r.total || r.points !== pointsFor(r, r)) return false;
  // The summary can still add up after saved answers are lost. Replay with
  // the same generator version used by Review, including legacy exercises.
  try {
    const score = scoreRound(r);
    return r.correct === score.correct && r.total === score.total;
  } catch {
    // Isolate a damaged result without making the entire trainer unreadable.
    return false;
  }
}

// A damaged recovery list can itself be a single record. Preserve the
// original value once without treating it as playable or scored work.
function recoveryRecords(value: unknown): unknown[] {
  if (value == null) return [];
  return Array.isArray(value) ? [...value] : [value];
}

function decodeStore(raw: string | null, id: TrainerId): TrainerStore | undefined {
  if (raw === null) return emptyStore();
  const store = JSON.parse(raw);
  if (!store || !Array.isArray(store.history)) return undefined;
  const unverified = recoveryRecords(store.unverifiedHistory);
  const unverifiedDrafts = recoveryRecords(store.unverifiedDrafts);
  const completed = new Set<string>();
  const history = store.history.filter((r: Result) => {
    if (!verifiedResult(r, id)) {
      unverified.push(r);
      return false;
    }
    const key = identity(r);
    if (completed.has(key)) return false;
    completed.add(key);
    return true;
  });
  // A single damaged draft must not disappear when the learner saves a
  // setting or begins another round. Keep it separate from scored history.
  const draft = validRound(store.draft, id) ? store.draft : undefined;
  if (store.draft != null && !draft) unverifiedDrafts.push(store.draft);
  return {
    level: validLevel(store.level) ? store.level : 1,
    automatic: store.automatic !== false,
    pace: [1, 1.5, 2].includes(store.pace) ? store.pace : 1,
    history,
    ...(unverified.length ? { unverifiedHistory: unverified } : {}),
    ...(unverifiedDrafts.length ? { unverifiedDrafts } : {}),
    draft: draft && !completed.has(identity(draft)) ? draft : undefined,
  };
}

export function parseStore(raw: string | null, id: TrainerId): TrainerStore {
  return decodeStore(raw, id) ?? emptyStore();
}

// React Router can unmount an exercise without a page unload. A failed save
// stays in this tab only and is valid only while the durable record is unchanged.
const pending = new Map<TrainerId, {
  state: TrainerStore; previous: string | null | undefined; unreadable: boolean;
}>();
function warnUnsaved(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}
function forget(id: TrainerId) {
  if (pending.delete(id) && !pending.size && typeof window !== 'undefined') {
    window.removeEventListener('beforeunload', warnUnsaved);
  }
}

// The storage event may still be queued when a background tab checkpoints.
// Compare the original bytes so a stale tab cannot replace an already saved
// result or resurrect a discarded draft just by closing.
export function progressSession(id: TrainerId, keepInTab = false) {
  const key = storeKey(id);
  let previous: string | null | undefined;
  let unreadable = false;
  function read(): TrainerStore {
    const saved = keepInTab && pending.get(id);
    if (saved) {
      previous = saved.previous;
      unreadable = saved.unreadable;
      try { if (!changed()) return saved.state; }
      catch { return saved.state; }
      forget(id);
    }
    try {
      previous = localStorage.getItem(key);
      unreadable = true;
      const restored = decodeStore(previous, id);
      if (restored) {
        unreadable = false;
        return restored;
      }
    } catch { /* Keep the original value for recovery. */ }
    return { ...emptyStore(), unavailable: true };
  }
  function changed() {
    return localStorage.getItem(key) !== (previous ?? null);
  }
  function refresh() {
    // A queued event may refer to an older change already handled by write.
    try { return changed() ? read() : undefined; }
    catch { return undefined; }
  }
  function failed(value: TrainerStore) {
    const state = { ...value, unavailable: true };
    if (keepInTab) {
      if (!pending.size && typeof window !== 'undefined') window.addEventListener('beforeunload', warnUnsaved);
      pending.set(id, { state, previous, unreadable });
    }
    return { state, conflict: false };
  }
  function write(state: TrainerStore) {
    try {
      if (changed()) return { state: read(), conflict: true };
      // Retry transient write failures, but never replace an unreadable record.
      if (unreadable) return failed(state);
      const saved = { ...state, unavailable: false };
      const raw = JSON.stringify(saved);
      localStorage.setItem(key, raw);
      previous = raw;
      if (keepInTab) forget(id);
      return { state: saved, conflict: false };
    } catch { return failed(state); }
  }
  return { read, refresh, write, abandon: () => forget(id) };
}

export function loadProgress(id: TrainerId) {
  return progressSession(id, true).read();
}

export function saveProgress(id: TrainerId, state: TrainerStore) {
  const session = progressSession(id);
  session.read();
  return session.write(state).state;
}

function qualifiesForPromotion(result: Result) {
  return result.correct / result.total >= 0.8 && result.elapsedMs <= result.limitMs;
}

// Rank records the highest promotion earned. Selecting a difficulty or
// turning off automatic level changes only affects which round comes next.
// A historical review supplies just the results up to that attempt.
export function practiceRank(history: readonly Result[]) {
  let best = 1;
  for (const result of history) {
    if (qualifiesForPromotion(result)) best = Math.max(best, advanceDifficulty(result.level));
  }
  return stages[displayLevel(best) - 1].name;
}

export function finishRound(store: TrainerStore, round: Round, score: Score, completed: number): TrainerStore {
  if (store.history.some(r => identity(r) === identity(round))) return store;
  const points = pointsFor(round, score);
  const result: Result = { ...round, ...score, completed, points };
  const level = store.automatic && qualifiesForPromotion(result) ? advanceDifficulty(store.level) : store.level;
  return { ...store, level, draft: undefined, history: [result, ...store.history] };
}

export function trainerFromSlug(slug: string | undefined) {
  return trainerIds.find(id => id + '-trainer' === slug);
}

export function clockText(ms: number, roundUp = false) {
  const seconds = Math.max(0, (roundUp ? Math.ceil : Math.floor)(ms / 1000));
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
}
