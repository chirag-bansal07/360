import type { Block, Design, Keepout, LossSettings, ModuleSpec, Obstruction, Pt, Shed, Walkway } from './types';
import { BLOCK_H, findModule, LEGS, steelOf, structureOf, STRUCTURE_BRAND } from './catalog';

export const rad = (d: number) => (d * Math.PI) / 180;
export const PANEL_THICK = 0.04;
export const ROOF_CLEARANCE = 0.1; // panels sit this far above the shed roof, unless they stand on a home stand
export const clearanceOf = (b: Block) => (structureOf(b).home ? b.clearance : undefined) ?? ROOF_CLEARANCE;

export type Slot = { key: string; r: number; c: number; lx: number; ly: number; lz: number };
export type Layout = { Lu: number; Lv: number; width: number; depth: number; tilt: number; slots: Slot[]; topY: number };

// Position of every panel slot in the block's own frame.
// Local x runs along a row, local z points the way the panels face (down the slope), y is up.
export function blockLayout(b: Block, m: ModuleSpec): Layout {
  const Lu = b.orientation === 'portrait' ? m.width : m.length;
  const Lv = b.orientation === 'portrait' ? m.length : m.width;
  const t = rad(b.tilt);
  const rows = Math.max(1, Math.round(b.rows)), cols = Math.max(1, Math.round(b.cols));
  const colOff = (c: number) => c * (Lu + b.gapH) + (b.aisleColsEvery > 0 ? Math.floor(c / b.aisleColsEvery) * b.aisleColsGap : 0);
  const rowExtra = (r: number) => (b.aisleRowsEvery > 0 ? Math.floor(r / b.aisleRowsEvery) * b.aisleRowsGap : 0);
  const width = colOff(cols - 1) + Lu;
  const flush = b.mounting === 'flush';
  // flush: rows measured along the slope. rows: each row tilts by itself, spacing measured on the ground.
  const rowOff = (r: number) => (flush ? r * (Lv + b.gapV) + rowExtra(r) : r * (Lv * Math.cos(t) + b.gapV) + rowExtra(r));
  const span = rowOff(rows - 1) + (flush ? Lv : Lv * Math.cos(t));
  const depth = flush ? span * Math.cos(t) : span;
  // a set with its own tilt on a sloped roof: every panel is lifted just clear of the roof under it
  const [ru, rv] = (!flush && b.roofRise) || [0, 0];
  const lift = ((Lv * Math.cos(t)) / 2) * Math.abs(Math.tan(t) + rv) + (Lu / 2) * Math.abs(ru);
  const slots: Slot[] = [];
  let topY = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lx = colOff(c) + Lu / 2 - width / 2;
      let lz: number, ly: number;
      if (flush) {
        const s = rowOff(r) + Lv / 2;
        lz = (s - span / 2) * Math.cos(t);
        ly = b.mountHeight + (span - s) * Math.sin(t);
      } else {
        lz = rowOff(r) + (Lv * Math.cos(t)) / 2 - span / 2;
        ly = b.mountHeight + lx * ru + lz * rv + lift;
      }
      topY = Math.max(topY, ly + (Lv / 2) * Math.sin(t));
      slots.push({ key: `${r}-${c}`, r, c, lx, ly, lz });
    }
  }
  return { Lu, Lv, width, depth, tilt: t, slots, topY };
}

