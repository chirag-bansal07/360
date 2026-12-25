// Server-side storage.
//  - On this computer: one JSON file in /data, no login.
//  - Hosted on Vercel: one workspace per signed-in user in the Postgres database.
import fs from 'fs';
import path from 'path';
import type { Db, Design, Project } from './types';
import { DEFAULT_SETTINGS } from './catalog';
import { HOSTED } from './session';
import { requireUserId } from './auth';
import { ensureSchema, getAppSetting, setAppSetting, sql, swapAppSetting } from './pg';
import { canSeal, isSealed, seal, unseal } from './seal';
import { InputError } from './validate';

// SUNCRAFT_DATA points a test or demo run at its own folder, so it never touches the real projects
export const DATA_DIR = process.env.SUNCRAFT_DATA || path.join(process.cwd(), 'data');
const DIR = DATA_DIR;
const FILE = path.join(DIR, 'db.json');
const empty = (): Db => ({ nextNumber: 1001, projects: [], settings: DEFAULT_SETTINGS });

function normalise(db: Db): Db {
  db.projects = db.projects || [];
  db.nextNumber = db.nextNumber || 1001;
  db.settings = {
    ...DEFAULT_SETTINGS, ...db.settings,
    company: { ...DEFAULT_SETTINGS.company, ...db.settings?.company },
    losses: { ...DEFAULT_SETTINGS.losses, ...db.settings?.losses },
  };
  if (db.settings.company.name === 'Sunmount360') db.settings.company.name = DEFAULT_SETTINGS.company.name; // the app's earlier name, saved as the default company name
  for (const pr of db.projects) for (const d of pr.designs) { d.sheds = d.sheds || []; d.keepouts = d.keepouts || []; }
  return db;
}

export async function readDb(): Promise<Db> {
  if (HOSTED) {
    const userId = await requireUserId();
    await ensureSchema();
    const rows = (await sql()`select data from workspaces where user_id = ${userId}`) as any[];
    return rows.length ? normalise(rows[0].data as Db) : empty();
  }
  const text = readFile(FILE);
  return text === null ? empty() : normalise(text as Db);
}
// A file that is not there yet is an empty start. One that is there but cannot be read is never treated as empty:
// the next save would replace every project with nothing.
export function readFile(file: string): unknown | null {
  let text: string;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e: any) { if (e?.code === 'ENOENT') return null; throw new InputError(`The data file ${file} cannot be opened. Close other programs that use it and try again.`); }
  try { return JSON.parse(text); } catch { throw new InputError(`The data file ${file} is damaged, so nothing is changed. The save before it is in ${path.basename(file)}.bak: put that one in its place.`); }
}
export function writeFile(file: string, text: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, text);
  if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak');
  fs.renameSync(tmp, file);
}

// A named user's workspace, for shared links (the visitor is not signed in).
export async function readDbOf(userId: string): Promise<Db> {
  if (!HOSTED) return readDb();
  await ensureSchema();
  const rows = (await sql()`select data from workspaces where user_id = ${userId}`) as any[];
  return rows.length ? normalise(rows[0].data as Db) : empty();
}

export async function writeDb(db: Db): Promise<void> {
  if (HOSTED) {
    const userId = await requireUserId();
    await ensureSchema();
    const data = JSON.stringify({ ...db, settings: { ...db.settings, googleMapsKey: '' } }); // the key is app-wide, never kept per company
    await sql()`insert into workspaces (user_id, data) values (${userId}, ${data}::jsonb)
      on conflict (user_id) do update set data = excluded.data, updated_at = now()`;
    return;
  }
  writeFile(FILE, JSON.stringify(db));
}

// Reads the data, changes it and writes it back as one step. Two requests at the same time (two windows, or a calculation
// that ends while a layout is being saved) can never undo each other's change: when the data was changed in between, "change"
// runs again on the newer data. So "change" must only touch the data it is given. An error answer writes nothing.
let line: Promise<unknown> = Promise.resolve();
export async function updateDb(change: (db: Db) => Response | Promise<Response>): Promise<Response> {
  if (!HOSTED) {
    const run = line.then(async () => { const db = await readDb(), res = await change(db); if (res.ok) await writeDb(db); return res; });
    line = run.catch(() => {});
    return run;
  }
  const userId = await requireUserId();
  await ensureSchema();
  for (let i = 0; i < 6; i++) {
    const rows = (await sql()`select data, updated_at::text as at from workspaces where user_id = ${userId}`) as any[];
    const db = rows.length ? normalise(rows[0].data as Db) : empty();
    const res = await change(db);
    if (!res.ok) return res;
    const data = JSON.stringify({ ...db, settings: { ...db.settings, googleMapsKey: '' } });
    const done = (rows.length
      ? await sql()`update workspaces set data = ${data}::jsonb, updated_at = clock_timestamp() where user_id = ${userId} and updated_at::text = ${rows[0].at} returning user_id`
      : await sql()`insert into workspaces (user_id, data) values (${userId}, ${data}::jsonb) on conflict (user_id) do nothing returning user_id`) as any[];
    if (done.length) return res;
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 120 * (i + 1)));
  }
  return fail('Other changes are being saved right now. Try again in a moment.', 503);
}

