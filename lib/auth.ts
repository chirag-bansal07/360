// Accounts for the hosted app: email + password, kept in the app's own database.
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'crypto';
import { promisify } from 'util';
import { cookies } from 'next/headers';
import { COOKIE, HOSTED, MAX_AGE, signSession, verifySession } from './session';
import { allow, allowMany, ensureSchema, forgetLimit, forgetSession, mustChange, sessionVersion, sql } from './pg';
import { InputError } from './validate';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, options: ScryptOptions) => Promise<Buffer>;

// How much work one guess costs. s2 is one of the strengths OWASP recommends (32 MB of memory, three rounds). s1 is the older,
// weaker form, still used for first passwords by scripts/account.mjs; it is replaced at the next sign-in.
const STRENGTH: Record<string, ScryptOptions> = {
  s1: { N: 16384, r: 8, p: 1 },
  s2: { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
};
const NOW = 's2';
export const oldHash = (stored: string) => !stored.startsWith(NOW + '$');

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  return `${NOW}$${salt.toString('base64url')}$${(await scrypt(pw, salt, 64, STRENGTH[NOW])).toString('base64url')}`;
}
export async function checkPassword(pw: string, stored: string): Promise<boolean> {
  const [v, salt, hash] = stored.split('$');
  if (!Object.hasOwn(STRENGTH, v) || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64url');
  const got = await scrypt(pw, Buffer.from(salt, 'base64url'), want.length, STRENGTH[v]);
  return got.length === want.length && timingSafeEqual(got, want);
}

export const cleanEmail = (e: any) => String(e || '').trim().toLowerCase();
// an account is named by an email address, or by a plain login ID such as "mycompany"
export const validLogin = (e: string) => e.length <= 200 && (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || /^[a-z0-9][a-z0-9._-]{2,59}$/.test(e));

export async function startSession(userId: string, version: number) {
  (await cookies()).set(COOKIE, signSession(userId, version), { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: MAX_AGE });
}
// Signing out raises the session version, which cancels the cookie on every device.
export async function endSession() {
  const jar = await cookies();
  const s = verifySession(jar.get(COOKIE)?.value);
  if (s) {
    await ensureSchema();
    await sql()`update users set sv = sv + 1 where id = ${s.userId} and sv = ${s.version}`;
    forgetSession(s.userId);
  }
  jar.set(COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 });
}

// The signed-in user's id. Local mode has one built-in user.
// The cookie must be signed and must carry the user's current session version (signing out raises it, which cancels
// every cookie). This check runs here, in the server region next to the database, not in the request guard: the guard
// runs near the visitor, and a database query from there added a trip across the world to every request.
export async function currentUserId(): Promise<string | null> {
  if (!HOSTED) return 'local';
  const s = verifySession((await cookies()).get(COOKIE)?.value);
  if (!s) return null;
  if ((await sessionVersion(s.userId)) === s.version) return s.userId;
  // the remembered version may be a few seconds old (sign-out and sign-in again): only the database can say no
  return (await sessionVersion(s.userId, true)) === s.version ? s.userId : null;
}

export class AuthError extends Error {}
export async function requireUserId(): Promise<string> {
  const id = await currentUserId();
  if (!id) throw new AuthError('Please sign in.');
  return id;
}

// Wraps every API handler that needs a sign-in. A request without a valid session gets 401 and loses its cookie,
// so the sign-in page opens instead of the app.
type Handler = (req: Request, ctx: any) => Promise<Response> | Response;
export function guard<H extends Handler>(handler: H): H {
  return (async (req: Request, ctx: any) => {
    try {
      const id = await requireUserId();
      if (HOSTED && (await mustChange(id))) return Response.json({ error: 'Choose your own password first.', mustChange: true }, { status: 403 });
      return await handler(req, ctx);
    } catch (e) {
      if (e instanceof SyntaxError) return Response.json({ error: 'The request could not be read.' }, { status: 400 });
      if (e instanceof InputError) return Response.json({ error: e.message }, { status: 400 });
      if (!(e instanceof AuthError)) { console.error(req.method, new URL(req.url).pathname, e); return Response.json({ error: 'Something went wrong on the server. Try again in a moment.' }, { status: 500 }); }
      try { (await cookies()).set(COOKIE, '', { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 0 }); } catch { /* the answer below is enough */ }
      return Response.json({ error: 'Please sign in.' }, { status: 401 });
    }
  }) as H;
}

