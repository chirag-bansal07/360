// Working with sheds and other picked items: moving, lining up, turning, resizing and copying. Pure maths, no screen code.
// A shed always takes everything on its roof with it: panel sets, obstructions, walkways and no-panel areas.
import type { Block, Design, Keepout, ModuleSpec, Pt, Shed } from './types';
import { findModule, structureOf } from './catalog';
import { beside, blockLayout, blockSlots, cornerRidge, cutAt, fitBlock, middleRidge, onLegs, blockYaw, clearanceOf, edgeLengths, insidePoint, partAt, pointInPoly, polyArea, polyCentre, rad, ridgeOf, ROOF_CLEARANCE, roofParts, shedAzimuth, shedRoofY, shedUnder, toWorld } from './geometry';
import { footprint, moveError, overlapError, shedError, type Foot, type Ref } from './placement';

export type PickKind = 'block' | 'obstruction' | 'walkway' | 'shed' | 'keepout';
export type Pick = { kind: PickKind; id: string };
export const MAX_SHEDS = 60;

const r2 = (n: number) => Math.round(n * 100) / 100;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const turn360 = (a: number) => Math.round((((a % 360) + 360) % 360) * 1000) / 1000 % 360;

// ---------- names ----------
// "Shed 4", "Shed 5"...: the next number that no item uses yet, also after some were deleted.
export function nextName(prefix: string, used: { name: string }[], from = used.length + 1): string {
  const taken = new Set(used.map((u) => u.name.trim().toLowerCase()));
  let n = Math.max(1, from);
  while (taken.has(`${prefix} ${n}`.toLowerCase())) n++;
  return `${prefix} ${n}`;
}

// ---------- panel sets follow their shed ----------
// Flat roof: only the height follows the shed. Sloped roof: the set also lies in the roof plane (same tilt and direction).
// A roof with a ridge has two planes: the middle of the set says which one it lies on.
export function refit(d: Design, mods: ModuleSpec[], only?: string): Design {
  return {
    ...d, blocks: d.blocks.map((b0) => {
      let b = b0;
      if (!b.shedId || (only && b.shedId !== only)) return b;
      const whole = d.sheds.find((s) => s.id === b.shedId);
      if (!whole) return b;
      const shed = partAt(whole, b.x, b.z);
      if (!((shed.tilt || 0) > 0)) {
        if (structureOf(b).legs) { b = onLegs(b, findModule(mods, b.moduleId)); return { ...b, roofRise: undefined, mountHeight: Math.round((shed.height + b.clearance!) * 1e4) / 1e4 }; }
        return { ...b, roofRise: undefined, mountHeight: r2(shed.height + clearanceOf(b)) };
      }
      if (structureOf(b).home) { const { clearance, legFront, legBack, ...rest } = b; b = { ...rest, structure: 'monorail', orientation: 'portrait', ownTilt: false }; } // these stands are for flat roofs: on a slope the panels go on rails
      if (b.ownTilt) { // keeps its own tilt and direction; every panel stands just clear of the sloped roof
        const T = Math.tan(rad(shed.tilt!)), a = rad(shed.slopeAz ?? 180), gx = -Math.sin(a) * T, gz = Math.cos(a) * T;
        const yaw = blockYaw(b.azimuth), c = Math.cos(yaw), s = Math.sin(yaw), r5 = (v: number) => Math.round(v * 1e5) / 1e5;
        return { ...b, mounting: 'rows', roofRise: [r5(gx * c - gz * s), r5(gx * s + gz * c)], mountHeight: r2(shedRoofY(shed, b.x, b.z) + ROOF_CLEARANCE) };
      }
      const nb: Block = { ...b, roofRise: undefined, mounting: 'flush', tilt: shed.tilt!, azimuth: shed.slopeAz ?? 180 };
      const L = blockLayout(nb, findModule(mods, nb.moduleId));
      const [fx, fz] = toWorld(nb.x, nb.z, blockYaw(nb.azimuth), 0, L.depth / 2); // middle of the set's lowest edge
      return { ...nb, mountHeight: r2(shedRoofY(shed, fx, fz) + ROOF_CLEARANCE) };
    }),
  };
}