// ---------- the traditional home stand: a front and a back leg ----------
// How far the outer legs stand in from the ends of the steel they carry. beams = level beams along the rows, under panels on their long side.
export const legInset = (len: number, beams: boolean) => (beams ? Math.max(0.1, Math.min(0.9, len * 0.2)) : Math.max(0.1, Math.min(0.6, len * 0.15)));
export const PURLIN_AT = 0.28, RAFTER_END = 0.08; // purlins sit this share of a panel from its middle; rafters go on a little past them
const MAX_LEG_TILT = 45, MAX_BACK = 12, r4 = (v: number) => Math.round(v * 1e4) / 1e4;
// Along the slope, in metres: table = the panels, run = from the front to the back leg, edge = from the lowest panel edge to the front leg.
// drop = from the panels down to the head of a leg, foot = concrete block and base plate.
export type LegPlan = { front: number; back: number; tilt: number; clearance: number; maxBack: number; table: number; run: number; edge: number; drop: number; foot: number; error: '' | 'order' | 'steep' | 'low' };
// Tilt and height that follow from the two leg lengths. Lengths that cannot be built are reported, and brought to the nearest that can.
export function legPlan(b: Block, m: ModuleSpec): LegPlan {
  const beams = b.orientation === 'landscape', Lv = beams ? m.width : m.length, n = b.mounting === 'flush' ? Math.max(1, Math.round(b.rows)) - 1 : 0, h = steelOf(b)!;
  const between = n * (Lv + b.gapV) + (b.aisleRowsEvery > 0 ? Math.floor(n / b.aisleRowsEvery) * b.aisleRowsGap : 0);
  const len = between + (beams ? Lv : 2 * (PURLIN_AT * Lv + RAFTER_END)), inset = legInset(len, beams), run = len - 2 * inset, edge = (between + Lv - len) / 2 + inset;
  const front = b.legFront ?? LEGS.front, wish = b.legBack ?? LEGS.back, maxBack = Math.min(MAX_BACK, front + run * Math.sin(rad(MAX_LEG_TILT)));
  const back = Math.max(front, Math.min(maxBack, wish)), t = Math.asin((back - front) / run), drop = PANEL_THICK / 2 + h.purlin[0] + h.rafter[0], foot = BLOCK_H + h.plate;
  const clear = front + foot + drop * Math.cos(t) - edge * Math.sin(t);
  return { front, back: r4(back), tilt: r4((t * 180) / Math.PI), clearance: r4(Math.max(0.05, clear)), maxBack, table: between + Lv, run, edge, drop, foot, error: wish < front - 1e-6 ? 'order' : wish > maxBack + 1e-4 ? 'steep' : clear < 0.05 ? 'low' : '' };
}
export const backLegFor = (p: LegPlan, tilt: number) => r4(p.front + p.run * Math.sin(rad(tilt)));
export const onLegs = (b: Block, m: ModuleSpec): Block => { const p = legPlan(b, m); return { ...b, legFront: p.front, legBack: p.back, tilt: p.tilt, clearance: p.clearance, ownTilt: false }; };

// three.js rotation about the vertical axis for a compass azimuth
export const blockYaw = (azimuth: number) => Math.PI - rad(azimuth);

export function toWorld(x: number, z: number, yaw: number, lx: number, lz: number): [number, number] {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [x + lx * c + lz * s, z - lx * s + lz * c];
}

// ---------- outlines (sheds and no-panel areas) ----------
export function polyArea(p: Pt[]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
  return Math.abs(a) / 2;
}
export const edgeLengths = (p: Pt[]) => p.map((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); });
export const polyPerimeter = (p: Pt[]) => edgeLengths(p).reduce((s, l) => s + l, 0);
export function polyCentre(p: Pt[]): Pt {
  return [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];
}
// A place on the roof for a new item: the middle, or for an L or U shape (whose middle may lie outside) the place farthest from every edge.
export function insidePoint(p: Pt[]): Pt {
  const c = polyCentre(p);
  if (pointInPoly(c[0], c[1], p)) return c;
  const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0;
  let best = p[0], far = -1;
  for (let i = 1; i < 40; i++) for (let j = 1; j < 40; j++) {
    const x = x0 + (w * i) / 40, z = z0 + (h * j) / 40;
    if (!pointInPoly(x, z, p)) continue;
    const d = distToEdges(x, z, p);
    if (d > far + 1e-9) { far = d; best = [x, z]; }
  }
  return best;
}
export function pointInPoly(x: number, z: number, p: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i], [xj, zj] = p[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function distToSeg(x: number, z: number, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)) : 0;
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}
export function distToEdges(x: number, z: number, p: Pt[]) {
  let d = Infinity;
  for (let i = 0; i < p.length; i++) d = Math.min(d, distToSeg(x, z, p[i], p[(i + 1) % p.length]));
  return d;
}
function segsCross(a: Pt, b: Pt, c: Pt, d: Pt) {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}
function edgesCross(a: Pt[], b: Pt[]) {
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) {
    if (segsCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true;
  }
  return false;
}
export const polysOverlap = (a: Pt[], b: Pt[]) => edgesCross(a, b) || pointInPoly(a[0][0], a[0][1], b) || pointInPoly(b[0][0], b[0][1], a);

