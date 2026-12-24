import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_MODULES as mods, findStructure, newBlock, newDesign, STRUCTURES, structureOf, usualStructure } from '../lib/catalog';
import { backLegFor, blockSlots, legPlan, southAzimuth } from '../lib/geometry';
import { mountParts, standHeights, type Part } from '../lib/mount';
import { overlapError } from '../lib/placement';
import { rectPoints, refit } from '../lib/sheds';
import { LAYOUT } from '../lib/validate';
import type { Block, Design, StructureId } from '../lib/types';

const home = (id: StructureId, more: Partial<Block> = {}, roof = {}): { d: Design; b: Block; parts: Part[]; S: ReturnType<typeof blockSlots> } => {
  const d = newDesign('T', 'residential');
  d.sheds = [{ id: 'r', name: 'Roof', points: rectPoints(0, 0, 12, 9, 0), height: 7, setback: 0.3, ...roof }];
  d.blocks = [{ ...newBlock(d, 0, 0, id), id: 'b', shedId: 'r', rows: 2, cols: 3, ...more }];
  const e = refit(d, mods), b = e.blocks[0], S = blockSlots(b, mods[3], e);
  return { d: e, b, S, parts: mountParts(b, S.L, S.active) };
};
const ends = (p: Part) => [-0.5, 0.5].map((k) => [0, 1, 2].map((i) => p.at[i] + p.z[i] * k));
const count = (l: Part[], k: string) => l.filter((p) => p.kind === k).length;

test('every home stand keeps its clearance and stands on the roof', () => {
  for (const st of STRUCTURES.filter((s) => s.home)) {
    const { b, S, parts } = home(st.id), [low, high] = standHeights(b, S.L), clear = st.legs ? b.clearance! : st.home!.clear;
    assert.equal(S.active.length, 6, st.id);
    assert.ok(Math.abs(b.mountHeight - 7 - clear) < 1e-9 && Math.abs(low - clear) < 1e-9);
    assert.ok(Math.abs(high - low - S.L.depth * Math.tan(S.L.tilt)) < 0.02, `${st.id}: the back is higher by the tilt`);
    for (const p of parts) for (const [, y] of ends(p)) assert.ok(y >= 7 - 1e-6, `${st.id}: ${p.kind} goes into the roof`);
    for (const p of parts.filter((q) => q.kind === 'block')) assert.ok(Math.abs(ends(p)[0][1] - 7) < 1e-9, 'a block lies on the roof');
    for (const p of parts) { // no steel comes through the panels
      for (const [, y, z] of ends(p)) assert.ok(y < b.mountHeight + (S.L.depth / 2 - z) * Math.tan(S.L.tilt), `${st.id}: ${p.kind} sticks out of the panels`);
      const dot = (u: number[], v: number[]) => u.reduce((n, q, i) => n + q * v[i], 0);
      assert.ok(Math.abs(dot(p.x, p.y)) + Math.abs(dot(p.y, p.z)) + Math.abs(dot(p.x, p.z)) < 1e-9);
    }
  }
});

test('a table of six stands on four legs, one of ten on six, and no span is longer than 3 m', () => {
  assert.equal(count(home('rcchigh').parts, 'leg'), 4);
  assert.equal(count(home('rcchigh', { cols: 5 }).parts, 'leg'), 6);
  const { parts } = home('rcclow', { cols: 9 }, { points: rectPoints(0, 0, 14, 9, 0) });
  const xs = [...new Set(parts.filter((p) => p.kind === 'leg').map((p) => Math.round(p.at[0] * 1000) / 1000))].sort((a, b) => a - b);
  for (let i = 1; i < xs.length; i++) assert.ok(xs[i] - xs[i - 1] <= 3.001);
  assert.equal(count(parts, 'purlin'), 4);
});

test('steel follows the panels that are there', () => {
  const gone = home('rcclow', { removed: ['0-1', '1-1'] }).parts; // the middle column is out: two small tables
  assert.equal(count(gone, 'purlin'), 8);
  assert.equal(mountParts(home('rcclow').b, home('rcclow').S.L, []).length, 0);
});

test('a stand is for flat roofs: on a sloped roof the panels go on rails', () => {
  const { b, parts } = home('rcchigh', {}, { tilt: 12, slopeAz: 180 });
  assert.equal(structureOf(b).id, 'monorail'); assert.equal(b.clearance, undefined);
  assert.ok(count(parts, 'rail') === 4 && count(parts, 'block') === 0);
});

test('a tank may stand under raised panels, not under low ones', () => {
  for (const [id, ok] of [['rcchigh', true], ['rcclow', false]] as const) {
    const { d } = home(id); d.obstructions = [{ id: 't', name: 'Tank', x: 0, z: 0, w: 1, l: 1, h: 1.5, rotation: 0 }];
    assert.equal(overlapError(d, mods, [{ kind: 'block', id: 'b' }]) === null, ok, id);
  }
});