// ---------- a roof with two slopes ----------
export const RIDGE_TILT = 5.7; // degrees a flat roof gets with its ridge: 1 in 10, the usual slope of a factory shed
export type RidgeHow = 'auto' | 'middle' | 'other' | 'none' | [number, number]; // auto = where the corners show it, or else in the middle
export function withRidge(s: Shed, how: RidgeHow): Shed {
  const { ridge: _, ...one } = s;
  if (how === 'none') return { ...one, slopeAz: s.slopeAz ?? shedAzimuth(s) };
  const ridge = Array.isArray(how) ? how : how === 'auto' ? cornerRidge(s.points) || middleRidge(s.points) : middleRidge(s.points, how === 'other');
  if (!ridge) return s;
  const next: Shed = { ...one, tilt: (s.tilt || 0) > 0 ? s.tilt : RIDGE_TILT, ridge: ridge[0] < ridge[1] ? ridge : [ridge[1], ridge[0]] }, parts = roofParts(next);
  return parts.length < 2 ? s : { ...next, slopeAz: southern(parts)[0].slopeAz };
}
const southern = (parts: Shed[]) => parts.slice().sort((a, b) => Math.abs(a.slopeAz! - 180) - Math.abs(b.slopeAz! - 180));
// The side of the roof a new item goes to: the one with fewer panels, and when they are alike the one nearer to south.
export function freeSide(d: Design, shed: Shed): Shed {
  const parts = roofParts(shed); if (parts.length < 2) return parts[0];
  const on = (q: Shed) => d.blocks.filter((b) => b.shedId === shed.id && partAt(shed, b.x, b.z).slopeAz === q.slopeAz).reduce((n, b) => n + b.rows * b.cols, 0);
  return southern(parts).sort((a, b) => on(a) - on(b))[0];
}
// Panel sets that lie across a new ridge are divided: each side gets the rows and columns that fit in the
// place the set covered there. Places without a panel stay empty. before = the design without the ridge, after = with it.
// Where the roof had a ridge that was only moved, a set is divided when the new one goes well through it; else it keeps to its side.
// The strip that has to stay free along the ridge may cost a row: when nothing is in the way, the sets reach that much further down.
export function divideSets(before: Design, after: Design, mods: ModuleSpec[], shedId: string, uid: () => string): Design {
  const near = divided(before, after, mods, shedId, uid, 0), far = divided(before, after, mods, shedId, uid, after.sheds.find((s) => s.id === shedId)?.setback || 0);
  const sets = (d: Design) => d.blocks.filter((b) => b.shedId === shedId).map((b) => ({ kind: 'block', id: b.id })), n = (d: Design) => d.blocks.reduce((t, b) => t + (b.shedId === shedId ? blockSlots(b, findModule(mods, b.moduleId), d).active.length : 0), 0);
  return n(far) > n(near) && !overlapError(far, mods, sets(far)) ? far : near;
}
function divided(before: Design, after: Design, mods: ModuleSpec[], shedId: string, uid: () => string, down: number): Design {
  const shed = after.sheds.find((s) => s.id === shedId), line = shed && ridgeOf(shed); if (!shed || !line) return after;
  const moved = before.sheds.some((s) => s.id === shedId && ridgeOf(s));
  let made: Block[] = [];
  const blocks = after.blocks.flatMap((b) => {
    const old = before.blocks.find((q) => q.id === b.id);
    if (b.shedId !== shedId || !old) return [b];
    const m = findModule(mods, b.moduleId), L = blockLayout(old, m), yaw = blockYaw(old.azimuth), grow = shed.setback;
    const foot = (g: number) => ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Pt[]).map(([i, j]) => toWorld(old.x, old.z, yaw, i * (L.width / 2 + g), j * (L.depth / 2 + g)));
    if (([1, -1] as const).some((s) => polyArea(cutAt(foot(0), line, s)) < (moved ? L.width * L.depth * 0.3 : 0.5))) return [b]; // it is on one side already
    const empty = L.slots.filter((s) => old.removed.includes(s.key));
    const sides = roofParts(shed).flatMap((part) => {
      const a = rad(part.slopeAz!), f = foot(grow).map(([x, z]): Pt => (partAt(shed, x, z).slopeAz === part.slopeAz ? [x + Math.sin(a) * down, z - Math.cos(a) * down] : [x, z])), sign = beside([f[0], f[1]], f[2][0], f[2][1]) > 0 ? 1 : -1;
      const points = f.reduce<Pt[]>((p, a, i) => cutAt(p, [a, f[(i + 1) % 4]], sign), part.points); // this side of the roof, as far as the set reached
      if (points.length < 3) return [];
      const lies: Block = { ...b, removed: [], tilt: b.ownTilt ? b.tilt : part.tilt!, azimuth: b.ownTilt ? b.azimuth : part.slopeAz! };
      const nb: Block = { ...lies, ...fitBlock(lies, { ...part, points }, m) }, S = blockLayout(nb, m), y = blockYaw(nb.azimuth), c = Math.cos(yaw), s = Math.sin(yaw);
      nb.removed = empty.length ? S.slots.filter((q) => { const [x, z] = toWorld(nb.x, nb.z, y, q.lx, q.lz), dx = x - old.x, dz = z - old.z, lx = dx * c - dz * s, lz = dx * s + dz * c; return empty.some((e) => Math.abs(e.lx - lx) < L.Lu / 2 && Math.abs(e.lz - lz) < L.Lv / 2); }).map((q) => q.key) : [];
      return blockSlots(nb, m, { sheds: after.sheds }).usable ? [nb] : [];
    });
    if (!sides.length) return [b];
    return sides.map((nb, i) => { if (!i) return nb; const n = { ...nb, id: uid(), name: nextName(`${shed.name} · set`, [...after.blocks, ...made].filter((q) => q.shedId === shedId)) }; made = [...made, n]; return n; });
  });
  return refit({ ...after, blocks }, mods, shedId);
}
// The same set on the other side of the ridge, as in a mirror. Null when the roof has no ridge.
export function mirrorSet(d: Design, id: string, uid: () => string): Block | null {
  const b = d.blocks.find((q) => q.id === id), shed = b && d.sheds.find((s) => s.id === b.shedId), line = shed && ridgeOf(shed); if (!b || !shed || !line) return null;
  const [p, q] = line, l = Math.hypot(q[0] - p[0], q[1] - p[1]), far = beside(line, b.x, b.z), n: Pt = [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
  return { ...b, id: uid(), name: nextName(`${shed.name} · set`, d.blocks.filter((o) => o.shedId === shed.id)), x: r3(b.x - 2 * far * n[0]), z: r3(b.z - 2 * far * n[1]), azimuth: turn360(b.azimuth + 180),
    removed: b.removed.map((k) => { const [r, c] = k.split('-').map(Number); return `${r}-${b.cols - 1 - c}`; }) }; // it faces the other way, so its columns count from the other end
}

// ---------- what stands on a shed ----------
// The shed each item rides on, by "kind+id".
export function ridersOf(d: Design, shedIds: Iterable<string>): Map<string, string> {
  const ids = new Set(shedIds), on = new Map<string, string>();
  const put = (kind: PickKind, id: string, shed: string | undefined | null) => { if (shed && ids.has(shed)) on.set(kind + id, shed); };
  for (const b of d.blocks) put('block', b.id, b.shedId);
  for (const o of d.obstructions) put('obstruction', o.id, shedUnder(d, o.x, o.z)?.id);
  for (const o of d.walkways) put('walkway', o.id, shedUnder(d, o.x, o.z)?.id);
  for (const k of d.keepouts) if (k.points.length >= 3) { const [x, z] = insidePoint(k.points); put('keepout', k.id, shedUnder(d, x, z)?.id); }
  return on;
}

// ---------- moving ----------
// Moves each picked item by its own [east, south] distance. Sheds take their riders along.
export function movePicks(d: Design, picks: Pick[], by: Pt[]): Design {
  const at = new Map<string, Pt>();
  picks.forEach((p, i) => at.set(p.kind + p.id, by[i]));
  const riders = ridersOf(d, picks.filter((p) => p.kind === 'shed').map((p) => p.id));
  const step = (kind: PickKind, id: string): Pt | undefined => { const shed = riders.get(kind + id); return shed ? at.get('shed' + shed) : at.get(kind + id); };
  const spot = <T extends { id: string; x: number; z: number }>(kind: PickKind, l: T[]) => l.map((o) => { const m = step(kind, o.id); return m ? { ...o, x: r3(o.x + m[0]), z: r3(o.z + m[1]) } : o; });
  const poly = <T extends { id: string; points: Pt[] }>(kind: PickKind, l: T[]) => l.map((o) => { const m = step(kind, o.id); return m ? { ...o, points: o.points.map(([x, z]) => [r3(x + m[0]), r3(z + m[1])] as Pt) } : o; });
  return { ...d, sheds: poly('shed', d.sheds), keepouts: poly('keepout', d.keepouts), blocks: spot('block', d.blocks), obstructions: spot('obstruction', d.obstructions), walkways: spot('walkway', d.walkways) };
}

// ---------- overlap between sheds ----------
// The outline pulled in by "e" metres, so sheds that share a wall, or were drawn a few centimetres over each other, do not count.
function inset(p: Pt[], e: number): Pt[] {
  let area = 0;
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; area += a[0] * b[1] - b[0] * a[1]; });
  const s = area > 0 ? 1 : -1, n = p.length;
  const normal = (a: Pt, b: Pt): Pt => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(-(b[1] - a[1]) / l) * s, ((b[0] - a[0]) / l) * s]; };
  return p.map((q, i) => {
    const a = normal(p[(i + n - 1) % n], q), b = normal(q, p[(i + 1) % n]);
    const k = Math.max(1 + a[0] * b[0] + a[1] * b[1], 0.3);
    return [q[0] + ((a[0] + b[0]) / k) * e, q[1] + ((a[1] + b[1]) / k) * e];
  });
}
function crosses(a: Pt[], b: Pt[]) {
  const side = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
    const p = a[i], q = a[(i + 1) % a.length], u = b[j], v = b[(j + 1) % b.length];
    if (side(u, v, p) * side(u, v, q) < 0 && side(p, q, u) * side(p, q, v) < 0) return true;
  }
  return false;
}
export function shedsOverlap(a: Shed, b: Shed, slack = 0.05): boolean {
  if (a.points.length < 3 || b.points.length < 3) return false;
  const p = inset(a.points, slack);
  return crosses(p, b.points) || pointInPoly(p[0][0], p[0][1], b.points) || pointInPoly(b.points[0][0], b.points[0][1], p);
}
export const overlapsOf = (d: Design, id: string): Shed[] => { const me = d.sheds.find((s) => s.id === id); return me ? d.sheds.filter((s) => s.id !== id && shedsOverlap(me, s)) : []; };

