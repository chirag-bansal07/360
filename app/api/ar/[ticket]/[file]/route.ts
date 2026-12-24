import { fail, findDesign, readDbOf } from '@/lib/store';
import { HOSTED, readArTicket } from '@/lib/session';
import { allow } from '@/lib/pg';
import { allModules } from '@/lib/catalog';
import { arFile } from '@/lib/arFile';

export const dynamic = 'force-dynamic';

// The AR file itself. The ticket in the address is the permission (see signArTicket).
export async function GET(_req: Request, ctx: { params: Promise<{ ticket: string }> }) {
  const t = readArTicket((await ctx.params).ticket);
  if (!t) return fail('This AR link has expired. Open the AR page again.', 403);
  if (HOSTED && !(await allow(`ar:${t.designId}`, 60, 600))) return fail('Too many requests. Wait a few minutes and try again.', 429); // the file takes some work to make
  const db = await readDbOf(t.userId), hit = findDesign(db, t.designId);
  return hit ? arFile(hit.design, hit.project.type, allModules(db.settings), t.roof) : fail('Design not found.', 404);
}
