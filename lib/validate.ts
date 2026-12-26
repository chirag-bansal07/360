// Checks a layout sent by a screen before it is stored. Values outside their limits are pulled in; a layout that cannot be
// right (a missing position, a number that is not one) is refused as a whole, so a fault never damages a saved design.
import type { Block, Design, Pt, StructureId } from './types';
import { STRUCTURES } from './catalog';
import { MAX_SHEDS } from './sheds';

export class InputError extends Error {}
// The data sent with a request: always an object, never "null" or a list.
export async function readBody(req: Request): Promise<any> {
  const b = await req.json();
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new InputError('The request could not be read.');
  return b;
}
export const MAX_PANELS = 100000; // places in all panel sets of one design together
const FAR = 20000; // metres from the site point
const num = (v: any, min: number, max: number, dflt?: number): number => {
  if (v === undefined && dflt !== undefined) return dflt;
  if (typeof v !== 'number' || !isFinite(v)) throw new InputError('The layout has a value that is not a number. Nothing was saved.');
  return Math.max(min, Math.min(max, v));
};
const text = (v: any, dflt: string, max = 120) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : dflt);
const id = (v: any): string => { if (typeof v !== 'string' || !/^[\w-]{1,60}$/.test(v)) throw new InputError('The layout has an item without an id. Nothing was saved.'); return v; };
function list<T>(v: any, what: string, max: number, one: (o: any) => T): T[] {
  if (!Array.isArray(v)) throw new InputError('The layout could not be read. Nothing was saved.');
  if (v.length > max) throw new InputError(`A design can hold at most ${max} ${what}.`);
  const seen = new Set<string>();
  return v.map((o) => {
    if (!o || typeof o !== 'object') throw new InputError('The layout could not be read. Nothing was saved.');
    const r = one(o), key = (r as any).id;
    if (seen.has(key)) throw new InputError('Two items of the layout have the same id. Nothing was saved.');
    seen.add(key);
    return r;
  });
}
const points = (v: any): Pt[] => {
  if (!Array.isArray(v) || v.length < 3 || v.length > 200) throw new InputError('An outline needs between 3 and 200 corners. Nothing was saved.');
  return v.map((p) => [num(p?.[0], -FAR, FAR), num(p?.[1], -FAR, FAR)] as Pt);
};
const box = (o: any) => ({ x: num(o.x, -FAR, FAR), z: num(o.z, -FAR, FAR), w: num(o.w, 0.05, 1000), l: num(o.l, 0.05, 2000), h: num(o.h, 0, 300), rotation: num(o.rotation, -360, 360, 0) });