// Message when a change to these sheds starts an overlap that was not there before, or null.
export function shedClash(before: Design, after: Design, ids: string[]): string | null {
  const old = (id: string) => before.sheds.find((s) => s.id === id);
  for (const id of ids) {
    const me = after.sheds.find((s) => s.id === id); if (!me) continue;
    for (const o of after.sheds) {
      if (o.id === id || !shedsOverlap(me, o)) continue;
      const a = old(id), b = old(o.id);
      if (a && b && shedsOverlap(a, b)) continue; // they already did
      return `“${me.name}” would overlap “${o.name}”.`;
    }
  }
  return null;
}

// Message when the picked items may not stand where "after" puts them.
// loose (while dragging): an item that already lies over another may be dragged freely to get it clear.
export function moveClash(before: Design, after: Design, mods: ModuleSpec[], picks: Pick[], loose = false): string | null {
  const sheds = picks.filter((p) => p.kind === 'shed').map((p) => p.id);
  if (sheds.length) {
    const err = shedClash(before, after, sheds); if (err) return err;
    const on: Ref[] = [...ridersOf(before, sheds).keys()].map((k) => { const kind = ['block', 'obstruction', 'walkway'].find((q) => k.startsWith(q)); return kind ? { kind, id: k.slice(kind.length) } : null; }).filter(Boolean) as Ref[];
    return on.length && !overlapError(before, mods, on) ? overlapError(after, mods, on) : null;
  }
  const items = picks.filter((p) => p.kind !== 'keepout');
  if (!items.length) return null;
  if (!loose) return moveError(before, after, mods, items);
  return shedError(before, after, mods, items) || (overlapError(before, mods, items) ? null : overlapError(after, mods, items));
}

