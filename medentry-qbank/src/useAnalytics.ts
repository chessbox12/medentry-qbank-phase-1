import { useEffect, useState } from 'react';
import { analyticsRows, inPeriod, type AnalyticsRow } from './analytics';
import { api } from './api';
import { readDurations } from './questionTiming';

const initial = { rows: [] as AnalyticsRow[], loading: true, failure: '' };

export function useAnalytics() {
  const [state, setState] = useState(initial);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setState(initial);
      try {
        // A Review save can be newer than the shell's bootstrap summary.
        const { attempts, unreadableAttempts } = await api.bootstrap();
        if (cancelled) return;
        const ids = [...new Set(attempts.filter(item => item.status === 'submitted'
          && item.id && item.submittedAt && inPeriod(item.submittedAt, 0)).map(item => item.id))];
        const local = api.submittedReviews?.();
        let skipped = unreadableAttempts ?? 0;
        const rows: AnalyticsRow[] = [];
        for (let offset = 0; offset < ids.length && !cancelled; offset += 4) {
          const batch = await Promise.allSettled(ids.slice(offset, offset + 4).map(async id => {
            const attempt = local ? local.get(id) : await api.attempt(id);
            if (!attempt) return [];
            if (attempt.id !== id || !attempt.submittedAt || !inPeriod(attempt.submittedAt, 0)) return [];
            return analyticsRows(attempt,readDurations(id));
          }));
          for (const result of batch) {
            if (result.status === 'fulfilled' && result.value.length) rows.push(...result.value);
            else skipped++;
          }
        }
        if (cancelled) return;
        rows.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
        setState({ rows, loading: false, failure: skipped ? 'Some saved results could not be verified and are excluded.' : '' });
      } catch {
        if (!cancelled) setState({ ...initial, loading: false, failure: 'Could not load your results.' });
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [revision]);
  return { ...state, retry: () => refresh(value => value + 1) };
}
