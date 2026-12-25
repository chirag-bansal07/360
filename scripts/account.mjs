// Makes accounts and resets passwords of the hosted app. Run it in the project folder; it uses the database of the live site: SG_DATABASE_URL, or DATABASE_URL while that one is not set (from .env.local).
//   node scripts/account.mjs list
//   node scripts/account.mjs create <email or login ID> "<company name>"
//   node scripts/account.mjs reset  <email or login ID>
// The first password is random, or taken from FIRST_PASSWORD. The user has to replace it at the first sign-in.
import { randomBytes, randomInt, scryptSync } from 'crypto';
import fs from 'fs';
import { neon } from '@neondatabase/serverless';

if (!process.env.SG_DATABASE_URL && !process.env.DATABASE_URL && fs.existsSync('.env.local')) process.loadEnvFile('.env.local');
const url = process.env.SG_DATABASE_URL || process.env.DATABASE_URL;
if (!url) { console.error('SG_DATABASE_URL is not set.'); process.exit(1); }
const sql = neon(url);
const [cmd, who = '', name = ''] = process.argv.slice(2);
const login = who.trim().toLowerCase();
const id = () => randomBytes(12).toString('hex');
const hash = (pw) => { const salt = randomBytes(16); return `s1$${salt.toString('base64url')}$${scryptSync(pw, salt, 64).toString('base64url')}`; }; // the "s1" form of lib/auth.ts: every version of the app can read it, and it is replaced by the stronger one when the user signs in
const letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
const given = process.env.FIRST_PASSWORD || '';
const first = given || Array.from({ length: 12 }, () => letters[randomInt(letters.length)]).join('');
const stop = (m) => { console.error(m); process.exit(1); };

if (cmd === 'list') {
  console.table(await sql`select u.email as login, u.name, u.role, u.created_at::date::text as made, (select count(*)::int from jsonb_array_elements(coalesce(w.data->'projects', '[]'::jsonb))) as projects from users u left join workspaces w on w.user_id = u.id order by u.created_at`);
} else if (cmd === 'create' || cmd === 'reset') {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login) && !/^[a-z0-9][a-z0-9._-]{2,59}$/.test(login)) stop('Give an email address, or a login ID of small letters and numbers.');
  await sql`alter table users add column if not exists must_change boolean not null default false`; // as in lib/pg.ts
  if (cmd === 'create') {
    if (!name.trim()) stop('Give the company name as well.');
    const made = await sql`insert into users (id, email, name, pass, role, must_change) values (${'u' + id()}, ${login}, ${name.trim().slice(0, 80)}, ${hash(first)}, 'company', true) on conflict (email) do nothing returning id`;
    if (!made.length) stop(`"${login}" already exists. Nothing was changed.`);
  } else {
    const done = await sql`update users set pass = ${hash(first)}, must_change = true, sv = sv + 1, failed = 0, locked_until = null where email = ${login} returning id`;
    await sql`delete from rate_limits where key = ${'login:' + login} or starts_with(key, ${'login:' + login + ':'})`.catch(() => {}); // a pause after wrong passwords ends too
    if (!done.length) stop(`There is no account "${login}". Nothing was changed.`);
  }
  console.log(`${cmd === 'create' ? 'Account made' : 'Password reset'}: ${login}\nFirst password: ${given ? '(the one you gave)' : first}\nIt must be replaced at the first sign-in.`);
} else stop('Use: list | create <login> "<company name>" | reset <login>');