export const LAYOUT = {
  sheds: (v: any): Design['sheds'] => list(v, 'sheds', MAX_SHEDS, (s) => ({ id: id(s.id), name: text(s.name, 'Shed'), points: points(s.points), height: num(s.height, 0, 200), setback: num(s.setback, 0, 20, 0.3), ...(s.tilt === undefined ? {} : { tilt: num(s.tilt, 0, 60) }), ...(s.slopeAz === undefined ? {} : { slopeAz: num(s.slopeAz, 0, 360) }),
    ...(Array.isArray(s.ridge) && s.ridge.length === 2 ? { ridge: s.ridge.map((r: any) => num(r, 0, s.points.length) % s.points.length) as [number, number] } : {}) })),
  keepouts: (v: any): Design['keepouts'] => list(v, 'no-panel areas', 1000, (k) => ({ id: id(k.id), name: text(k.name, 'No-panel area'), points: points(k.points) })),
  blocks: (v: any): Block[] => {
    const all = sets(v);
    if (all.reduce((n, b) => n + b.rows * b.cols, 0) > MAX_PANELS) throw new InputError('A design can hold at most 1,00,000 panels. Make the sets smaller, or use a second design for the rest.');
    return all;
  },
  obstructions: (v: any): Design['obstructions'] => list(v, 'obstructions', 2000, (o) => ({ ...box(o), id: id(o.id), name: text(o.name, 'Obstruction'), ...(['custom', 'skylight', 'fan'].includes(o.type) ? { type: o.type } : {}) })),
  walkways: (v: any): Design['walkways'] => list(v, 'walkways', 2000, (o) => ({ ...box(o), id: id(o.id), name: text(o.name, 'Walkway') })),
};
function sets(v: any): Block[] {
  return list(v, 'panel sets', 1000, (b) => ({
    id: id(b.id), name: text(b.name, 'Panel set'), x: num(b.x, -FAR, FAR), z: num(b.z, -FAR, FAR), azimuth: num(b.azimuth, 0, 360), rows: Math.round(num(b.rows, 1, 200)), cols: Math.round(num(b.cols, 1, 400)),
    orientation: b.orientation === 'landscape' ? 'landscape' : 'portrait', mounting: b.mounting === 'rows' ? 'rows' : 'flush', moduleId: text(b.moduleId, 'm590'), tilt: num(b.tilt, 0, 60), mountHeight: num(b.mountHeight, 0, 500),
    gapH: num(b.gapH, 0, 50), gapV: num(b.gapV, 0, 50), aisleRowsEvery: Math.round(num(b.aisleRowsEvery, 0, 200, 0)), aisleRowsGap: num(b.aisleRowsGap, 0, 50, 0.6), aisleColsEvery: Math.round(num(b.aisleColsEvery, 0, 400, 0)), aisleColsGap: num(b.aisleColsGap, 0, 50, 0.6),
    removed: Array.isArray(b.removed) ? [...new Set<string>(b.removed.filter((k: any) => typeof k === 'string' && /^\d+-\d+$/.test(k)))] : [],
    ...(typeof b.shedId === 'string' && b.shedId ? { shedId: id(b.shedId) } : {}),
    ...(STRUCTURES.some((s) => s.id === b.structure) ? { structure: b.structure as StructureId } : {}),
    ...(b.clearance === undefined ? {} : { clearance: num(b.clearance, 0.05, 15) }),
    ...(b.legFront === undefined ? {} : { legFront: num(b.legFront, 0.1, 12) }), ...(b.legBack === undefined ? {} : { legBack: num(b.legBack, 0.1, 12) }),
    ...(typeof b.ownTilt === 'boolean' ? { ownTilt: b.ownTilt } : {}),
    ...(Array.isArray(b.roofRise) ? { roofRise: [num(b.roofRise[0], -10, 10), num(b.roofRise[1], -10, 10)] as [number, number] } : {}),
  }));
}
// What was filled in for the single line diagram. Empty values are left out, so the drawing takes its own.
export function sldIn(v: any): NonNullable<Design['sld']> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new InputError('The values could not be read. Nothing was saved.');
  const out: any = {}, has = (k: string) => v[k] !== undefined && v[k] !== null;
  if (has('mods')) {
    const all = Object.entries<any>(v.mods); if (all.length > 200) throw new InputError('Too many modules.');
    out.mods = Object.fromEntries(all.map(([k, m]) => [id(k), { voc: num(m?.voc, 1, 200), vmp: num(m?.vmp, 1, 200), isc: num(m?.isc, 0.1, 60), imp: num(m?.imp, 0.1, 60), beta: num(m?.beta, -1, 0) }]));
  }
  if (has('inv')) { const i = v.inv; out.inv = { phase: i.phase === 1 ? 1 : 3, vac: num(i.vac, 100, 1000), vmax: num(i.vmax, 50, 2000), lo: num(i.lo, 10, 2000), hi: num(i.hi, 20, 2000), mppt: Math.round(num(i.mppt, 1, 60)), per: Math.round(num(i.per, 1, 40)), imax: num(i.imax, 1, 2000) }; out.invFor = num(v.invFor, 0, 1e5); }
  if (has('perString')) out.perString = Math.round(num(v.perString, 0, 60));
  if (has('tmin')) out.tmin = num(v.tmin, -40, 40);
  if (has('factor')) out.factor = num(v.factor, 0.3, 1.2);
  if (has('dcSize')) out.dcSize = [4, 6, 10].includes(v.dcSize) ? v.dcSize : 0;
  if (Array.isArray(v.lens)) out.lens = [0, 1, 2].map((i) => num(v.lens[i], 0, 5000));
  if (v.supply === 'lt' || v.supply === 'ht') out.supply = v.supply;
  for (const k of ['dcdb', 'la']) if (typeof v[k] === 'boolean') out[k] = v[k];
  for (const k of ['okFor', 'cable2', 'cable3', 'consumer', 'load', 'discom', 'no', 'rev', 'drawn', 'checked']) if (typeof v[k] === 'string' && v[k].trim()) out[k] = v[k].trim().slice(0, 80);
  return out;
}
export const isStructure = (v: any): v is StructureId => STRUCTURES.some((s) => s.id === v);
export { text as cleanText };
