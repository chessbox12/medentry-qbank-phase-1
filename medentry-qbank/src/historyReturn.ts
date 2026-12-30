import type { Location } from 'react-router-dom';
import type { ActivityType } from './types';

type Selection = {
  tab: ActivityType;
  tools: boolean;
  view: 'attempts' | 'questions';
  reviewStatus: 'all' | 'reviewed' | 'not-reviewed';
  from: string;
  to: string;
  attemptId: string;
  index?: number;
  top: number;
};

// Only a router entry key travels with Review. Keep filters and the original
// row in memory, separate from the submitted paper and its saved position.
const visits = new Map<string, Selection & { url: string }>();

export function rememberHistory(location: Location, selection: Selection) {
  visits.delete(location.key);
  visits.set(location.key, { ...selection, url: location.pathname + location.search });
  if (visits.size > 32) visits.delete(visits.keys().next().value!);
}

export function historySelection(location: Location) {
  const entry = visits.get(location.key) ?? visits.get(location.state?.historyKey);
  return entry?.url === location.pathname + location.search ? entry : undefined;
}

export function historyDestination(state: Location['state'], attempt: { id: string; activityType: ActivityType }) {
  const entry = visits.get(state?.historyKey);
  return entry?.attemptId === attempt.id && entry.tab === attempt.activityType ? entry.url : undefined;
}
