// The AR view of a home: what is shown on the roof, and the sums that lay the drawing over the real roof.
// Pure maths, no screen code. Model axes: x = east, y = up, z = south, in metres; the origin is the middle of the roof, on its surface.
import type { Design, ModuleSpec, Pt, Shed } from './types';
import { findModule } from './catalog';
import { bendAt, blockSlots, blockYaw, PANEL_THICK, ridgeOf, shedRoofY } from './geometry';
import { mountParts, type PartKind, type V3 } from './mount';

export type ArBox = { kind: PartKind | 'panel'; turned?: boolean; at: V3; x: V3; y: V3; z: V3 }; // turned = the panel lies on its long side
export type ArModel = { roof: { id: string; name: string; flat: boolean }; edge: V3[]; boxes: ArBox[]; panels: number; kwp: number; radius: number; big: boolean }; // big = too much for a phone: nothing is drawn
export const AR_MAX_PANELS = 400;
export const AR_MAX_BOXES = 2500; // panels and steel together: at most about 3.8 MB as a file; the host answers with 4.5 MB at most

// The roofs that carry panels, the one with the most panels first.
export function arRoofs(d: Design, mods: ModuleSpec[]): { shed: Shed; panels: number }[] {
  return d.sheds.map((shed) => ({ shed, panels: d.blocks.filter((b) => b.shedId === shed.id).reduce((n, b) => n + blockSlots(b, findModule(mods, b.moduleId), d).active.length, 0) }))
    .filter((r) => r.panels > 0).sort((a, b) => b.panels - a.panels);
}

export function arModel(d: Design, mods: ModuleSpec[], roofId: string): ArModel | null {
  const shed = d.sheds.find((s) => s.id === roofId);
  if (!shed) return null;
  const xs = shed.points.map((p) => p[0]), zs = shed.points.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2, base = shed.height;
  const boxes: ArBox[] = [];
  let panels = 0, kwp = 0, big = false;
  for (const b of d.blocks) {
    if (b.shedId !== shed.id) continue;
    const m = findModule(mods, b.moduleId), { L, active } = blockSlots(b, m, d);
    panels += active.length; kwp += (active.length * m.watt) / 1000;
    if (panels > AR_MAX_PANELS) big = true;
    if (big) continue;
    const yaw = blockYaw(b.azimuth), c = Math.cos(yaw), s = Math.sin(yaw);
    const turn = ([x, y, z]: V3): V3 => [x * c + z * s, y, -x * s + z * c];
    const put = (p: ArBox) => { const [x, y, z] = turn(p.at); boxes.push({ ...p, at: [x + b.x - cx, y - base, z + b.z - cz], x: turn(p.x), y: turn(p.y), z: turn(p.z) }); };
    const st = Math.sin(L.tilt), ct = Math.cos(L.tilt);
    for (const q of active) put({ kind: 'panel', turned: b.orientation === 'landscape', at: [q.lx, q.ly, q.lz], x: [L.Lu, 0, 0], y: [0, ct * PANEL_THICK, st * PANEL_THICK], z: [0, -st * L.Lv, ct * L.Lv] });
    mountParts(b, L, active, AR_MAX_BOXES - boxes.length).forEach(put);
    if (boxes.length > AR_MAX_BOXES) big = true;
  }
  if (big) boxes.length = 0;
  const edge = bendAt(shed.points, ridgeOf(shed)).map(([x, z]): V3 => [x - cx, shedRoofY(shed, x, z) - base, z - cz]);
  return { roof: { id: shed.id, name: shed.name, flat: !((shed.tilt || 0) > 0) }, edge, boxes, panels, kwp, big, radius: Math.max(...edge.map((p) => Math.hypot(p[0], p[2]))) };
}

// ---------- the corners the user marks ----------
export type Corner = { at: V3; name: string }; // name = its compass direction seen from the middle of the roof
const WAYS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
// The corners in the order in which they are marked: 1 is the most north-western one, then clockwise as on a map. Points on a straight side are no corners.
export function roofCorners(edge: V3[]): Corner[] {
  let area = 0;
  edge.forEach((p, i) => { const q = edge[(i + 1) % edge.length]; area += p[0] * q[2] - q[0] * p[2]; });
  const round = area > 0 ? [...edge] : [...edge].reverse(), n = round.length, side = (i: number) => [0, 2].map((k) => round[(i + 1) % n][k] - round[i][k]);
  const pts = round.filter((_, i) => { const a = side((i + n - 1) % n), b = side(i); return Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])) > 0.2; });
  if (pts.length < 3) return [];
  const w = Math.max(...pts.map((p) => Math.abs(p[0]))) || 1, h = Math.max(...pts.map((p) => Math.abs(p[2]))) || 1;
  const first = pts.reduce((m, p, i) => (p[0] / w + p[2] / h < pts[m][0] / w + pts[m][2] / h - 1e-6 ? i : m), 0);
  return pts.map((_, i) => pts[(first + i) % pts.length]).map((at) => ({ at, name: WAYS[Math.round(((Math.atan2(at[0] / w, -at[2] / h) * 180) / Math.PI + 360) / 45) % 8] }));
}