test('home panels face the side nearest to south, and the clearance is stored', () => {
  assert.equal(southAzimuth({ id: 's', name: '', points: rectPoints(0, 0, 6, 15, 0), height: 3, setback: 0.3 }), 180);
  const { b } = home('rcchigh', { clearance: 2.6 });
  assert.equal(LAYOUT.blocks([b])[0].clearance, 2.6); assert.equal(LAYOUT.blocks([{ ...b, clearance: undefined }])[0].clearance, undefined);
  assert.equal(findStructure('rcchigh').home!.clear, 2.44);
});

const legsOf = (parts: Part[]) => parts.filter((p) => p.kind === 'leg').map((p) => ({ z: p.at[2], len: Math.hypot(...p.z) })).sort((a, b) => b.z - a.z); // front first
const big = { points: rectPoints(0, 0, 40, 40, 0) };
test('a home gets the traditional stand: 6 and 7.5 feet give 10 degrees on four legs', () => {
  const { b, parts } = home('legs');
  assert.equal(usualStructure('residential'), 'legs'); assert.equal(usualStructure('commercial'), 'monorail');
  assert.ok(Math.abs(b.tilt - 10) < 0.2, `${b.tilt}`);
  assert.equal(count(parts, 'leg'), 4); assert.equal(count(parts, 'block'), 4); assert.equal(count(parts, 'purlin'), 4); assert.equal(count(parts, 'rafter'), 2);
});

test('the legs are drawn in exactly the lengths that were typed', () => {
  let steep = 0;
  for (const id of ['legs', 'legsl'] as const) for (const [front, back] of [[1.8288, 2.286], [0.6, 1], [2.5, 2.5], [3.2, 3.8], [0.4, 0.9]]) for (const more of [{}, { rows: 4 }, { rows: 5, cols: 6 }, { rows: 6, aisleRowsEvery: 3 }, { mounting: 'rows' as const, gapV: 1 }, { rows: 1, cols: 1 }]) {
    const { b, S, parts } = home(id, { legFront: front, legBack: back, ...more }, big), l = legsOf(parts), at = `${id} ${front}/${back} ${JSON.stringify(more)}`;
    assert.equal(legPlan(b, mods[3]).error, '', at); assert.equal(b.legFront, front);
    if (b.legBack! < back - 1e-6) { assert.ok(Math.abs(b.tilt - 45) < 0.01, at); steep++; continue; } // a single row cannot carry that difference assert.equal(b.legBack, back, at);
    assert.ok(Math.abs(l[0].len - front) < 0.002, `${at}: front ${l[0].len}`); assert.ok(Math.abs(l[l.length - 1].len - back) < 0.002, `${at}: back ${l[l.length - 1].len}`);
    for (const p of parts) for (const [, y, z] of ends(p)) {
      assert.ok(y >= 7 - 1e-6, `${at}: ${p.kind} goes into the roof`);
      if (b.mounting === 'flush') assert.ok(y < b.mountHeight + (S.L.depth / 2 - z) * Math.tan(S.L.tilt), `${at}: ${p.kind} sticks out of the panels`);
    }
  }
  assert.ok(steep <= 4, `${steep} of 60 were too steep`);
});

test('legs that cannot be built are reported and brought to the nearest that can', () => {
  const { b } = home('legs'), p = (legFront: number, legBack: number, more = {}) => legPlan({ ...b, legFront, legBack, ...more }, mods[3]);
  assert.equal(p(2, 1.5).error, 'order'); assert.equal(p(2, 1.5).tilt, 0);
  assert.equal(p(1, 6).error, 'steep'); assert.ok(Math.abs(p(1, 6).tilt - 45) < 0.01 && p(1, p(1, 6).maxBack).error === '');
  assert.equal(p(0.15, 2).error, 'low'); assert.ok(p(0.15, 2).clearance >= 0.05);
  assert.ok(Math.abs(p(2, backLegFor(p(2, 2.4), 15)).tilt - 15) < 0.01);
  // fewer rows: the same legs stand closer together, so the panels get steeper, and never steeper than 45 degrees
  const one = home('legs', { rows: 1, legFront: 1, legBack: 2.6 }).b; assert.ok(Math.abs(one.tilt - 45) < 0.01 && one.legBack! < 2.6);
});

test('the leg lengths are stored, limited, and leave with the stand', () => {
  const { b } = home('legsl'), [s] = LAYOUT.blocks([b]);
  assert.equal(s.structure, 'legsl'); assert.equal(s.legFront, b.legFront); assert.equal(s.legBack, b.legBack);
  assert.equal(LAYOUT.blocks([{ ...b, legBack: 900 }])[0].legBack, 12); assert.throws(() => LAYOUT.blocks([{ ...b, legFront: 'x' }]));
  const slope = home('legs', {}, { tilt: 12, slopeAz: 180 }).b; assert.equal(structureOf(slope).id, 'monorail'); assert.equal(slope.legFront, undefined); assert.equal(slope.legBack, undefined);
});