// ---------- lining up ----------
export type ArrangeOp = 'top' | 'middle' | 'bottom' | 'left' | 'centre' | 'right' | 'row' | 'column' | 'evenRow' | 'evenColumn';

// Turn of a shed's own frame: along its longest side, but never more than 45° from the map, so "top" is always its most northerly side.
export function shedYaw(s: { points: Pt[] }): number {
  let best = 0, len = -1;
  edgeLengths(s.points).forEach((l, i) => { if (l > len + 1e-6) { len = l; best = i; } });
  const a = s.points[best], b = s.points[(best + 1) % s.points.length], q = Math.PI / 2;
  let y = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  y -= Math.round(y / q) * q;
  return Math.abs(y) < 1e-9 ? 0 : y;
}
type Ext = { u0: number; u1: number; v0: number; v1: number };
const axes = (yaw: number): [Pt, Pt] => { const c = Math.cos(yaw), s = Math.sin(yaw); return [[c, -s], [s, c]]; };
function extent(points: Pt[], [U, V]: [Pt, Pt]): Ext {
  const e = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity };
  for (const [x, z] of points) {
    const u = x * U[0] + z * U[1], v = x * V[0] + z * V[1];
    e.u0 = Math.min(e.u0, u); e.u1 = Math.max(e.u1, u); e.v0 = Math.min(e.v0, v); e.v1 = Math.max(e.v1, v);
  }
  return e;
}

