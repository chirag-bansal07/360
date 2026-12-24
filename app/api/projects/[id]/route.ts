import { readDb, updateDb, json, fail, thumbUrl, settingsOut } from '@/lib/store';
import { guard } from '@/lib/auth';
import { removeProjectShares } from '@/lib/shares';
import { readBody } from '@/lib/validate';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

const slim = (p: any) => ({ ...p, designs: p.designs.map((d: any) => ({ ...d, thumb: thumbUrl(d), results: d.results ? { ...d.results, access: undefined } : null })) });

export const GET = guard(async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const db = (await readDb());
  const project = db.projects.find((p) => p.id === id);
  if (!project) return fail('Project not found.', 404);
  return json({ project: slim(project), settings: settingsOut(db.settings) });
});

export const PATCH = guard(async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const b = await readBody(req);
  return updateDb((db) => {
  const project = db.projects.find((p) => p.id === id);
  if (!project) return fail('Project not found.', 404);
  for (const k of ['name', 'clientName', 'phone', 'email', 'address', 'displayAddress'] as const) {
    if (typeof b[k] === 'string') (project as any)[k] = b[k].trim().slice(0, 500);
  }
  if (b.type === 'residential' || b.type === 'commercial') project.type = b.type;
  if (b.imagery === 'solar' || b.imagery === 'tiles') project.imagery = b.imagery;
  if (!project.name || !project.clientName) return fail('Project name and client name cannot be empty.');
  return json({ project: slim(project) });
  });
});

export const DELETE = guard(async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const res = await updateDb((db) => {
    const before = db.projects.length;
    db.projects = db.projects.filter((p) => p.id !== id);
    return db.projects.length === before ? fail('Project not found.', 404) : json({ ok: true });
  });
  if (res.ok) await removeProjectShares(id);
  return res;
});
