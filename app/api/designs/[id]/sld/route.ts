import { readDb, updateDb, findDesign, json, fail } from '@/lib/store';
import { guard } from '@/lib/auth';
import { readBody, sldIn } from '@/lib/validate';
import { invKey, type Known } from '@/lib/sld';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

// Module and inverter values this login already checked for another design, so they are typed only once, and the drawing number to start with.
export const GET = guard(async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params, db = await readDb(), hit = findDesign(db, id);
  if (!hit) return fail('Design not found.', 404);
  const known: Known = { mods: {}, invs: {} };
  for (const d of db.projects.flatMap((p) => p.designs).sort((a, b) => (a.updatedAt < b.updatedAt ? -1 : 1))) {
    if (d.id === id || !d.sld?.okFor) continue;
    Object.assign(known.mods, d.sld.mods);
    if (d.sld.inv && d.sld.invFor === d.inverter.kw) known.invs[invKey(d)] = d.sld.inv;
  }
  return json({ known, no: `SLD-${String(hit.project.number).padStart(4, '0')}-${hit.index + 1}` });
});

// Saved next to the layout. The layout and its "last modified" stay as they are, so an open editor window notices nothing.
export const PUT = guard(async function PUT(req: Request, ctx: Ctx) {
  const { id } = await ctx.params, sld = sldIn((await readBody(req)).sld);
  return updateDb((db) => {
    const hit = findDesign(db, id);
    if (!hit) return fail('Design not found.', 404);
    hit.design.sld = sld;
    return json({ ok: true });
  });
});
