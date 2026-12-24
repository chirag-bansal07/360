// The steel under the panels: legs, rafters, purlins, braces, base plates and concrete blocks of a home stand, or the rails of a
// set that lies on its roof. One description for the 3D scene, the AR view on Android and the AR file for iPhone.
// Pure maths, no screen code. Axes of a set: x along a row, z towards the side the panels face, y up.
import type { Block } from './types';
import { structureOf } from './catalog';
import { clearanceOf, PANEL_THICK, type Layout, type Slot } from './geometry';

export type V3 = [number, number, number];
export type PartKind = 'leg' | 'rafter' | 'purlin' | 'brace' | 'plate' | 'block' | 'rail';
// A box: its centre and its three sides as vectors (direction × length). x, y and z are at right angles, right-handed.
export type Part = { kind: PartKind; at: V3; x: V3; y: V3; z: V3 };

const MAX_SPAN = 3; // metres between legs: beyond this the guidelines ask for an extra bar
const FOOT = [0.4, 0.3, 0.4]; // smallest concrete block of the guidelines: width, height, length
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1));

// A bar from a to b. side = the direction its width w points in; h is the other side of its section.
function bar(kind: PartKind, a: V3, b: V3, w: number, h: number, side: V3): Part {
  const along: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], dir = unit(along), up = unit(cross(dir, side));
  return { kind, at: mul(add(a, b), 0.5), x: mul(cross(up, dir), w), y: mul(up, h), z: along };
}
const X: V3 = [1, 0, 0], Z: V3 = [0, 0, 1];
// Places from a to b with an overhang at both ends and never more than the longest span between two of them.
export function spread(a: number, b: number, over: number): number[] {
  const n = Math.max(1, Math.ceil((b - a - 2 * over) / MAX_SPAN - 1e-6));
  return Array.from({ length: n + 1 }, (_, i) => a + over + ((b - a - 2 * over) * i) / n);
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// It stops soon after `max` parts: panels with very wide gaps would otherwise ask for hundreds of thousands of legs.
export function mountParts(b: Block, L: Layout, active: Slot[], max = Infinity): Part[] {
  if (!active.length) return [];
  const home = structureOf(b).home, floor = b.mountHeight - clearanceOf(b), out: Part[] = [];
  const s = Math.sin(L.tilt), c = Math.cos(L.tilt), down: V3 = [0, -s, c], normal: V3 = [0, c, s]; // down the slope, and out of the panel face
  const cell = new Map(active.map((q) => [q.key, q]));
  // panels that hang together: a table is the whole set, or one row when every row has its own tilt
  const rowsOf = b.mounting === 'flush' ? [[...new Set(active.map((q) => q.r))]] : [...new Set(active.map((q) => q.r))].map((r) => [r]);
  for (const rows of rowsOf) {
    const inTable = new Set(rows);
    const cols = [...new Set(active.filter((q) => rows.includes(q.r)).map((q) => q.c))].sort((a, z) => a - z);
    const runs: number[][] = [];
    for (const k of cols) { const l = runs[runs.length - 1]; if (l && l[l.length - 1] === k - 1) l.push(k); else runs.push([k]); }
    for (const run of runs) {
      // two purlins (or rails) under every row of panels
      const depth = PANEL_THICK / 2, P = home?.purlin ?? [0.04, 0.04];
      for (const r of rows) {
        if (out.length > max) return out;
        let from: Slot | null = null, to: Slot | null = null;
        const lay = () => {
          if (!from || !to) return;
          for (const v of [-0.28, 0.28]) {
            const end = (q: Slot, k: number) => add(add([q.lx + (k * L.Lu) / 2, q.ly, q.lz], down, v * L.Lv), normal, -(depth + P[0] / 2));
            const a = end(from, -1), z = end(to, 1);
            out.push(bar(home ? 'purlin' : 'rail', a, z, P[1], P[0], down));
            if (!home) for (const x of spread(a[0], z[0], 0.2)) { // short feet that carry a rail on the roof
              const f = (x - a[0]) / (z[0] - a[0]), top = add(add(a, [z[0] - a[0], z[1] - a[1], z[2] - a[2]], f), normal, -P[0] / 2);
              out.push(bar('leg', add(top, normal, -0.04), top, 0.05, 0.08, X));
            }
          }
          from = to = null;
        };
        for (const k of run) { const q = cell.get(`${r}-${k}`); if (q) { from = from || q; to = q; } else lay(); }
        lay();
      }
      if (!home) continue;
      // frames across the rows: a rafter on two or more legs
      const column = new Map<number, Slot[]>(run.map((k) => [k, []]));
      for (const q of [...active].sort((a, z) => a.r - z.r)) if (inTable.has(q.r)) column.get(q.c)?.push(q);
      const at = (k: number) => column.get(k)!;
      const left = at(run[0])[0].lx - L.Lu / 2, right = at(run[run.length - 1])[0].lx + L.Lu / 2;
      const under = depth + home.purlin[0], drop = under + home.rafter[0], frames = spread(left, right, Math.min(0.6, (right - left) * 0.2));
      const feet: V3[][] = [];
      for (const x of frames) {
        const near = run.reduce((p, k) => (Math.abs(at(k)[0].lx - x) < Math.abs(at(p)[0].lx - x) ? k : p)), col = at(near), hi = col[0], lo = col[col.length - 1];
        const on = (q: Slot, v: number, n: number): V3 => add(add([x, q.ly, q.lz], down, v), normal, -n);
        const top = on(hi, -0.28 * L.Lv - 0.08, under + home.rafter[0] / 2), low = on(lo, 0.28 * L.Lv + 0.08, under + home.rafter[0] / 2), len = Math.hypot(low[1] - top[1], low[2] - top[2]);
        out.push(bar('rafter', top, low, home.rafter[1], home.rafter[0], X));
        const legs: V3[] = [];
        for (const v of spread(0, len, clamp(len * 0.15, 0.1, 0.6))) {
          if (out.length > max) return out;
          const head = add(add(top, down, v), normal, -home.rafter[0] / 2), free = head[1] - floor;
          const foot = home.clear < 0.2 ? clamp(free * 0.8, 0.03, 0.15) : Math.min(FOOT[1], free * 0.5);
          const base = floor + foot + home.plate;
          out.push(bar('block', [x, floor, head[2]], [x, floor + foot, head[2]], FOOT[0], FOOT[2], X));
          out.push(bar('plate', [x, floor + foot, head[2]], [x, base, head[2]], 0.2, 0.2, X));
          if (head[1] - base > 0.02) out.push(bar('leg', [x, base, head[2]], head, home.leg[1], home.leg[0], X));
          legs.push([x, base, head[2]], head);
        }
        // knee braces from the outer legs in to the rafter; they leave the space under the panels free
        const n = legs.length / 2;
        if (n > 1) for (const [i, dir] of [[0, 1], [n - 1, -1]] as const) {
          const [base, head] = [legs[i * 2], legs[i * 2 + 1]], tall = head[1] - base[1];
          if (tall < 0.5) continue;
          const k = Math.min(0.6, tall * 0.45, len * 0.2);
          out.push(bar('brace', [x, head[1] - k, head[2]], add(head, down, dir * k), 0.035, 0.035, X));
        }
        feet.push(legs);
      }
      // cross bracing along the back legs, in the end bays
      if (home.cross && feet.length > 1) for (const i of new Set([0, feet.length - 2])) {
        const [a0, a1] = feet[i], [b0, b1] = feet[i + 1];
        out.push(bar('brace', add(a0, [0, 0.1, 0]), add(b1, [0, -0.1, 0]), 0.03, 0.03, Z), bar('brace', add(b0, [0, 0.1, 0]), add(a1, [0, -0.1, 0]), 0.03, 0.03, Z));
      }
    }
  }
  return out;
}

// A part (or a panel) as a 4 × 4 matrix, column by column, that turns a cube of one metre into it.
export const partMatrix = (p: { at: V3; x: V3; y: V3; z: V3 }): number[] => [...p.x, 0, ...p.y, 0, ...p.z, 0, ...p.at, 1];

// How high the lowest and the highest panel edge of a set stand above the flat roof.
export const standHeights = (b: Block, L: Layout): [number, number] => [clearanceOf(b), clearanceOf(b) + L.topY - b.mountHeight];
