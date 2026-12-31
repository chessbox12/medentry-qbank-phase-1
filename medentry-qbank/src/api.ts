import type { Attempt, Bootstrap, Section } from './types';
import { demoApi, type SaveInput } from './demoApi';
import { MockSectionConflict } from '../server/mock-section';
import { AttemptCompleted, AttemptMissing } from '../server/history';
import { clearDurations } from './questionTiming';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }));
    if (response.status === 404 && body.code === 'ATTEMPT_MISSING') throw new AttemptMissing();
    if (response.status === 409 && body.code === 'MOCK_SECTION_CHANGED') throw new MockSectionConflict();
    if (response.status === 409 && body.code === 'ATTEMPT_COMPLETED') throw new AttemptCompleted();
    throw new Error(body.error || response.statusText);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

const serverApi = {
  submittedReviews: undefined,
  bootstrap: () => request<Bootstrap>('/api/bootstrap'),
  attempt: (id: string, signal?: AbortSignal) => request<Attempt>(`/api/attempts/${id}`, { signal }),
  start: (data: { activityType: 'practice' | 'subtest' | 'full'; section?: Section; categories?: string[]; questionCount?: number; mode?: 'timed' | 'untimed'; definitionId?: string; retryQuestionIds?: string[]; challenge?: import('./adaptivePractice').Challenge; extraTime?: number; expectedBankVersion?: string }) =>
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
  endSection: (id: string, expectedSectionIndex?: number) => request<Attempt>(`/api/attempts/${id}/section/submit`, {
    method: 'POST', body: JSON.stringify({ expectedSectionIndex }),
  }),
  beginSection: (id: string, expectedSectionIndex?: number) => request<Attempt>(`/api/attempts/${id}/section/begin`, {
    method: 'POST', body: JSON.stringify({ expectedSectionIndex }),
  }),
  retry: (id: string, section?: Section) => request<Attempt>(`/api/attempts/${id}/retry`, {
    method: 'POST', body: section === undefined ? undefined : JSON.stringify({ section }),
  }),
  remove: (id: string) => request<void>(`/api/attempts/${id}`, { method: 'DELETE' }),
};

const backend = import.meta.env.VITE_STATIC_DEMO === 'true' ? demoApi : serverApi;
export const api = {
  ...backend,
  async remove(id: string) {
    await backend.remove(id);
    clearDurations(id);
  },
};