// Facing direction that lines the panel rows up with the longest edge of the shed, leaning south.
export function shedAzimuth(shed: Shed): number {
  const p = shed.points;
  let best = 0, len = -1;
  edgeLengths(p).forEach((l, i) => { if (l > len) { len = l; best = i; } });
  const a = p[best], b = p[(best + 1) % p.length];
  let az = (Math.atan2(-(b[1] - a[1]), -(b[0] - a[0])) * 180) / Math.PI; // direction at right angles to the edge
  az = ((az % 360) + 360) % 360;
  if (az < 90 || az > 270) az = (az + 180) % 360; // pick the side nearer south
  return Math.round(az * 100) / 100;
}

// A home stand tilts its panels, so it faces the side of the roof that is nearest to south, whichever side is the long one.
export function southAzimuth(shed: Shed): number {
  const a = shedAzimuth(shed);
  return [a, a + 90, a + 270].map((v) => Math.round((v % 360) * 100) / 100).sort((p, q) => Math.abs(p - 180) - Math.abs(q - 180))[0];
}

// ---------- a roof with two slopes ----------
// A place on the outline is a number: 2 = corner 2 (counted from 0), 2.5 = halfway from corner 2 to the next one. So the ridge
// keeps its place when the shed is moved, turned, resized or copied.
export const outlineAt = (p: Pt[], at: number): Pt => { const n = p.length, i = Math.floor(at), t = at - i, a = p[i % n], b = p[(i + 1) % n]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
export function nearOutline(p: Pt[], x: number, z: number): number {
  let best = 0, least = Infinity;
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))), far = Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
    if (far < least - 1e-9) { least = far; best = (i + t) % p.length; }
  });
  return Math.round(best * 1e5) / 1e5 % p.length;
}
export type Line = [Pt, Pt];
// How far a point lies beside a line: positive on its right-hand side on the map (looking from the first point to the second).
export const beside = ([a, b]: Line, x: number, z: number) => ((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
// The outline with an extra point wherever it crosses the line, and only the part of it on one side of the line.
function split(p: Pt[], line: Line, keep: (d: number) => boolean): Pt[] {
  return p.flatMap((q, i) => {
    const r = p[(i + 1) % p.length], d = beside(line, q[0], q[1]), e = beside(line, r[0], r[1]), out: Pt[] = keep(d) ? [q] : [];
    if ((d > 1e-6 && e < -1e-6) || (d < -1e-6 && e > 1e-6)) out.push([q[0] + ((r[0] - q[0]) * d) / (d - e), q[1] + ((r[1] - q[1]) * d) / (d - e)]);
    return out;
  });
}
export const bendAt = (p: Pt[], line: Line | null) => (line ? split(p, line, () => true) : p);
export const cutAt = (p: Pt[], line: Line, side: 1 | -1) => split(p, line, (d) => d * side > -1e-6);

// The two sides of a roof with a ridge, each as a shed of its own with one slope: same id and name, its own outline, direction and
// lowest height. Any other roof is its own only part. Everything that lies on a roof is worked out on one of these parts.
export function roofParts(shed: Shed): Shed[] {
  if (!shed.ridge) return [shed];
  const { ridge, ...one } = shed, tilt = Math.min(60, shed.tilt || 0), line: Line = [outlineAt(shed.points, ridge[0]), outlineAt(shed.points, ridge[1])], [a, b] = line;
  if (!(tilt > 0) || shed.points.length < 3 || Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5) return [one];
  const sides = ([1, -1] as const).map((s) => ({ s, points: cutAt(shed.points, line, s) }));
  if (sides.some((q) => q.points.length < 3 || polyArea(q.points) < 0.5)) return [one];
  const rise = sides.map((q) => Math.max(...q.points.map((p) => Math.abs(beside(line, p[0], p[1])))) * Math.tan(rad(tilt))), top = shed.height + Math.max(...rise);
  return sides.map(({ s, points }, i) => {
    const az = (Math.atan2(-(b[1] - a[1]) * s, -(b[0] - a[0]) * s) * 180) / Math.PI; // down from the ridge, at right angles to it
    return { ...one, points, height: top - rise[i], slopeAz: (Math.round((((az % 360) + 360) % 360) * 100) / 100) % 360 };
  });
}
export const ridgeOf = (shed: Shed): Line | null => (shed.ridge && roofParts(shed).length > 1 ? [outlineAt(shed.points, shed.ridge[0]), outlineAt(shed.points, shed.ridge[1])] : null);
// The part of the roof a point lies on.
export function partAt(shed: Shed, x: number, z: number): Shed {
  const parts = roofParts(shed);
  return parts.length < 2 ? parts[0] : parts[beside([outlineAt(shed.points, shed.ridge![0]), outlineAt(shed.points, shed.ridge![1])], x, z) >= 0 ? 0 : 1];
}

// Where a straight line meets the outline: the two outermost places.
function across(p: Pt[], o: Pt, d: Pt): [number, number] | null {
  const hits: { t: number; at: number }[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], ex = b[0] - a[0], ez = b[1] - a[1], det = d[0] * ez - d[1] * ex;
    if (Math.abs(det) < 1e-9) return;
    const t = ((a[0] - o[0]) * ez - (a[1] - o[1]) * ex) / det, u = ((a[0] - o[0]) * d[1] - (a[1] - o[1]) * d[0]) / det;
    if (u >= -1e-9 && u <= 1 + 1e-9) hits.push({ t, at: Math.round((i + Math.max(0, Math.min(1, u))) * 1e5) / 1e5 % p.length });
  });
  hits.sort((q, r) => q.t - r.t);
  return hits.length > 1 && hits[hits.length - 1].t - hits[0].t > 0.5 ? [hits[0].at, hits[hits.length - 1].at] : null;
}
// The ridge that is already in the outline: on a gable end the corner under the ridge lies on the straight line between the two eaves
// corners. With two such corners (six in all) the ridge joins them; with one, it runs from there straight across. Null when there is none.
export function cornerRidge(p: Pt[]): [number, number] | null {
  const n = p.length; if (n < 5) return null;
  const turn = (i: number) => { const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]]; return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])); };
  const mid = p.map((_, i) => i).filter((i) => turn(i) < rad(20)), all = polyArea(p);
  const evenness = (r: [number, number]) => { const line: Line = [outlineAt(p, r[0]), outlineAt(p, r[1])], half = polyArea(cutAt(p, line, 1)) / all; return pointInPoly((line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2, p) ? Math.min(half, 1 - half) : 0; };
  const pairs = mid.flatMap((i, k) => mid.slice(k + 1).map((j): [number, number] => [i, j]));
  if (mid.length === 1) { const i = mid[0], a = p[(i + n - 1) % n], c = p[(i + 1) % n], r = across(p, p[i], [-(c[1] - a[1]), c[0] - a[0]]); if (r) pairs.push(r); }
  const best = pairs.map((r) => ({ r, e: evenness(r) })).sort((q, r) => r.e - q.e)[0];
  return best && best.e > 0.25 ? best.r : null;
}
// A ridge through the middle of the roof, along its long side, or the other way.
export function middleRidge(p: Pt[], other = false): [number, number] | null {
  const e = edgeLengths(p);
  if (p.length === 4) return e[1] + e[3] >= e[0] + e[2] !== other ? [0.5, 2.5] : [1.5, 3.5];
  const i = e.indexOf(Math.max(...e)), a = p[i], b = p[(i + 1) % p.length], d: Pt = [b[0] - a[0], b[1] - a[1]];
  let s = 0, x = 0, z = 0; // centre of the area
  p.forEach((q, k) => { const r = p[(k + 1) % p.length], c = q[0] * r[1] - r[0] * q[1]; s += c; x += (q[0] + r[0]) * c; z += (q[1] + r[1]) * c; });
  return across(p, [x / (3 * s), z / (3 * s)], other ? [-d[1], d[0]] : d);
}