// There is no sign-up: the owner of the app makes every account with scripts/account.mjs and hands over a first password.
// Nothing but this function works until the user has replaced it. Passwords are kept only as a one-way hash.
export function passwordProblem(pw: string): string {
  if (pw.length < 10 || pw.length > 200) return 'Use a password of at least 10 characters.';
  if (/^\d+$/.test(pw) || new Set(pw).size < 4) return 'This password is too easy to guess. Mix letters and numbers.';
  return '';
}
// Gives the new session version, or the reason why the password was not changed. Every other device is signed out.
export async function changePassword(id: string, current: string, next: string): Promise<{ version: number } | { error: string }> {
  await ensureSchema();
  const u = ((await sql()`select pass, sv, must_change from users where id = ${id}`) as any[])[0];
  if (!u) return { error: 'Please sign in again.' };
  if (!u.must_change && !(await checkPassword(current, u.pass))) return { error: 'The current password is not correct.' };
  const bad = passwordProblem(next);
  if (bad) return { error: bad };
  if (await checkPassword(next, u.pass)) return { error: 'Choose a password that is different from the one you have now.' };
  const rows = (await sql()`update users set pass = ${await hashPassword(next)}, must_change = false, sv = sv + 1, failed = 0, locked_until = null
    where id = ${id} and sv = ${u.sv} returning sv`) as any[];
  forgetSession(id);
  return rows.length ? { version: rows[0].sv } : { error: 'Please sign in again.' };
}

// Checks a sign-in. Every attempt is counted before the password is looked at, so parallel guesses cannot slip past the limit.
// Eight attempts in 15 minutes for one login from one connection: a stranger who types wrong passwords pauses only
// their own connection and cannot keep the real user out. A hundred from everywhere together pause the login itself.
// Unknown email, wrong password and paused login all give the same answer after the same work.
export const LOGIN_FAILED = 'The login or password is not correct. After several wrong attempts an account is paused for 15 minutes.';
export async function login(email: string, password: string, from: string): Promise<{ id: string; version: number } | null> {
  await ensureSchema();
  const q = sql();
  const here = `login:${email}:${from}`, all = `login:${email}`;
  const may = (await allow(here, 8, 900)) && (await allow(all, 100, 900));
  const rows = (await q`select id, pass, sv from users where email = ${email}`) as any[];
  if (!may || !rows.length) { await hashPassword(password); return null; } // unknown or paused: same work, same answer
  const u = rows[0];
  if (!(await checkPassword(password, u.pass))) { if (oldHash(u.pass)) await hashPassword(password); return null; } // the older form is quicker to check: the answer must not show that
  if (oldHash(u.pass)) await q`update users set pass = ${await hashPassword(password)} where id = ${u.id} and pass = ${u.pass}`; // stored in the stronger form from now on
  await q`update users set failed = 0, locked_until = null where id = ${u.id}`;
  await forgetLimit(here);
  return { id: u.id, version: u.sv };
}

export async function userInfo(id: string): Promise<{ email: string; name: string; role: 'admin' | 'company'; mustChange: boolean } | null> {
  await ensureSchema();
  const rows = (await sql()`select email, name, role, must_change as "mustChange" from users where id = ${id}`) as any[];
  return rows[0] || null;
}

// Whether a login may use the Google Solar API aerial picture. It is off unless switched on for that login
// (users.solar in the database). Everyone else gets Google map tiles only. On a local computer: SUNCRAFT_SOLAR=1.
export async function solarAllowed(userId?: string | null): Promise<boolean> {
  if (!HOSTED) return process.env.SUNCRAFT_SOLAR === '1';
  const id = userId || (await currentUserId());
  if (!id) return false;
  await ensureSchema();
  const rows = (await sql()`select solar from users where id = ${id}`) as any[];
  return rows[0]?.solar === true;
}

// Place searches and link look-ups go to outside services: each login gets 60 in ten minutes.
export async function searchAllowed(): Promise<boolean> {
  if (!HOSTED) return true;
  const id = await currentUserId();
  return !!id && allow(`geo:${id}`, 60, 600);
}

// Google map tiles are paid for by the owner of the app, so each login has a daily share, and the visitors of all of a login's
// shared links together have a smaller one. One screen needs at most 256 tiles, and the browser keeps them for the day.
export const googleTilesAllowed = async (ownerId: string, visitor = false): Promise<boolean> =>
  !HOSTED || (visitor ? allowMany(`gt:share:${ownerId}`, 6000, 86400) : allowMany(`gt:${ownerId}`, 20000, 86400));

// Generation is worked out on the server: each login gets 60 calculations in ten minutes.
export const calcAllowed = async (): Promise<boolean> => !HOSTED || allow(`calc:${await requireUserId()}`, 60, 600);

// The admin runs the app. On a local computer the single user is the admin.
export async function isAdmin(): Promise<boolean> {
  if (!HOSTED) return true;
  const id = await currentUserId();
  return !!id && (await userInfo(id))?.role === 'admin';
}
