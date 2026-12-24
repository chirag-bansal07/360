import { fail } from '@/lib/store';
import { openShare } from '@/lib/shares';
import { allModules } from '@/lib/catalog';
import { arFile } from '@/lib/arFile';
import { HOSTED } from '@/lib/session';
import { allow } from '@/lib/pg';

export const dynamic = 'force-dynamic';

// The AR file behind a shared 3D link, for the AR viewer of an iPhone. The link is the permission.
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const s = await openShare((await ctx.params).token);
  if (!s || s.kind !== 'view') return fail('This link is not available. It may have been turned off, or the design was deleted.', 404);
  if (HOSTED && !(await allow(`ar:share:${s.design.id}`, 60, 600))) return fail('Too many requests. Wait a few minutes and try again.', 429); // the file takes some work to make
  return arFile(s.design, s.project.type, allModules(s.settings), new URL(req.url).searchParams.get('roof'));
}