// Google Maps key for sharper imagery. Hosted: one key for the whole app, set by the admin and locked before it is stored.
// Local: in the settings file.
const GKEY = 'googleMapsKey';
async function hostedKey(): Promise<string> {
  const kept = await getAppSetting(GKEY);
  if (!kept) return '';
  if (isSealed(kept)) {
    const key = unseal(GKEY, kept);
    if (key === null) console.error('The saved Google key cannot be opened with this DATA_KEY. Save the key again in Settings.');
    return key || '';
  }
  if (canSeal()) await swapAppSetting(GKEY, kept, seal(GKEY, kept)); // saved before keys were locked: locked now
  return kept;
}
export async function getGoogleKey(): Promise<string> {
  if (HOSTED) { await requireUserId(); return hostedKey(); }
  return (await readDb()).settings.googleMapsKey || '';
}
// The same key without a sign-in check, for shared links. It is used on the server only and never sent to a page.
export async function getGoogleKeyOpen(): Promise<string> {
  if (HOSTED) return hostedKey();
  return (await readDb()).settings.googleMapsKey || '';
}
export async function setGoogleKey(value: string): Promise<void> {
  if (HOSTED) { await setAppSetting(GKEY, value && seal(GKEY, value)); return; }
  await updateDb((db) => { db.settings.googleMapsKey = value; return json({}); });
}

export function findDesign(db: Db, designId: string): { project: Project; design: Design; index: number } | null {
  for (const project of db.projects) {
    const index = project.designs.findIndex((d) => d.id === designId);
    if (index >= 0) return { project, design: project.designs[index], index };
  }
  return null;
}

// Whether a place is the site of one of these projects.
export const hasSite = (db: Db, lat: number, lng: number) =>
  isFinite(lat) && isFinite(lng) && db.projects.some((p) => !p.noMap && p.lat.toFixed(5) === lat.toFixed(5) && p.lng.toFixed(5) === lng.toFixed(5));

// Pictures are not sent inside the data. A screen gets a short address instead and the browser keeps the picture:
// the address changes whenever the picture does.
export const thumbUrl = (d: { id: string; thumb?: string; updatedAt?: string }) =>
  (d.thumb ? `/api/designs/${d.id}/thumb?v=${Date.parse(d.updatedAt || '') || 0}` : '');
const LOGO = '/api/logo?v=';
export const isLogoUrl = (v: string) => v.startsWith(LOGO);
function stamp(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + text.length.toString(36);
}
// Settings as the signed-in screens receive them: no key, and the logo as an address.
export function settingsOut<T extends { company: { name: string; logo: string }; setupDone?: boolean }>(s: T): T {
  const logo = s.company.logo || '';
  const needsSetup = !s.setupDone && !logo && s.company.name === DEFAULT_SETTINGS.company.name;
  return { ...s, googleMapsKey: '', needsSetup, company: { ...s.company, logo: logo.startsWith('data:') ? LOGO + stamp(logo) : logo } };
}
// A picture kept as a data address, sent as the picture itself.
export function pictureResponse(dataUrl: string | undefined): Response {
  const m = /^data:(image\/(?:png|jpeg|webp|gif|svg\+xml));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) return new Response('no picture', { status: 404 });
  return new Response(new Uint8Array(Buffer.from(m[2], 'base64')), {
    headers: {
      'Content-Type': m[1], 'Cache-Control': 'private, max-age=31536000, immutable',
      // an uploaded SVG is only ever a picture: opened on its own it may not run scripts
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'X-Content-Type-Options': 'nosniff',
    },
  });
}

export const json = (data: any, status = 200) => Response.json(data, { status });
export const fail = (message: string, status = 400) => Response.json({ error: message }, { status });
