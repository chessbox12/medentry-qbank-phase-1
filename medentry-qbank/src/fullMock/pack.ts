import { useSyncExternalStore } from 'react';

// Only a complete, audited data file can enter the player. Verify the exact
// bytes before parsing, including on reload. No URL, upload or API fallback.
const fingerprint = '1cf754fb3d246529bc1f56951e953ed3cbb8a9bf2894294f07fa2884cc62bbc9';
const key = 'ucat.full-1.tab';
export const enabled = import.meta.env.VITE_STATIC_DEMO === 'true'
  && import.meta.env.VITE_OFFLINE_PREVIEW !== 'true';
export let rows: unknown[] | undefined;
export let media: Record<string, string>;
export let version: string;
export let oneHit: number;
export let policy: string;
type State = 'loading' | 'empty' | 'ready' | 'invalid' | 'temporary';
let state: State = 'empty';
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
function publish(next: State) {
  state = next;
  listeners.forEach(fn => fn());
}
export function usePack() {
  return useSyncExternalStore(subscribe, () => state, () => 'empty' as State);
}
export function connected(s: State) { return s === 'ready' || s === 'temporary'; }
export function disconnect() {
  try { sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
  rows = undefined;
  media = {};
  publish('empty');
}
export async function openPack(input: File | string) {
  if (!enabled || connected(state) || state === 'loading') return;
  publish('loading');
  try {
    if (typeof input !== 'string' && input.size > 2_000_000) throw Error();
    const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : await input.arrayBuffer();
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('');
    if (hex !== fingerprint) throw Error();
    const json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const data = JSON.parse(json);
    if (data.rows.length !== 184 || data.oneHit !== 0.5) throw Error();
    ({rows, media, version, oneHit, policy} = data);
    try { sessionStorage.setItem(key, json); }
    catch { publish('temporary'); return; }
    publish('ready');
  } catch {
    try { sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
    publish('invalid');
  }
}
if (enabled && typeof window !== 'undefined') {
  try {
    const cached = sessionStorage.getItem(key);
    if (cached) void openPack(cached);
  } catch { /* The user can still open the file in memory. */ }
}
