import type { Section } from './types.js';

export type Durations = Record<string, number>;
const temporary = new Map<string, Durations>();
const storageKey = (attempt: string) => 'qbank:timing:v1:' + attempt;
export function readDurations(attempt: string): Durations {
  if (temporary.has(attempt)) return temporary.get(attempt)!;
  const valid: Durations = Object.create(null);
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storageKey(attempt)) ?? '{}');
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      for (const [key, value] of Object.entries(stored)) {
        if (Number.isSafeInteger(value) && value >= 0) valid[key] = value;
      }
    }
  } catch { /* A blocked store does not prevent solving the question. */ }
  return valid;
}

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
    if (elapsed <= credited) return;
    const values = readDurations(attempt);
    values[question] = (values[question] ?? 0) + elapsed - credited;
    credited = elapsed;
    try {
      localStorage.setItem(storageKey(attempt), JSON.stringify(values));
      temporary.delete(attempt);
    } catch { temporary.set(attempt, values); }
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
