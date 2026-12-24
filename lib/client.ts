// Small helpers shared by the screens.

// Names one opening of the editor or the 3D view. A save says which one it came from, so a change made in another is noticed.
export const newWindowId = () => Math.random().toString(36).slice(2, 12);
const writing = new Set<Promise<unknown>>(); // layouts being saved right now
let writes = 0; // goes up when a save starts and again when it ends
export function api<T = any>(url: string, method = 'GET', body?: any): Promise<T> {
  if (method === 'GET') return ask<T>(url, method, body);
  writes++;
  const p = ask<T>(url, method, body).finally(() => { writes++; writing.delete(p); });
  if (method === 'PUT') writing.add(p);
  return p;
}
async function ask<T>(url: string, method: string, body?: any): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Cannot reach SunCraft3D. Check your internet connection.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && typeof window !== 'undefined') { forgetAll(); window.location.href = '/login'; throw new Error('Please sign in again.'); }
  if (data?.mustChange && typeof window !== 'undefined' && window.location.pathname !== '/') window.location.href = '/'; // the dashboard asks for the new password
  if (!res.ok) throw Object.assign(new Error(data?.error || (res.status === 413 ? 'This is too large to save.' : `Something went wrong (${res.status}).`)), { status: res.status });
  if (method !== 'GET') { flying.clear(); gotAt.clear(); } // something changed: what was loaded before may be out of date
  return data as T;
}

// The last answer to each GET is kept: in memory for this visit, and (lists and summaries) in the browser's storage
// for the next visit. A screen shows the kept answer straight away and then loads the fresh one behind it.
const kept = new Map<string, any>();
const gotAt = new Map<string, number>();
const flying = new Map<string, Promise<any>>();
const STORE = 'sc:kept:';
const storable = (url: string) => !url.startsWith('/api/designs/'); // a design is never shown from an old copy
// In memory only: safe to use while a page is first drawn.
export const peek = <T = any>(url: string): T | null => (kept.has(url) ? (kept.get(url) as T) : null);
// Memory, then the browser's storage. Call it after the page is on screen (in an effect), not while it is first drawn.
export function stored<T = any>(url: string): T | null {
  if (kept.has(url)) return kept.get(url) as T;
  try {
    const raw = storable(url) ? window.localStorage.getItem(STORE + url) : null;
    if (raw) { const v = JSON.parse(raw); kept.set(url, v); return v as T; }
  } catch { /* storage switched off: nothing kept */ }
  return null;
}
// Loads an address. Asking again while the answer is still on its way gives the same answer, not a second request.
export function apiKeep<T = any>(url: string): Promise<T> {
  const now = flying.get(url);
  if (now) return now as Promise<T>;
  let began = writes;
  // leaving the editor saves in the background: the next screen waits for that save (a few seconds at most), or it would show the layout from before it
  const first = writing.size && url.startsWith('/api/designs/') ? Promise.race([Promise.allSettled([...writing]), new Promise((r) => setTimeout(r, 8000))]) : null;
  const p = (first ? first.then(() => { began = writes; return api<T>(url); }) : api<T>(url)).then((r) => {
    kept.set(url, r); if (began === writes) gotAt.set(url, Date.now());
    try { if (storable(url)) { const s = JSON.stringify(r); if (s.length < 300000) window.localStorage.setItem(STORE + url, s); } } catch { /* storage full or off */ }
    return r;
  }).finally(() => { if (flying.get(url) === p) flying.delete(url); });
  flying.set(url, p);
  return p;
}
// The answer loaded in the last few seconds (for example while the pointer was over the link), or a new one.
export function apiRecent<T = any>(url: string, ms = 15000): Promise<T> {
  const at = gotAt.get(url);
  return at && Date.now() - at < ms && kept.has(url) ? Promise.resolve(kept.get(url) as T) : apiKeep<T>(url);
}
// Starts loading an address before it is needed.
export const preload = (url: string) => { if (!flying.has(url) && !(Date.now() - (gotAt.get(url) || 0) < 15000)) apiKeep(url).catch(() => {}); };
export const forget = (prefix = '') => { for (const k of [...kept.keys()]) if (k.startsWith(prefix)) { kept.delete(k); gotAt.delete(k); } };
// Signing out, or a session that ended: nothing of this login stays in the browser.
export function forgetAll() {
  kept.clear(); gotAt.clear(); flying.clear();
  try { for (const k of Object.keys(window.localStorage)) if (k.startsWith('sc:')) window.localStorage.removeItem(k); } catch { /* storage off */ }
}

export const fmt = (n: number, d = 2) => (isFinite(n) ? n.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '-');
export const fmt0 = (n: number) => fmt(n, 0);
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
export const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} | ${d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
};
export const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
