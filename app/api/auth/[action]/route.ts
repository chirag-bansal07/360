import { json, fail } from '@/lib/store';
import { HOSTED } from '@/lib/session';
import { allow } from '@/lib/pg';
import { changePassword, cleanEmail, currentUserId, endSession, login, LOGIN_FAILED, startSession, userInfo, validLogin } from '@/lib/auth';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ action: string }> };

// Vercel sets these headers itself, so the address cannot be faked by the caller.
// One IPv6 connection owns a whole block of addresses: its first four groups stand for it.
const clientIp = (req: Request) => {
  const ip = (req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0] || 'unknown').trim().slice(0, 60);
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head, tail] = ip.split('::'), a = head ? head.split(':') : [], b = tail ? tail.split(':') : [];
  return [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b].slice(0, 4).join(':');
};

// GET /api/auth/me : who is signed in.
export async function GET(_req: Request, ctx: Ctx) {
  const { action } = await ctx.params;
  if (action !== 'me') return fail('Not found.', 404);
  if (!HOSTED) return json({ hosted: false, user: null });
  const id = await currentUserId();
  const user = id ? await userInfo(id) : null;
  return json({ hosted: true, user });
}

// POST /api/auth/login | password | logout
export async function POST(req: Request, ctx: Ctx) {
  const { action } = await ctx.params;
  if (!HOSTED) return fail('Sign-in is only used on the hosted app.', 404);
  if (action === 'logout') { await endSession(); return json({ ok: true }); }
  if (action === 'password') {
    const id = await currentUserId();
    if (!id) return fail('Please sign in.', 401);
    if (!(await allow(`pw:${id}`, 10, 600))) return fail('Too many attempts. Wait 10 minutes and try again.', 429);
    const b = await req.json().catch(() => ({}));
    const r = await changePassword(id, String(b?.current || '').slice(0, 200), String(b?.password || ''));
    if ('error' in r) return fail(r.error);
    await startSession(id, r.version);
    return json({ ok: true });
  }
  if (action !== 'login') return fail('Not found.', 404);

  // at most 20 sign-in attempts per address in 10 minutes
  if (!(await allow(`auth:${clientIp(req)}`, 20, 600))) return fail('Too many attempts from this connection. Wait 10 minutes and try again.', 429);

  const b = (await req.json().catch(() => null)) || {};
  const email = cleanEmail(b.email), password = String(b.password || '');

  if (!validLogin(email) || !password || password.length > 200) return fail('Enter your login and password.');
  const r = await login(email, password, clientIp(req));
  if (!r) return fail(LOGIN_FAILED, 401);
  await startSession(r.id, r.version);
  return json({ ok: true });
}