// How far each item has to move. The first item is the reference and stays; directions are its own: "row" runs along it
// (left to right), "column" from its top edge to its bottom edge. Equal gaps keep the two outermost items where they are.
export function arrangeBy(items: { yaw: number; corners: Pt[] }[], op: ArrangeOp, gap: number, square = false): { by?: Pt[]; error?: string } {
  if (items.length < 2) return { error: 'Select at least two items first (Ctrl + click).' };
  const A = axes(items[0].yaw), ext = items.map((it) => extent(it.corners, A));
  const du = items.map(() => 0), dv = items.map(() => 0), all = items.map((_, i) => i), f = ext[0];
  if (op === 'top') all.forEach((i) => { dv[i] = f.v0 - ext[i].v0; });
  else if (op === 'bottom') all.forEach((i) => { dv[i] = f.v1 - ext[i].v1; });
  else if (op === 'middle') all.forEach((i) => { dv[i] = (f.v0 + f.v1 - ext[i].v0 - ext[i].v1) / 2; });
  else if (op === 'left') all.forEach((i) => { du[i] = f.u0 - ext[i].u0; });
  else if (op === 'right') all.forEach((i) => { du[i] = f.u1 - ext[i].u1; });
  else if (op === 'centre') all.forEach((i) => { du[i] = (f.u0 + f.u1 - ext[i].u0 - ext[i].u1) / 2; });
  else {
    const row = op === 'row' || op === 'evenRow', out = row ? du : dv;
    const lo = (i: number) => (row ? ext[i].u0 : ext[i].v0), hi = (i: number) => (row ? ext[i].u1 : ext[i].v1), mid = (i: number) => lo(i) + hi(i);
    if (op === 'evenRow' || op === 'evenColumn') {
      if (items.length < 3) return { error: 'Equal gaps need at least three items.' };
      const o = all.slice().sort((a, b) => mid(a) - mid(b)), last = o[o.length - 1];
      const free = hi(last) - lo(o[0]) - o.reduce((s, i) => s + hi(i) - lo(i), 0);
      if (free < -1e-6) return { error: 'The items need more room than there is between the two outermost ones. Move those further apart first.' };
      let edge = hi(o[0]);
      for (const i of o.slice(1, -1)) { const m = edge + free / (o.length - 1) - lo(i); out[i] = m; edge = hi(i) + m; }
    } else {
      // the others line up on either side of the first item, in the order they are in now
      let edge = hi(0);
      for (const i of all.slice(1).filter((q) => mid(q) >= mid(0)).sort((a, b) => mid(a) - mid(b))) { const m = edge + gap - lo(i); out[i] = m; edge = hi(i) + m; }
      edge = lo(0);
      for (const i of all.slice(1).filter((q) => mid(q) < mid(0)).sort((a, b) => mid(b) - mid(a))) { const m = edge - gap - hi(i); out[i] = m; edge = lo(i) + m; }
      if (square) all.forEach((i) => { if (row) dv[i] = f.v0 - ext[i].v0; else du[i] = f.u0 - ext[i].u0; }); // sheds also share one straight edge
    }
  }
  const [U, V] = A;
  return { by: all.map((i) => [r3(du[i] * U[0] + dv[i] * V[0]), r3(du[i] * U[1] + dv[i] * V[1])] as Pt) };
}

