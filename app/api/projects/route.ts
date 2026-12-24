import { solarAllowed, guard } from '@/lib/auth';
import { readDb, updateDb, json, fail, thumbUrl } from '@/lib/store';
import { uid, newDesign } from '@/lib/catalog';
import { guessUtcOffset } from '@/lib/sun';
import { layoutSheds, rectPoints } from '@/lib/sheds';
import { readBody } from '@/lib/validate';
import type { Project, Shed } from '@/lib/types';

const num = (v: any, min: number, max: number, dflt: number) => { const n = Number(v); return isFinite(n) ? Math.max(min, Math.min(max, n)) : dflt; };

export const dynamic = 'force-dynamic';

export const GET = guard(async function GET() {
  const db = (await readDb());
  const projects = [...db.projects].reverse().map((p) => ({
    id: p.id, number: p.number, name: p.name, clientName: p.clientName, type: p.type,
    address: p.displayAddress || p.address, lat: p.lat, lng: p.lng, createdAt: p.createdAt,
    designCount: p.designs.length, thumb: thumbUrl(p.designs.find((d) => d.thumb) || { id: '' }),
  }));
  return json({ projects });
});

export const POST = guard(async function POST(req: Request) {
  const b = await readBody(req), text = (v: any) => String(v || '').trim().slice(0, 500);
  const noMap = b.noMap === true;
  let lat = Number(b.lat), lng = Number(b.lng);
  const placed = b.lat != null && b.lng != null && isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (noMap && !placed) { lat = 22.5; lng = 79; } // no town given: central India stands in for sun and weather
  if (!String(b.name || '').trim()) return fail('Project name is required.');
  if (!String(b.clientName || '').trim()) return fail('Client name is required.');
  if (!noMap && !placed) return fail('Pick the project location first.');
  const design = newDesign('Design 1', b.type);
  if (noMap) {
    // one shed or several: they stand in rows from west to east, "gap" metres apart, the group centred on the site point
    const list: any[] = Array.isArray(b.sheds) ? b.sheds : [b.shed];
    if (!list.length || list.length > 20) return fail('Enter between 1 and 20 sheds.');
    const ok = (v: any) => Number(v) >= 1 && Number(v) <= 1000;
    const bad = list.findIndex((s) => !ok(s?.length) || !ok(s?.width));
    if (bad >= 0) return fail(`Enter the length and width of shed ${bad + 1} in metres (1 to 1000).`);
    const at = layoutSheds(list.map((q) => ({ length: Number(q.length), width: Number(q.width) })), num(b.gap, 0, 200, 3), Math.round(num(b.perRow, 1, 20, list.length)));
    design.sheds = list.map((q, i) => {
      const p = at[i], tilt = num(q.tilt, 0, 60, 0);
      // a rectangle: length runs east-west, width north-south
      const shed: Shed = { id: uid(), name: `Shed ${i + 1}`, points: rectPoints(p.x, p.z, p.length, p.width, 0), height: num(q.height, 0, 80, 6), setback: num(q.setback, 0, 10, 0.3) };
      if (tilt > 0) { shed.tilt = tilt; shed.slopeAz = num(q.slopeAz, 0, 359.99, 180); }
      return shed;
    });
  }
  const imagery = (await solarAllowed()) ? { imagery: 'auto' as const } : {};
  return updateDb((db) => {
  if (db.projects.length >= 2000) return fail('This login holds 2,000 projects, which is the most it can. Delete projects you no longer need.');
  const project: Project = {
    id: uid(), number: db.nextNumber++, name: text(b.name), clientName: text(b.clientName),
    phone: text(b.phone), email: text(b.email), address: text(b.address),
    displayAddress: text(b.displayAddress || b.address), type: b.type === 'residential' ? 'residential' : 'commercial',
    lat, lng, utcOffset: guessUtcOffset(lat, lng), createdAt: new Date().toISOString(), weather: null,
    ...(noMap ? { noMap: true } : {}),
    ...imagery,
    designs: [design],
  };
  db.projects.push(project);
  return json({ project });
  });
});
