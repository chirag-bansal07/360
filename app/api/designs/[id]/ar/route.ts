import { json, fail, findDesign, readDb } from '@/lib/store';
import { guard, requireUserId } from '@/lib/auth';
import { signArTicket } from '@/lib/session';
import { readBody } from '@/lib/validate';

export const dynamic = 'force-dynamic';

// The address of the AR file of one roof, for the AR viewer of an iPhone. It works for half an hour.
export const POST = guard(async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params, b = await readBody(req), hit = findDesign(await readDb(), id);
  if (!hit) return fail('Design not found.', 404);
  const roof = typeof b.roof === 'string' && /^[\w-]{1,60}$/.test(b.roof) ? b.roof : '';
  return json({ url: `/api/ar/${signArTicket(await requireUserId(), id, roof)}/roof.usdz` });
});