// Height of the shed roof above ground at a point. Each part of the roof is one flat plane:
// lowest at the edge it slopes down towards, rising by the tilt away from that edge.
export function shedRoofY(whole: Shed, x: number, z: number): number {
  const shed = whole.ridge ? partAt(whole, x, z) : whole;
  const t = rad(Math.max(0, Math.min(60, shed.tilt || 0)));
  if (!t) return shed.height;
  const a = rad(shed.slopeAz ?? 180), ux = -Math.sin(a), uz = Math.cos(a); // uphill direction on the plan
  let min = Infinity;
  for (const [px, pz] of shed.points) min = Math.min(min, px * ux + pz * uz);
  return shed.height + Math.tan(t) * (x * ux + z * uz - min);
}
// The shed whose roof is under a point (the highest one if outlines overlap), or null on open ground. On a roof with a ridge: the side of it.
export function shedUnder(d: { sheds?: Shed[] }, x: number, z: number): Shed | null {
  let best: Shed | null = null;
  for (const s of d.sheds || []) if (s.points.length >= 3 && pointInPoly(x, z, s.points) && (!best || shedRoofY(s, x, z) > shedRoofY(best, x, z))) best = s;
  return best && partAt(best, x, z);
}
// Unit vector at right angles to the roof surface (of one part of a roof), pointing up.
export function shedNormal(shed: Shed): [number, number, number] {
  const t = Math.tan(rad(Math.max(0, Math.min(60, shed.tilt || 0))));
  const a = rad(shed.slopeAz ?? 180), gx = -Math.sin(a) * t, gz = Math.cos(a) * t, len = Math.hypot(gx, 1, gz);
  return [-gx / len, 1 / len, -gz / len];
}
// Turns a vector the same way the roof is tipped away from level (the rotation that takes "straight up" to the roof normal).
export function tipToRoof(shed: Shed, a: [number, number, number]): [number, number, number] {
  const n = shedNormal(shed);
  const kx = n[2], kz = -n[0], s = Math.hypot(kx, kz); // axis = up x normal
  if (s < 1e-9) return a;
  const ux = kx / s, uz = kz / s, c = n[1];
  const dot = ux * a[0] + uz * a[2];
  const cx = -uz * a[1], cy = uz * a[0] - ux * a[2], cz = ux * a[1]; // axis x a
  return [a[0] * c + cx * s + ux * dot * (1 - c), a[1] * c + cy * s, a[2] * c + cz * s + uz * dot * (1 - c)];
}
// Corners of an obstruction or walkway as seen on the plan. On a sloped roof the item is tipped with the roof,
// so it covers a little less of the plan than its own width and length.
export function boxPlan(d: { sheds?: Shed[] }, o: { x: number; z: number; w: number; l: number; rotation: number }): Pt[] {
  const yaw = -rad(o.rotation), roof = shedUnder(d, o.x, o.z);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => {
    const [dx, dz] = toWorld(0, 0, yaw, (sx * o.w) / 2, (sz * o.l) / 2);
    if (!roof) return [o.x + dx, o.z + dz] as Pt;
    const v = tipToRoof(roof, [dx, 0, dz]);
    return [o.x + v[0], o.z + v[2]] as Pt;
  });
}
export const shedTopY = (shed: Shed) => Math.max(shed.height, ...roofParts(shed).flatMap((q) => q.points.map(([x, z]) => shedRoofY(q, x, z))));

