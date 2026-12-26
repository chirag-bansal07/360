import { updateDb, json, fail } from '@/lib/store';
import { guard } from '@/lib/auth';
import { newDesign, uid } from '@/lib/catalog';
import { nextName } from '@/lib/sheds';

export const dynamic = 'force-dynamic';

export const POST = guard(async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const b = (await req.json().catch(() => null)) || {};
  return updateDb((db) => {
  const project = db.projects.find((p) => p.id === id);
  if (!project) return fail('Project not found.', 404);
  if (project.designs.length >= 100) return fail('A project can hold at most 100 designs. Delete one you no longer need.');
  const given = String(b.name || '').trim().slice(0, 120), name = given || nextName('Design', project.designs);
  let design = newDesign(name, project.type);
  if (b.copyFrom) {
    const src = project.designs.find((d) => d.id === b.copyFrom);
    if (!src) return fail('Design to copy was not found.', 404);
    const now = new Date().toISOString();
    design = { ...JSON.parse(JSON.stringify(src)), id: uid(), name: given || `${src.name.slice(0, 110)} (copy)`, createdAt: now, updatedAt: now };
    if (design.sld) design.sld = { ...design.sld, no: '', rev: '' }; // a copy gets a drawing number of its own
  }
  project.designs.push(design);
  return json({ design: { ...design, thumb: '' } });
  });
});
