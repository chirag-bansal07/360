import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILTIN_MODULES as mods, findStructure, newBlock, newDesign, STRUCTURES, structureOf } from '../lib/catalog';
import { blockSlots, southAzimuth } from '../lib/geometry';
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
    const { b, S, parts } = home(st.id), [low, high] = standHeights(b, S.L);
    assert.equal(S.active.length, 6, st.id);
    assert.ok(Math.abs(b.mountHeight - 7 - st.home!.clear) < 1e-9 && Math.abs(low - st.home!.clear) < 1e-9);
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