export function arrange(d: Design, mods: ModuleSpec[], picks: Pick[], op: ArrangeOp, gap: number): { design?: Design; error?: string } {
  const items = picks.map((p) => footprint(d, mods, p)).filter(Boolean) as Foot<Pick>[];
  const sheds = items.length > 0 && items.every((i) => i.p.kind === 'shed');
  const r = arrangeBy(items, op, gap, sheds);
  if (!r.by) return { error: r.error };
  const who = items.map((i) => i.p), next = movePicks(d, who, r.by);
  // nothing is moved when any item would leave its shed or land on another item
  const moved = who.filter((_, i) => r.by![i][0] || r.by![i][1]);
  const err = moved.length ? moveClash(d, next, mods, moved) : null;
  if (err) return { error: `No space for that. ${err} Nothing was moved. ${sheds ? 'Place the sheds side by side or one behind the other first, or move one away.' : `Use a smaller gap, or move “${items[0].name}” (the first item selected) to make room.`}` };
  return { design: next };
}

// ---------- turning and resizing ----------
// Turns a shed clockwise (as seen on the map) about its middle, with everything on it.
export function rotateShed(d: Design, id: string, deg: number): Design {
  const shed = d.sheds.find((s) => s.id === id); if (!shed || !deg) return d;
  const [cx, cz] = polyCentre(shed.points), c = Math.cos(rad(deg)), s = Math.sin(rad(deg)), on = ridersOf(d, [id]);
  const spin = (x: number, z: number): Pt => [r3(cx + (x - cx) * c - (z - cz) * s), r3(cz + (x - cx) * s + (z - cz) * c)];
  const box = <T extends { id: string; x: number; z: number; rotation: number }>(kind: PickKind, l: T[]) => l.map((o) => { if (!on.has(kind + o.id)) return o; const [x, z] = spin(o.x, o.z); return { ...o, x, z, rotation: turn360(o.rotation + deg) }; });
  return {
    ...d,
    sheds: d.sheds.map((q) => (q.id === id ? { ...q, points: q.points.map(([x, z]) => spin(x, z)), ...(q.slopeAz != null ? { slopeAz: turn360(q.slopeAz + deg) } : {}) } : q)),
    keepouts: d.keepouts.map((k) => (on.has('keepout' + k.id) ? { ...k, points: k.points.map(([x, z]) => spin(x, z)) } : k)),
    blocks: d.blocks.map((b) => { if (!on.has('block' + b.id)) return b; const [x, z] = spin(b.x, b.z); return { ...b, x, z, azimuth: turn360(b.azimuth + deg) }; }),
    obstructions: box('obstruction', d.obstructions), walkways: box('walkway', d.walkways),
  };
}
// How far the first side is turned clockwise from east-west: 0 up to 180.
export function shedRotation(s: { points: Pt[] }): number {
  const [a, b] = s.points, v = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  return Math.round((((v % 180) + 180) % 180) * 100) / 100 % 180;
}
// Turns every shed to the direction of the first one, each by the smallest turn that does it.
export function matchDirection(d: Design, ids: string[]): Design {
  const first = d.sheds.find((s) => s.id === ids[0]); if (!first) return d;
  const want = shedYaw(first);
  return ids.slice(1).reduce((q, id) => {
    const s = q.sheds.find((x) => x.id === id); if (!s) return q;
    let deg = ((shedYaw(s) - want) * 180) / Math.PI;
    deg -= Math.round(deg / 90) * 90;
    return Math.abs(deg) < 0.005 ? q : rotateShed(q, id, deg);
  }, d);
}
// Length (first side) and width of a four-cornered shed with square corners; null for any other shape.
export function rectSize(s: { points: Pt[] }): { length: number; width: number } | null {
  const p = s.points; if (p.length !== 4) return null;
  const e = edgeLengths(p); if (Math.min(...e) < 0.01) return null;
  for (let i = 0; i < 4; i++) {
    const a = p[i], b = p[(i + 1) % 4], c = p[(i + 2) % 4];
    if (Math.abs((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (e[i] * e[(i + 1) % 4]) > 0.01) return null;
  }
  return { length: r2(e[0]), width: r2(e[1]) };
}
export function rectPoints(cx: number, cz: number, length: number, width: number, deg: number): Pt[] {
  const c = Math.cos(rad(deg)), s = Math.sin(rad(deg));
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Pt[]).map(([i, j]) => { const u = (i * length) / 2, v = (j * width) / 2; return [r3(cx + u * c - v * s), r3(cz + u * s + v * c)] as Pt; });
}
// The same rectangle with a new size: the middle, the turn and the order of the corners stay.
export function resizeRect(s: { points: Pt[] }, length: number, width: number): Pt[] {
  const [a, b, c] = s.points, m = polyCentre(s.points), l = Math.hypot(b[0] - a[0], b[1] - a[1]), w = Math.hypot(c[0] - b[0], c[1] - b[1]);
  const u: Pt = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], v: Pt = [(c[0] - b[0]) / w, (c[1] - b[1]) / w];
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Pt[]).map(([i, j]) => [r3(m[0] + (i * length * u[0] + j * width * v[0]) / 2), r3(m[1] + (i * length * u[1] + j * width * v[1]) / 2)] as Pt);
}