// Rows, columns and centre that fill the shed (inside its edge margin) for the block's current settings.
export function fitBlock(b: Block, shed: Shed, m: ModuleSpec): Pick<Block, 'rows' | 'cols' | 'x' | 'z' | 'mountHeight'> {
  const yaw = blockYaw(b.azimuth), c = Math.cos(yaw), s = Math.sin(yaw);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [wx, wz] of shed.points) {
    const lx = wx * c - wz * s, lz = wx * s + wz * c;
    minX = Math.min(minX, lx); maxX = Math.max(maxX, lx); minZ = Math.min(minZ, lz); maxZ = Math.max(maxZ, lz);
  }
  const availW = maxX - minX - 2 * shed.setback, availD = maxZ - minZ - 2 * shed.setback;
  const mountHeight = shed.height + clearanceOf(b);
  const probe = { ...b, mountHeight };
  let cols = 1, rows = 1;
  while (cols < 400 && blockLayout({ ...probe, rows: 1, cols: cols + 1 }, m).width <= availW + 1e-6) cols++;
  while (rows < 200 && blockLayout({ ...probe, rows: rows + 1, cols: 1 }, m).depth <= availD + 1e-6) rows++;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  return { rows, cols, x: Math.round((cx * c + cz * s) * 1000) / 1000, z: Math.round((-cx * s + cz * c) * 1000) / 1000, mountHeight };
}

