import { fail, findDesign, readDbOf } from '@/lib/store';
import { readArTicket } from '@/lib/session';
import { allModules } from '@/lib/catalog';
import { arFile } from '@/lib/arFile';

export const dynamic = 'force-dynamic';

// The AR file itself. The ticket in the address is the permission (see signArTicket).
export async function GET(_req: Request, ctx: { params: Promise<{ ticket: string }> }) {
  const t = readArTicket((await ctx.params).ticket);
  if (!t) return fail('This AR link has expired. Open the AR page again.', 403);
  const db = await readDbOf(t.userId), hit = findDesign(db, t.designId);
  return hit ? arFile(hit.design, hit.project.type, allModules(db.settings), t.roof) : fail('Design not found.', 404);
}
