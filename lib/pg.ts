// Hosted storage: Neon Postgres. Used only when the app runs on Vercel.
import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

let client: NeonQueryFunction<false, false> | null = null;
let ready: Promise<void> | null = null;

export function sql() {
  if (!client) {
    // SG_DATABASE_URL is the database in Singapore. DATABASE_URL is the older one in the USA: only the live site may still
    // use it, until it has moved too. A preview without its own database stops here, so it can never touch the live data.
    const url = process.env.SG_DATABASE_URL || (process.env.VERCEL_ENV === 'preview' ? '' : process.env.DATABASE_URL);
    if (!url) throw new Error('SG_DATABASE_URL is not set');
    client = neon(url);
  }
  return client;
}

// Creates the tables on first use.
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      const q = sql();
      await q.transaction([
      q`create table if not exists users (
        id text primary key, email text not null unique, name text not null default '', pass text not null,
        failed int not null default 0, locked_until timestamptz, created_at timestamptz not null default now())`,
      q`alter table users add column if not exists sv int not null default 0`, // session version: raised on sign-out
      // role: 'admin' runs the app (Google key), 'company' is a customer. Accounts are made with scripts/account.mjs, always as 'company'; the admin is set directly in the database.
      q`alter table users add column if not exists role text not null default 'company'`,
      // solar: this login may use the Google Solar API aerial picture. Off for everyone unless switched on for that login in the database.
      q`alter table users add column if not exists solar boolean not null default false`,
      // must_change: the password was set by the owner of the app; the user has to choose their own before anything else opens
      q`alter table users add column if not exists must_change boolean not null default false`,
      q`create unique index if not exists users_one_admin on users ((true)) where role = 'admin'`, // never more than one admin
      q`create table if not exists app_settings (key text primary key, value text not null)`,
      q`create table if not exists workspaces (
        user_id text primary key references users(id) on delete cascade, data jsonb not null, updated_at timestamptz not null default now())`,
      // share links: kind 'view' = live 3D link to a design, 'report' = a saved report with its own copy of the data
      q`create table if not exists shares (
        token text primary key, user_id text not null references users(id) on delete cascade, kind text not null,
        project_id text not null, design_id text not null, meta jsonb, data jsonb, created_at timestamptz not null default now())`,
      q`create index if not exists shares_owner on shares (user_id, project_id)`,
      // Google Solar API pictures, kept per site so each one is paid for once
      q`create table if not exists solar_pics (k text primary key, meta jsonb not null, jpeg text, created_at timestamptz not null default now())`,
      q`create table if not exists rate_limits (key text primary key, n int not null, reset_at timestamptz not null)`,
      ]);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

// Counts one attempt for a key (or `take` of them at once). Returns false once more than `max` were made inside the time window.
export async function allow(key: string, max: number, windowSeconds: number, take = 1): Promise<boolean> {
  await ensureSchema();
  if (Math.random() < 0.005) await sql()`delete from rate_limits where reset_at < now() - interval '1 day'`; // old counters are cleared now and then
  const rows = (await sql()`
    insert into rate_limits (key, n, reset_at) values (${key}, ${take}, now() + make_interval(secs => ${windowSeconds}))
    on conflict (key) do update set
      n = case when rate_limits.reset_at < now() then ${take} else rate_limits.n + ${take} end,
      reset_at = case when rate_limits.reset_at < now() then now() + make_interval(secs => ${windowSeconds}) else rate_limits.reset_at end
    returning n`) as any[];
  return rows[0].n <= max;
}

export async function forgetLimit(key: string): Promise<void> { await sql()`delete from rate_limits where key = ${key}`; }

// The same for things that come by the hundred, such as map tiles. Fifty at a time are taken from the counter in the
// database and handed out from memory, so a screen full of tiles costs a handful of queries and not one for every tile.
const LOT = 50;
type Lot = { left: number; until: number; full?: boolean; ask?: Promise<boolean> };
const lots = new Map<string, Lot>();
export async function allowMany(key: string, max: number, windowSeconds: number): Promise<boolean> {
  for (;;) {
    let lot = lots.get(key);
    if (lot && lot.left > 0 && lot.until > Date.now()) { lot.left--; return true; }
    if (lot?.full && lot.until > Date.now()) return false;
    if (!lot?.ask) {
      if (lots.size > 5000) lots.clear();
      const mine: Lot = { left: 0, until: 0 };
      mine.ask = allow(key, max, windowSeconds, LOT).then((ok) => { mine.left = ok ? LOT : 0; mine.full = !ok; mine.until = Date.now() + (ok ? 600000 : 60000); return ok; }).finally(() => { mine.ask = undefined; });
      lots.set(key, mine); lot = mine;
    }
    if (!(await lot.ask)) return false;
  }
}

// App-wide values set by the admin (for example the Google Maps key). Remembered for 30 seconds.
const appCache = new Map<string, { value: string; at: number }>();
export async function getAppSetting(key: string): Promise<string> {
  const hit = appCache.get(key);
  if (hit && Date.now() - hit.at < 30000) return hit.value;
  await ensureSchema();
  const rows = (await sql()`select value from app_settings where key = ${key}`) as any[];
  const value = rows.length ? String(rows[0].value) : '';
  appCache.set(key, { value, at: Date.now() });
  return value;
}
export async function setAppSetting(key: string, value: string): Promise<void> {
  await ensureSchema();
  if (value) await sql()`insert into app_settings (key, value) values (${key}, ${value}) on conflict (key) do update set value = excluded.value`;
  else await sql()`delete from app_settings where key = ${key}`;
  appCache.delete(key);
}

// Puts a new value in place of exactly this old one. Does nothing when it was changed in between.
export async function swapAppSetting(key: string, old: string, value: string): Promise<void> {
  await sql()`update app_settings set value = ${value} where key = ${key} and value = ${old}`;
  appCache.delete(key);
}

// Session version of a user. It is remembered for five seconds, so the several checks made while one screen loads
// (data, map tiles, pictures) cost one query. "fresh" always asks the database.
const seen = new Map<string, { sv: number | null; must: boolean; at: number }>();
const asking = new Map<string, Promise<number | null>>();
export async function sessionVersion(userId: string, fresh = false): Promise<number | null> {
  const hit = seen.get(userId);
  if (!fresh && hit && Date.now() - hit.at < 5000) return hit.sv;
  let p = asking.get(userId);
  if (!p) {
    p = (async () => {
      await ensureSchema();
      const rows = (await sql()`select sv, must_change from users where id = ${userId}`) as any[];
      const sv = rows.length ? (rows[0].sv as number) : null;
      if (seen.size > 5000) seen.clear();
      seen.set(userId, { sv, must: rows[0]?.must_change === true, at: Date.now() });
      return sv;
    })().finally(() => asking.delete(userId));
    asking.set(userId, p);
  }
  return p;
}
// Whether this user still has the password they were given. Read together with the session version, so it costs no extra query.
export async function mustChange(userId: string): Promise<boolean> {
  if (!seen.has(userId)) await sessionVersion(userId, true);
  return seen.get(userId)?.must === true;
}
export const forgetSession = (userId: string) => { seen.delete(userId); };
