import { readDb, updateDb, findDesign, json, fail, thumbUrl, settingsOut } from '@/lib/store';
import { removeViewLink } from '@/lib/shares';
import { pictureFor } from '@/lib/catalog';
import { solarAllowed, guard } from '@/lib/auth';
import { cleanText, isStructure, LAYOUT, readBody } from '@/lib/validate';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const GET = guard(async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  let db = await readDb(), hit = findDesign(db, id);
  if (!hit) return fail('Design not found.', 404);
  // decided once (for logins that may use the aerial picture), so drawing the first shed does not change the picture
  if (!hit.project.imagery && (await solarAllowed())) {
    await updateDb((d) => { const h = findDesign(d, id); if (!h) return fail('Design not found.', 404); h.project.imagery = h.project.imagery || pictureFor(h.project); return json({}); });
    db = await readDb(); hit = findDesign(db, id);
    if (!hit) return fail('Design not found.', 404);
  }
  const { designs, ...project } = hit.project;
  return json({ design: { ...hit.design, thumb: thumbUrl(hit.design) }, project, settings: settingsOut(db.settings) });
});

// Saves the layout. Calculated results are kept; the screen shows them as out of date if the layout changed.
// "base" is the version the window started from and "by" the window itself. When another window saved in between, nothing
// is overwritten: the answer is 409 and the user chooses. A save that says "force" goes through all the same.
export const PUT = guard(async function PUT(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const b = await readBody(req);
  const layout = Object.fromEntries((Object.keys(LAYOUT) as (keyof typeof LAYOUT)[]).filter((k) => b[k] !== undefined).map((k) => [k, LAYOUT[k](b[k])]));
  const by = typeof b.by === 'string' ? b.by.slice(0, 40) : '';
  return updateDb((db) => {
    const hit = findDesign(db, id);
    if (!hit) return fail('Design not found.', 404);
    const d = hit.design;
    if (typeof b.base === 'string' && b.base !== d.updatedAt && b.force !== true && !(by && d.savedBy === by)) return Response.json({ error: 'This design was changed in another window.', conflict: true }, { status: 409 });
    Object.assign(d, layout);
    d.name = cleanText(b.name, d.name);
    if (b.inverter) d.inverter = { name: String(b.inverter.name || '').slice(0, 120), kw: Math.max(0, Math.min(1e5, Number(b.inverter.kw) || 0)), qty: Math.max(0, Math.min(1e4, Math.round(Number(b.inverter.qty) || 0))) };
    if (typeof b.defaultModuleId === 'string') d.defaultModuleId = b.defaultModuleId.slice(0, 60);
    if (typeof b.structureName === 'string') d.structureName = b.structureName.slice(0, 120);
    if (isStructure(b.defaultStructure)) d.defaultStructure = b.defaultStructure;
    if (typeof b.thumb === 'string' && b.thumb.startsWith('data:image/') && b.thumb.length < 400000) d.thumb = b.thumb;
    d.updatedAt = new Date().toISOString(); d.savedBy = by;
    return json({ ok: true, updatedAt: d.updatedAt });
  });
});

export const DELETE = guard(async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const res = await updateDb((db) => {
    const hit = findDesign(db, id);
    if (!hit) return fail('Design not found.', 404);
    hit.project.designs.splice(hit.index, 1);
    return json({ ok: true, projectId: hit.project.id });
  });
  if (res.ok) await removeViewLink(id);
  return res;
});
