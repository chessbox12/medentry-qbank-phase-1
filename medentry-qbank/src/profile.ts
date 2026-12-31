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
  accessible: false, hideRanks: false, reminders: true, zoom: false, extraTime: 1, group: '', goal: '', timezone: 'Local time' };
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
  try {
    const data = JSON.parse(value || '{}');
    return Object.fromEntries(Object.entries(initial).map(([key, fallback]) =>
      [key, typeof data?.[key] === typeof fallback ? data[key] : fallback])) as Profile;
  } catch { return initial; }
}
export function useProfile() {
  return parse(useSyncExternalStore(subscribe, snapshot, () => null));
}
export function saveProfile(changes: Partial<Profile>) {
  localStorage.setItem(profileKey, JSON.stringify({ ...parse(snapshot()), ...changes }));
  window.dispatchEvent(new Event(profileKey));
}