// ---------- copying ----------
export type CopyDir = 'right' | 'left' | 'down' | 'up';
// Copies sheds with everything on them. Each copy stands "gap" metres from the last one; places that are taken are skipped.
export function copySheds(d: Design, ids: string[], copies: number, gap: number, dir: CopyDir, uid: () => string): { design: Design; ids: string[]; error?: string } {
  const src = ids.map((id) => d.sheds.find((s) => s.id === id)).filter(Boolean) as Shed[];
  if (!src.length) return { design: d, ids: [] };
  if (d.sheds.length + src.length * copies > MAX_SHEDS) return { design: d, ids: [], error: `A design can hold at most ${MAX_SHEDS} sheds.` };
  const A = axes(shedYaw(src[0])), e = extent(src.flatMap((s) => s.points), A), across = dir === 'right' || dir === 'left';
  const size = across ? e.u1 - e.u0 : e.v1 - e.v0, sign = dir === 'right' || dir === 'down' ? 1 : -1, way = across ? A[0] : A[1];
  const on = ridersOf(d, src.map((s) => s.id));
  let next = d; const made: string[] = [];
  for (let n = 0, k = 1; n < copies && k <= copies + 200; k++) {
    const off = sign * k * (size + gap), dx = off * way[0], dz = off * way[1];
    const shift = (pts: Pt[]) => pts.map(([x, z]) => [r3(x + dx), r3(z + dz)] as Pt);
    const placed = src.map((s) => ({ ...s, points: shift(s.points) }));
    if (placed.some((s) => next.sheds.some((o) => shedsOverlap(s, o)))) continue;
    n++;
    for (const s of placed) {
      const id = uid(), name = nextName(s.name.replace(/\s*\d+$/, '') || 'Shed', next.sheds, 2), mine = (kind: PickKind, x: string) => on.get(kind + x) === s.id;
      const copy = <T extends { id: string; x: number; z: number; name: string }>(kind: PickKind, l: T[], word: string, all: T[]) => l.filter((o) => mine(kind, o.id)).reduce<T[]>((out, o) => [...out, { ...o, id: uid(), name: nextName(o.name.replace(/\s*\d+$/, '') || word, [...all, ...out]), x: r3(o.x + dx), z: r3(o.z + dz) }], []);
      next = {
        ...next,
        sheds: [...next.sheds, { ...s, id, name }],
        blocks: [...next.blocks, ...d.blocks.filter((b) => b.shedId === s.id).map((b, i) => ({ ...b, id: uid(), shedId: id, name: b.name.startsWith(s.name) ? name + b.name.slice(s.name.length) : `${name} · set ${i + 1}`, removed: [...b.removed], x: r3(b.x + dx), z: r3(b.z + dz) }))],
        obstructions: [...next.obstructions, ...copy('obstruction', d.obstructions, 'Obstruction', next.obstructions)],
        walkways: [...next.walkways, ...copy('walkway', d.walkways, 'Walkway', next.walkways)],
        keepouts: [...next.keepouts, ...d.keepouts.filter((q) => mine('keepout', q.id)).reduce<Keepout[]>((out, q) => [...out, { ...q, id: uid(), name: nextName('No-panel area', [...next.keepouts, ...out]), points: shift(q.points) }], [])],
      };
      made.push(id);
    }
  }
  return { design: next, ids: made };
}

