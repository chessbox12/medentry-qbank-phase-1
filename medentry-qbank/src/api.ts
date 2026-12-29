import type { Attempt, Bootstrap, ResponseValue, Section } from './types';
import { demoApi } from './demoApi';

type SaveInput = {
  response?: { questionId: string; value: ResponseValue };
  toggleFlag?: string;
  currentIndex?: number;
  elapsedSeconds?: number;
  reviewMeta?: { questionId: string; note?: string; bookmarked?: boolean; mistakeReason?: string; reviewed?: boolean };
  mutationInitiatedAt?: number;
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(body.error || response.statusText);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

const serverApi = {
  bootstrap: () => request<Bootstrap>('/api/bootstrap'),
  attempt: (id: string) => request<Attempt>(`/api/attempts/${id}`),
  start: (data: { activityType: 'practice' | 'subtest' | 'full'; section?: Section; categories?: string[]; questionCount?: number; mode?: 'timed' | 'untimed'; definitionId?: string; retryQuestionIds?: string[] }) =>
    request<Attempt>('/api/attempts', { method: 'POST', body: JSON.stringify(data) }),
  save: (id: string, data: SaveInput) => request<Attempt>(`/api/attempts/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      ...data,
      mutationInitiatedAt: data.mutationInitiatedAt ?? Date.now(),
    }),
  }),
  submit: (id: string) => request<Attempt>(`/api/attempts/${id}/submit`, { method: 'POST' }),
  switchToUntimed: (id: string) => request<Attempt>(`/api/attempts/${id}/switch-to-untimed`, { method: 'POST' }),
  endSection: (id: string) => request<Attempt>(`/api/attempts/${id}/section/submit`, { method: 'POST' }),
  beginSection: (id: string) => request<Attempt>(`/api/attempts/${id}/section/begin`, { method: 'POST' }),
  retry: (id: string) => request<Attempt>(`/api/attempts/${id}/retry`, { method: 'POST' }),
  remove: (id: string) => request<void>(`/api/attempts/${id}`, { method: 'DELETE' }),
};

export const api = import.meta.env.VITE_STATIC_DEMO === 'true' ? demoApi : serverApi;