// Which slots really hold a panel. For a block tied to a shed, a slot counts only when the whole
// panel lies inside the shed outline (minus the edge margin) and touches no no-panel area. On a roof with a ridge the set
// belongs to the side its middle is on, and the edge margin is kept along the ridge too.
export function blockSlots(b: Block, m: ModuleSpec, d: { sheds?: Shed[]; keepouts?: Keepout[] }) {
  const L = blockLayout(b, m);
  const removed = new Set(b.removed);
  const whole = b.shedId ? (d.sheds || []).find((s) => s.id === b.shedId) : null, shed = whole && partAt(whole, b.x, b.z);
  const keepouts = d.keepouts || [];
  let usable = L.slots;
  if (shed || keepouts.length) {
    const yaw = blockYaw(b.azimuth), hu = L.Lu / 2, hv = (L.Lv * Math.cos(L.tilt)) / 2;
    usable = L.slots.filter((s) => {
      const rect: Pt[] = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]].map(([du, dv]) => toWorld(b.x, b.z, yaw, s.lx + du, s.lz + dv));
      if (shed) {
        for (const [x, z] of rect) if (!pointInPoly(x, z, shed.points) || distToEdges(x, z, shed.points) < shed.setback - 1e-4) return false;
        if (edgesCross(rect, shed.points)) return false;
        if (shed.points.some(([x, z]) => pointInPoly(x, z, rect) || distToEdges(x, z, rect) < shed.setback - 1e-4)) return false; // a notch may point at the middle of a panel
      }
      for (const k of keepouts) if (k.points.length >= 3 && polysOverlap(rect, k.points)) return false;
      return true;
    });
  }
  return { L, active: usable.filter((s) => !removed.has(s.key)), ghost: usable.filter((s) => removed.has(s.key)), usable: usable.length };
}

export const activeCount = (b: Block, m: ModuleSpec, d: { sheds?: Shed[]; keepouts?: Keepout[] }) => blockSlots(b, m, d).active.length;

