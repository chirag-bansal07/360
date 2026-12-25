// Copies everything from one database of the app to another, empty one, and checks that both hold the same.
//   DATABASE_URL = from (only read)   SG_DATABASE_URL = to (must have no accounts yet)
//   npx tsx scripts/move-db.ts
import { neon } from '@neondatabase/serverless';
import { ensureSchema } from '../lib/pg';

const TABLES = { users: 'id', app_settings: 'key', workspaces: 'user_id', shares: 'token', solar_pics: 'k' }; // rate_limits are only counters of the last hours
const from = process.env.DATABASE_URL || '', to = process.env.SG_DATABASE_URL || '';
const host = (u: string) => new URL(u).hostname.replace('-pooler', '');
const stop = (m: string): never => { console.error(m); process.exit(1); };

async function main() {
  if (!from || !to || host(from) === host(to)) stop('Give two different databases.');
  const a = neon(from), b = neon(to);
  const names = Object.keys(TABLES) as (keyof typeof TABLES)[];
  await ensureSchema(); // makes the tables in the new database
  if (((await b.query('select count(*)::int as n from users')) as any[])[0].n) stop('The new database already has accounts. Nothing was copied.');
  const others = ((await a.query("select tablename as t from pg_tables where schemaname = 'public'")) as any[]).map((r) => r.t).filter((t) => !(t in TABLES) && t !== 'rate_limits');
  if (others.length) console.log('Not copied, unknown to the app:', others.join(', '));

  // one moment of the old database, written to the new one completely or not at all
  const read = (await a.transaction(names.map((t) => a.query(`select to_jsonb(x)::text as r from ${t} x`)), { readOnly: true, isolationLevel: 'RepeatableRead' })) as any[][];
  await b.transaction(names.map((t, i) => b.query(`insert into ${t} select * from jsonb_populate_recordset(null::${t}, $1::jsonb)`, [`[${read[i].map((r) => r.r).join(',')}]`])));

  const sum = (q: typeof a) => Promise.all(names.map(async (t) => ((await q.query(`select count(*)::int as n, coalesce(md5(string_agg(to_jsonb(x)::text, '|' order by ${TABLES[t]})), '') as sum from ${t} x`)) as any[])[0]));
  const [old, now] = await Promise.all([sum(a), sum(b)]);
  names.forEach((t, i) => console.log(t.padEnd(13), String(old[i].n).padStart(4), 'rows', old[i].n === now[i].n && old[i].sum === now[i].sum ? 'identical' : `DIFFERENT (${now[i].n} in the new one)`));
  if (names.some((_, i) => old[i].sum !== now[i].sum)) stop('The two databases are not the same. If someone saved something during the copy, that is the reason. Do not switch over.');
  console.log('Everything was copied.');
}
main().catch((e) => stop(e?.message || String(e)));
