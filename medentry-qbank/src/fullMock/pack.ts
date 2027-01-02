import { useEffect, useSyncExternalStore } from 'react';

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
type State = 'loading' | 'empty' | 'ready' | 'invalid' | 'temporary' | 'permission' | 'unsaved';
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
  useEffect(() => {
    if (enabled && state === 'empty' && remembered()) void openPack('restore');
  }, []);
  return useSyncExternalStore(subscribe, () => state, () => 'empty' as State);
}
export function connected(s: State) { return s === 'ready' || s === 'temporary' || s === 'unsaved'; }

// Opt-in on a trusted device. Persist a read-only handle, never the file
// contents. A new tab must still have browser permission and pass the hash.
const savedKey = 'ucat.full-1.remember';
type ReadHandle = FileSystemFileHandle & { queryPermission(): Promise<PermissionState> };
type Picker = (options: {multiple: false}) => Promise<ReadHandle[]>;
function remembered() {
  try { return localStorage.getItem(savedKey) === 'yes'; } catch { return false; }
}
function handleStore(action: 'read' | 'save' | 'forget', handle?: ReadHandle) {
  return new Promise<ReadHandle | undefined>((resolve, reject) => {
    const request = indexedDB.open('ucat.full-1.files', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('files');
    request.onerror = request.onblocked = () => reject(new Error('Device storage unavailable'));
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction('files', action === 'read' ? 'readonly' : 'readwrite');
        const files = tx.objectStore('files');
        const op = action === 'read' ? files.get(key) : action === 'save' ? files.put(handle, key) : files.delete(key);
        tx.oncomplete = () => resolve(action === 'read' ? op.result : undefined);
        tx.onabort = () => reject(tx.error);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}
function forget() {
  if (!remembered()) return;
  try { localStorage.removeItem(savedKey); } catch { /* also remove the handle */ }
  void handleStore('forget').catch(() => {});
}
export function disconnect() {
  forget();
  try { sessionStorage.removeItem(key); } catch { /* storage unavailable */ }
  rows = undefined;
  media = {};
  publish('empty');
}
export async function openPack(input: File | string) {
  if (!enabled || connected(state) || state === 'loading') return;
  publish('loading');
  const saveHandle = input === 'remember';
  let handle: ReadHandle | undefined;
  if (input === 'remember' || input === 'restore') {
    try {
      if (input === 'remember') {
        const picker = (window as Window & {showOpenFilePicker?: Picker}).showOpenFilePicker;
        if (!picker) throw Error();
        [handle] = await picker.call(window, {multiple:false});
      } else {
        handle = await handleStore('read');
        if (!handle || await handle.queryPermission() !== 'granted') throw Error();
      }
      input = await handle.getFile();
    } catch (error) {
      publish(error instanceof DOMException && error.name === 'AbortError' ? 'empty' : 'permission');
      return;
    }
  }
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
    if (handle) {
      try {
        if (saveHandle) {
          localStorage.setItem(savedKey, 'pending');
          await handleStore('save', handle);
          localStorage.setItem(savedKey, 'yes');
        }
        publish('ready');
        return;
      } catch {
        void handleStore('forget').catch(() => {});
        publish('unsaved');
        return;
      }
    }
    forget();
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