export function designTotals(d: Design, mods: ModuleSpec[]) {
  let modules = 0, kwp = 0;
  const byModule: Record<string, { name: string; qty: number }> = {};
  const byStructure: Record<string, { name: string; qty: number }> = {};
  for (const b of d.blocks) {
    const m = findModule(mods, b.moduleId);
    const n = activeCount(b, m, d);
    modules += n; kwp += (n * m.watt) / 1000;
    byModule[m.id] = { name: m.name, qty: (byModule[m.id]?.qty || 0) + n };
    const st = structureOf(b), sn = `${STRUCTURE_BRAND} · ${st.name} (${st.orientation}${st.tilt || st.home ? `, ${Math.round(b.tilt * 10) / 10}° tilt` : ''}${st.legs ? `, legs ${Math.round(b.legFront! * 100) / 100} m front and ${Math.round(b.legBack! * 100) / 100} m back` : st.home ? `, ${Math.round(clearanceOf(b) * 100) / 100} m clear` : ''})`;
    if (n) byStructure[sn] = { name: sn, qty: (byStructure[sn]?.qty || 0) + n };
  }
  const acKw = d.inverter.kw * d.inverter.qty;
  const walkwayLength = d.walkways.reduce((s, w) => s + w.l, 0);
  const shedArea = (d.sheds || []).reduce((s, sh) => s + polyArea(sh.points), 0);
  return { modules, kwp, acKw, ratio: acKw > 0 ? kwp / acKw : 0, byModule: Object.values(byModule), byStructure: Object.values(byStructure), walkwayLength, shedArea };
}

export function designBounds(d: Design, mods: ModuleSpec[]) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  const pt = (wx: number, wz: number) => { minX = Math.min(minX, wx); maxX = Math.max(maxX, wx); minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz); };
  const add = (x: number, z: number, yaw: number, hw: number, hl: number) => {
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const [wx, wz] = toWorld(x, z, yaw, sx * hw, sz * hl); pt(wx, wz); }
  };
  for (const s of [...(d.sheds || []), ...(d.keepouts || [])]) for (const [x, z] of s.points) pt(x, z);
  for (const b of d.blocks) {
    if (b.shedId && (d.sheds || []).some((s) => s.id === b.shedId)) continue; // the shed outline already covers it
    const L = blockLayout(b, findModule(mods, b.moduleId)); add(b.x, b.z, blockYaw(b.azimuth), L.width / 2, L.depth / 2);
  }
  for (const o of [...d.obstructions, ...d.walkways] as (Obstruction | Walkway)[]) add(o.x, o.z, -rad(o.rotation), o.w / 2, o.l / 2);
  if (!isFinite(minX)) return { cx: 0, cz: 0, size: 60, w: 40, h: 40, empty: true };
  return { cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, size: Math.max(maxX - minX, maxZ - minZ, 10), w: Math.max(maxX - minX, 6), h: Math.max(maxZ - minZ, 6), empty: false };
}

// ---------- do the calculated figures still belong to this layout? ----------
// The same text for the same content: keys in alphabetical order (the database stores them in an order of its own), names left out.
export function plainText(v: any, names = false): string {
  if (Array.isArray(v)) return `[${v.map((x) => plainText(x, names)).join()}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined && (names || k !== 'name')).sort().map((k) => `${k}:${plainText(v[k], names)}`).join()}}`;
  return JSON.stringify(v ?? null);
}
export function hashOf(text: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(36) + (a >>> 0).toString(36);
}
const layoutOf = (d: Design) => [d.blocks, d.obstructions, d.inverter, d.sheds || [], d.keepouts || []];
// Everything the yearly figures depend on: the layout, the size and watt of the modules used, and the loss values.
export function designSignature(d: Design, mods: ModuleSpec[], losses: LossSettings): string {
  const used = [...new Set(d.blocks.map((b) => b.moduleId))].sort().map((id) => { const m = findModule(mods, id); return [id, m.watt, m.length, m.width]; });
  const { degradation, ...first } = losses; // the yearly ageing does not change the first year
  return `v2:${hashOf(plainText([layoutOf(d), used, first]))}`;
}
export function isStale(d: Design, mods: ModuleSpec[], losses?: LossSettings | null): boolean {
  const r = d.results;
  if (!r) return false;
  if (Math.abs(r.kwp - designTotals(d, mods).kwp) > 0.0005) return true; // another number of panels, or another watt
  if (r.signature?.startsWith('v2:')) return !!losses && r.signature !== designSignature(d, mods, losses);
  try { return plainText(JSON.parse(r.signature)) !== plainText(layoutOf(d)); } catch { return true; } // calculated before December 2026: only the layout was noted
}