// ---------- laying the drawing over the roof ----------
export type Pose = { yaw: number; x: number; y: number; z: number };
export const place = (p: Pose, [x, y, z]: V3): V3 => { const c = Math.cos(p.yaw), s = Math.sin(p.yaw); return [x * c + z * s + p.x, y + p.y, -x * s + z * c + p.z]; };
// The turn that takes a direction of the model to a direction in the room.
export const turnTo = (model: Pt, room: Pt) => Math.atan2(room[0] * model[1] - room[1] * model[0], room[0] * model[0] + room[1] * model[1]);
// The position and turn (upright, never tipped or stretched) that bring the model points closest to the places marked in the room.
export function solvePose(model: V3[], room: V3[]): Pose {
  const n = model.length, mid = (l: V3[], k: number) => l.reduce((t, p) => t + p[k], 0) / n;
  const m = [0, 1, 2].map((k) => mid(model, k)), w = [0, 1, 2].map((k) => mid(room, k));
  let dot = 0, turn = 0;
  model.forEach((p, i) => {
    const mx = p[0] - m[0], mz = p[2] - m[2], wx = room[i][0] - w[0], wz = room[i][2] - w[2];
    dot += wx * mx + wz * mz; turn += wx * mz - wz * mx;
  });
  const yaw = Math.atan2(turn, dot), [x, y, z] = place({ yaw, x: 0, y: 0, z: 0 }, m as V3);
  return { yaw, x: w[0] - x, y: w[1] - y, z: w[2] - z };
}
const flat = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
export type Fit = { pose: Pose; off: number[]; most: number }; // off = how far each mark lies from its corner of the laid drawing, in metres
export function fitMarks(model: V3[], room: V3[]): Fit {
  const pose = solvePose(model, room), off = model.map((p, i) => flat(place(pose, p), room[i]));
  return { pose, off, most: Math.max(...off) };
}
// Which mark is the wrong one: without it, the others fit best. One wrong mark pulls the whole drawing along, so the largest gap can be at another corner.
export function wrongMark(model: V3[], room: V3[]): number {
  const f = fitMarks(model, room), left = model.length < 4 ? f.off.map((v) => -v) : model.map((_, i) => fitMarks(model.filter((_, k) => k !== i), room.filter((_, k) => k !== i)).most);
  return left.indexOf(Math.min(...left));
}
export const FIT_OK = 0.6; // metres a corner may be off: more is a wrong corner, not a hand that shook
// All corners are marked, but perhaps from another start or the other way round. Gives every order that fits: which corner each mark is.
export function ordersThatFit(corners: V3[], room: V3[]): { order: number[]; fit: Fit }[] {
  const n = corners.length, all = [];
  for (const way of [1, -1]) for (let s = 0; s < n; s++) { const order = room.map((_, i) => (((s + way * i) % n) + n) % n); all.push({ order, fit: fitMarks(order.map((k) => corners[k]), room) }); }
  return all.filter((o) => o.fit.most <= FIT_OK);
}
// Whether the two corners were marked the other way round: a person who marks them stands on the roof, so the roof is on their side.
export function marksSwapped(a: V3, b: V3, eye: V3): boolean {
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
  return ((b[0] - a[0]) * (eye[2] - a[2]) - (b[2] - a[2]) * (eye[0] - a[0])) / l < -0.2;
}
// How far the marked side differs from the drawn one, in metres, when that is too much to be a drawing tolerance. Else 0.
export function sideFault(drawn: number, marked: number): number {
  const off = marked - drawn;
  return Math.abs(off) > Math.max(0.6, drawn * 0.1) ? off : 0;
}
// Compass direction (degrees from north, clockwise) the back camera looks in, from the phone's orientation angles.
// Null when it looks almost straight up or down: there is no direction then.
export function cameraHeading(alpha: number, beta: number, gamma: number): number | null {
  const [a, b, g] = [alpha, beta, gamma].map((v) => (v * Math.PI) / 180);
  const east = -(Math.cos(g) * Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.sin(g)), north = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.cos(g) * Math.sin(b));
  return Math.hypot(east, north) < 0.25 ? null : ((Math.atan2(east, north) * 180) / Math.PI + 360) % 360;
}
export const angleGap = (a: number, b: number) => Math.abs(((((a - b) * 180) / Math.PI + 540) % 360) - 180); // degrees between two turns given in radians


// ---------- the face of a panel ----------
// A black half-cut panel with its silver frame, as red-green-blue bytes. Long side up.
export const FACE = { w: 256, h: 512 };
export function panelFace(): Uint8Array {
  const { w, h } = FACE, out = new Uint8Array(w * h * 3), rim = 6, gapMid = 5, cols = 6, rows = 24;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c: V3;
    if (x < rim || y < rim || x >= w - rim || y >= h - rim) c = [186, 191, 196];
    else {
      const u = ((x - rim) / (w - 2 * rim)) * cols, half = (h - 2 * rim - gapMid) / 2, t = y - rim;
      const v = t < half ? (t / half) * (rows / 2) : t < half + gapMid ? -1 : ((t - half - gapMid) / half) * (rows / 2);
      const fu = u - Math.floor(u), fv = v - Math.floor(v);
      if (v < 0) c = [150, 156, 164];
      else if (fu < 0.03 || fu > 0.97 || fv < 0.05 || fv > 0.95) c = [92, 102, 116]; // gaps between the cells
      else { const wire = Math.abs(((fu * 8) % 1) - 0.5) < 0.05 ? 14 : 0, k = 1 - 0.12 * (x / w); c = [18 * k + wire, 27 * k + wire, 48 * k + wire]; }
    }
    out.set(c, (y * w + x) * 3);
  }
  return out;
}