// ---------- deleting ----------
// Removes the picked items. A shed takes everything on its roof with it.
export function removePicks(d: Design, picks: Pick[]): Design {
  const gone = new Set(picks.map((p) => p.kind + p.id));
  for (const k of ridersOf(d, picks.filter((p) => p.kind === 'shed').map((p) => p.id)).keys()) gone.add(k);
  const keep = <T extends { id: string }>(kind: PickKind, l: T[]) => l.filter((o) => !gone.has(kind + o.id));
  return { ...d, sheds: keep('shed', d.sheds), keepouts: keep('keepout', d.keepouts), blocks: keep('block', d.blocks), obstructions: keep('obstruction', d.obstructions), walkways: keep('walkway', d.walkways) };
}

// ---------- a new project from typed sizes ----------
// Sheds stand in rows from west to east, "gap" metres apart, "perRow" in each row; every row is lined up along its north
// edge and the next one starts "gap" metres south of the deepest shed. The whole group is centred on the site point.
export function layoutSheds(size: { length: number; width: number }[], gap: number, perRow = size.length): { x: number; z: number; length: number; width: number }[] {
  const n = Math.max(1, Math.round(perRow) || 1), out: { x: number; z: number; length: number; width: number }[] = [];
  let top = 0, wide = 0;
  for (let i = 0; i < size.length; i += n) {
    let x = 0, deep = 0;
    for (const s of size.slice(i, i + n)) { out.push({ x: x + s.length / 2, z: top + s.width / 2, ...s }); x += s.length + gap; deep = Math.max(deep, s.width); }
    wide = Math.max(wide, x - gap); top += deep + gap;
  }
  return out.map((o) => ({ ...o, x: r3(o.x - wide / 2), z: r3(o.z - (top - gap) / 2) }));
}
