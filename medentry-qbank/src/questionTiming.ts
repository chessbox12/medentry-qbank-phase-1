import type { Section } from './types.js';

export type Durations = Record<string, number>;
// Store unsaved intervals only. A failed read must never turn an existing
// visit history into an empty object on the next successful write.
const temporary = new Map<string, Durations>();
const storageKey = (attempt: string) => 'qbank:timing:v1:' + attempt;
function snapshot(attempt: string) {
  const valid: Durations = Object.create(null);
  let writable = false;
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey(attempt)) ?? '{}');
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      writable = true;
      for (const [key, value] of Object.entries(stored)) {
        if (Number.isSafeInteger(value) && value >= 0) valid[key] = value;
        else writable = false;
      }
    }
  } catch { /* A blocked store does not prevent solving the question. */ }
  for (const [key, delta] of Object.entries(temporary.get(attempt) ?? {})) {
    const sum = (valid[key] ?? 0) + delta;
    if (Number.isSafeInteger(sum)) valid[key] = sum;
    else writable = false;
  }
  return { values: valid, writable };
}

export function readDurations(attempt: string): Durations { return snapshot(attempt).values; }

export function timingIsTemporary(id: string) { return temporary.has(id); }

export function clearDurations(id: string) {
  temporary.delete(id);
  try { localStorage.removeItem(storageKey(id)); } catch { /* storage may be disabled */ }
}

// One clock per visible visit. The deadline is an epoch time, while elapsed
// duration is monotonic. A revisit adds its own interval exactly once.
export function visitTimer(attempt: string, question: string, deadline: number | null, now = () => performance.now(), wall = Date.now()) {
  const start = now();
  const limit = deadline === null ? Infinity : Math.max(0, deadline - wall);
  let credited = 0;
  return () => {
    const elapsed = Math.floor(Math.max(0, Math.min(now() - start, limit)));
    if (elapsed > credited) {
      const pending: Durations = temporary.get(attempt) ?? Object.create(null);
      pending[question] = (pending[question] ?? 0) + (elapsed - credited);
      temporary.set(attempt, pending);
      credited = elapsed;
    }
    if (!temporary.has(attempt)) return;
    const { values, writable } = snapshot(attempt);
    if (!writable) return;
    try {
      localStorage.setItem(storageKey(attempt), JSON.stringify(values));
      temporary.delete(attempt);
    } catch { /* Retain the pending intervals for a later checkpoint. */ }
  };
}

export function displayDuration(ms?: number) {
  if (ms === undefined) return '—';
  const tenths = Math.round(ms / 100);
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10;
}

// Pacing thresholds use the same section rates as Practice setup.
export const pace: Record<Section, number> = { VR: 1320 / 44, DM: 2220 / 35, QR: 1560 / 36, SJT: 791 / 35 };
export const overPace = (section: Section, ms: number | undefined) => ms !== undefined && ms > pace[section] * 1000;
