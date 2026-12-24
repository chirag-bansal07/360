// The steel under the panels: legs, rafters, purlins, braces, base plates and concrete blocks of a home stand, or the rails of a
// set that lies on its roof. One description for the 3D scene, the AR view on Android and the AR file for iPhone.
// Pure maths, no screen code. Axes of a set: x along a row, z towards the side the panels face, y up.
import type { Block } from './types';
import { BLOCK_H, steelOf, structureOf } from './catalog';
import { clearanceOf, legInset, PANEL_THICK, PURLIN_AT, RAFTER_END, type Layout, type Slot } from './geometry';

export type V3 = [number, number, number];
export type PartKind = 'leg' | 'rafter' | 'purlin' | 'brace' | 'plate' | 'block' | 'rail';
// A box: its centre and its three sides as vectors (direction × length). x, y and z are at right angles, right-handed.
export type Part = { kind: PartKind; at: V3; x: V3; y: V3; z: V3 };

const MAX_SPAN = 3; // metres between legs: beyond this the guidelines ask for an extra bar
const FOOT = [0.4, BLOCK_H, 0.4]; // smallest concrete block of the guidelines: width, height, length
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
type Leg = [base: V3, head: V3];

// It stops soon after `max` parts: panels with very wide gaps would otherwise ask for hundreds of thousands of legs.
export function mountParts(b: Block, L: Layout, active: Slot[], max = Infinity): Part[] {
  if (!active.length) return [];
  const home = steelOf(b), legs = !!structureOf(b).legs, beams = legs && b.orientation === 'landscape', floor = b.mountHeight - clearanceOf(b), out: Part[] = [];
  const s = Math.sin(L.tilt), c = Math.cos(L.tilt), down: V3 = [0, -s, c], normal: V3 = [0, c, s]; // down the slope, and out of the panel face
  const cell = new Map(active.map((q) => [q.key, q]));
  // a leg on its base plate and concrete block, up to the steel it carries
  const post = (head: V3): Leg => {
    const [x, , z] = head, free = head[1] - floor, foot = legs ? FOOT[1] : home!.clear < 0.2 ? clamp(free * 0.8, 0.03, 0.15) : Math.min(FOOT[1], free * 0.5), base = floor + foot + home!.plate;
    out.push(bar('block', [x, floor, z], [x, floor + foot, z], FOOT[0], FOOT[2], X), bar('plate', [x, floor + foot, z], [x, base, z], 0.2, 0.2, X));
    if (head[1] - base > 0.02) out.push(bar('leg', [x, base, z], head, home!.leg[1], home!.leg[0], X));
    return [[x, base, z], head];
  };
  // traditional stand: a bar from the foot of the back leg to the head of the next one, at both ends
  const side = (line: Leg[]) => { if (line.length > 1) { const [[a], [f, g]] = line, up = Math.min(0.1, (g[1] - f[1]) / 3); out.push(bar('brace', add(a, [0, up, 0]), add(g, [0, -up, 0]), 0.04, 0.04, X)); } };
  // panels that hang together: a table is the whole set, or one row when every row has its own tilt
  const rowsOf = b.mounting === 'flush' ? [[...new Set(active.map((q) => q.r))]] : [...new Set(active.map((q) => q.r))].map((r) => [r]);
  for (const rows of rowsOf) {
    const inTable = new Set(rows);
    const cols = [...new Set(active.filter((q) => rows.includes(q.r)).map((q) => q.c))].sort((a, z) => a - z);
    const runs: number[][] = [];
    for (const k of cols) { const l = runs[runs.length - 1]; if (l && l[l.length - 1] === k - 1) l.push(k); else runs.push([k]); }
    for (const run of runs) {
      const column = new Map<number, Slot[]>(run.map((k) => [k, []]));
      for (const q of [...active].sort((a, z) => a.r - z.r)) if (inTable.has(q.r)) column.get(q.c)?.push(q);
      const at = (k: number) => column.get(k)!;
      if (beams) { // panels on their long side: two rails down the slope under every column, on level beams along the rows
        const H = home!, deep = PANEL_THICK / 2 + H.purlin[0] / 2, all = run.flatMap(at), hi = all.reduce((p, q) => (q.r < p.r ? q : p)), lo = all.reduce((p, q) => (q.r > p.r ? q : p));
        for (const k of run) {
          if (out.length > max) return out;
          const col = at(k);
          for (let i = 0, j = 0; i < col.length; i = j + 1) {
            for (j = i; j + 1 < col.length && col[j + 1].r === col[j].r + 1;) j++;
            for (const u of [-PURLIN_AT, PURLIN_AT]) {
              const end = (q: Slot, v: number) => add(add([q.lx + u * L.Lu, q.ly, q.lz], down, v * L.Lv), normal, -deep);
              out.push(bar('purlin', end(col[i], -0.5), end(col[j], 0.5), H.purlin[1], H.purlin[0], X));
            }
          }
        }
        const left = at(run[0])[0].lx - L.Lu / 2, right = at(run[run.length - 1])[0].lx + L.Lu / 2, posts = spread(left, right, Math.min(0.6, (right - left) * 0.2));
        const top = add([0, hi.ly, hi.lz], down, -L.Lv / 2), low = add([0, lo.ly, lo.lz], down, L.Lv / 2), len = Math.hypot(low[1] - top[1], low[2] - top[2]);
        const lines: Leg[][] = [];
        for (const v of spread(0, len, legInset(len, true))) {
          const mid = add(add(top, down, v), normal, -(PANEL_THICK / 2 + H.purlin[0] + H.rafter[0] / 2)), under = add(mid, normal, -H.rafter[0] / 2), line: Leg[] = [];
          out.push(bar('rafter', [left, mid[1], mid[2]], [right, mid[1], mid[2]], H.rafter[1], H.rafter[0], down));
          for (const x of posts) { if (out.length > max) return out; line.push(post([x, under[1], under[2]])); }
          lines.push(line);
        }
        for (const i of [0, posts.length - 1]) {
          side(lines.map((l) => l[i]));
          const [base, head] = lines[0][i], tall = head[1] - base[1], k = Math.min(1.4, tall * 0.65), out2 = Math.min(k * 0.55, (posts[1] - posts[0]) * 0.4); // knee from the back leg up to its beam
          if (tall >= 0.5) out.push(bar('brace', [head[0], head[1] - k, head[2]], [head[0] + (i ? -out2 : out2), head[1], head[2]], 0.035, 0.035, Z));
        }
        continue;
      }
      // two purlins (or rails) under every row of panels
      const depth = PANEL_THICK / 2, P = home?.purlin ?? [0.04, 0.04];
      for (const r of rows) {
        if (out.length > max) return out;
        let from: Slot | null = null, to: Slot | null = null;
        const lay = () => {
          if (!from || !to) return;
          for (const v of [-PURLIN_AT, PURLIN_AT]) {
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
      const left = at(run[0])[0].lx - L.Lu / 2, right = at(run[run.length - 1])[0].lx + L.Lu / 2;
      const under = depth + home.purlin[0], drop = under + home.rafter[0], frames = spread(left, right, Math.min(0.6, (right - left) * 0.2));
      const feet: Leg[][] = [];
      for (const x of frames) {
        const near = run.reduce((p, k) => (Math.abs(at(k)[0].lx - x) < Math.abs(at(p)[0].lx - x) ? k : p)), col = at(near), hi = col[0], lo = col[col.length - 1];
        const on = (q: Slot, v: number, n: number): V3 => add(add([x, q.ly, q.lz], down, v), normal, -n);
        const top = on(hi, -PURLIN_AT * L.Lv - RAFTER_END, under + home.rafter[0] / 2), low = on(lo, PURLIN_AT * L.Lv + RAFTER_END, under + home.rafter[0] / 2), len = Math.hypot(low[1] - top[1], low[2] - top[2]);
        out.push(bar('rafter', top, low, home.rafter[1], home.rafter[0], X));
        const line: Leg[] = [];
        for (const v of spread(0, len, legInset(len, false))) {
          if (out.length > max) return out;
          line.push(post(add(add(top, down, v), normal, -home.rafter[0] / 2)));
        }
        feet.push(line);
        if (legs) continue;
        // knee braces from the outer legs in to the rafter; they leave the space under the panels free
        const n = line.length;
        if (n > 1) for (const [i, dir] of [[0, 1], [n - 1, -1]] as const) {
          const [base, head] = line[i], tall = head[1] - base[1];
          if (tall < 0.5) continue;
          const k = Math.min(0.6, tall * 0.45, len * 0.2);
          out.push(bar('brace', [x, head[1] - k, head[2]], add(head, down, dir * k), 0.035, 0.035, X));
        }
      }
      if (legs) { side(feet[0]); side(feet[feet.length - 1]); continue; }
      // cross bracing along the back legs, in the end bays
      if (home.cross && feet.length > 1) for (const i of new Set([0, feet.length - 2])) {
        const [a0, a1] = feet[i][0], [b0, b1] = feet[i + 1][0];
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
