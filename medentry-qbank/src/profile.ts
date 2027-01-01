import { useSyncExternalStore } from 'react';
export const profileKey = 'ucat.profile.local.v1';
const pausedKey='ucat.tab.paused';
let paused=false;
try { paused=sessionStorage.getItem(pausedKey)==='yes'; } catch { /* tab memory only */ }
export function pauseStudy(pause:boolean) {
  paused=pause;
  try {
    if (pause) sessionStorage.setItem(pausedKey,'yes');
    else sessionStorage.removeItem(pausedKey);
  } catch { /* storage blocked, still works until the next page load */ }
}
export function studyPaused(){ return paused; }
const initial = { name: '', level: 'Intermediate', preference: 'Mixed', year: 'Unsure', notifications: true,
  accessible: false, hideRanks: false, reminders: true, zoom: false, extraTime: 1, group: '', goal: '', timezone: 'Local time',
  examDate: '', rural: 'Unsure', hideCountdown: false };
export type Profile = typeof initial;
function snapshot() {
  try { return localStorage.getItem(profileKey); } catch { return null; }
}
function subscribe(listener: () => void) {
  window.addEventListener('storage', listener);
  window.addEventListener(profileKey, listener);
  return () => {
    window.removeEventListener('storage', listener);
    window.removeEventListener(profileKey, listener);
  };
}
function parse(value: string | null): Profile {
  if (value === null) return { ...initial };
  const data = JSON.parse(value);
  if (!data || typeof data !== 'object' || Array.isArray(data)
    || Object.entries(initial).some(([key, fallback]) => Object.hasOwn(data, key)
      && (typeof data[key] !== typeof fallback || (typeof fallback === 'number' && !Number.isFinite(data[key]))))) {
    throw new Error('Unreadable saved profile');
  }
  // Older profiles may omit a preference. Retain fields from newer versions.
  return { ...initial, ...data };
}
export function useProfile() {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null);
  try { return parse(raw); } catch { return { ...initial }; }
}
export class ProfileConflict extends Error {
  constructor() { super('Your profile changed in another tab. Changes could not be saved.'); }
}
export function saveProfile(changes: Partial<Profile>, expected: Partial<Profile> = {}) {
  // A failed read cannot authorise a write based on display defaults.
  const raw = localStorage.getItem(profileKey);
  const current = parse(raw);
  for (const key of Object.keys(changes) as (keyof Profile)[]) {
    if (Object.hasOwn(expected, key) && current[key] !== expected[key] && current[key] !== changes[key]) {
      throw new ProfileConflict();
    }
  }
  // A peer can set a date while this tab still shows an empty field, or
  // change the year while this tab is picking a date. Validate them together.
  const merged = { ...current, ...changes };
  if (('year' in changes || 'examDate' in changes) && merged.examDate
    && !merged.examDate.startsWith(merged.year + '-')) throw new ProfileConflict();
  const next = JSON.stringify(merged);
  if (localStorage.getItem(profileKey) !== raw) throw new ProfileConflict();
  localStorage.setItem(profileKey, next);
  window.dispatchEvent(new Event(profileKey));
}

export function countdown(date: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date))
    || new Date(date).toISOString().slice(0, 10) !== date) return '';
  const days = (Date.parse(date) - Date.parse(today)) / 86400000;
  if (!Number.isInteger(days) || days < 0) return '';
  return days === 0 ? 'Your UCAT is today' : days + (days === 1 ? ' day' : ' days') + ' until your UCAT';
}
